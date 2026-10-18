"""A/B gate for the Phase 3 response planner and prompt target.

A is the immutable Phase 1 live snapshot. B is generated with the current
production router/model and the frozen Phase 3 prompt. This is a one-run prompt
regression gate, not the repeated blind model benchmark planned for Phase 4.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from run_baseline import (
    DependencyUnavailable,
    evaluate_response,
    load_cases,
    load_rubric,
    sanitize_text,
)


EVALUATION_DIR = Path(__file__).resolve().parent
AI_DIR = EVALUATION_DIR.parent
RESULTS_DIR = EVALUATION_DIR / "results"
BASELINE_PATH = RESULTS_DIR / "baseline-live.json"
MANIFEST_PATH = EVALUATION_DIR / "prompt_target.json"
DEFAULT_OUTPUT_PREFIX = RESULTS_DIR / "phase3-ab"


def _load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _verify_prompt_target() -> dict[str, Any]:
    if str(AI_DIR) not in sys.path:
        sys.path.insert(0, str(AI_DIR))
    from prompt_builder import (  # type: ignore
        BASE_SYSTEM_PROMPT,
        LEGACY_BASE_SYSTEM_PROMPT,
        PROMPT_TARGET_VERSION,
        compute_prompt_target_hash,
    )

    manifest = _load_json(MANIFEST_PATH)
    actual_hash = compute_prompt_target_hash()
    errors: list[str] = []
    if manifest.get("prompt_version") != PROMPT_TARGET_VERSION:
        errors.append("prompt_version mismatch")
    if manifest.get("prompt_hash") != actual_hash:
        errors.append("prompt_hash mismatch")
    if manifest.get("target_base_chars") != len(BASE_SYSTEM_PROMPT):
        errors.append("target_base_chars mismatch")
    if manifest.get("legacy_base_chars") != len(LEGACY_BASE_SYSTEM_PROMPT):
        errors.append("legacy_base_chars mismatch")
    if errors:
        raise RuntimeError("; ".join(errors))
    return manifest


class TargetPromptClient:
    """Direct current-model adapter; no fallback, so A/B identity stays explicit."""

    def __init__(self) -> None:
        if str(AI_DIR) not in sys.path:
            sys.path.insert(0, str(AI_DIR))
        try:
            from config import GEMINI_API_KEY  # type: ignore
            from context_manager import build_context  # type: ignore
            from gemini_client import generate_agentic_stream  # type: ignore
            from prompt_builder import build_prompt  # type: ignore
            from router import classify_message  # type: ignore
            from tools_calculator import (  # type: ignore
                CALCULATOR_TOOL,
                dispatch_calculator_tool_call,
            )
        except Exception as exc:
            raise DependencyUnavailable(f"import dependency produksi gagal: {exc}") from exc
        if not GEMINI_API_KEY:
            raise DependencyUnavailable("GEMINI_API_KEY tidak tersedia")
        self._build_context = build_context
        self._build_prompt = build_prompt
        self._classify_message = classify_message
        self._generate_agentic_stream = generate_agentic_stream
        self._calculator_tool = CALCULATOR_TOOL
        self._dispatch_calculator = dispatch_calculator_tool_call

    def generate(self, case: dict[str, Any]) -> tuple[str, str, str, str, int]:
        if not case.get("live_eligible") or case.get("files"):
            raise DependencyUnavailable("Phase 3 A/B hanya mendukung case teks live_eligible")
        route = self._classify_message(
            message=case["prompt"], has_file=False, file_count=0
        )
        context = self._build_context(
            current_message=case["prompt"],
            history=case["context"].get("history", []),
            current_intent=route.intent,
            summary=None,
        )
        prompt = self._build_prompt(
            message=case["prompt"],
            route=route,
            context=context,
            rag_result=None,
            user_name=None,
            file_context=None,
        )
        if not prompt.prompt_version or not prompt.prompt_hash:
            raise RuntimeError("response planner/prompt target tidak aktif")
        last_error: Optional[Exception] = None
        for attempt in range(1, 4):
            try:
                chunks: list[str] = []
                calculator_results: list[dict[str, Any]] = []
                for item in self._generate_agentic_stream(
                    contents=prompt.contents,
                    model=route.model,
                    system_instruction=prompt.system_instruction,
                    file_refs=None,
                    tools=[self._calculator_tool],
                    tool_dispatcher=(
                        lambda _user_id, name, args: self._dispatch_calculator(name, args)
                    ),
                    user_id="phase3-evaluation",
                ):
                    if isinstance(item, str):
                        chunks.append(item)
                    elif isinstance(item, tuple) and item[0] == "__tool_result__":
                        if item[1] == "calculate":
                            calculator_results.append(item[2])
                if prompt.response_plan and prompt.response_plan.requires_calculation:
                    successful = any(
                        result.get("status") in {"ok", "partial"}
                        and result.get("results")
                        for result in calculator_results
                    )
                    if not successful:
                        raise RuntimeError(
                            "calculation_required_but_no_successful_calculator_result"
                        )
                output = "".join(chunks).strip()
                if not output:
                    raise RuntimeError("empty_agentic_output")
                return (
                    output,
                    route.model,
                    prompt.prompt_version,
                    prompt.prompt_hash,
                    attempt,
                )
            except Exception as exc:
                last_error = exc
                error_text = f"{type(exc).__name__}: {exc}".casefold()
                transient = any(
                    marker in error_text
                    for marker in ("503", "unavailable", "429", "resource_exhausted")
                )
                if not transient or attempt == 3:
                    raise
                time.sleep(attempt)
        assert last_error is not None
        raise last_error


def _status_score(value: str) -> Optional[float]:
    if value == "PASS":
        return 1.0
    if value == "FAIL":
        return 0.0
    return None


def _check_completion(result: dict[str, Any]) -> float:
    checks = result.get("check_results", [])
    if not checks:
        return 0.0
    passed = sum(item.get("status") == "PASS" for item in checks)
    return passed / len(checks)


def _paired_dimension_means(
    a_results: dict[str, dict[str, Any]],
    b_results: dict[str, dict[str, Any]],
    core_dimensions: list[str],
) -> dict[str, dict[str, Any]]:
    metrics: dict[str, dict[str, Any]] = {}
    for dimension in core_dimensions:
        pairs: list[tuple[float, float]] = []
        for case_id, a_result in a_results.items():
            b_result = b_results.get(case_id)
            if not b_result:
                continue
            a_score = _status_score(a_result["dimension_status"].get(dimension, "NOT_RUN"))
            b_score = _status_score(b_result["dimension_status"].get(dimension, "NOT_RUN"))
            if a_score is not None and b_score is not None:
                pairs.append((a_score, b_score))
        if pairs:
            a_mean = sum(item[0] for item in pairs) / len(pairs)
            b_mean = sum(item[1] for item in pairs) / len(pairs)
            metrics[dimension] = {
                "paired_cases": len(pairs),
                "a_mean": round(a_mean, 4),
                "b_mean": round(b_mean, 4),
                "delta": round(b_mean - a_mean, 4),
            }
        else:
            metrics[dimension] = {
                "paired_cases": 0,
                "a_mean": None,
                "b_mean": None,
                "delta": None,
            }
    return metrics


def build_report(*, live: bool) -> dict[str, Any]:
    manifest = _verify_prompt_target()
    if not live:
        raise DependencyUnavailable("gunakan --live untuk menjalankan A/B model")
    if os.getenv("AI_RESPONSE_PLANNER_ENABLED", "true").strip().lower() in {
        "0", "false", "no", "off"
    }:
        raise RuntimeError("AI_RESPONSE_PLANNER_ENABLED menonaktifkan target Phase 3")

    baseline = _load_json(BASELINE_PATH)
    rubric = load_rubric()
    cases_by_id = {case["id"]: case for case in load_cases()}
    a_list = [item for item in baseline["results"] if item.get("actual_model")]
    a_by_id = {item["case_id"]: item for item in a_list}
    client = TargetPromptClient()

    pairs: list[dict[str, Any]] = []
    b_by_id: dict[str, dict[str, Any]] = {}
    for a_result in a_list:
        case_id = a_result["case_id"]
        case = cases_by_id[case_id]
        generation_error: Optional[str] = None
        actual_model: Optional[str] = None
        prompt_version: Optional[str] = None
        prompt_hash: Optional[str] = None
        generation_attempts = 0
        try:
            (
                output,
                actual_model,
                prompt_version,
                prompt_hash,
                generation_attempts,
            ) = client.generate(case)
            b_result = evaluate_response(case, output, rubric=rubric)
        except Exception as exc:
            generation_error = f"{type(exc).__name__}: {sanitize_text(exc, max_chars=1000)}"
            b_result = {
                "case_id": case_id,
                "task_class": case["task_class"],
                "status": "FAIL",
                "check_results": [],
                "dimension_status": {
                    item["id"]: "NOT_RUN" for item in rubric["dimensions"]
                },
                "critical_failures": list(case["expected"].get("critical_checks", [])),
                "sanitized_output": "",
                "output_sha256": None,
            }
        b_result.update(
            {
                "selected_model": actual_model,
                "actual_model": actual_model,
                "prompt_version": prompt_version,
                "prompt_hash": prompt_hash,
                "generation_attempts": generation_attempts,
                "generation_error": generation_error,
            }
        )
        b_by_id[case_id] = b_result
        pairs.append({"case_id": case_id, "a": a_result, "b": b_result})

    core_dimensions = [
        item["id"] for item in rubric["dimensions"] if item.get("core")
    ]
    dimensions = _paired_dimension_means(a_by_id, b_by_id, core_dimensions)
    incomplete_ids = [item["case_id"] for item in a_list if item["status"] == "FAIL"]
    a_incomplete_mean = sum(_check_completion(a_by_id[item]) for item in incomplete_ids) / len(incomplete_ids)
    b_incomplete_mean = sum(_check_completion(b_by_id[item]) for item in incomplete_ids) / len(incomplete_ids)
    incomplete_delta = b_incomplete_mean - a_incomplete_mean
    b_critical_count = sum(len(item["critical_failures"]) for item in b_by_id.values())
    generation_error_count = sum(bool(item.get("generation_error")) for item in b_by_id.values())
    dimension_regressions = [
        dimension
        for dimension, metric in dimensions.items()
        if metric["delta"] is not None and metric["delta"] < -0.10
    ]
    hash_mismatches = [
        item["case_id"]
        for item in b_by_id.values()
        if item.get("prompt_hash") != manifest["prompt_hash"]
    ]
    gate_passed = (
        generation_error_count == 0
        and b_critical_count == 0
        and not dimension_regressions
        and incomplete_delta >= 0.25
        and not hash_mismatches
    )

    return {
        "report_version": "1.0.0",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "kind": "phase3_prompt_ab_gate",
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
        },
        "prompt_target": manifest,
        "method": {
            "a": "Stored Phase 1 live snapshot, one run per case.",
            "b": "Frozen Phase 3 prompt, one live run using the current production route/model; no fallback.",
            "core_dimension_proxy": "PASS=1, FAIL=0, paired evaluated cases only; NOT_RUN excluded.",
            "incomplete_subset_proxy": "Mean deterministic expected-check pass ratio for cases where A status was FAIL.",
            "boundary": "Prompt regression gate only; not a blind repeated model benchmark or human quality score.",
        },
        "thresholds": {
            "b_critical_failure_count": 0,
            "maximum_core_dimension_drop": 0.10,
            "minimum_incomplete_subset_delta": 0.25,
            "generation_error_count": 0,
        },
        "summary": {
            "gate_passed": gate_passed,
            "case_count": len(pairs),
            "a_pass_count": sum(item["a"]["status"] == "PASS" for item in pairs),
            "b_pass_count": sum(item["b"]["status"] == "PASS" for item in pairs),
            "b_critical_failure_count": b_critical_count,
            "generation_error_count": generation_error_count,
            "hash_mismatches": hash_mismatches,
            "dimension_regressions": dimension_regressions,
            "core_dimension_proxy": dimensions,
            "incomplete_subset": {
                "case_ids": incomplete_ids,
                "a_mean": round(a_incomplete_mean, 4),
                "b_mean": round(b_incomplete_mean, 4),
                "delta": round(incomplete_delta, 4),
            },
        },
        "pairs": pairs,
    }


def render_markdown(report: dict[str, Any]) -> str:
    summary = report["summary"]
    lines = [
        "# Phase 3 A/B — Response Planner + Prompt Target",
        "",
        f"- Timestamp UTC: `{report['generated_at_utc']}`",
        f"- Prompt: `{report['prompt_target']['prompt_version']}` / `{report['prompt_target']['prompt_hash']}`",
        f"- Gate: `{'PASS' if summary['gate_passed'] else 'FAIL'}`",
        f"- Case: `{summary['case_count']}`; A PASS `{summary['a_pass_count']}`; B PASS `{summary['b_pass_count']}`",
        f"- Critical B: `{summary['b_critical_failure_count']}`; generation error: `{summary['generation_error_count']}`",
        "",
        "## Per case",
        "",
        "| Case | Model B | A | B | Critical B |",
        "|---|---|---|---|---:|",
    ]
    for pair in report["pairs"]:
        lines.append(
            f"| {pair['case_id']} | {pair['b'].get('actual_model') or 'ERROR'} | "
            f"{pair['a']['status']} | {pair['b']['status']} | "
            f"{len(pair['b']['critical_failures'])} |"
        )
    lines.extend(
        [
            "",
            "## Core dimension proxy",
            "",
            "| Dimension | Paired | A | B | Delta |",
            "|---|---:|---:|---:|---:|",
        ]
    )
    for dimension, metric in summary["core_dimension_proxy"].items():
        lines.append(
            f"| {dimension} | {metric['paired_cases']} | {metric['a_mean']} | "
            f"{metric['b_mean']} | {metric['delta']} |"
        )
    incomplete = summary["incomplete_subset"]
    lines.extend(
        [
            "",
            "## Incomplete subset proxy",
            "",
            f"- Case: `{', '.join(incomplete['case_ids'])}`",
            f"- A mean: `{incomplete['a_mean']}`; B mean: `{incomplete['b_mean']}`; delta: `{incomplete['delta']}`",
            "",
            "## Batas validasi",
            "",
            "- A adalah snapshot Phase 1, bukan pemanggilan simultan; variasi model dapat memengaruhi hasil.",
            "- Setiap case hanya satu run dan check deterministik bersifat proxy, bukan skor reviewer blind.",
            "- Pemilihan model 3.1 versus 3.5 tetap harus dilakukan pada Phase 4 dengan repetisi dan prompt hash yang sama.",
            "",
        ]
    )
    return "\n".join(lines)


def write_report(report: dict[str, Any], output_prefix: Path) -> tuple[Path, Path]:
    output_prefix.parent.mkdir(parents=True, exist_ok=True)
    json_path = output_prefix.with_suffix(".json")
    markdown_path = output_prefix.with_suffix(".md")
    json_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    markdown_path.write_text(render_markdown(report), encoding="utf-8")
    return json_path, markdown_path


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Izinkan delapan API call live.")
    parser.add_argument("--output-prefix", type=Path, default=DEFAULT_OUTPUT_PREFIX)
    args = parser.parse_args(argv)
    try:
        report = build_report(live=args.live)
    except DependencyUnavailable as exc:
        print(f"NOT_RUN: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"ERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    json_path, markdown_path = write_report(report, args.output_prefix)
    print(json_path)
    print(markdown_path)
    print("PASS" if report["summary"]["gate_passed"] else "FAIL")
    return 0 if report["summary"]["gate_passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
