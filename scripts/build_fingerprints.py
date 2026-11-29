#!/usr/bin/env python3
"""Builds the memorized-70m fingerprint file (D12, docs/UX.md section 18)."""
import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROW_LEN = 64
WINDOW = 32
STARTS = (0, 16, 32)
HASH_NAME = "sha256-48"
RECORD_BYTES = 6
MIN_TOKEN_ID = 0
MAX_TOKEN_ID = 65535
TOKEN_FIELD = "tokens"
INDEX_FIELD = "index"
DEFAULT_DATASET = "EleutherAI/pythia-memorized-evals"
DEFAULT_SPLITS = "duped.70m,deduped.70m"
DEFAULT_OUT = "site/fingerprints"
BIN_NAME = "memorized-70m.bin"
MANIFEST_NAME = "memorized-70m.json"


class FingerprintsError(Exception):
    pass


def fingerprint(block):
    payload = b"".join(int(token).to_bytes(2, "little") for token in block)
    return hashlib.sha256(payload).digest()[:RECORD_BYTES]


def validate_row(record, position):
    tokens = record[TOKEN_FIELD]
    index = record[INDEX_FIELD]
    if len(tokens) != ROW_LEN:
        raise FingerprintsError(
            f"la riga {position} (index {index}) ha {len(tokens)} token, "
            f"attesi {ROW_LEN}"
        )
    for token in tokens:
        if not isinstance(token, int) or token < MIN_TOKEN_ID or token > MAX_TOKEN_ID:
            raise FingerprintsError(
                f"la riga {position} (index {index}) contiene il token {token}, "
                f"fuori dall'intervallo {MIN_TOKEN_ID}-{MAX_TOKEN_ID}"
            )
    return [int(token) for token in tokens]


def row_fingerprints(tokens):
    return [fingerprint(tokens[start:start + WINDOW]) for start in STARTS]


def load_synthetic(path):
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise FingerprintsError(f"il file {path} deve contenere un oggetto per split")
    return data


def load_split(dataset, revision, split):
    from datasets import load_dataset
    from huggingface_hub import hf_hub_download, list_repo_files
    from prepare_prefixes import (
        BUILDER_BY_EXTENSION,
        EXPECTED_ROW_COUNTS,
        PreparazioneError,
        select_split_files,
    )

    repo_paths = list_repo_files(dataset, repo_type="dataset", revision=revision)
    try:
        selected = select_split_files(repo_paths, split)
    except PreparazioneError as exc:
        raise FingerprintsError(str(exc)) from exc
    local_paths = [
        hf_hub_download(dataset, path, repo_type="dataset", revision=revision)
        for path in selected
    ]
    builder = BUILDER_BY_EXTENSION[Path(selected[0]).suffix.lower()]
    records = load_dataset(builder, data_files={split: local_paths}, split=split)
    expected = EXPECTED_ROW_COUNTS.get(split)
    if expected is not None and len(records) != expected:
        raise FingerprintsError(
            f"lo split {split} ha {len(records)} righe, attese {expected}: "
            "il file delle impronte non pu\u00f2 essere costruito su un file "
            "incompleto"
        )
    return records


def parse_args(argv):
    parser = argparse.ArgumentParser(
        description="Costruisce il file delle impronte della modalit\u00e0 C."
    )
    parser.add_argument(
        "--dataset",
        default=DEFAULT_DATASET,
        help=f"repository del dataset (predefinito: {DEFAULT_DATASET})",
    )
    parser.add_argument(
        "--revision",
        required=True,
        help="revisione (commit) del dataset da registrare nel manifesto",
    )
    parser.add_argument(
        "--splits",
        default=DEFAULT_SPLITS,
        help=f"elenco di split separati da virgole (predefinito: {DEFAULT_SPLITS})",
    )
    parser.add_argument(
        "--out",
        default=DEFAULT_OUT,
        help=f"directory di output (predefinita: {DEFAULT_OUT})",
    )
    parser.add_argument(
        "--synthetic",
        help="file JSON con righe sintetiche per split, al posto del dataset reale",
    )
    return parser.parse_args(argv)


def build(args):
    splits = [split.strip() for split in args.splits.split(",") if split.strip()]
    if not splits:
        raise FingerprintsError("nessuno split specificato")
    synthetic = load_synthetic(args.synthetic) if args.synthetic else None
    values = set()
    rows_by_split = {}
    blocks_by_split = {}
    for split in splits:
        if synthetic is not None:
            records = synthetic.get(split, [])
        else:
            records = load_split(args.dataset, args.revision, split)
        rows = 0
        blocks = 0
        for position, record in enumerate(records, start=1):
            tokens = validate_row(record, position)
            for value in row_fingerprints(tokens):
                values.add(value)
            rows += 1
            blocks += len(STARTS)
        rows_by_split[split] = rows
        blocks_by_split[split] = blocks
    ordered = b"".join(sorted(values))
    bin_sha256 = hashlib.sha256(ordered).hexdigest()
    manifest = {
        "format": 1,
        "dataset": args.dataset,
        "revision": args.revision,
        "rows": rows_by_split,
        "window": WINDOW,
        "starts": list(STARTS),
        "hash": HASH_NAME,
        "record_bytes": RECORD_BYTES,
        "count": len(values),
        "bin_sha256": bin_sha256,
        "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / BIN_NAME).write_bytes(ordered)
    (out_dir / MANIFEST_NAME).write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    for split in splits:
        print(f"{split} righe {rows_by_split[split]} blocchi {blocks_by_split[split]}")
    print(f"valori_unici {len(values)}")
    print(f"byte {len(ordered)}")
    print(f"sha256 {bin_sha256}")
    return manifest


def main(argv=None):
    started = time.perf_counter()
    args = parse_args(argv)
    try:
        build(args)
    except FingerprintsError as exc:
        print(f"Errore: {exc}", file=sys.stderr)
        return 1
    print(f"secondi {time.perf_counter() - started:.3f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
