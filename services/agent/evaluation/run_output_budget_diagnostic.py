"""Diagnosis live opt-in: prompt/model sama pada beberapa output budget.

Report default hanya menyimpan metadata, ukuran, dan hash output. Isi prompt dan
jawaban tidak disimpan. Script ini bukan benchmark model dan tidak mengubah
default produksi karena ``max_output_tokens`` hanya diteruskan dari CLI ini.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional


EVALUATION_DIR = Path(__file__).resolve().parent
AI_DIR = EVALUATION_DIR.parent
CASES_PATH = EVALUATION_DIR / "cases.jsonl"
DEFAULT_OUTPUT = EVALUATION_DIR / "results" / "output-budget-diagnostic.json"

if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))


def load_case(case_id: str) -> dict[str, Any]:
    for line in CASES_PATH.read_text(encoding="utf-8").splitlines():
        case = json.loads(line)
        if case["id"] == case_id:
            return case
    raise ValueError(f"Case tidak ditemukan: {case_id}")


def run_diagnostic(
    *,
    case_id: str,
    budgets: list[int],
    model: Optional[str] = None,
) -> dict[str, Any]:
    from context_manager import build_context
    from gemini_client import _generate_once
    from prompt_builder import build_prompt
    from response_telemetry import ResponseTelemetry
    from router import classify_message
    from run_baseline import run_check

    case = load_case(case_id)
    if case.get("files"):
        raise ValueError("Harness Phase 2 hanya mendukung case teks tanpa file.")

    route = classify_message(message=case["prompt"], has_file=False, file_count=0)
    selected_model = model or route.model
    context = build_context(
        current_message=case["prompt"],
        history=case.get("context", {}).get("history", []),
        current_intent=route.intent,
        summary=None,
    )
    prompt = build_prompt(
        message=case["prompt"],
        route=route,
        context=context,
        rag_result=None,
        user_name=None,
        file_context=None,
    )

    runs = []
    for budget in budgets:
        telemetry = ResponseTelemetry(enabled=False)
        telemetry.record_route(route)
        telemetry.record_context(context)
        telemetry.record_prompt(prompt.system_instruction, prompt.contents)
        try:
            output = _generate_once(
                contents=prompt.contents,
                model=selected_model,
                system_instruction=prompt.system_instruction,
                file_refs=None,
                max_output_tokens=budget,
                telemetry=telemetry,
            )
            telemetry.mark_final(output)
            status = "PASS"
            error_type = None
        except Exception as exc:
            telemetry.mark_error(exc)
            output = ""
            status = "FAIL"
            error_type = type(exc).__name__

        check_results = []
        if status == "PASS":
            for check in case["expected"]["checks"]:
                passed, evidence = run_check(check, output)
                check_results.append(
                    {
                        "id": check["id"],
                        "status": "PASS" if passed else "FAIL",
                        "evidence": evidence,
                    }
                )
        quality_status = (
            "NOT_RUN"
            if status != "PASS"
            else ("PASS" if all(item["status"] == "PASS" for item in check_results) else "FAIL")
        )

        payload = telemetry.to_payload()
        runs.append(
            {
                "budget": budget,
                "generation_status": status,
                "quality_status": quality_status,
                "error_type": error_type,
                "output_chars": len(output),
                "output_words": len(output.split()),
                "output_sha256": hashlib.sha256(output.encode("utf-8")).hexdigest(),
                "check_results": check_results,
                "telemetry": payload,
            }
        )

    return {
        "schema_version": "1.0.0",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "case_id": case_id,
        "model": selected_model,
        "budgets": budgets,
        "raw_prompt_stored": False,
        "raw_output_stored": False,
        "note": "Satu run per budget; diagnosis mekanisme, bukan benchmark kualitas model.",
        "runs": runs,
    }


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case-id", default="CS-004")
    parser.add_argument("--budget", type=int, action="append", dest="budgets")
    parser.add_argument("--model")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    budgets = args.budgets or [256, 1024, 4096]
    if any(value <= 0 for value in budgets):
        raise ValueError("Semua budget harus bilangan positif.")
    report = run_diagnostic(case_id=args.case_id, budgets=budgets, model=args.model)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Report: {args.output}")
    for run in report["runs"]:
        print(
            f"budget={run['budget']} generation={run['generation_status']} "
            f"quality={run['quality_status']} "
            f"finish={run['telemetry']['finish_reason']} "
            f"chars={run['output_chars']}"
        )
    return 1 if any(run["generation_status"] == "FAIL" for run in report["runs"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
