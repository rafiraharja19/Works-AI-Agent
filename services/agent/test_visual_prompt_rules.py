"""Tes aturan VISUAL EXPLANATION di prompt (Phase 154, tanpa API).

Jalankan: python Backend/ai/test_visual_prompt_rules.py
"""

import re
import unittest

from prompt_builder import BASE_SYSTEM_PROMPT, DYNAMIC_SYSTEM_INSTRUCTION, build_prompt
from schemas import ContextResult, RouteResult

ROUTE = RouteResult(intent="general", complexity="standard", model="m")

SECTION_START = "VISUAL EXPLANATION\n\n- Trigger"
SECTION_END = "ARTIFACT PROTOCOLS"


def visual_section() -> str:
    """Blok ada di DYNAMIC_SYSTEM_INSTRUCTION (BASE harus tetap lebih pendek dari prompt legacy)."""

    start = DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_START)
    return DYNAMIC_SYSTEM_INSTRUCTION[start : DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_END)]


def example_blocks() -> list[str]:
    return re.findall(r"```text\n(.*?)\n```", visual_section(), re.S)


class VisualPromptRuleTests(unittest.TestCase):
    def test_section_precedes_artifact_protocols_and_base_points_to_it(self):
        self.assertLess(DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_START), DYNAMIC_SYSTEM_INSTRUCTION.index(SECTION_END))
        self.assertNotIn("VISUAL EXPLANATION\n\n", BASE_SYSTEM_PROMPT)
        self.assertIn("rules are in VISUAL", BASE_SYSTEM_PROMPT)

    def test_old_46_column_rule_is_gone(self):
        self.assertNotIn("46 characters", BASE_SYSTEM_PROMPT + DYNAMIC_SYSTEM_INSTRUCTION)

    def test_core_rules_present(self):
        section = visual_section()
        for fragment in (
            "one visual per concept",
            "at most four per\n  answer",
            "70 columns and never exceed 80",
            "never exceed 32",
            "is NOT a default",
            "DEFAULT picture",
            "same structure in both forms",
            "Mermaid diagram artifact",
            "Works data lookup",
            "simple definition",
        ):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, section)

    def test_diagram_artifact_rule_still_exists(self):
        self.assertIn("3. DIAGRAM", DYNAMIC_SYSTEM_INSTRUCTION)

    def test_diagram_artifact_needs_a_clear_trigger(self):
        # Fase 21.4 (keputusan pemilik): teks legacy dilonggarkan -- pemicu jelas atau struktur besar, bukan lagi "HANYA eksplisit".
        start = DYNAMIC_SYSTEM_INSTRUCTION.index("3. DIAGRAM")
        block = DYNAMIC_SYSTEM_INSTRUCTION[start : DYNAMIC_SYSTEM_INSTRUCTION.index("4. DOCUMENT")]
        for fragment in ("bila ada pemicu yang jelas", "diunduh", "diagram Mermaid untuk penjelasan ini", "8 node", '"-->"'):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, block)
        for gone in ("percabangan konkret", "yang memang punya percabangan"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, block)

    def test_examples_exist_and_follow_own_rules(self):
        blocks = example_blocks()
        self.assertEqual(len(blocks), 4)
        allowed_unicode = set("─│┌┐└┘├┬┴→↓▼")
        for block in blocks:
            lines = block.split("\n")
            with self.subTest(block=lines[0]):
                self.assertLessEqual(max(len(line) for line in lines), 70)
                self.assertLessEqual(len(lines), 24)
                self.assertNotIn("\t", block)
                self.assertTrue(all(ord(ch) < 128 or ch in allowed_unicode for ch in block))

    def test_old_two_visual_limit_and_branch_artifact_default_are_gone(self):
        section = visual_section()
        for fragment in ("exactly ONE visual", "never more than two per answer", "at most about 14", "3 boxes side by side"):
            with self.subTest(fragment=fragment):
                self.assertNotIn(fragment, section)

    def test_closed_box_example_has_equal_line_widths(self):
        box = next(b for b in example_blocks() if "Data valid?" in b)
        lines = box.split("\n")
        box_lines = lines[0:3] + lines[4:7]
        self.assertEqual(len({len(line) for line in box_lines}), 1)

    def test_message_flow_example_has_no_lifelines_and_aligned_columns(self):
        flow = next(b for b in example_blocks() if "Browser" in b)
        lines = flow.split("\n")
        self.assertNotIn("|", flow)
        self.assertEqual(len({line.index("-->") for line in lines}), 1)
        self.assertEqual(len({line.index(" : ") for line in lines}), 1)

    def test_rules_forbid_lifelines_tables_and_odd_symbols(self):
        section = visual_section()
        for fragment in ("never draw vertical lifelines", "always go in a Markdown table", "no other symbols"):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, section)

    def test_tree_example_children_hang_from_connectors(self):
        tree = next(b for b in example_blocks() if "[10 | 20]" in b)
        lines = tree.split("\n")
        connector_cols = [i for i, ch in enumerate(lines[1]) if ch == "+"]
        self.assertEqual(connector_cols, [8, 19, 30])
        self.assertEqual([i for i, ch in enumerate(lines[2]) if ch == "|"], connector_cols)
        for col, child in zip(connector_cols, ("[3 | 7]", "[12 | 15]", "[25 | 30]")):
            start = lines[3].index(child)
            self.assertAlmostEqual(start + len(child) // 2, col, delta=1)

    def test_prompt_reaches_system_instruction(self):
        context = ContextResult(recent_history=[], current_intent="general", summary=None)
        result = build_prompt(message="Jelaskan cara kerja B-tree", route=ROUTE, context=context)
        self.assertIn("VISUAL EXPLANATION", result.system_instruction)
        self.assertIn("never exceed 80", result.system_instruction)
        self.assertIn("never exceed 32", result.system_instruction)


if __name__ == "__main__":
    unittest.main()
