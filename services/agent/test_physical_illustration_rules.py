"""Tes kontrak ilustrasi fisik dan visual tambahan Phase 204, tanpa API."""

import re
import unittest

from prompt_builder import BASE_SYSTEM_PROMPT, DYNAMIC_SYSTEM_INSTRUCTION, build_prompt
from schemas import ContextResult, RouteResult


APPROVED_GLYPHS = "─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬█▓▒░▀▄■□○●•▲▼◄►→←↑↓↔↕╱╲·×⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋"
GLYPH_GROUPS = (
    "─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼",
    "═ ║ ╔ ╗ ╚ ╝ ╠ ╣ ╦ ╩ ╬",
    "█ ▓ ▒ ░ ▀ ▄",
    "■ □ ○ ● • ▲ ▼ ◄ ►",
    "→ ← ↑ ↓ ↔ ↕",
    "╱ ╲ · ×",
    "⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ⁺ ⁻ ₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉ ₊ ₋",
)


def physical_section() -> str:
    start = DYNAMIC_SYSTEM_INSTRUCTION.index("\nPHYSICAL ILLUSTRATIONS\n")
    end = DYNAMIC_SYSTEM_INSTRUCTION.index("\nVISUAL EXPLANATION\n", start)
    return DYNAMIC_SYSTEM_INSTRUCTION[start:end]


def visual_section() -> str:
    start = DYNAMIC_SYSTEM_INSTRUCTION.index("VISUAL EXPLANATION\n\n- Trigger")
    return DYNAMIC_SYSTEM_INSTRUCTION[start:DYNAMIC_SYSTEM_INSTRUCTION.index("\nARTIFACT PROTOCOLS\n", start)]


class PhysicalIllustrationRuleTests(unittest.TestCase):
    def test_section_order_and_scope(self):
        self.assertTrue(DYNAMIC_SYSTEM_INSTRUCTION.startswith("CODE BLOCKS\n\n"))
        self.assertLess(DYNAMIC_SYSTEM_INSTRUCTION.index("CODE BLOCKS\n"),
                        DYNAMIC_SYSTEM_INSTRUCTION.index("\nPHYSICAL ILLUSTRATIONS\n"))
        self.assertLess(DYNAMIC_SYSTEM_INSTRUCTION.index("\nPHYSICAL ILLUSTRATIONS\n"),
                        DYNAMIC_SYSTEM_INSTRUCTION.index("\nVISUAL EXPLANATION\n"))
        self.assertNotIn("PHYSICAL ILLUSTRATIONS", BASE_SYSTEM_PROMPT)

    def test_required_rules_and_entire_glyph_list(self):
        section = physical_section()
        for fragment in (
            "by default, without a request", "No fixed limit", "per answer or conversation",
            "cross-section", "deformation", "vibration", "legend", "tidak berskala",
            "not to scale", "image search", "ASCII printable", "◆ ◇ ◀ ▶ ⇒",
            "Never\n  draw the same structure or view twice", "multi-panel block",
            "do not count toward the four-block limit", "70 columns", "80 columns",
            "32 lines", "spaces only, no tabs", "EVERY fill pattern and shape symbol", "box lines need no legend",
            "Every arrow needs either a short label", "real direction of the flow", "gets NO drawing at all", "seperti apa bentuk", "real dimensions",
            "every line has exactly the same width",
            *GLYPH_GROUPS,
        ):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, section)

    def test_examples_are_two_valid_short_blocks(self):
        blocks = re.findall(r"^```text\n(.*?)\n```$", physical_section(), re.M | re.S)
        self.assertEqual(len(blocks), 2)
        for block in blocks:
            lines = block.splitlines()
            with self.subTest(view=lines[0]):
                self.assertLessEqual(max(map(len, lines)), 60)
                self.assertLessEqual(len(lines), 14)
                self.assertNotIn("\t", block)
                self.assertTrue(all(ch in "\n\r" or 32 <= ord(ch) <= 126 or ch in APPROVED_GLYPHS
                                    for ch in block))
                self.assertTrue(lines[0].startswith(("Penampang", "Tampak")))
                self.assertEqual(lines[-1], "tidak berskala")
                self.assertRegex(block, r"(?m)^\s*\S{1,3}\s*=\s*\S")
                for symbol in set(block) & set(APPROVED_GLYPHS):
                    self.assertRegex(block, rf"(?m)^\s*{re.escape(symbol)}\s*=\s*\S")
        self.assertIn("█", blocks[0])
        self.assertIn("○", blocks[0])
        self.assertIn("masuk →", blocks[1])
        self.assertIn("→ keluar", blocks[1])
        self.assertIn("aliran udara", blocks[1])

    def test_visual_exceptions_and_additional_forms(self):
        section = visual_section()
        for fragment in (
            "Physical illustrations follow PHYSICAL ILLUSTRATIONS and are not limited by",
            "the four-block cap or by the small symbol set here", "legend line inside the block",
            "Gantt (text)", "parallel dated activities", "simple\n  list of dates stays a table",
            "Swimlane (text)", "two or more roles with handoffs", "Wireframe/layout (text)",
            "floor plan", "use one block", "boxes open on the right", "[label] style",
            "bar, histogram, sparkline, heatmap", "explicitly asks", "ASCII, text, or terminal chart",
            "numbers go in a Markdown table or the chart artifact",
        ):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, section)
        self.assertEqual(len(re.findall(r"^```text\n", section, re.M)), 4)

    def test_build_prompt_includes_physical_and_image_guidance(self):
        route = RouteResult(intent="general", complexity="standard", needs_tasKU_data=False, model="m")
        result = build_prompt(message="Bagaimana cara kerja AC?", route=route,
                              context=ContextResult(recent_history=[]))
        self.assertIn("PHYSICAL ILLUSTRATIONS", result.system_instruction)
        self.assertIn("Do NOT set include_images just to explain how a device, organ, or mechanism works",
                      result.system_instruction)
        self.assertIn("photos are only for what the real thing looks like", result.system_instruction)


if __name__ == "__main__":
    unittest.main()
