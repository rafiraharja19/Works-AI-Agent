"""Tes metrik visual (Phase 155, tanpa API/DB).

Jalankan: python Backend/ai/test_visual_probe_metrics.py
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "evaluation"))

from visual_metrics import analyse_text, evaluate, has_misaligned_boxes  # noqa: E402

TREE = "Pohonnya:\n\n```text\n   [10 | 20]\n   +----+----+\n   |         |\n[3|7]    [25|30]\n```\n\nPenjelasan panjang setelah blok yang jelas bukan lampiran."
SEQ = "## A\n\n```text\nBrowser   Server\n   |-- login -->|\n   |<-- token --|\n```\n\n## B\n\nTeks lagi yang cukup panjang untuk bukan akhir jawaban."
LOG = "```text\nERROR 2026-01-01 gagal konek\nINFO ok\n```"
PY = "```python\nprint('x')\n```"


class AnalyseTests(unittest.TestCase):
    def test_visual_block_detected_with_width_and_placement(self):
        m = analyse_text(TREE)
        self.assertEqual(m.visual_count, 1)
        block = m.blocks[0]
        self.assertTrue(block.is_visual)
        self.assertEqual(block.max_width, 16)
        self.assertFalse(block.at_end)

    def test_slash_drawn_tree_is_a_visual(self):
        tree = "Ilustrasi:\n\n```text\n          [ 20 | 40 ]\n         /     |     \\\n   [10|15]  [25|30]  [50|60]\n```\n\nPenjelasan lanjutan yang cukup panjang supaya bukan akhir."
        self.assertEqual(analyse_text(tree).visual_count, 1)

    def test_plain_log_and_code_are_not_visuals(self):
        self.assertEqual(analyse_text(LOG).visual_count, 0)
        self.assertEqual(analyse_text(PY).visual_count, 0)

    def test_block_at_end_of_answer_is_flagged(self):
        m = analyse_text("Lihat:\n\n```text\nA --> B\n```\n")
        self.assertTrue(m.blocks[0].at_end)

    def test_diagram_artifact_counts_as_visual(self):
        self.assertEqual(analyse_text("teks", '{"type": "artifacts", "artifacts": [{"type": "diagram"}]}').visual_count, 1)
        self.assertEqual(analyse_text('x <artifact type="diagram" title="t">graph TD</artifact>').visual_count, 1)

    def test_visuals_per_section(self):
        two = "## S\n\n```text\nA --> B\n```\n\nlalu\n\n```text\nC --> D\n```\n\nakhir yang cukup panjang untuk bukan akhir sama sekali."
        self.assertEqual(analyse_text(two).max_visuals_in_section, 2)
        self.assertEqual(analyse_text(SEQ).max_visuals_in_section, 1)

    def test_width_uses_display_width(self):
        m = analyse_text("```text\nああ --> B\n```")
        self.assertEqual(m.blocks[0].max_width, 4 + 6)


class QualityMetricTests(unittest.TestCase):
    def test_value_table_drawn_in_text_block_is_flagged(self):
        table = (
            "Hasil:\n\n```text\nTahun | Bunga\n------+------\n  1   | 1.100\n```\n\n"
            "Teks penutup yang cukup panjang untuk bukan akhir jawaban."
        )
        self.assertTrue(analyse_text(table).blocks[0].table_like)

    def test_ascii_box_is_not_table_like(self):
        box = "```text\n+------------+\n|   Server   |\n+------------+\n     |\n```"
        self.assertFalse(analyse_text(box).blocks[0].table_like)

    def test_symbols_outside_allowed_set_are_flagged(self):
        self.assertTrue(analyse_text("```text\n[A] 1 --- ∞ [B] -->\n```").blocks[0].off_set_glyphs)
        self.assertFalse(analyse_text("```text\n[A] → [B] ↓\n```").blocks[0].off_set_glyphs)
        self.assertFalse(analyse_text("```text\n[Café] --> [B]\n```").blocks[0].off_set_glyphs)


class AlignmentTests(unittest.TestCase):
    def test_closed_box_with_equal_widths_is_aligned(self):
        self.assertFalse(has_misaligned_boxes(["+------+", "| Isi  |", "+------+"]))

    def test_closed_box_with_drifting_edge_is_flagged(self):
        self.assertTrue(has_misaligned_boxes(["+------+", "| Isi   |", "+------+"]))

    def test_side_by_side_unicode_boxes_with_different_row_widths_are_aligned(self):
        lines = [
            "┌──────┐    ┌───────┐",
            "│ Satu │    │ Dua   │",
            "└──────┘    └───────┘",
            "┌──────┐",
            "│ Tiga │",
            "└──────┘",
        ]
        self.assertFalse(has_misaligned_boxes(lines))

    def test_unicode_box_with_shifted_right_edge_is_misaligned(self):
        lines = ["┌──────┐", "│ Satu  │", "└──────┘"]
        self.assertTrue(has_misaligned_boxes(lines))

    def test_connector_lines_do_not_count_as_box_edges(self):
        lines = ["+------------------+", "|   Presentation   |", "+------------------+", "          |", "+----------+"]
        self.assertFalse(has_misaligned_boxes(lines))

    def test_open_boxes_with_bracket_labels_are_aligned(self):
        self.assertFalse(has_misaligned_boxes(["[A] --> [B]", "      |", "    [C]"]))


class EvaluateTests(unittest.TestCase):
    def _rec(self, group, text):
        return {"group": group, "metrics": analyse_text(text)}

    def test_all_good_passes(self):
        records = [self._rec("concept", TREE)] * 4 + [self._rec("exception", "Singkat saja."), self._rec("code", PY)]
        result = evaluate(records)
        self.assertTrue(result["passed"], result)

    def test_missing_visuals_and_leak_fail(self):
        records = [self._rec("concept", "tanpa visual")] * 4 + [self._rec("exception", TREE)]
        result = evaluate(records)
        self.assertFalse(result["checks"]["concept_visual_rate"])
        self.assertFalse(result["checks"]["exception_leaks"])
        self.assertFalse(result["passed"])

    def test_too_wide_fails_width_checks(self):
        wide = "x\n\n```text\n" + "A --> " + "B" * 90 + "\n```\n\nteks penutup yang cukup panjang untuk bukan akhir jawaban ya."
        result = evaluate([self._rec("concept", wide)] * 3)
        self.assertFalse(result["checks"]["width_le_80"])
        self.assertFalse(result["checks"]["width_le_70"])


if __name__ == "__main__":
    unittest.main()
