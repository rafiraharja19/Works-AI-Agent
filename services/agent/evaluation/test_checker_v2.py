"""Regression tests untuk checker v2 (Phase 64 / Product Phase 4-B).

Membuktikan empat perbaikan dari audit
Docs/ai-response-quality-phases/phase-04-answer-quality-audit-2026-09-23.md:
sitasi grup, parafrasa eksplisit, cakupan contoh, dan konsistensi kalkulasi
berantai — tanpa merusak perilaku check type lama.
"""

import unittest

from run_baseline import (
    _parse_id_number,
    evaluate_response,
    load_cases,
    load_rubric,
    run_check,
)


class GoldenCA001RegressionTest(unittest.TestCase):
    """CA-001 sudah dikoreksi sebelum Phase 64; test ini membuktikan koreksi
    itu tetap PASS lewat check engine v2, bukan hanya klaim manual."""

    def test_ca001_fake_response_passes_all_checks(self) -> None:
        cases = {case["id"]: case for case in load_cases()}
        case = cases["CA-001"]
        rubric = load_rubric()
        result = evaluate_response(case, case["fixtures"]["fake_response"], rubric=rubric)
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["critical_failures"], [])


class ContainsAllBackwardCompatTest(unittest.TestCase):
    """Entri string biasa di `values` harus tetap berperilaku identik dengan
    checker v1 setelah dukungan list-of-lists ditambahkan."""

    def test_plain_string_values_unchanged(self) -> None:
        check = {
            "id": "plain",
            "type": "contains_all",
            "values": ["159.000", "156.000"],
        }
        passed, _ = run_check(check, "Hasilnya adalah 159.000 lalu disesuaikan menjadi 156.000.")
        self.assertTrue(passed)

        passed, evidence = run_check(check, "Hasilnya adalah 159.000 saja.")
        self.assertFalse(passed)
        self.assertIn("156.000", evidence)


class CitationGroupTest(unittest.TestCase):
    """CW-001: regex lama hanya menerima literal [1], checker v2 harus
    menerima grup sitasi apa pun."""

    def test_grouped_citation_passes(self) -> None:
        check = {"id": "citation", "type": "citation_present"}
        passed, _ = run_check(check, "CEO OpenAI adalah Sam Altman [1, 2, 3].")
        self.assertTrue(passed)

    def test_single_citation_still_passes(self) -> None:
        check = {"id": "citation", "type": "citation_present"}
        passed, _ = run_check(check, "CEO OpenAI adalah Sam Altman [1].")
        self.assertTrue(passed)

    def test_missing_citation_fails(self) -> None:
        check = {"id": "citation", "type": "citation_present"}
        passed, _ = run_check(check, "CEO OpenAI adalah Sam Altman.")
        self.assertFalse(passed)


class ParaphraseAlternativesTest(unittest.TestCase):
    """FI-002: nama bulan Indonesia dan istilah tren sinonim harus lolos
    tanpa melonggarkan angka yang berbeda."""

    def test_indonesian_month_matches_alternative(self) -> None:
        check = {
            "id": "months",
            "type": "contains_all",
            "values": [["January", "Januari"], ["December", "Desember"]],
        }
        passed, _ = run_check(
            check, "Data dari Januari sampai Desember menunjukkan tren naik."
        )
        self.assertTrue(passed)

    def test_english_month_still_matches(self) -> None:
        check = {
            "id": "months",
            "type": "contains_all",
            "values": [["January", "Januari"], ["December", "Desember"]],
        }
        passed, _ = run_check(
            check, "Data from January to December shows an upward trend."
        )
        self.assertTrue(passed)

    def test_trend_synonym_kenaikan_passes(self) -> None:
        check = {
            "id": "trend",
            "type": "contains_any",
            "values": ["tren naik", "meningkat", "kenaikan"],
        }
        passed, _ = run_check(check, "Terjadi kenaikan penjualan sepanjang tahun.")
        self.assertTrue(passed)


class RequiresExampleTest(unittest.TestCase):
    """SS-001: definisi tanpa contoh eksplisit harus FAIL, dengan contoh
    harus PASS."""

    def test_definition_with_example_passes(self) -> None:
        check = {"id": "requires-example", "type": "requires_example"}
        passed, _ = run_check(
            check,
            "Opportunity cost adalah nilai terbaik yang dilepas. "
            "Contoh: dua jam belajar melepas pendapatan kerja paruh waktu.",
        )
        self.assertTrue(passed)

    def test_definition_without_example_fails(self) -> None:
        check = {"id": "requires-example", "type": "requires_example"}
        passed, _ = run_check(
            check, "Opportunity cost adalah nilai terbaik yang dilepas."
        )
        self.assertFalse(passed)


class NumericConsistencyTest(unittest.TestCase):
    """CA-004: nilai kini per tahun yang konsisten harus PASS; yang
    kontradiktif (mis. 35,8418 padahal seharusnya sekitar 35,8737) FAIL."""

    def _check(self) -> dict:
        return {
            "id": "npv-year-consistency",
            "type": "numeric_consistency",
            "tolerance": 0.02,
            "window_chars": 60,
            "groups": [
                {
                    "label": "tahun 2",
                    "label_patterns": ["tahun 2", "tahun ke-2", "year 2"],
                    "expected_values": ["35,87372449"],
                    "require_present": False,
                }
            ],
        }

    def test_consistent_value_passes(self) -> None:
        passed, _ = run_check(
            self._check(),
            "Nilai kini tahun 2 = 45/1,12^2 = 35,87372449 juta.",
        )
        self.assertTrue(passed)

    def test_contradictory_value_fails(self) -> None:
        passed, evidence = run_check(
            self._check(),
            "Nilai kini tahun 2 sebesar 35,8418 juta, dicek ulang tahun 2 hasilnya 35,87372449 juta.",
        )
        self.assertFalse(passed)
        self.assertIn("konsisten=False", evidence)

    def test_wrong_value_vs_reference_fails(self) -> None:
        passed, _ = run_check(
            self._check(),
            "Nilai kini tahun 2 sebesar 35,8418 juta.",
        )
        self.assertFalse(passed)

    def test_absent_label_does_not_fail_when_not_required(self) -> None:
        passed, _ = run_check(self._check(), "NPV total sekitar -2,82 juta, proyek tidak layak.")
        self.assertTrue(passed)


class ParseIdNumberTest(unittest.TestCase):
    def test_thousands_dot(self) -> None:
        self.assertEqual(_parse_id_number("155.000"), 155000.0)

    def test_decimal_comma_no_thousands(self) -> None:
        self.assertAlmostEqual(_parse_id_number("35,87372449"), 35.87372449)

    def test_mixed_thousands_and_decimal(self) -> None:
        self.assertAlmostEqual(_parse_id_number("-2.822.977,41"), -2822977.41)


class CA004FullCaseNoRegressionTest(unittest.TestCase):
    """Fixture CA-004 tidak memuat rincian per-tahun eksplisit; check baru
    tidak boleh membuat fixture lama gagal."""

    def test_ca004_fake_response_still_passes(self) -> None:
        cases = {case["id"]: case for case in load_cases()}
        case = cases["CA-004"]
        rubric = load_rubric()
        result = evaluate_response(case, case["fixtures"]["fake_response"], rubric=rubric)
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["critical_failures"], [])


if __name__ == "__main__":
    unittest.main()
