"""Deterministic prompt-builder checks; no API or database access."""

import unittest

from prompt_builder import BASE_SYSTEM_PROMPT, LEGACY_BASE_SYSTEM_PROMPT, build_prompt
from schemas import ContextResult, FileContext, RAGResult, RouteResult


def _route(intent: str = "GENERAL_KNOWLEDGE", complexity: str = "LOW") -> RouteResult:
    return RouteResult(
        intent=intent,
        complexity=complexity,
        needs_works_data=False,
        model="gemini-3.1-flash-lite-preview",
    )


def _build(message: str, *, file_context: FileContext | None = None):
    return build_prompt(
        message=message,
        route=_route("FILE_ANALYSIS" if file_context else "GENERAL_KNOWLEDGE"),
        context=ContextResult(recent_history=[]),
        rag_result=RAGResult(source=None, data=[], found=False),
        file_context=file_context,
    )


class PromptBuilderTests(unittest.TestCase):
    def test_brief_request_keeps_chat_mode_without_headings(self) -> None:
        result = _build("Jelaskan inflasi dalam satu kalimat saja.")
        plan = result.response_plan
        self.assertIsNotNone(plan)
        self.assertEqual(plan.detail_profile, "brief")
        self.assertEqual(plan.output_mode, "chat")
        self.assertFalse(plan.use_headings)

    def test_inherently_current_request_requires_web(self) -> None:
        result = _build("Siapa CEO Microsoft?")
        plan = result.response_plan
        self.assertEqual(plan.currentness, "current_required")
        self.assertTrue(plan.requires_web_search)
        self.assertIn("Use web_search", result.system_instruction)

    def test_detailed_multi_part_request_has_material_parts(self) -> None:
        result = _build(
            "Jelaskan secara detail: Apa masalahnya? Di mana letaknya? Bagaimana langkah perbaikannya?"
        )
        plan = result.response_plan
        self.assertEqual(plan.detail_profile, "detailed")
        self.assertEqual(len(plan.subquestions), 3)
        self.assertTrue(plan.use_headings)
        self.assertTrue(plan.include_conclusion)

    def test_file_request_requires_file_and_extraction_section(self) -> None:
        result = _build(
            "Analisis data pada file ini.",
            file_context=FileContext(
                available=True,
                name="data.pdf",
                mime_type="application/pdf",
                instruction="Analisis data pada file ini.",
            ),
        )
        plan = result.response_plan
        self.assertTrue(plan.requires_file)
        self.assertIn("extracted_data", plan.optional_sections)
        self.assertIn("data.pdf", result.system_instruction)

    def test_target_base_is_smaller_than_legacy_base(self) -> None:
        self.assertLess(len(BASE_SYSTEM_PROMPT), len(LEGACY_BASE_SYSTEM_PROMPT))

    def test_contents_preserve_latest_message(self) -> None:
        result = _build("Apa itu opportunity cost?")
        self.assertEqual(result.contents[-1]["role"], "user")
        self.assertEqual(result.contents[-1]["text"], "Apa itu opportunity cost?")


if __name__ == "__main__":
    unittest.main()
