"""Tes: instruksi web_search hanya bila tool benar-benar tersedia (tanpa API).

Jalankan: python Backend/ai/test_web_search_availability.py
"""

import re
import unittest
from pathlib import Path

from prompt_builder import build_prompt
from response_planner import build_response_plan
from schemas import ContextResult, RouteResult

ROUTE = RouteResult(intent="general", complexity="standard", model="m")
CONTEXT = ContextResult(recent_history=[], current_intent="general", summary=None)
CURRENT = "Apa kebijakan bagasi Garuda Indonesia untuk kelas ekonomi penerbangan domestik saat ini?"
STABLE = "Apa itu opportunity cost?"


def prompt_text(message: str, **kwargs) -> str:
    return build_prompt(message=message, route=ROUTE, context=CONTEXT, **kwargs).system_instruction


class DefaultBehaviourTests(unittest.TestCase):
    def test_default_still_tells_model_to_use_web_search(self):
        text = prompt_text(CURRENT)
        self.assertIn("Use web_search even if", text)
        self.assertIn("consider calling web_search more than once", text)

    def test_explicit_true_equals_default(self):
        self.assertEqual(
            re.sub(r"Current date/time[^\n]*", "", prompt_text(CURRENT)),
            re.sub(r"Current date/time[^\n]*", "", prompt_text(CURRENT, web_search_available=True)),
        )

    def test_plan_requires_search_for_current_topic_by_default(self):
        self.assertTrue(build_response_plan(CURRENT, ROUTE).requires_web_search)


class UnavailableTests(unittest.TestCase):
    def test_no_instruction_to_call_web_search(self):
        text = prompt_text(CURRENT, web_search_available=False)
        self.assertNotIn("Use web_search even if", text)
        self.assertNotIn("Use web_search and cite", text)
        self.assertNotIn("consider calling web_search more than once", text)
        self.assertNotIn("set include_images=true", text)

    def test_states_search_unavailable_and_forbids_fabricated_sources(self):
        text = prompt_text(CURRENT, web_search_available=False)
        self.assertIn("web_search is NOT available in this turn", text)
        self.assertIn("Web search is NOT available in this turn", text)
        self.assertIn("do not use numbered citation markers or URLs", text)

    def test_plan_does_not_require_search_but_stays_current(self):
        plan = build_response_plan(CURRENT, ROUTE, web_search_available=False)
        self.assertFalse(plan.requires_web_search)
        self.assertEqual(plan.currentness, "current_required")
        self.assertTrue(any("Web search is NOT available" in item for item in plan.completion_checks))

    def test_high_risk_reverify_check_is_kept(self):
        plan = build_response_plan("Apa aturan visa Jepang untuk WNI?", ROUTE, web_search_available=False)
        self.assertTrue(any("verify it again with the official source" in item for item in plan.completion_checks))

    def test_stable_topic_gets_no_unavailable_notice(self):
        text = prompt_text(STABLE, web_search_available=False)
        self.assertNotIn("web_search is NOT available in this turn", text)
        self.assertNotIn("Web search is NOT available in this turn", text)


class CallerWiringTests(unittest.TestCase):
    source = "".join(p.read_text(encoding="utf-8") for p in [Path(__file__).parent / "chat_pipeline" / "stream_response.py",
                                                            *sorted((Path(__file__).parent / "chat_pipeline" / "turn").glob("*.py"))])

    def test_non_streaming_pipeline_has_no_search_tool(self):
        self.assertNotIn("def run_new_chat_pipeline(", self.source)

    def test_streaming_pipeline_follows_search_keys(self):
        self.assertIn("web_search_available=deps.web_search_configured()", self.source)


if __name__ == "__main__":
    unittest.main()
