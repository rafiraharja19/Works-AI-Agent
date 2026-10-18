"""Nilai ulang 384 respons Phase 4 yang sudah tersimpan lokal dengan checker
v2 (Phase 64 / Product Phase 4-B), tanpa memanggil model/API apa pun dan
tanpa mengubah data mentah yang sudah ada.

Skrip ini murni membaca ``results/phase4-combined.jsonl`` (lokal, diabaikan
Git), menjalankan ulang ``evaluate_response()`` versi checker v2 terhadap
``sanitized_output`` yang sudah tersimpan, lalu membandingkan status lama
(``deterministic_evaluation.status``, dihitung saat generasi dengan checker
v1) dengan status baru.

PENTING: hasil rescoring ini BUKAN keputusan model/routing baru. Blind judge
independen baru menilai 10/64 case dan dua human reviewer belum menilai;
keputusan kelas Phase 4 tetap ``NOT_RUN`` sampai keduanya selesai sesuai gate
di ``Docs/ai-response-quality-phases/phase-04-model-benchmark.md``.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from run_baseline import CHECKER_VERSION, evaluate_response, load_cases, load_rubric

EVALUATION_DIR = Path(__file__).resolve().parent
RESULTS_DIR = EVALUATION_DIR / "results"
DEFAULT_INPUT = RESULTS_DIR / "phase4-combined.jsonl"
DEFAULT_SUMMARY_OUTPUT = RESULTS_DIR / "phase4-rescore-summary.json"
DEFAULT_DETAILS_OUTPUT = RESULTS_DIR / "phase4-rescore-details.json"


def _load_combined(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line_number, raw_line in enumerate(handle, start=1):
            line = raw_line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError as exc:
                raise ValueError(f"JSONL tidak valid pada baris {line_number}: {exc}") from exc
    return rows


def rescore(
    input_path: Path = DEFAULT_INPUT,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not input_path.exists():
        raise FileNotFoundError(
            f"{input_path} tidak ditemukan. File ini lokal/diabaikan Git dan "
            "hanya ada setelah Phase 4 benchmark generation dijalankan."
        )

    cases_by_id = {case["id"]: case for case in load_cases()}
    rubric = load_rubric()
    rows = _load_combined(input_path)

    per_class_model: dict[tuple[str, str], dict[str, int]] = defaultdict(
        lambda: {"old_pass": 0, "new_pass": 0, "valid_samples": 0}
    )
    flipped: list[dict[str, Any]] = []
    details: list[dict[str, Any]] = []
    skipped_invalid = 0
    skipped_unknown_case = 0

    for row in rows:
        if row.get("status") != "VALID":
            skipped_invalid += 1
            continue

        case_id = row.get("case_id")
        case = cases_by_id.get(case_id)
        if case is None:
            skipped_unknown_case += 1
            continue

        old_eval = row.get("deterministic_evaluation") or {}
        old_status = old_eval.get("status", "UNKNOWN")
        sanitized_output = row.get("sanitized_output", "")

        new_eval = evaluate_response(case, sanitized_output, rubric=rubric)
        new_status = new_eval["status"]

        model = row.get("actual_model") or row.get("model") or "unknown"
        task_class = row.get("task_class") or case.get("task_class") or "unknown"
        key = (task_class, model)
        bucket = per_class_model[key]
        bucket["valid_samples"] += 1
        if old_status == "PASS":
            bucket["old_pass"] += 1
        if new_status == "PASS":
            bucket["new_pass"] += 1

        sample_key = row.get("sample_key") or f"{case_id}|{model}|{row.get('repetition')}"
        if old_status != new_status:
            flipped.append(
                {
                    "sample_key": sample_key,
                    "case_id": case_id,
                    "task_class": task_class,
                    "model": model,
                    "repetition": row.get("repetition"),
                    "old_status": old_status,
                    "new_status": new_status,
                }
            )

        details.append(
            {
                "sample_key": sample_key,
                "case_id": case_id,
                "task_class": task_class,
                "model": model,
                "repetition": row.get("repetition"),
                "old_status": old_status,
                "new_status": new_status,
                "old_check_results": old_eval.get("check_results", []),
                "new_check_results": new_eval["check_results"],
                "sanitized_output_snippet": sanitized_output[:400],
            }
        )

    per_class_model_report = [
        {
            "task_class": task_class,
            "model": model,
            "valid_samples": bucket["valid_samples"],
            "old_pass": bucket["old_pass"],
            "new_pass": bucket["new_pass"],
            "delta": bucket["new_pass"] - bucket["old_pass"],
        }
        for (task_class, model), bucket in sorted(per_class_model.items())
    ]

    summary = {
        "schema_version": "1.0.0",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "checker_version": CHECKER_VERSION,
        "rubric_version": rubric.get("version"),
        "input_file": input_path.name,
        "valid_samples_rescored": sum(b["valid_samples"] for b in per_class_model.values()),
        "skipped_invalid_samples": skipped_invalid,
        "skipped_unknown_case_samples": skipped_unknown_case,
        "samples_with_status_change": len(flipped),
        "per_class_model": per_class_model_report,
        "status_changes": flipped,
        "note": (
            "Rescoring checker v2 BUKAN keputusan model/routing baru. Blind "
            "judge independen dan dua human reviewer belum selesai; "
            "keputusan kelas Phase 4 tetap NOT_RUN sesuai "
            "Docs/ai-response-quality-phases/phase-04-model-benchmark.md."
        ),
    }
    return summary, details


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--summary-output", type=Path, default=DEFAULT_SUMMARY_OUTPUT)
    parser.add_argument("--details-output", type=Path, default=DEFAULT_DETAILS_OUTPUT)
    args = parser.parse_args()

    summary, details = rescore(args.input)

    args.summary_output.parent.mkdir(parents=True, exist_ok=True)
    args.summary_output.write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    args.details_output.write_text(
        json.dumps(details, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(f"Ringkasan (commit-safe): {args.summary_output}")
    print(f"Detail per-sample (lokal, gitignored): {args.details_output}")
    print(f"Sample valid dinilai ulang: {summary['valid_samples_rescored']}")
    print(f"Sample berubah status lama->baru: {summary['samples_with_status_change']}")
    for row in summary["per_class_model"]:
        print(
            f"  {row['task_class']:28s} {row['model']:28s} "
            f"old={row['old_pass']}/{row['valid_samples']} "
            f"new={row['new_pass']}/{row['valid_samples']} "
            f"delta={row['delta']:+d}"
        )


if __name__ == "__main__":
    main()
