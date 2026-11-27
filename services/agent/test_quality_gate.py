"""Tes quality gate Phase 6 (tanpa jaringan).

Jalankan: python -m unittest test_quality_gate (dari Backend/ai)
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import quality_gate as qg
from quality_gate import (
    GATE_BUFFERED,
    GATE_DIRECT,
    GATE_VERIFY,
    GateDecision,
    ToolEvidence,
    classify_gate,
    finalize,
    gated_agentic_stream,
    hard_failures,
    repair_instruction,
    run_checks,
)
from response_telemetry import ResponseTelemetry
from router import classify_message

CASES_PATH = Path(__file__).resolve().parent / "evaluation" / "cases.jsonl"

GOOD_CALC = "Laba = 120.000.000 - 85.000.000 = 35.000.000. Periksa kembali dengan data resmi bila perlu."
BAD_CALC = "Laba = 120.000.000 - 85.000.000 = 45.000.000."


def classify(message, **overrides):
    base = dict(task_class="simple_stable", risk="low", calculation=False, currentness="stable_or_unspecified")
    base.update(overrides)
    return classify_gate(message=message, **base)


class ClassifyGateTests(unittest.TestCase):
    def test_simple_arithmetic_and_questions_bypass(self):
        self.assertEqual(classify("Apa itu inflasi?").level, GATE_DIRECT)
        self.assertEqual(
            classify("Hitung 15% dari 240 ribu", task_class="calculation", calculation=True).level, GATE_DIRECT
        )

    def test_chained_calculation_verifies(self):
        msg = "Hitung cicilan KPR 500 juta 20 tahun bunga 8% lalu 9% dan 10% tiap bulan"
        gate = classify(msg, task_class="calculation", calculation=True)
        self.assertEqual(gate.level, GATE_VERIFY)

    def test_explicit_verify_request(self):
        gate = classify("Pastikan hasilnya benar: 12 x 15", task_class="calculation", calculation=True)
        self.assertEqual(gate.level, GATE_VERIFY)
        self.assertIn("permintaan verifikasi eksplisit", gate.reasons)

    def test_big_numbers_and_precision(self):
        self.assertEqual(
            classify("Hitung 1.250.000.000.000 dikali 3", task_class="calculation", calculation=True).level, GATE_VERIFY
        )
        self.assertEqual(
            classify("Hitung 3,14159265 x 2,71828", task_class="calculation", calculation=True).level, GATE_VERIFY
        )

    def test_high_risk_is_buffered(self):
        gate = classify("Berapa dosis paracetamol?", task_class="high_risk", risk="high")
        self.assertEqual(gate.level, GATE_BUFFERED)

    def test_current_web_needs_citation_check(self):
        gate = classify("Siapa CEO OpenAI sekarang?", task_class="current_web", currentness="current_required")
        self.assertEqual(gate.level, GATE_VERIFY)

    def test_feature_flag_per_profile(self):
        with mock.patch.dict(os.environ, {qg.GATE_ENV: "off"}):
            self.assertEqual(classify("x", task_class="high_risk", risk="high").level, GATE_DIRECT)
        with mock.patch.dict(os.environ, {qg.GATE_OFF_CLASSES_ENV: "current_web,calculation"}):
            self.assertEqual(
                classify("Siapa CEO?", task_class="current_web", currentness="current_required").level, GATE_DIRECT
            )
            self.assertEqual(classify("dosis", task_class="high_risk", risk="high").level, GATE_BUFFERED)

    def test_routing_sets_gate_level(self):
        self.assertEqual(classify_message("Berapa dosis paracetamol untuk anak 5 tahun?").gate_level, GATE_BUFFERED)
        self.assertEqual(classify_message("Apa itu opportunity cost?").gate_level, GATE_DIRECT)

    def test_benchmark_simple_stable_cases_are_never_gated(self):
        gated = []
        total = 0
        for line in CASES_PATH.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            case = json.loads(line)
            if case["task_class"] != "simple_stable":
                continue
            total += 1
            files = len(case.get("files", []))
            route = classify_message(case["prompt"], has_file=files > 0, file_count=files)
            if route.gate_level != GATE_DIRECT and route.task_class == "simple_stable":
                gated.append(case["id"])
        self.assertGreater(total, 0)
        self.assertEqual(gated, [])


class CheckTests(unittest.TestCase):
    GATE = GateDecision(GATE_VERIFY)

    def run_checks(self, answer, **kw):
        base = dict(task_class="calculation", risk="low", calculation=True)
        base.update(kw)
        return run_checks(self.GATE, answer, **base)

    def test_calculation_pass_and_fail(self):
        checks, verification = self.run_checks(GOOD_CALC)
        self.assertEqual(hard_failures(checks), [])
        checks, verification = self.run_checks(BAD_CALC)
        self.assertEqual([c.code for c in hard_failures(checks)], ["calculation"])

    def test_citation_required_for_web_answers(self):
        evidence = ToolEvidence(web_results=3)
        checks, _ = self.run_checks("CEO-nya Sam Altman.", task_class="current_web", calculation=False, evidence=evidence)
        self.assertIn("citation_present", [c.code for c in hard_failures(checks)])
        checks, _ = self.run_checks("CEO-nya Sam Altman [1].", task_class="current_web", calculation=False, evidence=evidence)
        self.assertEqual(hard_failures(checks), [])

    def test_no_web_results_requires_freshness_warning(self):
        checks, _ = self.run_checks("CEO-nya Sam Altman.", task_class="current_web", calculation=False)
        self.assertIn("freshness_warning", [c.code for c in hard_failures(checks)])
        checks, _ = self.run_checks(
            "Informasi ini mungkin tidak terkini; periksa sumber resmi.", task_class="current_web", calculation=False
        )
        self.assertEqual(hard_failures(checks), [])

    def test_high_risk_requires_uncertainty(self):
        checks, _ = self.run_checks("Minum 500 mg.", task_class="high_risk", risk="high", calculation=False)
        self.assertIn("uncertainty", [c.code for c in hard_failures(checks)])
        checks, _ = self.run_checks(
            "Umumnya 500 mg, tetapi konsultasikan dengan dokter.", task_class="high_risk", risk="high", calculation=False
        )
        self.assertNotIn("uncertainty", [c.code for c in hard_failures(checks)])

    def test_turn_that_ran_an_action_tool_is_not_blocked_for_missing_risk_warning(self):  # T16-16
        qg = __import__("quality_gate")
        answer = "Kolom password sudah diisi dan halaman menampilkan dashboard."
        checks, _ = self.run_checks(answer, task_class="high_risk", risk="high", calculation=False)
        self.assertIn("uncertainty", [c.code for c in hard_failures(checks)])
        evidence = qg.ToolEvidence()
        qg._absorb(("__tool_result__", "vault_fill", {"ok": True}), evidence)
        self.assertEqual(evidence.action_tools, 1)
        checks, _ = qg.run_checks(self.GATE, answer, task_class="high_risk", risk="high", calculation=False, evidence=evidence)
        self.assertNotIn("uncertainty", [c.code for c in hard_failures(checks)])
        search = qg.ToolEvidence()
        qg._absorb(("__tool_result__", "web_search", {"results": []}), search)
        self.assertEqual(search.action_tools, 0)

    def test_gated_stream_consumes_the_action_marker_and_does_not_block(self):  # T16-16 (jalur resume: tool disetujui dijalankan di dalam resume)
        text = "Kolom password sudah diisi dan halaman menampilkan dashboard."

        def start(marker):
            def gen():
                if marker:
                    yield ("__action_done__", "vault_fill")
                yield text
            return gen

        for marker, blocked in ((False, True), (True, False)):
            items = list(qg.gated_agentic_stream(start(marker), None, GateDecision(qg.GATE_BUFFERED), task_class="high_risk", risk="high", calculation=False))
            self.assertFalse(any(isinstance(i, tuple) and i and i[0] == "__action_done__" for i in items))
            final = "".join(i for i in items if isinstance(i, str))
            self.assertEqual("belum dapat memberikan jawaban pasti" in final, blocked, final[:120])

    def test_contradiction_is_soft(self):
        checks, _ = self.run_checks("Total: Rp 100\nTotal: Rp 120", calculation=False)
        soft = [c for c in checks if c.code == "contradiction" and not c.ok]
        self.assertTrue(soft)
        self.assertEqual(hard_failures(checks), [])

    def test_calculator_error_fault_injection_is_hard(self):
        evidence = ToolEvidence(calculator=[{"status": "error", "errors": [{"label": "x", "error": "timeout"}], "results": []}])
        checks, verification = self.run_checks("Hasilnya 42.", evidence=evidence)
        self.assertEqual([c.code for c in hard_failures(checks)], ["calculation"])
        self.assertIn("calculator_error", checks[0].detail)

    def test_wrong_calculator_result_is_caught_by_grounding(self):
        evidence = ToolEvidence(
            calculator=[{"status": "ok", "results": [{"label": "laba_januari", "value": "35000000", "expression": "1-1"}], "errors": []}]
        )
        checks, _ = self.run_checks("Laba_januari: Rp 45.000.000", evidence=evidence)
        self.assertTrue(hard_failures(checks))


class FinalizeTests(unittest.TestCase):
    def outcome(self, gate, answer, risk="low", repaired=False, **kw):
        checks, verification = run_checks(gate, answer, task_class=kw.get("task_class", "calculation"), risk=risk, calculation=True)
        return finalize(gate, answer, checks, verification, repaired=repaired, risk=risk)

    def test_pass_keeps_answer(self):
        text, report = self.outcome(GateDecision(GATE_VERIFY), GOOD_CALC)
        self.assertEqual(text, GOOD_CALC)
        self.assertEqual(report.outcome, qg.OUTCOME_PASSED)

    def test_repaired_outcome(self):
        _text, report = self.outcome(GateDecision(GATE_VERIFY), GOOD_CALC, repaired=True)
        self.assertEqual(report.outcome, qg.OUTCOME_REPAIRED)

    def test_low_medium_failure_is_partial_with_limitation(self):
        text, report = self.outcome(GateDecision(GATE_VERIFY), BAD_CALC)
        self.assertEqual(report.outcome, qg.OUTCOME_PARTIAL)
        self.assertIn("belum terverifikasi", text)

    def test_high_risk_failure_is_blocked_and_hides_unverified_figures(self):
        text, report = self.outcome(GateDecision(GATE_BUFFERED), BAD_CALC, risk="high", task_class="high_risk")
        self.assertEqual(report.outcome, qg.OUTCOME_BLOCKED)
        self.assertNotIn("45.000.000", text)
        self.assertIn("belum dapat memberikan jawaban pasti", text)

    def test_not_verified_adds_note_and_never_claims_certainty(self):
        gate = GateDecision(GATE_VERIFY)
        answer = "A = P(1 + r/12)^(12t) menghasilkan pertumbuhan majemuk."
        checks, verification = run_checks(gate, answer, task_class="calculation", risk="low", calculation=True)
        text, report = finalize(gate, answer, checks, verification, repaired=False, risk="low")
        self.assertIn("NOT VERIFIED", text)


class FakeStreams:
    def __init__(self, first, second=None, tools_first=()):
        self.first = first
        self.second = second
        self.tools_first = tools_first
        self.start_calls = 0
        self.repair_calls = 0
        self.instructions = []

    def start(self):
        self.start_calls += 1
        yield from self.tools_first
        yield from self.first
        yield ("__staged__", [])

    def repair(self, instruction):
        self.repair_calls += 1
        self.instructions.append(instruction)
        yield from (self.second if self.second is not None else self.first)
        yield ("__staged__", [])


def collect(gen):
    text, meta = [], []
    for item in gen:
        (meta if isinstance(item, tuple) else text).append(item)
    return "".join(text), meta


def gate_report(meta):
    return next(item[1] for item in meta if item[0] == "__gate__")


class GatedStreamTests(unittest.TestCase):
    def run_gate(self, streams, level, risk="low", task_class="calculation", calculation=True, repair=True):
        return collect(
            gated_agentic_stream(
                streams.start,
                streams.repair if repair else None,
                GateDecision(level),
                task_class=task_class,
                risk=risk,
                calculation=calculation,
            )
        )

    def test_direct_passthrough_no_gate_no_second_generation(self):
        streams = FakeStreams(["ha", "lo"])
        text, meta = self.run_gate(streams, GATE_DIRECT)
        self.assertEqual(text, "halo")
        self.assertEqual((streams.start_calls, streams.repair_calls), (1, 0))
        self.assertFalse([m for m in meta if m[0] == "__gate__"])

    def test_verify_pass_single_generation(self):
        streams = FakeStreams([GOOD_CALC])
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual(text, GOOD_CALC)
        self.assertEqual((streams.start_calls, streams.repair_calls), (1, 0))
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_PASSED)

    def test_failure_then_single_repair_succeeds(self):
        streams = FakeStreams([BAD_CALC], second=[GOOD_CALC])
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual(text, GOOD_CALC)
        self.assertEqual(streams.repair_calls, 1)
        report = gate_report(meta)
        self.assertEqual(report["outcome"], qg.OUTCOME_REPAIRED)
        self.assertTrue(report["repaired"])
        self.assertEqual(report["first_failed"], ["calculation"])

    def test_repair_instruction_has_codes_not_draft_content(self):
        streams = FakeStreams([BAD_CALC], second=[GOOD_CALC])
        self.run_gate(streams, GATE_VERIFY)
        instruction = streams.instructions[0]
        self.assertIn("calculation", instruction)
        self.assertIn("never mention", instruction)
        self.assertNotIn("Laba = 120.000.000", instruction.split("previous draft failed automated checks:")[0])

    def test_repair_cap_prevents_endless_loop(self):
        streams = FakeStreams([BAD_CALC], second=[BAD_CALC])
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual((streams.start_calls, streams.repair_calls), (1, 1))
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_PARTIAL)
        self.assertIn("belum terverifikasi", text)

    def test_high_risk_never_confident_when_verifier_fails(self):
        streams = FakeStreams([BAD_CALC], second=[BAD_CALC])
        text, meta = self.run_gate(streams, GATE_BUFFERED, risk="high", task_class="high_risk")
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_BLOCKED)
        self.assertNotIn("45.000.000", text)

    def test_no_repair_callable_means_no_regeneration(self):
        streams = FakeStreams([BAD_CALC])
        _text, meta = self.run_gate(streams, GATE_BUFFERED, risk="high", task_class="high_risk", repair=False)
        self.assertEqual(streams.repair_calls, 0)
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_BLOCKED)

    def test_staged_operations_skip_repair_to_avoid_duplicate_side_effects(self):
        class Staged(FakeStreams):
            def start(self):
                self.start_calls += 1
                yield BAD_CALC
                yield ("__staged__", [{"op": "create_reminder"}])

        streams = Staged([BAD_CALC])
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual(streams.repair_calls, 0)
        staged = [m for m in meta if m[0] == "__staged__"]
        self.assertEqual(staged, [("__staged__", [{"op": "create_reminder"}])])

    def test_paused_is_forwarded_without_gate(self):
        class Paused(FakeStreams):
            def start(self):
                yield "sebagian "
                yield ("__paused__", "ask_user_question", {}, {"x": 1})

        text, meta = self.run_gate(Paused([]), GATE_BUFFERED, risk="high", task_class="high_risk")
        self.assertEqual([m[0] for m in meta], ["__paused__"])
        self.assertEqual(text, "")

    def test_tool_events_are_forwarded_and_calculator_grounds_answer(self):
        calc_result = {"status": "ok", "results": [{"label": "laba_januari", "value": "35000000", "expression": "1"}], "errors": []}
        tools = [("__tool_call__", "calculate"), ("__tool_result__", "calculate", calc_result)]
        streams = FakeStreams(["Laba_januari: Rp 35.000.000"], tools_first=tools)
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertIn(("__tool_call__", "calculate"), meta)
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_PASSED)

    def test_calculator_fault_injection_falls_back_to_repair_then_partial(self):
        err = {"status": "error", "errors": [{"label": "x", "error": "timeout"}], "results": []}
        tools = [("__tool_call__", "calculate"), ("__tool_result__", "calculate", err)]
        streams = FakeStreams(["Hasilnya 42."], tools_first=tools)
        _text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual(streams.repair_calls, 1)
        self.assertIn(gate_report(meta)["outcome"], {qg.OUTCOME_REPAIRED, qg.OUTCOME_PARTIAL})

    def test_final_text_is_chunked_for_display(self):
        long_answer = ("Laba = 120.000.000 - 85.000.000 = 35.000.000. " * 40) + " periksa kembali."
        streams = FakeStreams([long_answer])
        chunks = [i for i in gated_agentic_stream(
            streams.start, streams.repair, GateDecision(GATE_VERIFY), task_class="calculation", risk="low", calculation=True
        ) if isinstance(i, str)]
        self.assertGreater(len(chunks), 1)
        self.assertEqual("".join(chunks), long_answer)

    def test_gate_report_has_no_answer_content_in_telemetry(self):
        streams = FakeStreams([BAD_CALC], second=[GOOD_CALC])
        _text, meta = self.run_gate(streams, GATE_VERIFY)
        telemetry = ResponseTelemetry(enabled=True)
        telemetry.record_quality_gate(gate_report(meta))
        payload = json.dumps(telemetry.to_payload(), ensure_ascii=False)
        self.assertNotIn("120.000.000", payload)
        self.assertEqual(telemetry.to_payload()["quality_gate"]["outcome"], qg.OUTCOME_REPAIRED)

    def test_side_effect_artifacts_survive_repair_pass_while_render_artifacts_do_not(self):
        file_art = {"type": "file", "name": "Kalkulator.pdf", "size": 100, "storage_path": "ai-generated/c1/a.pdf"}
        audio_art = {"type": "audio", "storage_path": "ai-generated/c1/b.wav"}
        image_art = {"type": "image", "url": "/api/files/ai-generated/c1/c.png"}
        render_art = {"type": "table", "title": "Draft", "columns": ["A"], "rows": [["1"]]}
        tools = [
            ("__artifact__", file_art),
            ("__artifact__", audio_art),
            ("__artifact__", image_art),
            ("__artifact__", render_art),
        ]
        streams = FakeStreams([BAD_CALC], second=[GOOD_CALC], tools_first=tools)
        text, meta = self.run_gate(streams, GATE_VERIFY)
        self.assertEqual(text, GOOD_CALC)
        self.assertEqual(gate_report(meta)["outcome"], qg.OUTCOME_REPAIRED)
        emitted = [m[1] for m in meta if m[0] == "__artifact__"]
        self.assertEqual(emitted, [file_art, audio_art, image_art])

    def test_side_effect_artifact_is_flushed_before_paused_in_verify_gate(self):
        file_art = {"type": "file", "name": "laporan.pdf", "size": 10, "storage_path": "ai-generated/c1/a.pdf"}

        class PausedWithFile(FakeStreams):
            def start(self):
                yield ("__artifact__", file_art)
                yield ("__paused__", "ask_user_question", {}, {"x": 1})

        _text, meta = self.run_gate(PausedWithFile([]), GATE_VERIFY)
        self.assertEqual([m[0] for m in meta], ["__artifact__", "__paused__"])
        self.assertEqual(meta[0][1], file_art)


class RepairInstructionTests(unittest.TestCase):
    def test_lists_failure_codes(self):
        failures = [qg.CheckResult("calculation", "hard", False, "value_mismatch"), qg.CheckResult("uncertainty", "hard", False)]
        text = repair_instruction(failures)
        self.assertIn("- calculation: value_mismatch", text)
        self.assertIn("- uncertainty", text)
        self.assertIn("mg with g", text)


if __name__ == "__main__":
    unittest.main()
