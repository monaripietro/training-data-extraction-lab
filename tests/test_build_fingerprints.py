import io
import json
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build_fingerprints as bf

FIXTURE = REPO_ROOT / "tests" / "fixtures" / "fingerprints_synthetic.json"
STARTS = (0, 16, 32)


class TestVectors(unittest.TestCase):
    def test_vectors_from_spec(self):
        self.assertEqual(
            bf.fingerprint(list(range(32))).hex(), "8ddaed4c3145"
        )
        self.assertEqual(
            bf.fingerprint(list(range(50000, 50032))).hex(), "3cf44541f554"
        )
        self.assertEqual(bf.fingerprint([0] * 32).hex(), "f5a5fd42d16a")


class SyntheticRun:
    def __init__(self, tmpdir, fixture=FIXTURE, **overrides):
        self.out = Path(tmpdir) / "fingerprints"
        self.args = [
            "--synthetic", str(fixture),
            "--revision", "deadbeef",
            "--out", str(self.out),
        ]
        for key, value in overrides.items():
            self.args += [f"--{key.replace('_', '-')}", str(value)]

    def run(self):
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = bf.main(self.args)
        return code, stdout.getvalue(), stderr.getvalue()


def run_once(test, **overrides):
    run = SyntheticRun(test.tmp.name, **overrides)
    code, stdout, stderr = run.run()
    test.assertEqual(code, 0, stderr)
    return run


