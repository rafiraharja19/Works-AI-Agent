"""Tes derivasi bertahap Phase 221 / RULE-005 (tanpa jaringan).

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_derivation_steps
"""

import os
import unittest
from unittest import mock

from quality_gate import CheckResult, repair_instruction
from response_planner import (
    _CALCULATION_CHECK,
    _CHAIN_OF_THOUGHT_CHECK,
    _CHAIN_OF_THOUGHT_DERIVATION_CHECK,
    _DERIVATION_STEPS_BRIEF_CHECK,
    _DERIVATION_STEPS_CHECK,
    build_response_plan,
)
from router import classify_message


def _plan(message: str):
    return build_response_plan(message, classify_message(message))


MATH_FUNCTION_DERIVATION = (
    "Turunkan kondisi keuntungan maksimum dari fungsi laba π(q) = R(q) - C(q), lalu jelaskan syarat turunan kedua."
)
NEEDS_STEPS = (
    "Turunkan rumus jarak tempuh gerak lurus dengan percepatan konstan dari hubungan kecepatan terhadap waktu.",
    "Sebuah benda mulai diam lalu dipercepat 2 m/s² selama 5 detik. Tunjukkan langkah menghitung kecepatan akhir dan jarak tempuhnya.",
    "Hitung NPV proyek dengan arus kas 10 juta per tahun selama 3 tahun dan bunga 8%",
    "Jelaskan dari mana rumus luas lingkaran berasal",
    "Jelaskan rumus energi kinetik",
    MATH_FUNCTION_DERIVATION,
)
NO_STEPS = (
    "Berapa 7 dikali 8?",
    "Apa itu API?",
    "Apa itu integral?",
    "Tulis fungsi Python untuk menghitung rata-rata",
    "Apa tugas saya besok?",
    # Kata permintaan yang ambigu tanpa konteks matematika.
    "Dalam kajian kelas, apakah penggunaan AI untuk menulis draft selalu menurunkan kemampuan berpikir? Jelaskan bagian yang benar.",
    "Jelaskan persamaan dan perbedaan mitosis dan meiosis",
    "Jelaskan limit kartu kredit mahasiswa",
    "Tunjukkan langkah demi langkah cara instal Python di Windows",
    "Tunjukkan langkah membuat rumus VLOOKUP di Excel",
    "JavaScript saya memberi ReferenceError: total is not defined pada console.log(total), sedangkan total dibuat di dalam fungsi hitung(). Bagaimana membetulkannya?",
    # Rumus sebagai salah satu representasi, bukan fokus penjelasan.
    "Jelaskan konservasi massa lewat analogi, persamaan umum, dan tabel contoh; tunjukkan prinsip yang menyatukan tiga representasi itu.",
)
BUDGET_DECISION = (
    "Dana proyek kelas Rp300.000. Kami bisa mencetak poster, membuat video sederhana, atau mengadakan demo kecil. "
    "Pilihan mana paling masuk akal untuk menjelaskan hasil riset?"
)


class DerivationStepsTests(unittest.TestCase):
    def test_derivation_check_for_derivations_and_multistep_calculations(self):
        for message in NEEDS_STEPS:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
                self.assertIn("derivation_steps", plan.optional_sections)
                self.assertIn(_CHAIN_OF_THOUGHT_DERIVATION_CHECK, plan.completion_checks)
                self.assertNotIn(_CHAIN_OF_THOUGHT_CHECK, plan.completion_checks)
                # Pemeriksaan akhir sudah termasuk di check derivasi.
                self.assertNotIn(_CALCULATION_CHECK, plan.completion_checks)

    def test_no_derivation_check_for_simple_concept_code_or_works(self):
        for message in NO_STEPS:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertNotIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
                self.assertNotIn(_DERIVATION_STEPS_BRIEF_CHECK, plan.completion_checks)
                self.assertNotIn("derivation_steps", plan.optional_sections)

    def test_compact_limit_and_two_number_calculation_get_brief_variant(self):
        for message in (
            "Hitung kecepatan akhir benda dengan a = 2 m/s² dan t = 5 s, jawab maksimal 40 kata.",
            "Hitung luas persegi panjang dengan panjang 6 meter dan lebar 4 meter.",
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertIn(_DERIVATION_STEPS_BRIEF_CHECK, plan.completion_checks)
                self.assertNotIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
                self.assertNotIn("derivation_steps", plan.optional_sections)
                self.assertIn(_CHAIN_OF_THOUGHT_CHECK, plan.completion_checks)

    def test_budget_decision_keeps_single_calculation_check(self):
        plan = _plan(BUDGET_DECISION)
        self.assertTrue(plan.requires_calculation)
        self.assertIn(_CALCULATION_CHECK, plan.completion_checks)
        self.assertNotIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
        self.assertNotIn(_DERIVATION_STEPS_BRIEF_CHECK, plan.completion_checks)

    @mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})
    def test_math_function_is_not_code_intent(self):
        self.assertNotEqual(_plan(MATH_FUNCTION_DERIVATION).response_intent, "code")
        self.assertEqual(_plan("Tulis fungsi Python untuk menghitung rata-rata").response_intent, "code")
        with mock.patch.dict(os.environ, {"AI_PLANNER_DERIVATION_STEPS": "off"}):
            self.assertEqual(_plan(MATH_FUNCTION_DERIVATION).response_intent, "code")

    def test_flag_off_removes_derivation_check(self):
        with mock.patch.dict(os.environ, {"AI_PLANNER_DERIVATION_STEPS": "off"}):
            for message in NEEDS_STEPS:
                with self.subTest(message=message):
                    plan = _plan(message)
                    self.assertNotIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
                    self.assertNotIn("derivation_steps", plan.optional_sections)
                    self.assertIn(_CHAIN_OF_THOUGHT_CHECK, plan.completion_checks)

    def test_repair_instruction_asks_for_one_step_per_line(self):
        text = repair_instruction([CheckResult("calculation", "hard", False, "angka tidak cocok")])
        self.assertIn("each transformation step on its own line", text)
        self.assertNotIn("show only formula", text)


if __name__ == "__main__":
    unittest.main()
