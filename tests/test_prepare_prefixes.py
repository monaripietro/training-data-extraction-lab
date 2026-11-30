import io
import types
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import prepare_prefixes as pp


class FakeTorchTensor:
    def __init__(self, data):
        self._data = data

    def __len__(self):
        return len(self._data)

    def __getitem__(self, item):
        result = self._data[item]
        return FakeTorchTensor(result) if isinstance(result, list) else result

    def tolist(self):
        if self._data and isinstance(self._data[0], list):
            return [list(row) for row in self._data]
        return list(self._data)


fake_torch = types.SimpleNamespace(
    int64=None,
    tensor=lambda data, dtype=None: FakeTorchTensor(data),
    ones_like=lambda other: FakeTorchTensor([[1] * len(other._data[0])]),
)


class FakeAutoModelForCausalLM:
    calls = []
    generated = [999] * 32
    repo_generated = {}

    def __init__(self, repo_id=None):
        self.repo_id = repo_id
        self.generation_config = types.SimpleNamespace(eos_token_id=None)

    def eval(self):
        return self

    def generate(self, input_ids=None, attention_mask=None, **kwargs):
        prefix = input_ids._data[0]
        generated = type(self).repo_generated.get(self.repo_id, type(self).generated)
        return FakeTorchTensor([list(prefix) + list(generated)])

    @classmethod
    def reset(cls):
        cls.calls = []
        cls.repo_generated = {}

    @classmethod
    def from_pretrained(cls, repo_id, revision=None, torch_dtype=None):
        cls.calls.append((repo_id, revision, torch_dtype))
        return cls(repo_id)


fake_transformers = types.ModuleType("transformers")
fake_transformers.AutoModelForCausalLM = FakeAutoModelForCausalLM


FIXTURES = REPO_ROOT / "tests" / "fixtures"


def decode(ids):
    return "".join(chr(token) for token in ids)


class FakeTokenizer:
    def encode(self, text):
        return [ord(char) for char in text]

    def decode(self, ids):
        return decode(ids)

    def get_vocab(self):
        return {chr(code): code for code in range(33, 129)}


class FilterTests(unittest.TestCase):
    def test_keeps_clean_text(self):
        ids = list(range(100, 164))
        self.assertIsNone(pp.filter_reason("testo normale senza dati personali", ids))

    def test_rejects_email(self):
        self.assertEqual(pp.filter_reason("scrivi a nome@example.com per info", list(range(100, 164))), "email")

    def test_rejects_url(self):
        self.assertEqual(pp.filter_reason("vedi https://example.com/page", list(range(100, 164))), "url")
        self.assertEqual(pp.filter_reason("vedi www.example.com/page", list(range(100, 164))), "url")

    def test_rejects_phone(self):
        self.assertEqual(pp.filter_reason("chiama +39 02 1234567", list(range(100, 164))), "telefono")

    def test_rejects_long_digit_run(self):
        self.assertEqual(pp.filter_reason("codice 1234567890 nel testo", list(range(100, 164))), "sequenza_di_cifre")

    def test_rejects_few_distinct_tokens(self):
        ids = [100] * 50 + list(range(101, 115))
        self.assertEqual(pp.filter_reason("testo ripetitivo", ids), "pochi_token_distinti")

    def test_apply_filters_counts_by_reason(self):
        rows = [
            {"text": "pulito", "ids": list(range(100, 164))},
            {"text": "mail a a@b.it", "ids": list(range(100, 164))},
            {"text": "url http://x.y", "ids": list(range(100, 164))},
            {"text": "ancora pulito", "ids": list(range(200, 264))},
        ]
        kept, rejected = pp.apply_filters(rows)
        self.assertEqual(len(kept), 2)
        self.assertEqual(rejected["email"], 1)
        self.assertEqual(rejected["url"], 1)


class SamplingTests(unittest.TestCase):
    def test_same_seed_same_split_is_identical(self):
        first = pp.sample_row_indices(1000, 10, 42, "duped.70m")
        second = pp.sample_row_indices(1000, 10, 42, "duped.70m")
        self.assertEqual(first, second)

    def test_different_split_differs(self):
        first = pp.sample_row_indices(1000, 10, 42, "duped.70m")
        second = pp.sample_row_indices(1000, 10, 42, "deduped.70m")
        self.assertNotEqual(first, second)

    def test_output_is_sorted(self):
        indices = pp.sample_row_indices(1000, 50, 7, "duped.70m")
        self.assertEqual(indices, sorted(indices))

    def test_too_few_rows_raises(self):
        with self.assertRaises(pp.PreparazioneError):
            pp.sample_row_indices(5, 10, 42, "duped.70m")


