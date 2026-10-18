"""Tes fakta tunggal dan aritmetika satu langkah (Phase 217, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_simple_fact_planner (dari Backend/ai)
"""

import os
import unittest
from unittest import mock
from unittest.mock import patch

from response_planner import (
    _is_simple_arithmetic,
    _is_single_fact_lookup,
    build_response_plan,
)
from router import classify_message
from schemas import ResponsePlan, RouteResult


def _plan(message: str, prefers_brief: bool = False) -> tuple[RouteResult, ResponsePlan]:
    route = classify_message(message, prefers_brief=prefers_brief)
    return route, build_response_plan(message, route)


class SimpleFactPlannerTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = patch.dict(os.environ, {"AI_PLANNER_SIMPLE_FACT_V2": "1"})
        flag.start()
        self.addCleanup(flag.stop)

    def _assert_compact_arithmetic(self, message: str) -> None:
        self.assertTrue(_is_simple_arithmetic(message))
        self.assertTrue(_is_single_fact_lookup(message))
        _, plan = _plan(message)
        self.assertFalse(plan.use_headings)
        self.assertTrue(plan.requires_calculation)
        self.assertEqual(plan.optional_sections, ("direct_answer", "result"))
        checks = " ".join(plan.completion_checks).casefold()
        for cue in ("what-if", "what_if", "what if", "break-even", "break_even"):
            self.assertNotIn(cue, checks)

    def test_required_single_fact_examples_have_no_headings(self) -> None:
        for message in (
            "2,5 kilometer itu berapa meter?",
            "3,2 liter itu berapa mililiter?",
            "Air selalu mendidih pada suhu 100 derajat Celsius, kan?",
            "Saya pernah dengar paus itu mamalia. Benar?",
            "Apakah semua logam bisa ditarik magnet?",
            "Apa arti kata resiliensi?",
            "Dalam satu kalimat, apa nama ibu kota Jepang?",
            "Quick check buat catatan kuliah: 2 hours itu berapa menit?",
            "Just to confirm, segitiga punya tiga sisi, right?",
            "Berapa jumlah unsur dalam tabel periodik yang telah diakui sampai nomor atom 118? "
            "Jawab singkat dan sebutkan sumber rujukan yang sesuai.",
            "Apa arti prasyarat dalam katalog mata kuliah? Beri definisi singkat.",
        ):
            with self.subTest(message=message):
                self.assertTrue(_is_single_fact_lookup(message))
                _, plan = _plan(message)
                self.assertFalse(plan.use_headings)

    def test_required_arithmetic_examples_are_compact(self) -> None:
        for message in (
            "Berapa hasil 17 × 24? Jelaskan seperlunya.",
            "Berapa 18 persen dari 250?",
            "Berapa 7 dikali 8?",
        ):
            with self.subTest(message=message):
                self._assert_compact_arithmetic(message)

    def test_confirmation_suffixes_and_prefixes_are_single_facts(self) -> None:
        messages = [
            f"Paus itu mamalia, {suffix}?"
            for suffix in (
                "kan", "ya", "kah", "bukan", "benar", "betul", "benar nggak",
                "right", "correct", "true", "isn't it", "is it",
            )
        ]
        messages.extend(
            f"{prefix} paus itu mamalia?"
            for prefix in ("Apakah benar", "Benarkah", "Betulkah", "Benar nggak", "Bener gak")
        )
        for message in messages:
            with self.subTest(message=message):
                self.assertTrue(_is_single_fact_lookup(message))
                _, plan = _plan(message)
                self.assertFalse(plan.use_headings)

    def test_vocabulary_patterns_are_single_facts(self) -> None:
        for message in (
            "Apa arti resiliensi?",
            "Arti kata resiliensi?",
            "Arti dari kata resiliensi?",
            "Sinonim dari cepat?",
            "Antonim dari tinggi?",
            "Bahasa Inggris dari meja?",
            "Bahasa Inggrisnya meja?",
            "Kepanjangan dari CPU?",
            "Singkatan dari World Health Organization?",
        ):
            with self.subTest(message=message):
                self.assertTrue(_is_single_fact_lookup(message))
                _, plan = _plan(message)
                self.assertFalse(plan.use_headings)

    def test_explanation_cues_exclude_single_fact_lookup(self) -> None:
        for cue in ("jelaskan", "mengapa", "kenapa", "bagaimana", "bandingkan", "uraikan", "cara"):
            with self.subTest(cue=cue):
                self.assertFalse(_is_single_fact_lookup(f"Apakah paus mamalia? {cue}."))

    def test_brief_explanation_qualifiers_allow_single_fact_lookup(self) -> None:
        for qualifier in ("seperlunya", "secukupnya", "singkat"):
            with self.subTest(qualifier=qualifier):
                self._assert_compact_arithmetic(f"Berapa hasil 17 × 24? Jelaskan {qualifier}.")

    def test_brief_explanation_does_not_allow_other_explanation_cues(self) -> None:
        for cue in ("mengapa", "kenapa", "bagaimana", "bandingkan", "uraikan", "cara"):
            with self.subTest(cue=cue):
                message = f"Apakah paus mamalia? {cue}. Jelaskan seperlunya."
                self.assertFalse(_is_single_fact_lookup(message))

    def test_new_single_fact_patterns_stop_after_fifteen_words(self) -> None:
        message = (
            "2,5 kilometer itu berapa meter untuk hasil konversi dalam soal latihan sekolah yang saya kerjakan?"
        )
        self.assertEqual(len(message.split()), 15)
        self.assertTrue(_is_single_fact_lookup(message))
        self.assertFalse(_is_single_fact_lookup(message[:-1] + " sekarang?"))

    def test_short_intro_stops_after_six_words(self) -> None:
        question = "2,5 kilometer itu berapa meter?"
        for delimiter in (":", ","):
            with self.subTest(delimiter=delimiter):
                self.assertTrue(_is_single_fact_lookup(f"Quick check buat catatan kuliah hari{delimiter} {question}"))
                self.assertFalse(_is_single_fact_lookup(f"Quick check buat catatan kuliah hari ini{delimiter} {question}"))

    def test_word_limit_applies_to_question_before_format_or_source_instructions(self) -> None:
        question = "2,5 kilometer itu berapa meter untuk hasil konversi dalam soal latihan sekolah yang saya kerjakan?"
        suffix = " Jawab maksimal sepuluh kata. Sertakan sumber rujukan yang sesuai."
        self.assertTrue(_is_single_fact_lookup(question + suffix))
        self.assertFalse(_is_single_fact_lookup(question[:-1] + " sekarang?" + suffix))

    def test_additional_content_after_question_is_not_single_fact(self) -> None:
        for suffix in (
            "Siapa penulis Laskar Pelangi?",
            "Sebutkan nama tokoh utamanya.",
            "Hitung juga 17 dikali 24.",
            "Jawab singkat. Apa itu API?",
            "Tokyo berada di Pulau Honshu.",
        ):
            with self.subTest(suffix=suffix):
                self.assertFalse(_is_single_fact_lookup(f"Apa nama ibu kota Jepang? {suffix}"))

    def test_intro_normalization_preserves_concept_and_explanation_exclusions(self) -> None:
        for message in (
            "Apa itu API, benar?",
            "Quick check: Apa itu API?",
            "Quick check: Mengapa langit berwarna biru?",
            "Quick check: Apakah paus mamalia? Jelaskan cara hidupnya.",
        ):
            with self.subTest(message=message):
                self.assertFalse(_is_single_fact_lookup(message))

    def test_intro_suffix_and_english_confirmation_changes_are_flagged(self) -> None:
        for flag in ("0", "false", "no", "off"):
            with patch.dict(os.environ, {"AI_PLANNER_SIMPLE_FACT_V2": flag}):
                for message in (
                    "Dalam satu kalimat, apa nama ibu kota Jepang?",
                    "Quick check buat catatan kuliah: 2 hours itu berapa menit?",
                    "Just to confirm, segitiga punya tiga sisi, right?",
                    "Berapa jumlah unsur dalam tabel periodik yang telah diakui sampai nomor atom 118? "
                    "Jawab singkat dan sebutkan sumber rujukan yang sesuai.",
                ):
                    with self.subTest(flag=flag, message=message):
                        self.assertFalse(_is_single_fact_lookup(message))

    def test_short_factual_intent_without_lookup_pattern_has_no_headings(self) -> None:
        message = "Planet yang dijuluki planet merah?"
        self.assertFalse(_is_single_fact_lookup(message))
        _, plan = _plan(message)
        self.assertEqual(plan.response_intent, "factual")
        self.assertFalse(plan.use_headings)

    def test_factual_heading_exception_has_fifteen_word_limit(self) -> None:
        message = (
            "Planet mana yang dikenal sebagai planet merah dalam tata surya dekat orbit bumi dan Mars?"
        )
        self.assertEqual(len(message.split()), 15)
        for text, expected in ((message, False), (message[:-1] + " tersebut?", True)):
            with self.subTest(message=text):
                _, plan = _plan(text)
                self.assertEqual(plan.response_intent, "factual")
                self.assertEqual(plan.use_headings, expected)

    def test_new_brief_terms_request_brief_plans(self) -> None:
        for cue in (
            "seperlunya", "secukupnya", "singkat saja", "tidak usah panjang",
            "nggak usah panjang", "gak usah panjang", "intinya saja",
        ):
            with self.subTest(cue=cue):
                _, plan = _plan(f"Jelaskan inflasi {cue}.")
                self.assertEqual(plan.detail_profile, "brief")
                self.assertFalse(plan.use_headings)

    def test_api_concept_keeps_phase144_beginner_layers(self) -> None:
        route, plan = _plan("Apa itu API?")
        self.assertFalse(_is_single_fact_lookup("Apa itu API?"))
        self.assertEqual(plan.response_intent, "explanation")
        self.assertEqual(plan.audience_level, "beginner")
        self.assertEqual(plan.detail_profile, "standard")
        self.assertTrue(plan.use_headings)
        self.assertNotEqual(route.response_profile, "compact")
        for section in ("definition", "analogy", "worked_example", "common_mistakes"):
            self.assertIn(section, plan.optional_sections)

    def test_inflation_and_why_questions_remain_layered(self) -> None:
        for message in (
            "Jelaskan apa itu inflasi untuk pemula",
            "Mengapa langit berwarna biru?",
        ):
            with self.subTest(message=message):
                self.assertFalse(_is_single_fact_lookup(message))
                _, plan = _plan(message)
                self.assertTrue(plan.use_headings)
                self.assertNotEqual(plan.detail_profile, "brief")

    def test_concept_prefixes_take_priority_over_later_tutorial_cues(self) -> None:
        for prefix in ("Apa itu", "Apa yang dimaksud", "Apa yang dimaksud dengan", "Apakah yang dimaksud"):
            for cue in ("cara", "langkah"):
                with self.subTest(prefix=prefix, cue=cue):
                    message = f"{prefix} cache? Saya pemula dan baru belajar {cue} kerja aplikasi."
                    _, plan = _plan(message)
                    self.assertEqual(plan.response_intent, "explanation")
                    self.assertTrue(plan.use_headings)
                    for section in ("definition", "analogy", "worked_example", "common_mistakes"):
                        self.assertIn(section, plan.optional_sections)

    def test_concept_prefix_keeps_layers_even_when_it_contains_simple_arithmetic(self) -> None:
        message = "Apa itu operasi 7 + 8?"
        self.assertFalse(_is_single_fact_lookup(message))
        _, plan = _plan(message)
        self.assertEqual(plan.response_intent, "explanation")
        self.assertTrue(plan.use_headings)
        self.assertTrue(plan.requires_calculation)
        for section in ("definition", "analogy", "worked_example", "common_mistakes"):
            self.assertIn(section, plan.optional_sections)

    def test_other_intent_priorities_are_preserved(self) -> None:
        for message, intent in (
            ("Terjemahkan istilah API dan cara kerjanya.", "translation"),
            ("Ringkas cara kerja API.", "summary"),
            ("Bandingkan cara menggunakan API dan SDK.", "comparison"),
            ("Beri rekomendasi cara belajar API.", "recommendation"),
            ("Susun rencana langkah belajar API.", "planning"),
        ):
            with self.subTest(message=message):
                _, plan = _plan(message)
                self.assertEqual(plan.response_intent, intent)

    def test_npv_calculation_keeps_full_calculation_sections(self) -> None:
        message = "Hitung NPV proyek dengan arus kas 10 juta per tahun selama 3 tahun dan bunga 8%"
        self.assertFalse(_is_simple_arithmetic(message))
        self.assertFalse(_is_single_fact_lookup(message))
        _, plan = _plan(message)
        self.assertEqual(plan.response_intent, "calculation")
        self.assertTrue(plan.requires_calculation)
        self.assertTrue(plan.use_headings)
        for section in (
            "assumptions", "formula", "substitution", "result", "what_if",
            "key_calculation_steps", "result_check",
        ):
            self.assertIn(section, plan.optional_sections)

    def test_unicode_x_and_percent_words_trigger_calculation_intent(self) -> None:
        for message in (
            "berapa 14 × 16?", "berapa 20 ÷ 4?", "berapa 14 x 16?",
            "Berapa 25 persen dari 200?",
        ):
            with self.subTest(message=message):
                _, plan = _plan(message)
                self.assertEqual(plan.response_intent, "calculation")
                self.assertTrue(plan.requires_calculation)

    def test_supported_single_operations_are_compact_and_keep_calculation_capability(self) -> None:
        for message in (
            "Berapa 14 × 16?", "Berapa 14 x 16?", "Berapa 14 * 16?",
            "Berapa 18 / 3?", "Berapa 18 : 3?", "Berapa 17 + 24?",
            "Berapa 17 − 24?", "Berapa 17 - 24?",
            "Berapa 7 dikali 8?", "Berapa 18 dibagi 3?",
            "Berapa 17 ditambah 24?", "Berapa 17 dikurangi 24?",
            "Berapa 18 persen dari 250?", "Berapa 18% dari 250?",
            "Berapa 9 kuadrat 2?", "Berapa akar 2 dari 16?",
            "Berapa 2,5 × 4?", "Berapa 3.2 + 2.8?",
        ):
            with self.subTest(message=message):
                self._assert_compact_arithmetic(message)

    def test_simple_arithmetic_requires_two_numbers_and_one_operation(self) -> None:
        for message in (
            "", "Berapa 7?", "Berapa 9 kuadrat?", "Berapa akar 16?",
            "Berapa 1 + 2 + 3?", "Berapa 7 dikali 8 lalu ditambah 2?",
            "Berapa 7 ditambah 8 kuadrat?", "Berapa akar 2 dari 16 kuadrat?",
            "Berapa 7 = 8?", "Berapa 7 ^ 2?", "Berapa 7 x angka 8?",
            "Terdapat 7 contoh dan 8 contoh.",
        ):
            with self.subTest(message=message):
                self.assertFalse(_is_simple_arithmetic(message))

    def test_simple_arithmetic_has_fifteen_word_limit(self) -> None:
        message = "Berapa hasil 7 dikali 8 untuk soal latihan kelas matematika dasar di rumah hari ini?"
        self.assertEqual(len(message.split()), 15)
        self._assert_compact_arithmetic(message)
        self.assertFalse(_is_simple_arithmetic(message[:-1] + " saja?"))

    def test_requested_derivations_are_not_simple_arithmetic(self) -> None:
        for cue in ("rumus", "turunkan", "langkah", "tunjukkan", "buktikan", "grafik"):
            with self.subTest(cue=cue):
                self.assertFalse(_is_simple_arithmetic(f"Berapa hasil 7 × 8? {cue}."))

    def test_flag_is_enabled_by_default(self) -> None:
        with patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_SIMPLE_FACT_V2", None)
            _, plan = _plan("2,5 kilometer itu berapa meter?")
            self.assertFalse(plan.use_headings)
            self._assert_compact_arithmetic("Berapa 7 dikali 8?")

    def test_all_disabled_flag_values_restore_legacy_plans(self) -> None:
        for value in ("0", "false", "no", "off"):
            with self.subTest(value=value), patch.dict(os.environ, {"AI_PLANNER_SIMPLE_FACT_V2": value}):
                message = "2,5 kilometer itu berapa meter?"
                self.assertFalse(_is_single_fact_lookup(message))
                _, plan = _plan(message)
                self.assertTrue(plan.use_headings)
                self.assertEqual(plan.detail_profile, "standard")
                self.assertEqual(plan.optional_sections, ("definition_or_direct_fact", "useful_context"))

                _, concept = _plan("Apa itu cache? Saya pemula dan baru belajar cara kerja aplikasi.")
                self.assertEqual(concept.response_intent, "tutorial")
                self.assertIn("ordered_steps", concept.optional_sections)

                for arithmetic in (
                    "berapa 14 × 16?", "berapa 20 ÷ 4?", "berapa 14 x 16?",
                    "Berapa 25 persen dari 200?",
                ):
                    with self.subTest(value=value, message=arithmetic):
                        _, legacy = _plan(arithmetic)
                        self.assertEqual(legacy.response_intent, "factual")
                        self.assertFalse(legacy.requires_calculation)
                        self.assertEqual(legacy.optional_sections, ("definition_or_direct_fact", "useful_context"))

                _, calculation = _plan("Berapa hasil 17 × 24? Jelaskan seperlunya.")
                self.assertEqual(calculation.detail_profile, "standard")
                self.assertTrue(calculation.use_headings)
                self.assertIn("formula", calculation.optional_sections)
                self.assertIn("what_if", calculation.optional_sections)

    def test_flag_off_restores_legacy_brief_terms(self) -> None:
        with patch.dict(os.environ, {"AI_PLANNER_SIMPLE_FACT_V2": "off"}):
            for cue in (
                "seperlunya", "secukupnya", "tidak usah panjang",
                "nggak usah panjang", "gak usah panjang", "intinya saja",
            ):
                with self.subTest(cue=cue):
                    _, plan = _plan(f"Jelaskan inflasi {cue}.")
                    self.assertEqual(plan.detail_profile, "standard")
                    self.assertTrue(plan.use_headings)
            _, plan = _plan("Jelaskan inflasi singkat saja.")
            self.assertEqual(plan.detail_profile, "brief")


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
