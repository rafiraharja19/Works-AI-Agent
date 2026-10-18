"""Merge Phase 4 checkpoints only when the full fixed matrix is valid."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from benchmark_models import (
    MAX_OUTPUT_TOKENS,
    MODELS,
    REPETITIONS,
    TEMPERATURE,
    _blind_id,
    _sample_key,
    verify_prompt_target,
)
from run_baseline import load_cases


RESULTS_DIR = Path(__file__).resolve().parent / "results"
DEFAULT_INPUTS = [
    RESULTS_DIR / "phase4-generations.jsonl",
    RESULTS_DIR / "phase4-shard-b.jsonl",
    RESULTS_DIR / "phase4-shard-c.jsonl",
    RESULTS_DIR / "phase4-shard-d.jsonl",
    RESULTS_DIR / "phase4-shard-e.jsonl",
]
CORRECTIONS_PATH = RESULTS_DIR / "phase4-corrections.jsonl"
DEFAULT_OUTPUT = RESULTS_DIR / "phase4-combined.jsonl"


def validate_and_merge(paths: list[Path], manifest: dict[str, Any]) -> list[dict[str, Any]]:
    cases = {case["id"]: case for case in load_cases()}
    expected = {
        _sample_key(case_id, model, repetition)
        for case_id in cases
        for model in MODELS
        for repetition in range(1, REPETITIONS + 1)
    }
    records: dict[str, dict[str, Any]] = {}
    duplicates: list[str] = []
    superseded: list[str] = []
    for path in paths:
        for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            record = json.loads(line)
            key = record.get("sample_key")
            if key in records:
                old = records[key]
                if (
                    record.get("rerun_reason") == "review_serialization_truncation"
                    and old.get("sanitized_output", "").endswith("[TRUNCATED_IN_BASELINE_REPORT]")
                    and not record.get("sanitized_output", "").endswith("[TRUNCATED_IN_BASELINE_REPORT]")
                ):
                    superseded.append(key)
                else:
                    duplicates.append(f"{key} in {path}:{line_number}")
            records[key] = record
    if duplicates:
        raise ValueError(f"duplicate sample keys: {duplicates[:8]}")
    missing = sorted(expected - records.keys())
    extra = sorted(records.keys() - expected)
    if missing or extra:
        raise ValueError(f"matrix incomplete: missing={missing}, extra={extra}")
    for key, record in records.items():
        case_id = record["case_id"]
        model = record["model"]
        repetition = record["repetition"]
        if (
            record.get("status") != "VALID"
            or record.get("actual_model") != model
            or record.get("prompt_version") != manifest["prompt_version"]
            or record.get("prompt_hash") != manifest["prompt_hash"]
            or record.get("temperature") != TEMPERATURE
            or record.get("max_output_tokens") != MAX_OUTPUT_TOKENS
            or record.get("task_class") != cases[case_id]["task_class"]
            or record.get("blind_id") != _blind_id(case_id, model, repetition)
            or key != _sample_key(case_id, model, repetition)
        ):
            raise ValueError(f"invalid configuration/status for {key}")
        if record.get("sanitized_output", "").endswith("[TRUNCATED_IN_BASELINE_REPORT]"):
            raise ValueError(f"review output truncated for {key}")
    for case_id in cases:
        fixture_hashes = {
            records[_sample_key(case_id, model, repetition)].get("tool_fixture_sha256")
            for model in MODELS
            for repetition in range(1, REPETITIONS + 1)
        }
        if len(fixture_hashes) != 1:
            raise ValueError(f"web fixture changed across candidate samples for {case_id}")
        if cases[case_id]["currentness"].get("web_required") and None in fixture_hashes:
            raise ValueError(f"required web fixture missing for {case_id}")
    if superseded:
        print(json.dumps({"superseded_truncated_samples": sorted(superseded)}))
    return [records[key] for key in sorted(expected)]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, action="append", dest="inputs")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    default_inputs = DEFAULT_INPUTS + ([CORRECTIONS_PATH] if CORRECTIONS_PATH.exists() else [])
    records = validate_and_merge(args.inputs or default_inputs, verify_prompt_target())
    args.output.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
        encoding="utf-8",
    )
    print(json.dumps({"valid_samples": len(records), "output": str(args.output)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
