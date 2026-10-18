"""Probe gaya deterministik: router/planner asli, tanpa model atau jaringan."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

AI_DIR = Path(__file__).resolve().parent.parent
CASES_PATH = Path(__file__).with_name("style_cases.jsonl")
CHECK_KEYS = (
    "route_not_works", "route_works", "single_fact", "use_headings",
    "layered", "requires_calculation",
)
EXPECT_KEYS = frozenset((*CHECK_KEYS, "derivation", "max_words", "max_sentences", "versions", "max_items"))
LAYERED_SECTIONS = frozenset(("definition", "analogy", "worked_example", "common_mistakes"))


def load_cases(path: Path = CASES_PATH) -> list[dict[str, Any]]:
    """Baca satu objek JSON per baris; baris kosong bukan kasus."""
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def evaluate_expect(expect: dict[str, Any], observed: dict[str, Any]) -> dict[str, bool]:
    """Periksa sinyal yang tersedia pada plan, hanya untuk giliran pertama.

    Batas teks dan derivasi membutuhkan jawaban live sehingga tidak dinilai di sini.
    """
    unknown = set(expect) - EXPECT_KEYS
    if unknown:
        raise ValueError(f"Kunci expect tidak dikenal: {sorted(unknown)}")
    actual = {
        "route_not_works": observed["response_intent"] != "works_data",
        "route_works": observed["response_intent"] == "works_data",
        "single_fact": bool(observed["single_fact"]),
        "use_headings": bool(observed["use_headings"]),
        "layered": len(LAYERED_SECTIONS.intersection(observed["optional_sections"])) >= 2,
        "requires_calculation": bool(observed["requires_calculation"]),
    }
    return {key: actual[key] == expect[key] for key in CHECK_KEYS if key in expect}


def inspect_message(message: str) -> dict[str, Any]:
    """Jalankan classifier dan planner, tanpa mengimpor aplikasi main."""
    if str(AI_DIR) not in sys.path:
        sys.path.insert(0, str(AI_DIR))
    import response_planner
    import router

    route = router.classify_message(message)
    plan = response_planner.build_response_plan(message, route)
    return {
        "route_intent": route.intent,
        "response_intent": plan.response_intent,
        "detail_profile": plan.detail_profile,
        "use_headings": plan.use_headings,
        "single_fact": response_planner._is_single_fact_lookup(message),
        "requires_calculation": plan.requires_calculation,
        "optional_sections": list(plan.optional_sections),
        "n_sections": len(plan.optional_sections),
        "planner_version": getattr(plan, "version", None),
    }


def _tally(checks: dict[str, bool], case_id: str, target: dict[str, Any]) -> None:
    for name, passed in checks.items():
        entry = target.setdefault(name, {"pass": 0, "fail": 0, "fail_ids": []})
        entry["pass" if passed else "fail"] += 1
        if not passed:
            entry["fail_ids"].append(case_id)


def probe_cases(cases: list[dict[str, Any]], label: str = "baseline") -> dict[str, Any]:
    """Rekam semua giliran secara independen; expect hanya menilai turns[0]."""
    records: list[dict[str, Any]] = []
    summary: dict[str, Any] = {}
    by_pol: dict[str, Any] = {}
    total_turns = headings = 0
    planner_version: str | None = None
    for case in cases:
        turns = []
        for number, message in enumerate(case["turns"], 1):
            observed = inspect_message(message)
            planner_version = observed.pop("planner_version", None) or planner_version
            turns.append({"turn": number, "message": message, **observed})
        checks = evaluate_expect(case["expect"], turns[0])
        records.append({
            "id": case["id"], "pol": case["pol"], "rules": case["rules"],
            "split": case["split"], "family": case["family"], "expect": case["expect"],
            "turns": turns, "checks": checks,
        })
        _tally(checks, case["id"], summary)
        pol = by_pol.setdefault(case["pol"], {"cases": 0, "turns": 0, "checks": {}, "use_headings_rate": 0.0})
        pol["cases"] += 1
        pol["turns"] += len(turns)
        pol["use_headings_rate"] += sum(bool(turn["use_headings"]) for turn in turns)
        _tally(checks, case["id"], pol["checks"])
        total_turns += len(turns)
        headings += sum(bool(turn["use_headings"]) for turn in turns)
    for pol in by_pol.values():
        pol["use_headings_rate"] /= pol["turns"]
    summary["use_headings_rate"] = headings / total_turns if total_turns else 0.0
    summary["by_pol"] = by_pol
    return {
        "label": label, "date": datetime.now(timezone.utc).isoformat(),
        "planner_version": planner_version, "cases": records, "summary": summary,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--label", default="baseline")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    result = probe_cases(load_cases(), args.label)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