class TestSyntheticDataset(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_records_count_order_and_manifest(self):
        run = run_once(self)
        with open(FIXTURE, encoding="utf-8") as handle:
            fixture = json.load(handle)
        expected = set()
        for split, rows in fixture.items():
            for row in rows:
                tokens = row["tokens"]
                for start in STARTS:
                    expected.add(bf.fingerprint(tokens[start:start + 32]))
        ordered = sorted(expected)
        bin_data = (run.out / "memorized-70m.bin").read_bytes()
        self.assertEqual(len(ordered), len(bin_data) // 6)
        self.assertEqual(bin_data, b"".join(ordered))
        self.assertEqual(len(set(bin_data[i:i + 6] for i in range(0, len(bin_data), 6))),
                         len(bin_data) // 6)
        self.assertEqual(len(bin_data), 6 * len(ordered))
        import hashlib
        manifest = json.loads((run.out / "memorized-70m.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["format"], 1)
        self.assertEqual(manifest["dataset"], "EleutherAI/pythia-memorized-evals")
        self.assertEqual(manifest["revision"], "deadbeef")
        self.assertEqual(manifest["rows"], {"duped.70m": 3, "deduped.70m": 3})
        self.assertEqual(manifest["window"], 32)
        self.assertEqual(manifest["starts"], [0, 16, 32])
        self.assertEqual(manifest["hash"], "sha256-48")
        self.assertEqual(manifest["record_bytes"], 6)
        self.assertEqual(manifest["count"], len(ordered))
        self.assertEqual(manifest["bin_sha256"], hashlib.sha256(bin_data).hexdigest())
        self.assertIn("created", manifest)

    def test_console_output_has_only_numbers(self):
        run = SyntheticRun(self.tmp.name)
        code, stdout, stderr = run.run()
        self.assertEqual(code, 0, stderr)
        for line in stdout.strip().splitlines():
            self.assertRegex(line, r"^[\w.\-]+( [\w.:\-]+)+$")

    def test_determinism(self):
        with tempfile.TemporaryDirectory() as first_dir, tempfile.TemporaryDirectory() as second_dir:
            first = SyntheticRun(first_dir)
            code, stdout, stderr = first.run()
            self.assertEqual(code, 0, stderr)
            second = SyntheticRun(second_dir)
            code, stdout, stderr = second.run()
            self.assertEqual(code, 0, stderr)
            self.assertEqual(
                (second.out / "memorized-70m.bin").read_bytes(),
                (first.out / "memorized-70m.bin").read_bytes(),
            )
            first_manifest = json.loads(
                (first.out / "memorized-70m.json").read_text(encoding="utf-8")
            )
            second_manifest = json.loads(
                (second.out / "memorized-70m.json").read_text(encoding="utf-8")
            )
            first_manifest.pop("created")
            second_manifest.pop("created")
            self.assertEqual(first_manifest, second_manifest)


class TestErrors(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def write_fixture(self, rows):
        path = Path(self.tmp.name) / "bad.json"
        path.write_text(
            json.dumps({"duped.70m": rows}), encoding="utf-8"
        )
        return path

    def expect_failure(self, path):
        run = SyntheticRun(self.tmp.name, fixture=path)
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = bf.main(run.args)
        self.assertEqual(code, 1)
        return stderr.getvalue()

    def test_short_row_reports_position_and_index(self):
        rows = [{"tokens": [i % 65536 for i in range(64)], "index": 0},
                {"tokens": [i % 65536 for i in range(63)], "index": 60089954}]
        stderr = self.expect_failure(self.write_fixture(rows))
        self.assertIn("la riga 2 (index 60089954) ha 63 token, attesi 64", stderr)

    def test_out_of_range_id_reports_position_and_index(self):
        rows = [{"tokens": [i % 65536 for i in range(64)], "index": 0},
                {"tokens": [i % 65536 for i in range(63)] + [70000], "index": 12}]
        stderr = self.expect_failure(self.write_fixture(rows))
        self.assertIn("la riga 2 (index 12) contiene il token 70000", stderr)


class AccessLoggingRecord(dict):
    def __init__(self):
        super().__init__(tokens=[0] * 64, index=0)
        self.accessed = []

    def __getitem__(self, key):
        self.accessed.append(key)
        return super().__getitem__(key)


class TestNoText(unittest.TestCase):
    def test_only_tokens_and_index_columns_are_read(self):
        record = AccessLoggingRecord()
        tokens = bf.validate_row(record, 1)
        self.assertEqual(len(tokens), 64)
        self.assertEqual(set(record.accessed), {"tokens", "index"})

    def test_rows_iterated_from_dataset_use_only_required_columns(self):
        records = [AccessLoggingRecord() for _ in range(3)]
        for row, record in enumerate(records):
            record["tokens"] = [(row * 7 + j) % 65536 for j in range(64)]
            record["index"] = row
        values = set()
        for position, record in enumerate(records, start=1):
            for value in bf.row_fingerprints(bf.validate_row(record, position)):
                values.add(value)
        self.assertEqual(len(values), 9)
        for record in records:
            self.assertEqual(set(record.accessed), {"tokens", "index"})


DATASET_ID = "EleutherAI/pythia-memorized-evals"
REPO_FILES = [
    "README.md",
    "data/duped.70m-00000-of-00001-319f1171eab23260.parquet",
    "data/deduped.70m-00000-of-00001-5ab269d71f5b4243.parquet",
]
EXPECTED_ROWS = {"duped.70m": 463_953, "deduped.70m": 411_448}


class FakeDataset:
    def __init__(self, row, count):
        self.row = row
        self.count = count

    def __len__(self):
        return self.count

    def __iter__(self):
        for _ in range(self.count):
            yield self.row


class TestHfLoading(unittest.TestCase):
    """Real-dataset loading path, exercised with mocked Hugging Face modules."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.row = {
            "tokens": [(i * 13 + 5) % 65536 for i in range(64)],
            "index": 60089954,
        }
        self.hub = types.SimpleNamespace(
            list_repo_files=mock.MagicMock(return_value=list(REPO_FILES)),
            hf_hub_download=mock.MagicMock(
                side_effect=lambda repo, path, **kwargs: "/local/" + path
            ),
        )
        self.datasets_module = types.SimpleNamespace(
            load_dataset=mock.MagicMock(side_effect=self.fake_load_dataset)
        )
        patcher = mock.patch.dict(
            sys.modules,
            {"huggingface_hub": self.hub, "datasets": self.datasets_module},
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def fake_load_dataset(self, builder, data_files=None, split=None):
        return FakeDataset(self.row, EXPECTED_ROWS[split])

    def run_main(self, splits):
        out = Path(self.tmp.name) / "fp"
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = bf.main([
                "--revision", "abc123",
                "--splits", splits,
                "--out", str(out),
            ])
        return code, stdout.getvalue(), stderr.getvalue(), out

    def test_revision_reaches_hf_and_split_files_are_selected(self):
        code, stdout, stderr, out = self.run_main("duped.70m")
        self.assertEqual(code, 0, stderr)
        self.hub.list_repo_files.assert_called_once_with(
            DATASET_ID, repo_type="dataset", revision="abc123"
        )
        downloaded = [call.args[1] for call in self.hub.hf_hub_download.call_args_list]
        self.assertEqual(
            downloaded,
            ["data/duped.70m-00000-of-00001-319f1171eab23260.parquet"],
        )
        self.assertNotIn(
            "data/deduped.70m-00000-of-00001-5ab269d71f5b4243.parquet", downloaded
        )
        self.assertNotIn("README.md", downloaded)
        for call in self.hub.hf_hub_download.call_args_list:
            self.assertEqual(call.args[0], DATASET_ID)
            self.assertEqual(call.kwargs.get("repo_type"), "dataset")
            self.assertEqual(call.kwargs.get("revision"), "abc123")
        load_call = self.datasets_module.load_dataset.call_args
        self.assertEqual(load_call.kwargs.get("split"), "duped.70m")
        self.assertEqual(load_call.args[0], "parquet")
        self.assertEqual(
            load_call.kwargs.get("data_files"),
            {"duped.70m": ["/local/data/duped.70m-00000-of-00001-319f1171eab23260.parquet"]},
        )
        self.assertTrue((out / "memorized-70m.bin").exists())
        manifest = json.loads((out / "memorized-70m.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["rows"], {"duped.70m": EXPECTED_ROWS["duped.70m"]})
        self.assertEqual(manifest["revision"], "abc123")

    def test_deduped_split_selected_by_name(self):
        code, stdout, stderr, out = self.run_main("deduped.70m")
        self.assertEqual(code, 0, stderr)
        self.hub.list_repo_files.assert_called_once_with(
            DATASET_ID, repo_type="dataset", revision="abc123"
        )
        downloaded = [call.args[1] for call in self.hub.hf_hub_download.call_args_list]
        self.assertEqual(
            downloaded,
            ["data/deduped.70m-00000-of-00001-5ab269d71f5b4243.parquet"],
        )
        load_call = self.datasets_module.load_dataset.call_args
        self.assertEqual(load_call.kwargs.get("split"), "deduped.70m")

    def test_wrong_row_count_is_an_error(self):
        self.datasets_module.load_dataset.side_effect = (
            lambda builder, data_files=None, split=None:
                FakeDataset(self.row, EXPECTED_ROWS[split] - 1)
        )
        code, stdout, stderr, out = self.run_main("duped.70m")
        self.assertEqual(code, 1)
        self.assertIn("463952 righe, attese 463953", stderr)
        self.assertIn("incompleto", stderr)
        self.assertFalse((out / "memorized-70m.bin").exists())


if __name__ == "__main__":
    unittest.main()