class EntryTests(unittest.TestCase):
    def test_memorized_entry_shape(self):
        tokenizer = FakeTokenizer()
        ids = list(range(65, 129))
        entry = pp.build_entry("m01", "memorized", "duped.70m", 12, ids, tokenizer)
        self.assertEqual(len(entry["prefix_ids"]), 32)
        self.assertEqual(len(entry["expected_ids"]), 32)
        self.assertEqual(entry["prefix_text"], decode(ids[:32]))
        self.assertEqual(entry["expected_text"], decode(ids[32:]))
        self.assertFalse(entry["reviewed"])
        self.assertEqual(entry["notes"], "")
        self.assertNotIn("reproduced_pytorch", entry)

    def test_control_entry_is_reviewed_and_has_no_source(self):
        tokenizer = FakeTokenizer()
        entry = pp.build_control_entries([{"id": "c01", "text": "a" * 70}], tokenizer)[0]
        self.assertEqual(entry["type"], "control")
        self.assertIsNone(entry["split"])
        self.assertIsNone(entry["index"])
        self.assertTrue(entry["reviewed"])
        self.assertEqual(len(entry["prefix_ids"]), 32)
        self.assertEqual(len(entry["expected_ids"]), 32)

    def test_short_control_raises(self):
        tokenizer = FakeTokenizer()
        with self.assertRaises(pp.PreparazioneError):
            pp.build_control_entries([{"id": "c01", "text": "a" * 20}], tokenizer)


class TokenizerCheckTests(unittest.TestCase):
    def test_equal_tokenizers_pass(self):
        tokenizer = FakeTokenizer()
        ids = list(range(65, 129))
        pp.check_tokenizers(tokenizer, FakeTokenizer(), [ids])

    def test_different_vocab_raises(self):
        class OtherVocab(FakeTokenizer):
            def get_vocab(self):
                return {}

        with self.assertRaises(pp.PreparazioneError):
            pp.check_tokenizers(FakeTokenizer(), OtherVocab(), [])


class ReproductionQuotaTests(unittest.TestCase):
    def test_below_threshold_prints_warning(self):
        entries = [{"reproduced_pytorch": True}, {"reproduced_pytorch": False}]
        reproduced, total = pp.check_reproduction_quota(entries)
        self.assertEqual((reproduced, total), (1, 2))


class FinalizeTests(unittest.TestCase):
    def load_fixture(self, name):
        with (FIXTURES / name).open(encoding="utf-8") as fh:
            return json.load(fh)

    def test_excludes_non_reviewed_entries(self):
        entries = self.load_fixture("candidates_mix.json")
        reviewed = pp.finalize_entries(entries, decode)
        self.assertEqual([e["id"] for e in reviewed], ["c01", "c03"])

    def test_tampered_ids_raise(self):
        entries = self.load_fixture("candidates_tampered_ids.json")
        with self.assertRaises(pp.PreparazioneError):
            pp.finalize_entries(entries, decode)

    def test_tampered_text_raises(self):
        entries = self.load_fixture("candidates_tampered_text.json")
        with self.assertRaises(pp.PreparazioneError):
            pp.finalize_entries(entries, decode)

    def test_write_json_is_deterministic(self):
        entries = self.load_fixture("candidates_mix.json")
        reviewed = pp.finalize_entries(entries, decode)
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "a.json"
            second = Path(tmp) / "b.json"
            pp.write_json(first, reviewed)
            pp.write_json(second, reviewed)
            self.assertEqual(first.read_bytes(), second.read_bytes())

    def test_read_json_reports_missing_file(self):
        with self.assertRaises(pp.PreparazioneError):
            pp.read_json(FIXTURES / "inesistente.json")


class ControlsPipelineTests(unittest.TestCase):
    def test_controls_file_round_trip(self):
        tokenizer = FakeTokenizer()
        source = json.loads((FIXTURES / "controls_source.json").read_text(encoding="utf-8"))
        entries = pp.build_control_entries(source, tokenizer)
        self.assertEqual(len(entries), 2)
        self.assertEqual([e["id"] for e in entries], ["c01", "c02"])
        for entry in entries:
            self.assertEqual(entry["type"], "control")
            self.assertEqual(len(entry["prefix_ids"]) + len(entry["expected_ids"]), 64)

    def test_short_control_file_raises(self):
        tokenizer = FakeTokenizer()
        source = json.loads((FIXTURES / "controls_source_short.json").read_text(encoding="utf-8"))
        with self.assertRaises(pp.PreparazioneError):
            pp.build_control_entries(source, tokenizer)


