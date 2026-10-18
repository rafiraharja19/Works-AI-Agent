"""Tes verifikator perhitungan (tanpa jaringan).

Jalankan: python -m unittest test_calculation_verifier (dari Backend/ai)
"""

import os
import tempfile
import unittest
from decimal import Decimal

from calculation_verifier import (
    STATUS_FAILED,
    STATUS_NOT_APPLICABLE,
    STATUS_NOT_VERIFIED,
    STATUS_VERIFIED,
    check_equations,
    check_tool_grounding,
    normalize_math_text,
    parse_number,
    verify_answer,
)


def status(text, **kwargs):
    return verify_answer(text, **kwargs).status


class ParseNumberTests(unittest.TestCase):
    def test_indonesian_and_english_formats(self):
        cases = {
            "1.234.567": (Decimal("1234567"), 0),
            "1.234.567,89": (Decimal("1234567.89"), 2),
            "1,234,567.89": (Decimal("1234567.89"), 2),
            "0,20": (Decimal("0.20"), 2),
            "3.5": (Decimal("3.5"), 1),
            "120.000": (Decimal("120000"), 0),
            "35": (Decimal("35"), 0),
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(parse_number(raw), expected)

    def test_unparseable(self):
        self.assertEqual(parse_number("abc"), (None, 0))


class EquationTests(unittest.TestCase):
    def test_simple_arithmetic_correct(self):
        self.assertEqual(status("Laba = 120.000.000 - 85.000.000 = 35.000.000"), STATUS_VERIFIED)
        self.assertEqual(status("Rp80.000 × 20% = Rp16.000"), STATUS_VERIFIED)
        self.assertEqual(status("80.000 / (1 - 0,20) = 100.000"), STATUS_VERIFIED)

    def test_wrong_result_fails(self):
        self.assertEqual(status("120.000.000 - 85.000.000 = 45.000.000"), STATUS_FAILED)
        self.assertEqual(status("40 / 1,12 = 33,33"), STATUS_FAILED)

    def test_chain_multi_step(self):
        text = "110 - (10% * 110) = 110 - 11 = 99"
        self.assertEqual(status(text), STATUS_VERIFIED)
        self.assertEqual(status("110 - (10% * 110) = 110 - 11 = 98"), STATUS_FAILED)

    def test_rounding_tolerance_is_defined_by_shown_decimals(self):
        self.assertEqual(status("40 / 1,12 = 35,71"), STATUS_VERIFIED)  # dibulatkan 2 desimal
        self.assertEqual(status("40 / 1,12 = 35,72"), STATUS_FAILED)
        self.assertEqual(status("100 × 1,05 ≈ 105"), STATUS_VERIFIED)  # ≈ toleransi 1%
        self.assertEqual(status("EAR = (1 + 0,1175 / 365)^365 - 1 = 0,1246603639..."), STATUS_VERIFIED)  # dipotong

    def test_sum_of_rounded_terms_accepted_when_within_display_error(self):
        self.assertEqual(status("Rp 35,71 juta + Rp 35,87 juta + Rp 35,59 juta = Rp 107,18 juta"), STATUS_VERIFIED)
        self.assertEqual(status("Rp 35,71 juta + Rp 35,87 juta + Rp 35,59 juta = Rp 120,18 juta"), STATUS_FAILED)

    def test_scale_shorthand_millions(self):
        self.assertEqual(status("40 / (1 + 0,12)^1 = Rp 35,71 juta"), STATUS_VERIFIED)

    def test_latex_forms(self):
        self.assertEqual(status(r"$$\frac{80.000}{1 - 0{,}20} = 100.000$$"), STATUS_VERIFIED)
        self.assertEqual(status(r"$$\text{Laba} = 120.000.000 - 85.000.000 = 35.000.000$$"), STATUS_VERIFIED)
        self.assertEqual(status(r"$80.000 \times (1 + 0{,}20) = 96.000$"), STATUS_VERIFIED)

    def test_list_numbering_is_not_glued_into_numbers(self):
        self.assertEqual(status("1. 100 + 200 = 300"), STATUS_VERIFIED)
        self.assertEqual(status("1. 100 + 200 = 400"), STATUS_FAILED)

    def test_chain_does_not_cross_lines(self):
        self.assertEqual(status("Hasil: 5\n* 3 = 15"), STATUS_NOT_APPLICABLE)

    def test_percent_operands(self):
        self.assertEqual(status("10% + 5% = 15%"), STATUS_VERIFIED)
        self.assertEqual(status("Rp100.000 × 15% = Rp15.000"), STATUS_VERIFIED)


class UnitTests(unittest.TestCase):
    def test_unit_scale_mismatch_fails(self):
        result = verify_answer("5 mg + 3 g = 8 mg")
        self.assertEqual(result.status, STATUS_FAILED)
        self.assertTrue(any("unit_scale_mismatch" in i for i in result.issues))

    def test_unit_family_conflict_fails(self):
        self.assertEqual(status("5 kg + 3 m = 8 kg"), STATUS_FAILED)

    def test_result_unit_mismatch_fails(self):
        self.assertEqual(status("500 mg + 250 mg = 750 g"), STATUS_FAILED)

    def test_consistent_units_pass(self):
        self.assertEqual(status("500 mg + 250 mg = 750 mg"), STATUS_VERIFIED)


class InjectionTests(unittest.TestCase):
    def test_payloads_are_never_executed(self):
        marker = os.path.join(tempfile.gettempdir(), "calc_verifier_should_not_exist.txt")
        if os.path.exists(marker):
            os.remove(marker)
        payloads = [
            f"open('{marker}', 'w').write('x') = 1",
            f"__import__('os').system('echo hi > {marker}') = 1",
            "2 + 2; import os = 4",
            "(1).__class__.__base__ = 1",
            "exec('x') = 1",
        ]
        for payload in payloads:
            with self.subTest(payload=payload[:30]):
                result = verify_answer(payload)
                self.assertIn(result.status, {STATUS_NOT_APPLICABLE, STATUS_NOT_VERIFIED, STATUS_FAILED, STATUS_VERIFIED})
        self.assertFalse(os.path.exists(marker))

    def test_variables_are_not_verifiable(self):
        self.assertEqual(status("A = P(1 + r/12)^(12t)"), STATUS_NOT_APPLICABLE)
        self.assertEqual(status("A = P(1 + r/12)^(12t)", calculation_required=True), STATUS_NOT_VERIFIED)


class GoldenEconomicsTests(unittest.TestCase):
    """Nilai golden fixture Primary Corporation (Docs Phase 4): langkah harus benar dan dapat dilacak."""

    def test_golden_manufacturing_steps(self):
        text = (
            "Bahan baku terpakai: 12.000 + 30.000 - 18.000 = 24.000\n"
            "Bahan langsung: 24.000 - 5.000 = 19.000\n"
            "Overhead aktual: 87.000 + 4.000 = 91.000\n"
            "Total biaya produksi: 19.000 + 58.000 + 87.000 = 164.000\n"
            "COGM: 164.000 + 56.000 - 65.000 = 155.000\n"
            "COGS belum disesuaikan: 155.000 + 35.000 - 42.000 = 148.000\n"
            "COGS disesuaikan: 148.000 + 4.000 = 152.000\n"
        )
        result = verify_answer(text, calculation_required=True)
        self.assertEqual(result.status, STATUS_VERIFIED)
        self.assertEqual(len([c for c in result.checks if c.ok]), 7)

    def test_golden_npv_example(self):
        good = (
            "PV 1 = 40 / (1 + 0,12) = 35,71\nPV 2 = 45 / (1 + 0,12)^2 = 35,87\nPV 3 = 50 / (1 + 0,12)^3 = 35,59\n"
            "NPV = 35,71 + 35,87 + 35,59 - 110 = -2,83"
        )
        self.assertEqual(status(good, calculation_required=True), STATUS_VERIFIED)
        bad = "PV 1 = 40 / (1 + 0,12) = 33,33"
        self.assertEqual(status(bad, calculation_required=True), STATUS_FAILED)


class GroundingTests(unittest.TestCase):
    RESULTS = [
        {"label": "total_revenue", "expression": "1+1", "value": "1992000000", "value_id_2dp": "1.992.000.000,00"},
        {"label": "laba_januari", "expression": "120000000-85000000", "value": "35000000", "value_id_2dp": "35.000.000,00"},
    ]

    def test_answer_must_contain_tool_value(self):
        self.assertEqual(check_tool_grounding("Totalnya Rp 1.992.000.000", self.RESULTS), [])
        issues = check_tool_grounding("Totalnya sekitar dua miliar", self.RESULTS)
        self.assertIn("ungrounded_result", issues)

    def test_same_label_with_other_number_is_flagged(self):
        issues = check_tool_grounding("Laba_januari: Rp 36.000.000; total_revenue: 1.992.000.000", self.RESULTS)
        self.assertTrue(any(i.startswith("tool_value_mismatch") for i in issues))

    def test_calculator_error_response_fails_verification(self):
        records = [{"response": {"status": "error", "errors": [{"label": "x", "error": "timeout"}], "results": []}}]
        result = verify_answer("Hasilnya 42", records, calculation_required=True)
        self.assertEqual(result.status, STATUS_FAILED)
        self.assertTrue(any(i.startswith("calculator_error") for i in result.issues))

    def test_tool_results_ground_a_verified_answer(self):
        records = [{"response": {"status": "ok", "results": self.RESULTS, "errors": []}}]
        result = verify_answer("Laba Januari adalah Rp 35.000.000", records, calculation_required=True)
        self.assertEqual(result.status, STATUS_VERIFIED)


class NormalizeTests(unittest.TestCase):
    def test_normalize_latex(self):
        self.assertEqual(normalize_math_text(r"\text{Rp} 1{,}5 \times 2").split(), ["Rp", "1,5", "*", "2"])

    def test_check_equations_returns_details(self):
        checks = check_equations("Total: 2.500 × 12 = 31.000")
        self.assertEqual(len(checks), 1)
        self.assertFalse(checks[0].ok)
        self.assertEqual(checks[0].lhs_value, Decimal("30000"))


if __name__ == "__main__":
    unittest.main()
