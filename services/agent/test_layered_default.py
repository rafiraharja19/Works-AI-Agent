"""Tes default jawaban lengkap & berlapis (Phase 144, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_layered_default (dari Backend/ai)
"""

import os
import unittest
from unittest import mock

from prompt_builder import BASE_SYSTEM_PROMPT, build_prompt
from response_planner import build_response_plan
from router import classify_message
from schemas import ContextResult, RAGResult


def _plan(message: str, prefers_brief: bool = False):
    route = classify_message(message, prefers_brief=prefers_brief)
    return route, build_response_plan(message, route)


class LayeredDefaultTests(unittest.TestCase):
    def test_short_concept_question_is_layered_for_a_beginner(self):
        route, plan = _plan("Apa itu API?")
        self.assertEqual(plan.audience_level, "beginner")
        self.assertEqual(plan.detail_profile, "standard")
        self.assertTrue(plan.use_headings)
        self.assertNotEqual(route.response_profile, "compact")
        for section in ("definition", "analogy", "worked_example", "common_mistakes"):
            self.assertIn(section, plan.optional_sections)

    def test_decision_question_gets_assumptions_and_decision_rule(self):
        _, plan = _plan("Saya punya Rp 30 juta, pilih deposito atau reksa dana pasar uang?")
        self.assertIn("assumptions", plan.optional_sections)
        self.assertIn("what_if", plan.optional_sections)

    def test_explicit_brief_and_simplify_cues_stay_brief(self):
        for message in (
            "Jelaskan lebih sederhana.",
            "Explain it more simply.",
            "Sederhanakan penjelasan tadi",
            "Jelaskan inflasi singkat",
        ):
            with self.subTest(message=message):
                route, plan = _plan(message)
                self.assertEqual(plan.detail_profile, "brief")
                self.assertEqual(route.response_profile, "compact")

    def test_casual_chat_and_works_data_stay_brief(self):
        for message in ("Halo", "Terima kasih", "Apa agenda saya besok?"):
            with self.subTest(message=message):
                _, plan = _plan(message)
                self.assertEqual(plan.detail_profile, "brief")
                self.assertFalse(plan.use_headings)

    def test_learned_brief_habit_makes_concept_questions_brief(self):
        route, plan = _plan("Apa itu API?", prefers_brief=True)
        self.assertTrue(route.prefers_brief)
        self.assertEqual(plan.detail_profile, "brief")
        self.assertEqual(route.response_profile, "compact")

    def test_explicit_detail_request_overrides_brief_habit(self):
        _, plan = _plan("Jelaskan secara detail apa itu API", prefers_brief=True)
        self.assertEqual(plan.detail_profile, "detailed")

    def test_high_risk_is_never_compact_even_with_brief_habit(self):
        route, _ = _plan("Berapa dosis paracetamol untuk anak 5 tahun?", prefers_brief=True)
        self.assertNotEqual(route.response_profile, "compact")

    def test_single_fact_lookup_has_no_headings(self):
        _, plan = _plan("Siapa presiden pertama Indonesia?")
        self.assertFalse(plan.use_headings)

    def test_system_prompt_encodes_layered_policy(self):
        for fragment in (
            "Assume the user is a beginner",
            "never a bold line as a heading",
            "Add one plain-text visual",
            "break-even",
            "No generic disclaimers",
            "Short answers are the exception",
        ):
            self.assertIn(fragment, BASE_SYSTEM_PROMPT)

    def test_built_prompt_tells_model_standard_is_layered(self):
        route = classify_message("Apa itu API?")
        result = build_prompt(
            message="Apa itu API?",
            route=route,
            context=ContextResult(recent_history=[]),
            rag_result=RAGResult(source=None, data=[], found=False),
        )
        self.assertIn("standard = complete layered answer", result.system_instruction)
        self.assertIn("Audience: beginner", result.system_instruction)


class PlanningAndDecisionTests(unittest.TestCase):
    STUDY = (
        "Saya punya 5 minggu sebelum UAS untuk 6 mata kuliah: Manajemen Operasi, Statistik, Akuntansi Biaya, "
        "Pemasaran, Hukum Bisnis, dan Bahasa Inggris. Saya juga kerja part-time 20 jam per minggu. Susun strategi "
        "belajarnya: bagaimana membagi waktu, mata kuliah mana yang diprioritaskan, dan apa yang harus dilakukan "
        "kalau di minggu ke-3 saya ketinggalan."
    )
    DECISION = (
        "Saya mahasiswa tingkat akhir dan punya dana Rp 30 juta. Pilihannya: (a) deposito bunga 5,5% per tahun, "
        "(b) reksa dana pasar uang 4,5% per tahun, (c) modal usaha jasa desain dengan estimasi profit Rp 1,5 juta "
        "per bulan. Bandingkan hasilnya setelah 2 tahun, risikonya, lalu beri rekomendasi dengan syarat yang jelas."
    )

    def _checks(self, message):
        route = classify_message(message)
        result = build_prompt(
            message=message,
            route=route,
            context=ContextResult(recent_history=[]),
            rag_result=RAGResult(source=None, data=[], found=False),
        )
        return result.response_plan, result.system_instruction

    def test_study_plan_is_planning_and_must_be_quantified(self):
        plan, system = self._checks(self.STUDY)
        self.assertEqual(plan.response_intent, "planning")
        self.assertIn("allocation", plan.optional_sections)
        self.assertIn("A plan must be quantified", system)

    def test_numeric_decision_requires_break_even(self):
        _, system = self._checks(self.DECISION)
        self.assertIn("break-even value of the most uncertain input", system)


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