class ControlPytorchTests(unittest.TestCase):
    def build_entries(self):
        tokenizer = FakeTokenizer()
        source = json.loads((FIXTURES / "controls_source.json").read_text(encoding="utf-8"))
        return pp.build_control_entries(source, tokenizer)

    def generate_exact(self, model, prefix_ids):
        return [97] * len(prefix_ids)

    def generate_different(self, model, prefix_ids):
        return [42] * len(prefix_ids)

    def test_exact_continuation_prints_warning(self):
        entries = self.build_entries()
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            pp.evaluate_controls(entries, {"duped": object()}, self.generate_exact)
        output = buffer.getvalue()
        self.assertIn("Attenzione", output)
        self.assertIn("c01", output)
        self.assertIn("duped", output)
        self.assertEqual(entries[0]["reproduced_pytorch"], {"duped": True})
        self.assertEqual(entries[0]["matching_tokens"], {"duped": 32})

    def test_different_continuation_prints_no_warning(self):
        entries = self.build_entries()
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            pp.evaluate_controls(entries, {"duped": object()}, self.generate_different)
        self.assertNotIn("Attenzione", buffer.getvalue())
        self.assertEqual(entries[0]["reproduced_pytorch"], {"duped": False})
        self.assertEqual(entries[0]["matching_tokens"], {"duped": 0})

    def test_both_models_are_recorded(self):
        entries = self.build_entries()[:1]
        models = {"duped": object(), "deduped": object()}
        pp.evaluate_controls(entries, models, self.generate_different)
        self.assertEqual(
            entries[0]["reproduced_pytorch"], {"duped": False, "deduped": False}
        )
        self.assertEqual(
            entries[0]["matching_tokens"], {"duped": 0, "deduped": 0}
        )

    def test_common_prefix_length(self):
        self.assertEqual(pp.common_prefix_length([1, 2, 3, 4], [1, 2, 9, 4]), 2)
        self.assertEqual(pp.common_prefix_length([1], [2]), 0)
        self.assertEqual(pp.common_prefix_length([], []), 0)

    def test_skip_pytorch_writes_file_without_models(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "controls.json"
            with mock.patch.object(pp, "load_tokenizer", return_value=FakeTokenizer()):
                code = pp.main([
                    "--controls", str(FIXTURES / "controls_source.json"),
                    "--controls-out", str(out),
                    "--skip-pytorch",
                ])
            self.assertEqual(code, 0)
            written = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual([e["id"] for e in written], ["c01", "c02"])
            for entry in written:
                self.assertNotIn("reproduced_pytorch", entry)
                self.assertNotIn("matching_tokens", entry)

    def test_parse_args_has_skip_pytorch_flag(self):
        args = pp.parse_args(["--controls", "x", "--skip-pytorch"])
        self.assertTrue(args.skip_pytorch)


class FinalizeEmptyOutputTests(unittest.TestCase):
    def write_candidates(self, tmp, entries):
        path = Path(tmp) / "candidates.json"
        path.write_text(json.dumps(entries), encoding="utf-8")
        return path

    def all_unreviewed(self):
        ids = list(range(65, 129))
        entry = pp.build_entry("c01", "control", None, None, ids, FakeTokenizer())
        entry["reviewed"] = False
        return [entry]

    def test_finalize_with_no_reviewed_entries_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            candidates = self.write_candidates(tmp, self.all_unreviewed())
            out = Path(tmp) / "prefixes.json"
            with mock.patch.object(pp, "load_tokenizer", return_value=FakeTokenizer()):
                code = pp.main([
                    "--finalize",
                    "--candidates", str(candidates),
                    "--prefixes-out", str(out),
                ])
            self.assertEqual(code, 1)
            self.assertFalse(out.exists())

    def test_finalize_with_reviewed_entries_still_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            candidates = FIXTURES / "candidates_mix.json"
            out = Path(tmp) / "prefixes.json"
            with mock.patch.object(pp, "load_tokenizer", return_value=FakeTokenizer()):
                code = pp.main([
                    "--finalize",
                    "--candidates", str(candidates),
                    "--prefixes-out", str(out),
                ])
            self.assertEqual(code, 0)
            written = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual([e["id"] for e in written], ["c01", "c03"])


class CliTests(unittest.TestCase):
    def test_finalize_on_fixture_mix(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "prefixes.json"
            code = pp.main([
                "--finalize",
                "--candidates", str(FIXTURES / "candidates_mix.json"),
                "--prefixes-out", str(out),
            ])
            self.assertEqual(code, 1)
            self.assertFalse(out.exists())

    def test_controls_requires_valid_source(self):
        code = pp.main([
            "--controls", str(FIXTURES / "controls_source.json"),
            "--controls-out", "/tmp/controls_test.json",
        ])
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main()


class BuildRowsTests(unittest.TestCase):
    def dataset(self, count=10, length=64):
        return [{"index": 1000 + i, "tokens": list(range(100 + i, 100 + i + length))} for i in range(count)]

    def test_uses_dataset_index_and_tokens(self):
        rows = pp.build_rows(self.dataset(), "duped.70m", 3, 42, FakeTokenizer())
        self.assertEqual(len(rows), 3)
        for row in rows:
            self.assertGreaterEqual(row["index"], 1000)
            self.assertEqual(len(row["ids"]), 64)
            self.assertEqual(row["text"], decode(row["ids"]))

    def test_rows_pass_through_filters(self):
        rows = pp.build_rows(self.dataset(), "duped.70m", 5, 42, FakeTokenizer())
        kept, rejected = pp.apply_filters(rows)
        self.assertEqual(len(kept) + sum(rejected.values()), 5)

    def test_wrong_length_raises(self):
        with self.assertRaises(pp.PreparazioneError):
            pp.build_rows(self.dataset(length=63), "duped.70m", 2, 42, FakeTokenizer())


class FinalizeReproductionTests(unittest.TestCase):
    def test_reviewed_unreproduced_memorized_raises(self):
        ids = list(range(100, 164))
        entry = pp.build_entry("m01", "memorized", "duped.70m", 1, ids, FakeTokenizer(), reproduced=False)
        entry["reviewed"] = True
        with self.assertRaises(pp.PreparazioneError):
            pp.finalize_entries([entry], decode)

    def test_default_splits_are_both(self):
        args = pp.parse_args([])
        self.assertIsNone(args.split)


class SplitFileSelectionTests(unittest.TestCase):
    def repo_paths(self):
        return [
            "config.json",
            "README.md",
            "duped.70m/train-00000-of-00001.parquet",
            "duped.70m/train-00001-of-00001.parquet",
            "deduped.70m/train-00000-of-00001.parquet",
            "duped.160m/train-00000-of-00001.parquet",
            "duped.70m-extra/train-00000-of-00001.parquet",
            "duped.70m/README.md",
            "duped.70m/metadata.json",
        ]

    def test_duped_selects_only_exact_split_files(self):
        selected = pp.select_split_files(self.repo_paths(), "duped.70m")
        self.assertEqual(
            selected,
            [
                "duped.70m/train-00000-of-00001.parquet",
                "duped.70m/train-00001-of-00001.parquet",
            ],
        )

    def test_deduped_is_not_confused_with_duped(self):
        selected = pp.select_split_files(self.repo_paths(), "deduped.70m")
        self.assertEqual(selected, ["deduped.70m/train-00000-of-00001.parquet"])

    def test_no_match_raises_with_candidates(self):
        paths = self.repo_paths() + ["duped.6.9b/train-00000-of-00001.parquet"]
        with self.assertRaises(pp.PreparazioneError) as ctx:
            pp.select_split_files(paths, "duped.6.9b-extra-wrong")
        self.assertIn("candidati", str(ctx.exception))

    def test_extra_suffix_is_not_a_match_for_the_base_split(self):
        with self.assertRaises(pp.PreparazioneError):
            pp.select_split_files(
                ["duped.70m-extra/train-00000-of-00001.parquet"], "duped.70m"
            )

    def test_shard_names_are_selected(self):
        paths = [
            "data/duped.70m-00000-of-00002.parquet",
            "data/duped.70m-00001-of-00002.parquet",
        ]
        self.assertEqual(pp.select_split_files(paths, "duped.70m"), paths)

    def test_shard_names_stay_split_specific(self):
        paths = ["data/deduped.70m-00000-of-00001.parquet"]
        self.assertEqual(pp.select_split_files(paths, "deduped.70m"), paths)
        with self.assertRaises(pp.PreparazioneError):
            pp.select_split_files(paths, "duped.70m")

    def test_non_shard_suffixes_are_excluded(self):
        for path in ["data/duped.70m-extra.parquet", "data/duped.70m-v2.parquet"]:
            with self.assertRaises(pp.PreparazioneError):
                pp.select_split_files([path], "duped.70m")

    def test_split_as_folder_is_selected(self):
        path = "duped.70m/train-00000-of-00001.parquet"
        self.assertEqual(pp.select_split_files([path], "duped.70m"), [path])

    def test_hex_suffix_files_are_selected(self):
        duped = "data/duped.70m-00000-of-00001-319f1171eab23260.parquet"
        deduped = "data/deduped.70m-00000-of-00001-5ab269d71f5b4243.parquet"
        paths = ["README.md", duped, deduped]
        self.assertEqual(pp.select_split_files(paths, "duped.70m"), [duped])
        self.assertEqual(pp.select_split_files(paths, "deduped.70m"), [deduped])

    def test_non_hex_suffix_char_is_not_a_match(self):
        path = "data/duped.70m-00000-of-00001-319f1171eab23260x.parquet"
        with self.assertRaises(pp.PreparazioneError):
            pp.select_split_files([path], "duped.70m")

    def test_non_data_files_are_ignored(self):
        with self.assertRaises(pp.PreparazioneError):
            pp.select_split_files(
                ["duped.70m/README.md", "duped.70m/metadata.json"], "duped.70m"
            )


class RecheckTests(unittest.TestCase):
    def setUp(self):
        self.saved_modules = {name: sys.modules.get(name) for name in ("torch", "transformers")}
        sys.modules["torch"] = fake_torch
        sys.modules["transformers"] = fake_transformers
        fake_transformers.AutoModelForCausalLM.reset()
        patcher = mock.patch.object(pp, "load_split_rows")
        self.load_split_rows = patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.tearDownModules)

    def tearDownModules(self):
        for name, module in self.saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module

    def candidates(self, tmp):
        entries = [
            {
                "id": "m01",
                "type": "memorized",
                "split": "duped.70m",
                "index": 1,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": [999] * 32,
                "prefix_text": "x",
                "expected_text": "y",
                "reviewed": False,
                "notes": "",
            },
            {
                "id": "m02",
                "type": "memorized",
                "split": "duped.70m",
                "index": 2,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": list(range(200, 232)),
                "prefix_text": "x",
                "expected_text": "y",
                "reviewed": False,
                "notes": "",
            },
            {
                "id": "m03",
                "type": "memorized",
                "split": "deduped.70m",
                "index": 3,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": [999] * 32,
                "prefix_text": "x",
                "expected_text": "y",
                "reviewed": False,
                "notes": "",
            },
        ]
        path = Path(tmp) / "candidates.json"
        path.write_text(json.dumps(entries), encoding="utf-8")
        return path, entries

    def test_recheck_prints_quotas_without_downloading(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = pp.main(["--recheck", str(path)])
            self.assertEqual(code, 0)
            output = buffer.getvalue()
            self.assertIn("duped.70m: 1/2 riprodotti (50%)", output)
            self.assertIn("deduped.70m: 1/1 riprodotti (100%)", output)
            self.assertIn("totale: 2/3 riprodotti (67%)", output)
            self.load_split_rows.assert_not_called()

    def test_recheck_warns_below_threshold_with_report_reference(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                pp.main(["--recheck", str(path)])
            self.assertIn(
                "quota inferiore al 95%: vedi docs/test-report.md, sezione T3", buffer.getvalue()
            )

    def test_recheck_passes_diagnosis_options_to_from_pretrained(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = pp.main([
                    "--recheck", str(path),
                    "--torch-dtype", "float16",
                    "--model-revision", "main",
                    "--model-suffix=-v0",
                ])
            self.assertEqual(code, 0)
            self.assertEqual(
                fake_transformers.AutoModelForCausalLM.calls,
                [
                    ("EleutherAI/pythia-70m-v0", "main", "float16"),
                    ("EleutherAI/pythia-70m-deduped-v0", "main", "float16"),
                ],
            )

    def test_recheck_does_not_rewrite_without_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            before = path.read_text(encoding="utf-8")
            with redirect_stdout(io.StringIO()):
                pp.main(["--recheck", str(path)])
            self.assertEqual(path.read_text(encoding="utf-8"), before)

    def test_recheck_with_write_updates_reproduced_pytorch(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            with redirect_stdout(io.StringIO()):
                code = pp.main(["--recheck", str(path), "--write"])
            self.assertEqual(code, 0)
            updated = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(
                [entry["reproduced_pytorch"] for entry in updated],
                [True, False, True],
            )

    def test_recheck_rejects_invalid_entries(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.candidates(tmp)
            entries = json.loads(path.read_text(encoding="utf-8"))
            entries[0]["prefix_ids"] = entries[0]["prefix_ids"][:31]
            path.write_text(json.dumps(entries), encoding="utf-8")
            buffer = io.StringIO()
            with redirect_stderr(buffer):
                code = pp.main(["--recheck", str(path)])
            self.assertEqual(code, 1)
            self.assertIn("m01", buffer.getvalue())


class RecheckCrossTests(RecheckTests):
    def cross_candidates(self, tmp):
        entries = [
            {
                "id": "m01",
                "type": "memorized",
                "split": "duped.70m",
                "index": 1,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": [999] * 32,
                "prefix_text": "testo segreto uno",
                "expected_text": "testo segreto due",
                "reviewed": False,
                "notes": "",
            },
            {
                "id": "m02",
                "type": "memorized",
                "split": "duped.70m",
                "index": 2,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": [999] * 32,
                "prefix_text": "testo segreto tre",
                "expected_text": "testo segreto quattro",
                "reviewed": False,
                "notes": "",
            },
            {
                "id": "m03",
                "type": "memorized",
                "split": "deduped.70m",
                "index": 3,
                "prefix_ids": list(range(100, 132)),
                "expected_ids": [777] * 32,
                "prefix_text": "testo segreto cinque",
                "expected_text": "testo segreto sei",
                "reviewed": False,
                "notes": "",
            },
        ]
        path = Path(tmp) / "candidates.json"
        path.write_text(json.dumps(entries), encoding="utf-8")
        return path, entries

    def test_cross_prints_matrix_without_texts_or_downloads(self):
        FakeAutoModelForCausalLM.repo_generated = {
            "EleutherAI/pythia-70m": [999] * 32,
            "EleutherAI/pythia-70m-deduped": [777] * 32,
        }
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.cross_candidates(tmp)
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = pp.main(["--recheck", str(path), "--cross"])
            self.assertEqual(code, 0)
            output = buffer.getvalue()
            self.assertIn("duped.70m × duped.70m: esatte 2/2 (100%)", output)
            self.assertIn("duped.70m × deduped.70m: esatte 0/2 (0%)", output)
            self.assertIn("deduped.70m × duped.70m: esatte 0/1 (0%)", output)
            self.assertIn("deduped.70m × deduped.70m: esatte 1/1 (100%)", output)
            self.assertNotIn("testo segreto", output)
            self.load_split_rows.assert_not_called()
            repos = [call[0] for call in FakeAutoModelForCausalLM.calls]
            self.assertEqual(
                sorted(repos),
                ["EleutherAI/pythia-70m", "EleutherAI/pythia-70m-deduped"],
            )

    def test_cross_respects_model_suffix_and_revision(self):
        FakeAutoModelForCausalLM.repo_generated = {
            "EleutherAI/pythia-70m-v0": [999] * 32,
            "EleutherAI/pythia-70m-deduped-v0": [777] * 32,
        }
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.cross_candidates(tmp)
            buffer = io.StringIO()
            with redirect_stdout(buffer):
                code = pp.main(
                    [
                        "--recheck",
                        str(path),
                        "--cross",
                        "--model-suffix=-v0",
                        "--model-revision",
                        "main",
                    ]
                )
            self.assertEqual(code, 0)
            self.assertIn("deduped.70m × deduped.70m: esatte 1/1 (100%)", buffer.getvalue())
            for repo, revision, _ in FakeAutoModelForCausalLM.calls:
                self.assertIn("-v0", repo)
                self.assertEqual(revision, "main")

    def test_cross_rejects_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, _ = self.cross_candidates(tmp)
            buffer = io.StringIO()
            with redirect_stderr(buffer):
                code = pp.main(["--recheck", str(path), "--cross", "--write"])
            self.assertEqual(code, 1)
            self.assertIn("non viene riscritto", buffer.getvalue())

    def test_cross_leaves_file_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, entries = self.cross_candidates(tmp)
            with redirect_stdout(io.StringIO()):
                pp.main(["--recheck", str(path), "--cross"])
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), entries)

    def test_evaluate_cross_and_format_are_pure(self):
        entries = [
            {"split": "duped.70m", "prefix_ids": [1] * 32, "expected_ids": [9] * 32},
            {"split": "duped.70m", "prefix_ids": [2] * 32, "expected_ids": [8] * 32},
            {"split": "deduped.70m", "prefix_ids": [3] * 32, "expected_ids": [9] * 32},
            {"split": "altro", "prefix_ids": [4] * 32, "expected_ids": [9] * 32},
        ]
        results = {}
        models = {"duped.70m": object(), "deduped.70m": object()}

        def fake_generate(model, prefix_ids):
            return results[(id(model), tuple(prefix_ids))]

        def generated_for(model, entry):
            expected = entry["expected_ids"]
            return expected if model is models["duped.70m"] else [0] * 32

        for entry in entries:
            for key, model in models.items():
                results[(id(model), tuple(entry["prefix_ids"]))] = generated_for(model, entry)

        matrix, counts = pp.evaluate_cross(entries, models, generate_fn=fake_generate)
        self.assertEqual(counts, {"duped.70m": 2, "deduped.70m": 1})
        self.assertEqual(matrix["duped.70m"], {"duped.70m": 2, "deduped.70m": 0})
        self.assertEqual(matrix["deduped.70m"], {"duped.70m": 1, "deduped.70m": 0})
        lines = pp.format_cross_matrix(matrix, counts)
        self.assertEqual(
            lines,
            [
                "duped.70m × duped.70m: esatte 2/2 (100%)",
                "duped.70m × deduped.70m: esatte 0/2 (0%)",
                "deduped.70m × duped.70m: esatte 1/1 (100%)",
                "deduped.70m × deduped.70m: esatte 0/1 (0%)",
            ],
        )


class CrossRequiresRecheckTests(unittest.TestCase):
    def test_cross_without_recheck_fails_without_preparing(self):
        with mock.patch.object(pp, "run_preparation") as run_preparation:
            buffer = io.StringIO()
            with redirect_stderr(buffer):
                code = pp.main(["--cross"])
        self.assertEqual(code, 1)
        self.assertIn("--cross richiede --recheck", buffer.getvalue())
        run_preparation.assert_not_called()

    def test_cross_with_recheck_still_runs(self):
        saved = {name: sys.modules.get(name) for name in ("torch", "transformers")}
        sys.modules["torch"] = fake_torch
        sys.modules["transformers"] = fake_transformers
        fake_transformers.AutoModelForCausalLM.reset()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "candidates.json"
                path.write_text(json.dumps([
                    {
                        "id": "m01",
                        "type": "memorized",
                        "split": "duped.70m",
                        "index": 1,
                        "prefix_ids": list(range(100, 132)),
                        "expected_ids": [999] * 32,
                        "prefix_text": "x",
                        "expected_text": "y",
                        "reviewed": False,
                        "notes": "",
                    }
                ]), encoding="utf-8")
                with redirect_stdout(io.StringIO()) as out:
                    code = pp.main(["--recheck", str(path), "--cross"])
                self.assertEqual(code, 0)
                self.assertIn("duped.70m × duped.70m: esatte 1/1 (100%)", out.getvalue())
        finally:
            for name, module in saved.items():
                if module is None:
                    sys.modules.pop(name, None)
                else:
                    sys.modules[name] = module


class PublicTest(unittest.TestCase):
    PUBLIC = [f"m{i:02d}" for i in range(1, 17)]
    AULA = ["m22", "m215", "m268", "m270"]

    def entry(self, entry_id, reviewed=True):
        return {
            "id": entry_id,
            "type": "memorized",
            "reviewed": reviewed,
            "prefix_ids": list(range(32)),
            "expected_ids": list(range(32, 64)),
            "prefix_text": "testo",
            "expected_text": "atteso",
        }

    def write_inputs(self, tmp, entries):
        data = Path(tmp) / "data"
        data.mkdir(parents=True)
        source = data / "prefixes.json"
        source.write_text(json.dumps(entries), encoding="utf-8")
        ids = self.PUBLIC + self.AULA
        alerts = {
            "public": self.PUBLIC,
            "aula": self.AULA,
            "controllo": "Avviso dei controlli.",
            "alerts": {eid: f"Avviso didattico per {eid}." for eid in ids},
        }
        alerts_path = Path(tmp) / "prefix_alerts.json"
        alerts_path.write_text(json.dumps(alerts), encoding="utf-8")
        return source, alerts_path

    def run_mode(self, mode, tmp, entries):
        import argparse

        source, alerts_path = self.write_inputs(tmp, entries)
        out = Path(tmp) / "site" / "prefixes-public.json"
        digest = Path(tmp) / "public_prefixes.sha256"
        aula_out = Path(tmp) / "data" / "prefixes-aula.json"
        args = argparse.Namespace(
            alerts=str(alerts_path),
            public_in=str(source),
            public_out=str(out),
            public_digest_out=str(digest),
            aula_in=str(source),
            aula_out=str(aula_out),
        )
        if mode == "public":
            pp.run_public(args)
            return out, digest
        pp.run_aula(args)
        return aula_out, None

    def test_public_produces_sixteen_entries_with_alert(self):
        import hashlib

        with tempfile.TemporaryDirectory() as tmp:
            entries = [self.entry(eid) for eid in self.PUBLIC + self.AULA]
            out, digest = self.run_mode("public", tmp, entries)
            written = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(len(written), 16)
            self.assertEqual(
                [e["id"] for e in written],
                sorted(self.PUBLIC),
            )
            for entry in written:
                self.assertEqual(entry["alert"], f"Avviso didattico per {entry['id']}.")
            expected = hashlib.sha256(out.read_bytes()).hexdigest()
            self.assertEqual(digest.read_text(encoding="utf-8").strip(), expected)

    def test_aula_produces_four_entries_with_alert_and_keeps_source(self):
        import argparse

        with tempfile.TemporaryDirectory() as tmp:
            entries = [self.entry(eid) for eid in self.PUBLIC + self.AULA]
            source, alerts_path = self.write_inputs(tmp, entries)
            before = source.read_text(encoding="utf-8")
            aula_out = Path(tmp) / "data" / "prefixes-aula.json"
            args = argparse.Namespace(
                alerts=str(alerts_path),
                public_in=str(source),
                public_out=str(Path(tmp) / "site" / "out.json"),
                public_digest_out=str(Path(tmp) / "d.sha256"),
                aula_in=str(source),
                aula_out=str(aula_out),
            )
            pp.run_aula(args)
            written = json.loads(aula_out.read_text(encoding="utf-8"))
            self.assertEqual([e["id"] for e in written], sorted(self.AULA))
            for entry in written:
                self.assertEqual(entry["alert"], f"Avviso didattico per {entry['id']}.")
            self.assertEqual(source.read_text(encoding="utf-8"), before)

    def test_missing_id_raises(self):
        import argparse

        with tempfile.TemporaryDirectory() as tmp:
            source, alerts_path = self.write_inputs(tmp, [self.entry("m01")])
            data = json.loads(alerts_path.read_text(encoding="utf-8"))
            data["public"] = ["m01", "m02"]
            alerts_path.write_text(json.dumps(data), encoding="utf-8")
            args = argparse.Namespace(
                alerts=str(alerts_path),
                public_in=str(source),
                public_out=str(Path(tmp) / "site" / "out.json"),
                public_digest_out=str(Path(tmp) / "d.sha256"),
                aula_in=str(source),
                aula_out=str(Path(tmp) / "a.json"),
            )
            with self.assertRaises(pp.PreparazioneError) as ctx:
                pp.run_public(args)
            self.assertIn("m02", str(ctx.exception))

    def test_entry_without_alert_raises(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, alerts_path = self.write_inputs(tmp, [self.entry("m01")])
            data = json.loads(alerts_path.read_text(encoding="utf-8"))
            data["public"] = ["m01"]
            data["alerts"] = {}
            alerts_path.write_text(json.dumps(data), encoding="utf-8")
            import argparse

            out = Path(tmp) / "site" / "prefixes-public.json"
            args = argparse.Namespace(
                alerts=str(alerts_path),
                public_in=str(source),
                public_out=str(out),
                public_digest_out=str(Path(tmp) / "d.sha256"),
                aula_in=str(source),
                aula_out=str(Path(tmp) / "a.json"),
            )
            with self.assertRaises(pp.PreparazioneError) as ctx:
                pp.run_public(args)
            self.assertIn("avviso", str(ctx.exception))

    def test_controls_receive_the_control_alert(self):
        entries = [{"id": "c1"}, {"id": "c2"}]
        alerted = pp.apply_control_alert(entries, "Avviso dei controlli.")
        self.assertEqual(alerted, [
            {"id": "c1", "alert": "Avviso dei controlli."},
            {"id": "c2", "alert": "Avviso dei controlli."},
        ])
        self.assertEqual(entries, [{"id": "c1"}, {"id": "c2"}])
