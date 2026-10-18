"""Tes gate Phase 8: berkas, klarifikasi versi, skenario, ekstraksi, provenance. Tanpa jaringan.

Jalankan: python -m unittest test_file_gate (dari Backend/ai)
"""

import os
import unittest
from unittest import mock

import quality_gate as qg
from quality_gate import GATE_DIRECT, GATE_VERIFY, GateDecision, classify_gate, gated_agentic_stream, hard_failures, run_checks
from response_planner import build_response_plan
from schemas import FileContext
from source_reconciliation import STATUS_ALL, STATUS_NEEDS_CLARIFICATION

TABLE = """| Data | Nilai | Status | Sumber |
|---|---|---|---|
| Pendapatan | 120.000.000 | confirmed | laporan.xlsx, B4 |
| Biaya | 85.000.000 | confirmed | laporan.xlsx, B9 |
| Pajak | 5.000.000 | confirmed | laporan.xlsx, B12 |
| Lain | 2.000.000 | confirmed | laporan.xlsx, B13 |
"""
GOOD = TABLE + "\nLaba = 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000 = 28.000.000"
QUESTION = "Versi mana yang harus saya pakai (v1 atau v2)?"


def failures(answer, file_info, calculation=True):
    checks, _ = run_checks(
        GateDecision(GATE_VERIFY), answer, task_class="calculation", risk="medium", calculation=calculation, file_info=file_info
    )
    return [c.code for c in hard_failures(checks)], checks


ONE = {"count": 1, "resolution": "not_applicable", "question": ""}
TWO = {"count": 2, "resolution": STATUS_ALL, "question": ""}
UNRESOLVED = {"count": 2, "resolution": STATUS_NEEDS_CLARIFICATION, "question": QUESTION}


class GateLevelTests(unittest.TestCase):
    def level(self, message, file_count, calculation):
        return classify_gate(
            message=message, task_class="calculation", risk="medium", calculation=calculation,
            currentness="stable_or_unspecified", file_count=file_count,
        ).level

    def test_calculation_over_file_and_multi_file_are_verified(self):
        self.assertEqual(self.level("hitung laba", 1, True), GATE_VERIFY)
        self.assertEqual(self.level("ringkas", 2, False), GATE_VERIFY)
        self.assertEqual(self.level("ringkas", 1, False), GATE_DIRECT)

    def test_flag_off_removes_multi_file_gate(self):
        with mock.patch.dict(os.environ, {"AI_FILE_EXTRACTION": "off"}):
            self.assertEqual(self.level("ringkas", 2, False), GATE_DIRECT)


class FileCheckTests(unittest.TestCase):
    def test_traceable_calculation_passes(self):
        self.assertEqual(failures(GOOD, ONE)[0], [])

    def test_large_calculation_without_table_fails(self):
        codes, _ = failures("Laba = 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000 = 28.000.000", ONE)
        self.assertEqual(codes, ["extraction_table_missing"])

    def test_small_calculation_without_table_is_fine(self):
        self.assertEqual(failures("Laba = 120.000.000 - 85.000.000 = 35.000.000", ONE)[0], [])

    def test_uncertain_value_used_fails_and_scenario_passes(self):
        table = TABLE.replace("| 85.000.000 | confirmed |", "| 85.000.000 | uncertain |")
        codes, _ = failures(table + "\nLaba = 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000 = 28.000.000", ONE)
        self.assertEqual(codes, ["uncertain_used"])
        codes, _ = failures(table + "\nSkenario A (jika biaya 85.000.000): 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000 = 28.000.000", ONE)
        self.assertEqual(codes, [])

    def test_untraced_input_is_soft(self):
        codes, checks = failures(TABLE + "\nLaba = 120.000.000 - 85.000.000 - 5.000.000 - 9.999.999 = 20.000.001", ONE)
        self.assertEqual(codes, [])
        self.assertIn("untraced_input", [c.code for c in checks if not c.ok])

    def test_three_or_more_scenarios_require_one_question(self):
        answer = "Skenario A: x\nSkenario B: y\nSkenario C: z"
        self.assertEqual(failures(answer, TWO, calculation=False)[0], ["too_many_scenarios"])
        self.assertEqual(failures("Skenario A: x\nSkenario B: y", TWO, calculation=False)[0], [])

    def test_unresolved_version_must_be_a_single_question(self):
        self.assertEqual(failures("Laba = 1 + 2 = 3. Saya pakai v2.", UNRESOLVED)[0], ["clarify_only"])
        self.assertEqual(failures(QUESTION, UNRESOLVED)[0], [])
        self.assertEqual(failures("Versi mana? Dan periode apa?", UNRESOLVED)[0], ["clarify_only"])

    def test_no_file_no_file_checks(self):
        self.assertEqual(failures("Skenario A\nSkenario B\nSkenario C", None)[0], [])
        self.assertEqual(failures("Skenario A\nSkenario B\nSkenario C", {"count": 0})[0], [])

    def test_flag_off_skips_file_checks(self):
        with mock.patch.dict(os.environ, {"AI_FILE_EXTRACTION": "off"}):
            self.assertEqual(failures("Skenario A\nSkenario B\nSkenario C", TWO, calculation=False)[0], [])


class StreamTests(unittest.TestCase):
    def run_gate(self, first, second, file_info):
        seen = {}

        def repair(extra):
            seen["instruction"] = extra
            return iter(second)

        out = list(gated_agentic_stream(
            lambda: iter(first), repair, GateDecision(GATE_VERIFY), task_class="calculation", risk="medium",
            calculation=True, file_info=file_info,
        ))
        return out, seen

    def test_repair_can_fix_missing_table(self):
        out, seen = self.run_gate(
            ["Laba = 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000 = 28.000.000"], [GOOD], ONE
        )
        self.assertIn("Markdown table", seen["instruction"])
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertEqual(gate["outcome"], qg.OUTCOME_REPAIRED)
        self.assertEqual(gate["file"]["extraction"]["confirmed"], 4)
        self.assertEqual(gate["file"]["with_source"], 4)
        self.assertNotIn("120.000.000", str(gate))

    def test_unresolved_version_falls_back_to_the_deterministic_question(self):
        out, _ = self.run_gate(["Saya hitung dengan v2: 1 + 2 = 3"], ["Tetap saya hitung: 1 + 2 = 3"], UNRESOLVED)
        text = "".join(i for i in out if isinstance(i, str))
        self.assertEqual(text, QUESTION)


class PlannerContractTests(unittest.TestCase):
    def plan(self, message, files):
        from router import classify_message

        route = classify_message(message=message, has_file=True, file_count=len(files))
        ctx = FileContext(available=True, name=files[0], files=[{"index": i + 1, "name": n, "mime_type": None} for i, n in enumerate(files)])
        return build_response_plan(message=message, route=route, file_context=ctx)

    def checks(self, plan):
        return " ".join(plan.completion_checks)

    def test_precedence_and_extraction_contract_for_multi_file(self):
        text = self.checks(self.plan("hitung total laba dari kedua laporan", ["a.xlsx", "b.xlsx"]))
        self.assertIn("Multi-file precedence", text)
        self.assertIn("Data | Nilai | Status | Sumber", text)
        self.assertIn("never decides", text)

    def test_flag_off_restores_legacy_rule(self):
        with mock.patch.dict(os.environ, {"AI_FILE_EXTRACTION": "off"}):
            text = self.checks(self.plan("hitung total laba dari kedua laporan", ["a.xlsx", "b.xlsx"]))
        self.assertNotIn("Multi-file precedence", text)
        self.assertIn("different values for the same", text)


if __name__ == "__main__":
    unittest.main()
