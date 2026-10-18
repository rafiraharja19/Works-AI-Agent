"""Tes laporan observability + gate canary (Phase 12). Jalankan: python -m unittest test_telemetry_report (dari Backend/ai/evaluation)."""

import json
import unittest

from telemetry_report import MARKER, evaluate_gate, group_by_cohort, parse_lines, summarize


def row(cohort="canary", status="final", cause="natural_stop", gate_outcome="passed", final_failed=(), web=None, segments=None, protocol=2, model="gemini-3.1-flash-lite", fallback=False):
    payload = {
        "rollout": {"cohort": cohort, "protocol_version": protocol},
        "status": status, "termination_cause": cause, "finish_reason": "STOP", "actual_model": model,
        "fallback_used": fallback, "task_kind": "TEXT",
        "quality_gate": {"outcome": gate_outcome, "final_failed": list(final_failed), **({"web": web} if web else {})},
    }
    if segments is not None:
        payload["segments"] = segments
    return payload


def log(rows):
    return [f"2026-09-25T10:00:00Z INFO {MARKER}{json.dumps(r)}" for r in rows] + ["noise line", f"{MARKER}{{bad json"]


class ParsingTests(unittest.TestCase):
    def test_parses_only_valid_telemetry_lines(self):
        self.assertEqual(len(parse_lines(log([row(), row()]))), 2)

    def test_paused_and_image_requests_are_not_counted(self):
        rows = [row(), {**row(), "status": "paused"}, {**row(), "task_kind": "IMAGE_GEN"}]
        self.assertEqual(summarize(rows)["responses"], 1)


class MetricsTests(unittest.TestCase):
    def test_rates(self):
        rows = [
            row(), row(gate_outcome="blocked"), row(status="error", cause="exception"),
            row(status="interrupted", cause="network_disconnect"), row(fallback=True),
            row(final_failed=["citation_invalid"], web={"calls": 1, "results": 2}),
            row(web={"calls": 1, "results": 0}, segments={"fallback": 1}),
            row(segments={"fallback": 0}), row(cause="output_limit"), row(),
        ]
        s = summarize(rows)
        self.assertEqual(s["responses"], 10)
        self.assertEqual(s["critical_proxy_pct"], 20.0)
        self.assertEqual(s["fallback_rate_pct"], 10.0)
        self.assertEqual(s["search_requests"], 2)
        self.assertEqual(s["search_success_pct"], 50.0)
        self.assertEqual(s["citation_failure_pct"], 10.0)
        self.assertEqual(s["artifact_fallback_pct"], 10.0)  # 1 dari 10 respons v2
        self.assertEqual(s["interruption_pct"], 10.0)
        self.assertEqual(s["truncation_rate_pct"], 10.0)

    def test_no_message_content_is_needed_or_reported(self):
        text = json.dumps(group_by_cohort([row()]))
        self.assertNotIn("content", text)

    def test_cohort_split(self):
        cohorts = group_by_cohort([row("canary"), row("legacy"), row("legacy")])
        self.assertEqual((cohorts["canary"]["responses"], cohorts["legacy"]["responses"]), (1, 2))


class GateTests(unittest.TestCase):
    def cohorts(self, canary_rows, legacy_rows):
        return group_by_cohort(canary_rows + legacy_rows)

    def test_no_canary_data(self):
        self.assertEqual(evaluate_gate(group_by_cohort([row("legacy")]))["decision"], "NO_CANARY_DATA")

    def test_insufficient_volume_stays_in_canary(self):
        gate = evaluate_gate(self.cohorts([row("canary")] * 10, [row("legacy")] * 10), days=2)
        self.assertEqual(gate["criteria"]["volume_and_duration"], "IN_PROGRESS")
        self.assertEqual(gate["decision"], "HOLD_IN_CANARY")

    def test_critical_proxy_above_zero_fails(self):
        gate = evaluate_gate(self.cohorts([row("canary", gate_outcome="blocked")] + [row("canary")] * 150, [row("legacy")] * 150), days=8)
        self.assertEqual(gate["criteria"]["critical_failure_zero"], "FAIL")
        self.assertEqual(gate["decision"], "FAIL")

    def test_higher_citation_or_artifact_or_stream_failure_fails(self):
        canary = [row("canary", final_failed=["citation_invalid"])] * 5 + [row("canary")] * 145
        legacy = [row("legacy")] * 150
        gate = evaluate_gate(self.cohorts(canary, legacy), days=8)
        self.assertEqual(gate["criteria"]["citation_failure_not_higher"], "FAIL")
        canary = [row("canary", segments={"fallback": 1})] * 3 + [row("canary", segments={"fallback": 0})] * 147
        gate = evaluate_gate(self.cohorts(canary, legacy), days=8)
        self.assertEqual(gate["criteria"]["artifact_fallback_not_higher"], "FAIL")
        canary = [row("canary", status="interrupted")] * 3 + [row("canary")] * 147
        self.assertEqual(evaluate_gate(self.cohorts(canary, legacy), days=8)["criteria"]["interruption_not_higher"], "FAIL")

    def test_core_quality_is_never_claimed_from_telemetry(self):
        gate = evaluate_gate(self.cohorts([row("canary")] * 150, [row("legacy")] * 150), days=8)
        self.assertEqual(gate["criteria"]["core_quality_delta"], "NOT_MEASURED")
        self.assertEqual(gate["decision"], "HOLD_IN_CANARY")  # NOT_MEASURED pada area material menahan rollout

    def test_feedback_rules(self):
        base = self.cohorts([row("canary")] * 150, [row("legacy")] * 150)
        ok = evaluate_gate(base, {"canary": {"up": 190, "down": 10}, "legacy": {"up": 190, "down": 10}}, 8)
        self.assertEqual(ok["criteria"]["negative_feedback_delta"], "PASS")
        bad = evaluate_gate(base, {"canary": {"up": 150, "down": 50}, "legacy": {"up": 190, "down": 10}}, 8)
        self.assertEqual(bad["criteria"]["negative_feedback_delta"], "FAIL")
        few = evaluate_gate(base, {"canary": {"up": 5, "down": 5}, "legacy": {"up": 90, "down": 10}}, 8)
        self.assertEqual(few["criteria"]["negative_feedback_delta"], "OBSERVATION_ONLY")
        self.assertNotEqual(few["decision"], "FAIL")


if __name__ == "__main__":
    unittest.main()
