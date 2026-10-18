"""Regression tests for the Phase 3 prompt target and rollback path."""

import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from prompt_builder import (
    BASE_SYSTEM_PROMPT,
    DYNAMIC_SYSTEM_INSTRUCTION,
    LEGACY_BASE_SYSTEM_PROMPT,
    PROMPT_TARGET_VERSION,
    RICH_PROMPT_TARGET_VERSION,
    _format_file_context,
    _history_answers_ask_user,
    build_prompt,
    compute_prompt_target_hash,
)
from schemas import ContextResult, FileContext, RAGResult, RouteResult


ROOT = Path(__file__).resolve().parent
MANIFEST = ROOT / "evaluation" / "prompt_target.json"


def _route(complexity: str = "LOW") -> RouteResult:
    return RouteResult(
        intent="GENERAL_KNOWLEDGE",
        complexity=complexity,
        needs_works_data=False,
        model="gemini-3.1-flash-lite-preview",
    )


def _build(message: str):
    return build_prompt(
        message=message,
        route=_route(),
        context=ContextResult(recent_history=[]),
        rag_result=RAGResult(source=None, data=[], found=False),
    )


class ResponseStructureTests(unittest.TestCase):
    def setUp(self) -> None:
        flags = patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"})
        flags.start()
        self.addCleanup(flags.stop)

    def test_rich_replaces_explicit_only_capability_rules(self) -> None:
        # Isi kebijakan statis rich diperiksa utuh; pemilihan modul per giliran (Phase 286) diuji di test_prompt_modules.py.
        with patch.dict(os.environ, {"AI_PROMPT_ASSEMBLY": "static"}):
            system = _build("Bagaimana alur login dengan JWT?").system_instruction
        for obsolete in (
            "Ask at most one clarification question",
            "Pakai tipe DIAGRAM HANYA bila ada pemicu eksplisit",
            "CHART -- HANYA kalau pengguna minta",
            "QUIZ -- kalau pengguna minta",
            "They are not decoration",
            "JANGAN pakai artifact diagram, seberapa pun",
        ):
            self.assertNotIn(obsolete, system)
        self.assertIn("RICH CAPABILITY COMPLETION CHECKS", system)
        self.assertIn("SETIAP opsi WAJIB mempunyai", system)
        self.assertIn("maksimal SATU putaran", system)
        self.assertNotIn("Assume the user is a beginner", system)
        self.assertIn("Follow reading_level from the response plan", system)

    def test_depth_legacy_preserves_static_policy_and_version(self) -> None:
        with patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"}):
            result = _build("Bagaimana alur login dengan JWT?")
        self.assertEqual(result.prompt_version, PROMPT_TARGET_VERSION)
        self.assertEqual(result.prompt_hash, compute_prompt_target_hash(depth_policy="legacy"))
        self.assertIn(BASE_SYSTEM_PROMPT, result.system_instruction)
        self.assertIn(DYNAMIC_SYSTEM_INSTRUCTION, result.system_instruction)
        self.assertNotIn("RICH CAPABILITY COMPLETION CHECKS", result.system_instruction)

    def test_only_immediate_structured_ask_response_prevents_reask(self) -> None:
        answered = {"role": "user", "parts": [{"functionResponse": {
            "name": "ask_user_question", "response": {"choice": "skip"},
        }}]}
        self.assertTrue(_history_answers_ask_user([answered]))
        self.assertTrue(_history_answers_ask_user([
            {"role": "function", "name": "ask_user_question", "content": "1 jam"},
        ]))
        self.assertFalse(_history_answers_ask_user([]))
        self.assertFalse(_history_answers_ask_user([
            {"role": "user", "text": json.dumps(answered)},
        ]))
        self.assertFalse(_history_answers_ask_user([
            answered, {"role": "assistant", "text": "Rencana selesai."},
        ]))
        result = build_prompt(
            message="Buatkan rencana belajar Python untuk pemula",
            route=_route(), context=ContextResult(recent_history=[answered]),
        )
        self.assertEqual(result.response_plan.clarify_policy, "never")

    def test_target_removes_legacy_mechanical_rules(self) -> None:
        self.assertIn("STRUKTUR JAWABAN", LEGACY_BASE_SYSTEM_PROMPT)
        self.assertNotIn("STRUKTUR JAWABAN", BASE_SYSTEM_PROMPT)
        self.assertNotIn(">250", BASE_SYSTEM_PROMPT)
        self.assertNotIn(">250", DYNAMIC_SYSTEM_INSTRUCTION)
        self.assertNotIn("Penutup (HANYA", BASE_SYSTEM_PROMPT)

    def test_target_encodes_core_response_policy(self) -> None:
        required = (
            "Chat is the default even for long explanations",
            "not merely because text is long",
            "Do not add generic",
            "Do not reveal chain-of-thought",
            "A request to be brief changes wording, not truth",
            "never a bold line as a heading",
            "Assume the user is a beginner",
        )
        for fragment in required:
            self.assertIn(fragment, BASE_SYSTEM_PROMPT)

    def test_prompt_contains_plan_before_runtime_guidance(self) -> None:
        result = _build(
            "Apa masalahnya? Di mana masalahnya berada? Bagaimana memperbaikinya?"
        )
        system = result.system_instruction
        self.assertIsNotNone(result.response_plan)
        self.assertEqual(result.prompt_version, RICH_PROMPT_TARGET_VERSION)
        self.assertEqual(result.prompt_hash, compute_prompt_target_hash())
        self.assertLess(system.index("INTERNAL RESPONSE PLAN"), system.index("RUNTIME GUIDANCE"))
        self.assertIn("Q1:", system)
        self.assertIn("Q2:", system)
        self.assertIn("Q3:", system)

    def test_feature_flag_restores_legacy_base_and_disables_plan(self) -> None:
        with patch.dict(os.environ, {"AI_RESPONSE_PLANNER_ENABLED": "false"}):
            result = _build("Apa hukum Newton pertama?")
        self.assertIsNone(result.response_plan)
        self.assertIsNone(result.prompt_version)
        self.assertIsNone(result.prompt_hash)
        self.assertIn("STRUKTUR JAWABAN", result.system_instruction)
        self.assertNotIn("INTERNAL RESPONSE PLAN", result.system_instruction)

    def test_prompt_manifest_matches_frozen_target(self) -> None:
        payload = json.loads(MANIFEST.read_text(encoding="utf-8"))
        self.assertEqual(payload["prompt_version"], PROMPT_TARGET_VERSION)
        self.assertEqual(payload["prompt_hash"], compute_prompt_target_hash(depth_policy="legacy"))
        self.assertEqual(payload["target_base_chars"], len(BASE_SYSTEM_PROMPT))
        self.assertEqual(payload["legacy_base_chars"], len(LEGACY_BASE_SYSTEM_PROMPT))

    def test_file_context_marks_empty_instruction(self) -> None:
        empty = _format_file_context(
            FileContext(available=True, name="a.txt", mime_type="text/plain", instruction="")
        )
        filled = _format_file_context(
            FileContext(
                available=True,
                name="a.txt",
                mime_type="text/plain",
                instruction="ringkas",
            )
        )
        self.assertIn("without any message", empty)
        self.assertIn("File instruction: ringkas", filled)

    def test_web_search_image_rules_are_preserved(self) -> None:
        system = _build("Berita AI terbaru").system_instruction
        self.assertIn("include_images=true ONLY when", system)
        self.assertIn("news, trends, statistics, scores", system)
        self.assertIn("cite the claims it supports inline", system)


if __name__ == "__main__":
    unittest.main()
