"""Phase 280A offline baseline capture and deterministic depth comparison.

Capture MUST run before application edits; the command refuses to overwrite evidence.
No dotenv, network, provider client or live-generation imports are used.
"""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import contextmanager
from dataclasses import asdict
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sys
from unittest.mock import patch

AI_ROOT = Path(__file__).resolve().parents[1]
if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))
FIXTURES = AI_ROOT / "evaluation" / "fixtures"
CORPUS_PATH = FIXTURES / "depth_corpus.json"
SNAPSHOT_PATH = FIXTURES / "depth_legacy_snapshot.json"
FIXED_TIME = "2026-10-08T03:00:00+00:00"
PRE_280A_SHA256 = {
    "response_planner.py": "1b9f43546db3c9f04feb48f8cf4cdaf9843560a331ecd4c13f4ccd1960691579",
    "prompt_builder.py": "a3ae334ec700f566bcd0536a82d7d4a2ef39d0281ad2d1200df648c2b908b9ad",
    "schemas.py": "51d91fec3e99f00c1cf36135df9a5a2dddea276e0ca3979d8ccdbccadcea0e22",
    "response_habit.py": "6cb7ef109b23a38e9f4d5cff2f34b4de67aa5c4b939f529245ff4a73c9c5d72f",
}
CONFIG = {
    "AI_DEPTH_POLICY": "legacy", "AI_CANARY_MODE": "all",
    "AI_CANARY_USER_IDS": "", "AI_CANARY_PERCENT": "100",
    "AI_RESPONSE_PROTOCOL_MAX": "2", "AI_RESPONSE_PLANNER_ENABLED": "true",
    "AI_PLANNER_CALC_DETECT_V2": "true", "AI_PLANNER_INTENT_FIXES": "true",
    "AI_PLANNER_WRITING_INTENT": "true", "AI_PLANNER_DERIVATION_STEPS": "true",
    "AI_PLANNER_LENGTH_CALIBRATION": "true", "AI_PLANNER_HEADING_GRANULARITY": "true",
    "AI_PLANNER_DIAGNOSIS_CHECKS": "true", "AI_PLANNER_TEMPO_CHECKS": "true",
    "AI_PLANNER_CLOSING_V2": "true", "AI_PLANNER_REPRESENTATION_CHECKS": "true",
    "AI_PLANNER_SIMPLE_FACT_V2": "true", "AI_BRIEF_HABIT": "on",
    "AI_CURRENTNESS_V2": "1", "AI_EXPLICIT_LIMITS": "1",
    "AI_SOURCE_ACCESS_CHECKS": "true", "AI_FILE_EXTRACTION": "on",
    "AI_RAG_FAILURE_DISCLOSURE": "true", "AI_SECRET_REDACTION_ENABLED": "true",
}


class FixedDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        value = datetime.fromisoformat(FIXED_TIME)
        return value.astimezone(tz) if tz else value.replace(tzinfo=None)


def normalized(value):
    return json.loads(json.dumps(value, ensure_ascii=False))


def load_corpus():
    return json.loads(CORPUS_PATH.read_text(encoding="utf-8"))["cases"]


@contextmanager
def controlled_runtime(policy="legacy"):
    # Import FIRST: the runner disables dotenv and replaces credentials before any app imports.
    import run_offline_tests
    with run_offline_tests.NetworkGuard().active():
        with patch.dict(os.environ, {**CONFIG, "AI_DEPTH_POLICY": policy}):
            import prompt_builder
            import rollout
            token = rollout._legacy_request.set(False)
            try:
                with patch.object(prompt_builder, "datetime", FixedDatetime):
                    yield
            finally:
                rollout._legacy_request.reset(token)


def capture_case(case, *, planner_kwargs=False):
    from schemas import ContextResult, RAGResult, RouteResult
    from response_planner import build_response_plan, render_response_plan
    from prompt_builder import build_prompt
    route = RouteResult(**case["route"])
    kwargs = case.get("planner_kwargs", {}) if planner_kwargs else {}
    plan = build_response_plan(case["message"], route, **kwargs)
    result = build_prompt(case["message"], route, ContextResult(recent_history=[]),
                          RAGResult(source=None, data=[], found=False))
    return normalized({"id": case["id"], "input": {"message": case["message"],
                       "route": asdict(route), "context": {"recent_history": [],
                       "current_intent": None, "summary": None},
                       "rag_result": {"source": None, "data": [], "found": False, "error": None},
                       "file_context": None, "stored_files_text": "", "account_preferences_text": "",
                       "web_search_available": True, "user_name": None},
                       "plan": asdict(plan), "rendered_plan": render_response_plan(plan),
                       "system_instruction": result.system_instruction, "contents": result.contents,
                       "prompt_version": result.prompt_version, "prompt_hash": result.prompt_hash})


