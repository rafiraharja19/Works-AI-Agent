"""Tes kontrak CODE BLOCKS di prompt (Phase 201, tanpa API)."""

import unittest

from prompt_builder import BASE_SYSTEM_PROMPT, DYNAMIC_SYSTEM_INSTRUCTION, build_prompt
from schemas import ContextResult, RAGResult, RouteResult


SECTION_START = "CODE BLOCKS"
SECTION_END = "PHYSICAL ILLUSTRATIONS"


def code_block_section() -> str:
    start = DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_START)
    end = DYNAMIC_SYSTEM_INSTRUCTION.index("\n" + SECTION_END + "\n", start)
    return DYNAMIC_SYSTEM_INSTRUCTION[start:end]


def _build(message: str):
    route = RouteResult(
        intent="GENERAL_KNOWLEDGE",
        complexity="LOW",
        needs_works_data=False,
        model="gemini-3.1-flash-lite-preview",
    )
    return build_prompt(
        message=message,
        route=route,
        context=ContextResult(recent_history=[]),
        rag_result=RAGResult(source=None, data=[], found=False),
    )


class CodeBlockPromptRuleTests(unittest.TestCase):
    def test_section_starts_dynamic_before_visual_and_is_not_in_base(self):
        self.assertTrue(DYNAMIC_SYSTEM_INSTRUCTION.startswith("CODE BLOCKS\n\n"))
        self.assertLess(
            DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_START),
            DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_END),
        )
        self.assertNotIn(SECTION_START, BASE_SYSTEM_PROMPT)

    def test_required_contract_fragments_are_present(self):
        section = code_block_section()
        for fragment in (
            '"output"',
            '"error"',
            '"console"',
            '"YOUR_API_KEY"',
            'title="',
            '"diff"',
            '"before"',
            '"after"',
            '"tree"',
            "80 lines",
            'no "$" or "PS>" prompt',
        ):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, section)

    def test_concrete_examples_use_output_titles_and_diff_not_text(self):
        section = code_block_section()
        self.assertIn("Contoh output:\n```output\n", section)
        self.assertIn('```python title="settings.py"\n', section)
        self.assertIn('```python title="display.py"\n', section)
        self.assertIn("```diff\n", section)
        self.assertNotIn("```text", section)

    def test_build_prompt_includes_code_block_contract(self):
        result = _build("Tuliskan fungsi Python untuk menjumlahkan dua angka")
        self.assertIn("CODE BLOCKS", result.system_instruction)
        self.assertIn('"YOUR_API_KEY"', result.system_instruction)


if __name__ == "__main__":
    unittest.main()
