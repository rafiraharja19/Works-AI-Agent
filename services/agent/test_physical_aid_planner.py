"""Tes kewajiban ilustrasi fisik per giliran Phase 204, tanpa API."""

import os
import unittest
from unittest import mock

from response_planner import (
    _PHYSICAL_COMPLETION_CHECK,
    _VISUAL_COMPLETION_CHECK,
    _physical_aid,
    build_response_plan,
)
from schemas import RouteResult


def plan(message: str, intent: str = "general", prefers_brief: bool = False):
    route = RouteResult(
        intent=intent,
        complexity="standard",
        needs_works_data=False,
        model="m",
        prefers_brief=prefers_brief,
    )
    return build_response_plan(message, route)


POSITIVE = (
    "bagaimana cara kerja AC?",
    "jelaskan struktur jantung manusia",
    "jelaskan lapisan bumi",
    "bagaimana baterai menghasilkan listrik?",
    "kenapa sayap pesawat bisa mengangkat pesawat?",
    "jelaskan cara kerja rem cakram",
    "bagaimana gunung berapi meletus?",
    "jelaskan cara kerja kulkas",
    "jelaskan aliran panas pada heatsink laptop",
    "bagaimana rice cooker memasak nasi?",
    "mengapa terjadi lendutan dan deformation pada balok?",
    "jelaskan vibration pada mesin",
)

NEGATIVE = (
    "singkat saja: cara kerja AC",
    "apa itu AC?",
    "apa itu baterai?",
    "jelaskan cara kerja JWT",
    "jelaskan mekanisme DNS resolution",
    "jelaskan lapisan OSI",
    "jelaskan komponen software",
    "jelaskan komponen aplikasi web",
    "jelaskan lapisan protokol jaringan",
    "jelaskan komponen algoritma",
    "jelaskan cara kerja cache",
    "jelaskan mekanisme mesin pencari",
    "jelaskan komponen mesin virtual",
    "seperti apa bentuk gunung Bromo?",
    "bagaimana bentuk gunung berapi?",
    "tampilkan foto gunung berapi",
    "buatkan fungsi Python menghitung tekanan",
    "halo, apa kabar?",
    "AC saya dingin sekali hari ini",
    "jelaskan cara kerja AC dari kode ini:\n```python\nprint('AC')\n```",
    "jelaskan bagian dalam baterai:\ndef f():\n    return 1",
)


class PhysicalAidPlannerTests(unittest.TestCase):
    def test_physical_explanations_have_only_physical_completion_check(self):
        for message in POSITIVE:
            with self.subTest(message=message):
                p = plan(message)
                self.assertTrue(_physical_aid(message, p.response_intent, p.detail_profile))
                self.assertIn(_PHYSICAL_COMPLETION_CHECK, p.completion_checks)
                self.assertNotIn(_VISUAL_COMPLETION_CHECK, p.completion_checks)

    def test_exclusions_have_no_physical_check(self):
        for message in NEGATIVE:
            with self.subTest(message=message):
                p = plan(message)
                self.assertFalse(_physical_aid(message, p.response_intent, p.detail_profile))
                self.assertNotIn(_PHYSICAL_COMPLETION_CHECK, p.completion_checks)

    def test_software_keeps_ordinary_visual_check(self):
        for message in (
            "jelaskan cara kerja JWT",
            "jelaskan mekanisme DNS resolution",
            "jelaskan cara kerja cache",
        ):
            with self.subTest(message=message):
                self.assertIn(_VISUAL_COMPLETION_CHECK, plan(message).completion_checks)

    def test_physical_overrides_visual_and_covers_mixed_question(self):
        for message in (
            "jelaskan lapisan bumi",
            "jelaskan cara kerja AC dan alur autentikasi JWT",
            "jelaskan struktur komponen mesin pencari dan baterai",
        ):
            with self.subTest(message=message):
                p = plan(message)
                self.assertEqual(p.visual_aid, "required")
                self.assertEqual(p.completion_checks.count(_PHYSICAL_COMPLETION_CHECK), 1)
                self.assertNotIn(_VISUAL_COMPLETION_CHECK, p.completion_checks)

    def test_brief_and_skipped_intents_override_physical_cues(self):
        self.assertNotIn(
            _PHYSICAL_COMPLETION_CHECK,
            plan("jelaskan cara kerja AC", prefers_brief=True).completion_checks,
        )
        for intent in ("casual", "works_data", "file_analysis", "translation", "summary"):
            with self.subTest(intent=intent):
                self.assertFalse(_physical_aid("jelaskan cara kerja AC", intent, "layered_default"))
        self.assertNotIn(
            _PHYSICAL_COMPLETION_CHECK,
            plan("jelaskan cara kerja AC", intent="CASUAL_CHAT").completion_checks,
        )

    def test_short_definition_with_actual_explanation_is_not_skipped(self):
        self.assertIn(
            _PHYSICAL_COMPLETION_CHECK,
            plan("apa itu AC dan bagaimana cara kerjanya?").completion_checks,
        )

    def test_completion_check_has_unlimited_and_physical_contract(self):
        for phrase in (
            "fenced ```text",
            "no fixed limit",
            "never two for the same structure",
            "name the view",
            "legend line for every fill and shape symbol", "real direction of flow",
            "each arrow's kind",
            "tidak berskala",
            "PHYSICAL ILLUSTRATIONS",
            "instead of image search",
        ):
            with self.subTest(phrase=phrase):
                self.assertIn(phrase, _PHYSICAL_COMPLETION_CHECK)
        self.assertLessEqual(_PHYSICAL_COMPLETION_CHECK.count("."), 3)


class BriefNoDiagramTests(unittest.TestCase):
    """Attempt 3: jawaban singkat mendapat larangan diagram eksplisit per giliran."""

    def test_brief_physical_question_gets_no_diagram_check(self):
        from response_planner import _BRIEF_NO_DIAGRAM_CHECK, build_response_plan
        from schemas import RouteResult

        route = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="MEDIUM", needs_works_data=False, model="m")
        plan = build_response_plan("singkat saja: bagaimana cara kerja AC?", route)
        self.assertEqual(plan.detail_profile, "brief")
        self.assertIn(_BRIEF_NO_DIAGRAM_CHECK, plan.completion_checks)
        full = build_response_plan("bagaimana cara kerja AC?", route)
        self.assertNotIn(_BRIEF_NO_DIAGRAM_CHECK, full.completion_checks)


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
