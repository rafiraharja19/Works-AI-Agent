"""Tes deteksi kalkulasi Phase 220 (tanpa jaringan).

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_calculation_detection
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from response_planner import _CALCULATION_CHECK, build_response_plan
from router import classify_message

CASES = {
    case["id"]: case
    for case in (
        json.loads(line)
        for line in (Path(__file__).parent / "evaluation" / "style_cases.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
}
MISSED_BEFORE = ("ST-POL21-001", "ST-POL21-003", "ST-POL21-005", "ST-POL21-007", "ST-POL22-004")


def _plan(message: str):
    return build_response_plan(message, classify_message(message))


class CalculationDetectionTests(unittest.TestCase):
    def test_previously_missed_corpus_cases_require_calculation(self):
        for case_id in MISSED_BEFORE:
            message = CASES[case_id]["turns"][0]
            with self.subTest(case_id=case_id):
                self.assertTrue(_plan(message).requires_calculation)

    def test_new_signals_require_calculation(self):
        for message in (
            "Hitung skor tertimbang: kriteria A bobot 0,4 nilai 8, kriteria B bobot 0,6 nilai 7",
            "Total anggaran Rp300.000, sudah terpakai Rp125.500 dan Rp80.250. Berapa sisanya?",
            "Data 4, 6, 8, 10: berapa simpangan baku sampelnya?",
            "Saya menghitung kecepatan 120 m dibagi 40 s, apakah hasilnya benar?",
        ):
            with self.subTest(message=message):
                self.assertTrue(_plan(message).requires_calculation)

    def test_non_calculation_messages_stay_false(self):
        for message in (
            "Rapat 20 Oktober 2026 pukul 16.00 di ruang 3",
            "Saya punya 3 tugas dan 2 kuis minggu ini, mana yang dulu?",
            "Jelaskan konsep perhitungan pajak penghasilan",
            "Kenapa kode ini error?\n```python\nx = 10 * 2\nprint(x)\n```",
        ):
            with self.subTest(message=message):
                self.assertFalse(_plan(message).requires_calculation)

    def test_check_added_for_multistep_calculation_only(self):
        # Phase 221: bila check derivasi bertahap aktif, pemeriksaan akhir ikut di dalamnya;
        # _CALCULATION_CHECK berdiri sendiri hanya saat flag derivasi dimatikan.
        with mock.patch.dict(os.environ, {"AI_PLANNER_DERIVATION_STEPS": "off"}):
            multistep = _plan(CASES["ST-POL21-005"]["turns"][0])
        self.assertIn(_CALCULATION_CHECK, multistep.completion_checks)
        self.assertNotIn(_CALCULATION_CHECK, _plan("Berapa 7 dikali 8?").completion_checks)
        compact = _plan("Hitung kecepatan akhir benda dengan a = 2 m/s² dan t = 5 s, jawab maksimal 40 kata.")
        self.assertNotIn(_CALCULATION_CHECK, compact.completion_checks)

    def test_flag_off_restores_previous_detection(self):
        with mock.patch.dict(os.environ, {"AI_PLANNER_CALC_DETECT_V2": "off"}):
            for case_id in ("ST-POL21-005", "ST-POL22-004"):
                with self.subTest(case_id=case_id):
                    plan = _plan(CASES[case_id]["turns"][0])
                    self.assertFalse(plan.requires_calculation)
                    self.assertNotIn(_CALCULATION_CHECK, plan.completion_checks)


if __name__ == "__main__":
    unittest.main()