def capture_legacy():
    if SNAPSHOT_PATH.exists():
        raise SystemExit("Refusing to overwrite immutable depth legacy snapshot")
    for name, expected in PRE_280A_SHA256.items():
        if hashlib.sha256((AI_ROOT / name).read_bytes()).hexdigest() != expected:
            raise SystemExit(f"Refusing capture: pre-280A source digest changed: {name}")
    with controlled_runtime():
        import prompt_builder
        import response_planner
        records = [capture_case(case) for case in load_corpus()]
        payload = {"schema_version": 1, "captured_before_application_edits": True,
                   "configuration": {"environment": CONFIG, "fixed_datetime": FIXED_TIME,
                   "rollout_context": {"is_legacy_request": False, "cohort": "canary"},
                   "habit_profile": "RouteResult.prefers_brief explicitly recorded per case; no store/cache lookup",
                   "offline_environment": "run_offline_tests dummy credentials, dotenv disabled, NetworkGuard active",
                   "planner_version": response_planner.RESPONSE_PLAN_VERSION,
                   "prompt_version": prompt_builder.PROMPT_TARGET_VERSION,
                   "prompt_hash": prompt_builder.compute_prompt_target_hash()},
                   "source_sha256": {name: hashlib.sha256((AI_ROOT / name).read_bytes()).hexdigest()
                   for name in ("response_planner.py", "prompt_builder.py", "schemas.py", "response_habit.py")},
                   "cases": records}
    with SNAPSHOT_PATH.open("x", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"Captured {len(records)} immutable legacy cases: {SNAPSHOT_PATH}")


def probe(verify_only=False):
    if not SNAPSHOT_PATH.exists():
        raise SystemExit("BLOCKED: pre-edit legacy snapshot missing; capture before application edits")
    baseline = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    cases = load_corpus()
    with controlled_runtime("legacy"):
        legacy = [capture_case(case) for case in cases]
    for old, current in zip(baseline["cases"], legacy):
        # New additive plan fields may exist; every original field must be identical.
        for key, value in old.items():
            actual = current[key]
            if key == "plan":
                actual = {field: actual[field] for field in value}
            if actual != value:
                raise AssertionError(f"Legacy mismatch {old['id']}: {key}")
    if verify_only:
        print(f"Legacy snapshot equality PASS: {len(cases)} cases")
        return
    with controlled_runtime("rich"):
        from response_planner import RESPONSE_PLAN_VERSION
        if not RESPONSE_PLAN_VERSION.startswith("4."):
            raise SystemExit("BLOCKED: rich policy is not implemented (planner must be 4.x)")
        rich = [capture_case(case, planner_kwargs=True) for case in cases]
    if not all(row["plan"].get("depth_policy") == "rich" for row in rich):
        raise SystemExit("BLOCKED: planner did not produce rich depth policy")
    fields = ("length_profile", "reading_level", "visual_aid", "artifact_hint", "clarify_policy")
    lines = ["# Depth probe — 2026-10-08", "", f"{len(cases)} cases; legacy snapshot equality PASS.",
             "Offline deterministic evidence only; no live answer quality or provider calls measured.", "",
             "| Field | Legacy | Rich |", "|---|---|---|"]
    for field in fields:
        distributions = [dict(Counter(str(row["plan"].get(field, "unavailable")) for row in group))
                         for group in (legacy, rich)]
        lines.append(f"| {field} | {distributions[0]} | {distributions[1]} |")
    old_size = sum(len(row["system_instruction"]) for row in legacy)
    new_size = sum(len(row["system_instruction"]) for row in rich)
    lines += ["", f"Prompt characters: legacy={old_size}; rich={new_size}; delta={new_size-old_size}.",
              "Character count is not token count."]
    for row in rich[:5]:
        lines += ["", f"## {row['id']} rich instruction", "```text", row["rendered_plan"], "```"]
    output = AI_ROOT / "evaluation" / "results" / "depth-probe-2026-10-08.md"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--capture-legacy", action="store_true", help="Only before application edits")
    mode.add_argument("--verify-legacy", action="store_true")
    args = parser.parse_args()
    capture_legacy() if args.capture_legacy else probe(verify_only=args.verify_legacy)
