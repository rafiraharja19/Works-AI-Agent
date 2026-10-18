"""Tes diagnosis pekerjaan dan data kurang Phase 223 / RULE-008/RULE-010, tanpa jaringan.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_diagnosis_checks
"""

import json
import os
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest import mock

from response_planner import (
    _CALCULATION_CHECK,
    _DERIVATION_STEPS_CHECK,
    _DIAGNOSIS_CHECK,
    _HEADING_GRANULARITY_CHECK,
    _MISSING_INPUT_CHECK,
    build_response_plan,
)
from router import classify_message
from schemas import ResponsePlan


def _plan(message: str) -> ResponsePlan:
    return build_response_plan(message, classify_message(message))


CASES = {
    case["id"]: case["turns"][0]
    for case in (
        json.loads(line)
        for line in Path(__file__).with_name("evaluation").joinpath("style_cases.jsonl")
        .read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
}
DIAGNOSIS_CASE_IDS = (
    *(f"ST-POL22-{number:03}" for number in range(1, 9)),
    "ST-POL11-004",
    "ST-POL11-007",
)
MISSING_INPUT_CASE_IDS = (
    "ST-POL11-006",
    "ST-POL06-003",
    "ST-POL04-003",
    "ST-POL18-002",
    "ST-POL18-003",
    "ST-POL10-005",
    "ST-POL10-006",
)
NO_DIAGNOSIS = (
    "Cek tugas saya besok",
    "Saya menghitung hari sampai liburan semester, rasanya lama sekali",
    "Jelaskan cara memeriksa normalitas data",
    "Apa itu varians sampel?",
    "Saya menulis skripsi tentang AI. Bagaimana struktur bab yang benar?",
    "Saya mengerjakan tugas kelompok, bagaimana cara membagi tugas yang tepat?",
    "Saya menulis email ke dosen, format yang benar seperti apa?",
)
DIAGNOSIS_CUE_POSITIVES = (
    "Jawaban saya untuk soal nomor 3 adalah 12. Benar tidak?",
    "Saya menulis judul 'Dampak AI pada Mahasiswa'. Apakah judul itu sudah tepat?",
)
NO_MISSING_INPUT = (
    "Saya belum tahu cara membuat tabel di Word",
    "Saya tidak tahu apa itu API",
    "Program praktikum terasa makin lambat, tetapi tidak ada pesan error",
    "Saya menyimpulkan eksperimen gagal tanpa menghitung ketidakpastian alat",
)
BOTH_SIGNALS = (
    "Cek perhitungan saya: jarak 8 kilometer dibagi waktu t menghasilkan kecepatan 8/t. "
    "Waktunya belum tercatat. Tunjukkan langkah yang benar."
)


class DiagnosisChecksTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = mock.patch.dict(os.environ, {"AI_PLANNER_DIAGNOSIS_CHECKS": "true"})
        flag.start()
        self.addCleanup(flag.stop)

    def test_diagnosis_positive_style_cases(self) -> None:
        for case_id in DIAGNOSIS_CASE_IDS:
            with self.subTest(case_id=case_id):
                self.assertIn(_DIAGNOSIS_CHECK, _plan(CASES[case_id]).completion_checks)

    def test_diagnosis_review_cues(self) -> None:
        for message in DIAGNOSIS_CUE_POSITIVES:
            with self.subTest(message=message):
                self.assertIn(_DIAGNOSIS_CHECK, _plan(message).completion_checks)

    def test_diagnosis_negative_cases(self) -> None:
        for message in NO_DIAGNOSIS:
            with self.subTest(message=message):
                self.assertNotIn(_DIAGNOSIS_CHECK, _plan(message).completion_checks)
        self.assertEqual(_plan(NO_DIAGNOSIS[0]).response_intent, "works_data")

    def test_missing_input_positive_style_cases(self) -> None:
        for case_id in MISSING_INPUT_CASE_IDS:
            with self.subTest(case_id=case_id):
                self.assertIn(_MISSING_INPUT_CHECK, _plan(CASES[case_id]).completion_checks)

    def test_missing_input_negative_cases(self) -> None:
        for message in NO_MISSING_INPUT:
            with self.subTest(message=message):
                self.assertNotIn(_MISSING_INPUT_CHECK, _plan(message).completion_checks)

    def test_enabled_by_default(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_DIAGNOSIS_CHECKS", None)
            checks = _plan(BOTH_SIGNALS).completion_checks
        self.assertIn(_DIAGNOSIS_CHECK, checks)
        self.assertIn(_MISSING_INPUT_CHECK, checks)

    def test_all_off_values_preserve_plan_except_new_checks(self) -> None:
        messages = [CASES[case_id] for case_id in (*DIAGNOSIS_CASE_IDS, *MISSING_INPUT_CASE_IDS)]
        messages.extend(DIAGNOSIS_CUE_POSITIVES)
        messages.append(BOTH_SIGNALS)
        expected_plans = []
        for message in messages:
            expected = asdict(_plan(message))
            expected["completion_checks"] = tuple(
                check for check in expected["completion_checks"]
                if check not in {_DIAGNOSIS_CHECK, _MISSING_INPUT_CHECK}
            )
            expected_plans.append(expected)
        for value in ("0", "false", "no", "off", " OFF "):
            with mock.patch.dict(os.environ, {"AI_PLANNER_DIAGNOSIS_CHECKS": value}):
                for message, expected in zip(messages, expected_plans):
                    with self.subTest(value=value, message=message):
                        plan = _plan(message)
                        self.assertNotIn(_DIAGNOSIS_CHECK, plan.completion_checks)
                        self.assertNotIn(_MISSING_INPUT_CHECK, plan.completion_checks)
                        self.assertEqual(asdict(plan), expected)

    def test_missing_time_keeps_calculation_required(self) -> None:
        plan = _plan(CASES["ST-POL11-006"])
        self.assertIn(_MISSING_INPUT_CHECK, plan.completion_checks)
        self.assertTrue(plan.requires_calculation)

    def test_both_checks_keep_derivation_and_headings(self) -> None:
        plan = _plan(BOTH_SIGNALS)
        self.assertIn(_DIAGNOSIS_CHECK, plan.completion_checks)
        self.assertIn(_MISSING_INPUT_CHECK, plan.completion_checks)
        self.assertIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
        self.assertIn(_HEADING_GRANULARITY_CHECK, plan.completion_checks)
        self.assertTrue(plan.requires_calculation)

    def test_both_checks_keep_calculation_check_without_derivation(self) -> None:
        with mock.patch.dict(os.environ, {"AI_PLANNER_DERIVATION_STEPS": "off"}):
            checks = _plan(BOTH_SIGNALS).completion_checks
        self.assertIn(_DIAGNOSIS_CHECK, checks)
        self.assertIn(_MISSING_INPUT_CHECK, checks)
        self.assertIn(_CALCULATION_CHECK, checks)
        self.assertIn(_HEADING_GRANULARITY_CHECK, checks)

    def test_checks_apply_to_compact_answers(self) -> None:
        plan = _plan(BOTH_SIGNALS + " Jawab singkat.")
        self.assertEqual(plan.detail_profile, "brief")
        self.assertIn(_DIAGNOSIS_CHECK, plan.completion_checks)
        self.assertIn(_MISSING_INPUT_CHECK, plan.completion_checks)

    def test_works_and_casual_intents_skip_both_checks(self) -> None:
        for intent, response_intent in (("TASK_QUERY", "works_data"), ("CASUAL_CHAT", "casual")):
            with self.subTest(intent=intent):
                route = replace(classify_message(BOTH_SIGNALS), intent=intent)
                plan = build_response_plan(BOTH_SIGNALS, route)
                self.assertEqual(plan.response_intent, response_intent)
                self.assertNotIn(_DIAGNOSIS_CHECK, plan.completion_checks)
                self.assertNotIn(_MISSING_INPUT_CHECK, plan.completion_checks)

    def test_work_check_allows_two_intervening_words(self) -> None:
        for message in (
            "Cek kode saya.",
            "Periksa ulang kode saya.",
            "Nilailah ulang seluruh kode saya.",
        ):
            with self.subTest(message=message):
                self.assertIn(_DIAGNOSIS_CHECK, _plan(message).completion_checks)
        self.assertNotIn(_DIAGNOSIS_CHECK, _plan("Cek ulang semua rincian kode saya.").completion_checks)

    def test_missing_input_patterns_cover_values_and_material(self) -> None:
        for message in (
            "Kecepatan alat tak pernah diukur; berikan cara menentukannya.",
            "Log aplikasi tidak tersedia; bantu diagnosis awal.",
            "Saya hanya tahu massa benda; berikan rumus energinya.",
            "Bahan belum saya unggah; berikan langkah analisisnya.",
            "Saya tidak tahu jumlah sampel; berikan aturan bersyarat.",
        ):
            with self.subTest(message=message):
                self.assertIn(_MISSING_INPUT_CHECK, _plan(message).completion_checks)

    def test_code_payload_does_not_hide_prose_work_check(self) -> None:
        for payload in ("```python\nprint(1 + 1)\n```", "const total = 1 + 1;"):
            with self.subTest(payload=payload):
                plan = _plan("Periksa kode saya. Saya belum punya log.\n" + payload)
                self.assertIn(_DIAGNOSIS_CHECK, plan.completion_checks)
                self.assertIn(_MISSING_INPUT_CHECK, plan.completion_checks)

    def test_code_payload_cannot_trigger_checks(self) -> None:
        for payload in (
            "```python\ntext = 'Cek pekerjaan saya; data belum tersedia'\n```",
            "const text = 'Cek pekerjaan saya; data belum tersedia';",
        ):
            with self.subTest(payload=payload):
                checks = _plan("Jelaskan kode berikut.\n" + payload).completion_checks
                self.assertNotIn(_DIAGNOSIS_CHECK, checks)
                self.assertNotIn(_MISSING_INPUT_CHECK, checks)


if __name__ == "__main__":
    unittest.main()
