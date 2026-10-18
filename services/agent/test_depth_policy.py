"""Phase 280A: matriks kebijakan kedalaman `rich` atas korpus `evaluation/fixtures/depth_corpus.json`.

Ekspektasi korpus ditulis dari kebutuhan prompt SEBELUM perubahan aplikasi (bukan dari keluaran planner). Test ini menjaga agar
planner `rich` tetap memenuhi ekspektasi itu, dan `legacy` tetap tidak terpengaruh.
"""
from __future__ import annotations

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from response_planner import build_response_plan
from schemas import RouteResult

CORPUS = json.loads((Path(__file__).resolve().parent / "evaluation" / "fixtures" / "depth_corpus.json").read_text(encoding="utf-8"))
FIELDS = ("length_profile", "reading_level", "visual_aid", "artifact_hint", "clarify_policy")


def _plan(case: dict, policy: str = "rich"):
    with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": policy}):
        return build_response_plan(case["message"], RouteResult(**case["route"]), **case.get("planner_kwargs", {}))


def _actual(plan, field: str):
    value = getattr(plan, field)
    return list(value) if field == "artifact_hint" else value


# Kasus korpus yang bergantung pada intent agenda kelas (dihapus bersama rag.py di Fase 1a).
REMOVED_WORKS_CASES = {"D031"}


class DepthPolicyMatrixTests(unittest.TestCase):
    def test_rich_plan_matches_corpus_expectations(self):
        for case in CORPUS["cases"]:
            if case["id"] in REMOVED_WORKS_CASES:
                continue
            plan = _plan(case)
            for field in FIELDS:
                if field not in case.get("expected", {}):
                    continue
                with self.subTest(case=case["id"], field=field, message=case["message"]):
                    self.assertEqual(_actual(plan, field), case["expected"][field])

    def test_production_probe_cases_get_their_capabilities(self):
        for case in CORPUS["cases"]:
            if not case.get("production_probe"):
                continue
            plan = _plan(case)
            caps = set(case.get("capabilities", ()))
            with self.subTest(case=case["id"], message=case["message"]):
                if "ascii" in caps:
                    self.assertEqual(plan.visual_aid, "required")
                if "code" in caps:
                    self.assertNotEqual(plan.code_example, "none")
                if "table" in caps:
                    # Tabel boleh berupa artifact atau tabel Markdown yang diminta lewat completion check.
                    checks = " ".join(plan.completion_checks).lower()
                    self.assertTrue("table" in plan.artifact_hint or "tabel" in checks or "table" in checks
                                    or plan.response_intent == "comparison")
                for artifact in ("quiz", "chart", "progress", "options-card"):
                    if artifact in caps:
                        self.assertIn(artifact, plan.artifact_hint)

    def test_simpler_language_keeps_length_and_diagram(self):
        route = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="LOW", needs_works_data=False, model="gemini-3.1-flash-lite")
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"}):
            plain = build_response_plan("Jelaskan cara kerja internet", route)
            simple = build_response_plan("Jelaskan cara kerja internet dengan bahasa sederhana", route)
        self.assertEqual(simple.reading_level, "simple")
        self.assertEqual(simple.length_profile, plain.length_profile)
        self.assertEqual(simple.visual_aid, plain.visual_aid)

    def test_explicit_brief_still_wins(self):
        route = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="LOW", needs_works_data=False, model="gemini-3.1-flash-lite")
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"}):
            plan = build_response_plan("Jelaskan cara kerja internet, singkat saja", route)
        self.assertEqual(plan.length_profile, "brief")
        self.assertEqual(plan.visual_aid, "none")
        self.assertEqual(tuple(plan.artifact_hint), ())

    def test_legacy_policy_has_no_rich_capabilities(self):
        for case in CORPUS["cases"]:
            plan = _plan(case, policy="legacy")
            with self.subTest(case=case["id"]):
                self.assertEqual(tuple(plan.artifact_hint), ())
                self.assertEqual(plan.clarify_policy, "never")


if __name__ == "__main__":
    unittest.main()
