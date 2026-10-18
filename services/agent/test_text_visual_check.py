"""Tes pemeriksa visual teks Phase 206 (tanpa API).

Jalankan: python -m unittest test_text_visual_check
"""

import unittest

from prompt_builder import DYNAMIC_SYSTEM_INSTRUCTION
from response_telemetry import ResponseTelemetry
from text_visual_check import display_width, measure_text_visuals

FENCE = "`" * 3


def block(body: str, language: str = "text") -> str:
    return f"{FENCE}{language}\n{body}\n{FENCE}"


class TextVisualCheckTests(unittest.TestCase):
    def test_counts_only_text_fences(self):
        answer = "Intro\n\n" + block("A --> B") + "\n\n" + block("print(1)", "python") + "\n\n" + block("x", "")
        result = measure_text_visuals(answer)
        self.assertEqual(result["blocks"], 1)
        self.assertEqual(result["max_columns"], 7)

    def test_width_lines_and_tabs(self):
        wide = block("x" * 81)
        tall = block("\n".join(["baris"] * 33))
        tabbed = block("a\tb")
        result = measure_text_visuals("\n\n".join([wide, tall, tabbed]))
        self.assertEqual(result["over_80_columns"], 1)
        self.assertEqual(result["over_32_lines"], 1)
        self.assertEqual(result["tab_blocks"], 1)
        self.assertEqual(display_width("漢字"), 4)

    def test_glyphs_and_legend(self):
        good = block("Penampang\n█○█\n█ = logam\n○ = rongga\ntidak berskala")
        no_legend = block("Penampang\n███")
        bad = block("A ◆ B\nC ⇒ D")
        result = measure_text_visuals("\n\n".join([good, no_legend, bad]))
        self.assertEqual(result["shaded_blocks"], 2)
        self.assertEqual(result["legend_missing"], 1)
        self.assertEqual(result["bad_glyph_blocks"], 1)

    def test_empty_answer(self):
        self.assertEqual(measure_text_visuals("")["blocks"], 0)

    def test_telemetry_payload_has_counts_but_no_content(self):
        telemetry = ResponseTelemetry(enabled=True)
        answer = block("RAHASIA-ISI\n" + "x" * 90)
        telemetry.mark_final(answer)
        payload = telemetry.to_payload()
        self.assertEqual(payload["text_visuals"]["blocks"], 1)
        self.assertEqual(payload["text_visuals"]["over_80_columns"], 1)
        self.assertNotIn("RAHASIA-ISI", str(payload))

    def test_prompt_phase_210_rules(self):
        code_section = DYNAMIC_SYSTEM_INSTRUCTION[
            DYNAMIC_SYSTEM_INSTRUCTION.index("CODE BLOCKS") : DYNAMIC_SYSTEM_INSTRUCTION.index("PHYSICAL ILLUSTRATIONS")
        ]
        for fragment in ("`python {3,5-7}`", "never on every block", "<!DOCTYPE html>", "has a viewBox"):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, code_section)
        for fragment in ("Waveform or timing diagram", "Venn or set diagram"):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, DYNAMIC_SYSTEM_INSTRUCTION)

    def test_prompt_stacks_wide_branches(self):
        self.assertIn("otherwise stack the branches vertically", DYNAMIC_SYSTEM_INSTRUCTION)
        self.assertIn("only while the widest line stays within 70", DYNAMIC_SYSTEM_INSTRUCTION)


if __name__ == "__main__":
    unittest.main()
