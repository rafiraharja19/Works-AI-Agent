"""Phase 280A: depth observations cannot cause another provider call."""

import json
import unittest
from dataclasses import replace
from unittest import mock

from pydantic import ValidationError

import quality_gate as gate
from artifacts import parse_artifacts
from response_telemetry import ResponseTelemetry
from schemas import QuizQuestion, ResponsePlan


def plan(**changes):
    base = ResponsePlan(
        version="4.0.0", response_intent="explanation", subquestions=(),
        audience_level="normal", detail_profile="detailed", currentness="stable_or_unspecified",
        risk_level="low", requires_web_search=False, requires_file=False,
        requires_calculation=False, output_mode="prose", ambiguity_strategy="answer",
        optional_sections=(), use_headings=False, include_conclusion=False,
        completion_checks=(), depth_policy="rich", length_profile="detailed",
        requirement_contract=("core", "example"), visual_aid="required",
    )
    return replace(base, **changes)


class DepthGateTests(unittest.TestCase):
    def test_provider_call_counts_and_output_equal_legacy_for_all_paths(self):
        answer = "Internet menghubungkan jaringan komputer."
        for level in (gate.GATE_DIRECT, gate.GATE_VERIFY, gate.GATE_BUFFERED):
            records = []
            for policy in ("legacy", "rich"):
                with self.subTest(level=level, policy=policy):
                    start = mock.Mock(side_effect=lambda: iter([answer]))
                    repair = mock.Mock(side_effect=lambda instruction: iter([answer]))
                    events = list(gate.gated_agentic_stream(
                        start, repair, gate.GateDecision(level), task_class="simple_stable",
                        risk="low", calculation=False, plan=plan(depth_policy=policy),
                    ))
                    text = "".join(item for item in events if isinstance(item, str))
                    reports = [item[1] for item in events if isinstance(item, tuple) and item[0] == "__gate__"]
                    records.append((start.call_count, repair.call_count, text))
                    self.assertNotIn(("__repair_start__",), events)
                    if policy == "rich":
                        report = reports[-1]
                        self.assertTrue(report["depth_shortfall"]["shortfall"])
                        self.assertEqual(report["first_failed"], [])
                        self.assertEqual(report["final_failed"], [])
                        self.assertFalse(report["repaired"])
                        self.assertEqual(report["outcome"], gate.OUTCOME_SKIPPED if level == gate.GATE_DIRECT else gate.OUTCOME_PASSED)
                    elif reports:
                        self.assertNotIn("depth_shortfall", reports[-1])
            self.assertEqual(records[0], records[1])
            self.assertEqual(records[1], (1, 0, answer))

    def test_direct_preserves_tool_events_and_legacy_sequence(self):
        source = ["Jawaban.", ("__tool_call__", "calculate"), ("__tool_result__", "calculate", {})]
        for policy in ("legacy", "rich"):
            events = list(gate.gated_agentic_stream(
                lambda: iter(source), None, gate.GateDecision(gate.GATE_DIRECT),
                task_class="simple_stable", risk="low", calculation=False, plan=plan(depth_policy=policy),
            ))
            self.assertEqual(events[:len(source)], source)
            self.assertEqual(len(events), len(source) + (policy == "rich"))

    def test_paused_turn_is_not_a_depth_shortfall(self):
        paused = ("__paused__", "ask_user_question", {}, {})
        for level in (gate.GATE_DIRECT, gate.GATE_VERIFY):
            events = list(gate.gated_agentic_stream(
                lambda: iter(["Pilih tujuan.", paused]), None, gate.GateDecision(level),
                task_class="simple_stable", risk="low", calculation=False, plan=plan(),
            ))
            self.assertIn(paused, events)
            self.assertFalse(any(isinstance(item, tuple) and item[0] == "__gate__" for item in events))

    def test_presence_heuristics_do_not_require_headings_or_word_count(self):
        answer = "Misalnya, browser meminta halaman.\n```text\nBrowser -> Server -> Browser\n```"
        self.assertFalse(gate.depth_audit(answer, plan())["shortfall"])
        for visual in ('```mermaid\nflowchart LR\n A-->B\n```', '<artifact type="diagram">flowchart LR\nA-->B</artifact>'):
            self.assertNotIn("visual_aid", gate.depth_audit("Contoh: " + visual, plan())["missing"])
        self.assertIn("visual_aid", gate.depth_audit("Contoh:\n```text\nini hanya prosa\n```", plan())["missing"])

    def test_contract_checks_essential_items_only(self):
        tutorial = plan(visual_aid="none", requirement_contract=("steps", "verification", "misconception", "unknown"))
        self.assertEqual(gate.depth_audit("1. Buka editor.\n2. Simpan file.", tutorial)["missing"], ["verification"])
        self.assertFalse(gate.depth_audit("1. Buka editor.\n2. Simpan file.\nPeriksa hasilnya.", tutorial)["shortfall"])
        limited = plan(visual_aid="none", requirement_contract=("core",), explicit_limits={"max_words": 10})
        self.assertFalse(gate.depth_audit("Internet menghubungkan jaringan.", limited)["shortfall"])
        self.assertFalse(gate.depth_audit("Tujuan Anda?", plan(clarify_policy="ask_first"))["checked"])
        self.assertIsNone(gate.depth_audit("", plan(depth_policy="legacy")))

    def test_telemetry_only_copies_allowlisted_identifiers(self):
        telemetry = ResponseTelemetry(enabled=True)
        telemetry.record_quality_gate({"depth_shortfall": {
            "checked": True, "missing": ["visual_aid", "PRIVATE ANSWER", "visual_aid", {"secret": "x"}],
        }})
        payload = telemetry.to_payload()
        self.assertNotIn("PRIVATE ANSWER", json.dumps(payload))
        self.assertEqual(payload["quality_gate"]["depth_shortfall"], {
            "checked": True, "shortfall": True, "missing": ["visual_aid"], "missing_count": 1,
        })


class QuizRationaleTests(unittest.TestCase):
    def question(self):
        return {
            "id": "q1", "prompt": "Pilih jawaban benar", "correct_option_id": "a",
            "explanation": "Penjelasan jawaban tetap wajib.",
            "options": [{"id": "a", "text": "Benar"}, {"id": "b", "text": "Salah"}],
        }

    def test_old_partial_and_full_rationale_are_accepted_and_preserved(self):
        for count in (0, 1, 2):
            with self.subTest(count=count):
                question = self.question()
                for option in question["options"][:count]:
                    option["rationale"] = "Alasan untuk opsi " + option["id"]
                parsed = QuizQuestion.model_validate(question)
                self.assertEqual(sum(option.rationale is not None for option in parsed.options), count)
                raw = '<artifact type="quiz">' + json.dumps({"type": "quiz", "title": "Latihan", "questions": [question]}) + "</artifact>"
                _, artifacts = parse_artifacts(raw)
                self.assertEqual(len(artifacts), 1)
                self.assertEqual(sum(option.rationale is not None for option in artifacts[0].questions[0].options), count)

    def test_explanation_is_still_required(self):
        question = self.question()
        question.pop("explanation")
        with self.assertRaises(ValidationError):
            QuizQuestion.model_validate(question)


if __name__ == "__main__":
    unittest.main()
