"""Tes sintetis metrik dan gerbang probe Phase 204; tidak memakai API/DB."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "evaluation"))

from physical_metrics import APPROVED_GLYPHS, analyse_physical_answer  # noqa: E402
import physical_probe  # noqa: E402


GOOD = "```text\nPenampang pipa\n█ ○ → udara\n█ = dinding; ○ = rongga; → = aliran udara\ntidak berskala\n```"


class PhysicalMetricTests(unittest.TestCase):
    def test_positive_shading_legend_scale_and_view(self):
        metrics = analyse_physical_answer(GOOD)
        self.assertEqual(metrics["text_blocks"], 1)
        block = metrics["blocks"][0]
        self.assertEqual(block["lines"], 4)
        self.assertTrue(block["has_legend"])
        self.assertTrue(block["has_not_to_scale"])
        self.assertTrue(block["has_view_label"])
        self.assertTrue(block["uses_shading"])
        self.assertEqual(block["bad_glyphs"], [])

    def test_negative_block_reports_missing_contract_and_bad_glyphs(self):
        metrics = analyse_physical_answer("```text\nisi\n◆ ◇ ◀ ▶ ⇒ 😀 漢\n```")
        block = metrics["blocks"][0]
        self.assertFalse(block["has_legend"])
        self.assertFalse(block["has_not_to_scale"])
        self.assertFalse(block["has_view_label"])
        self.assertFalse(block["uses_shading"])
        for char in "◆◇◀▶⇒😀漢":
            self.assertIn(char, block["bad_glyphs"])

    def test_approved_glyphs_and_printable_ascii_are_accepted(self):
        ascii_printable = "".join(chr(code) for code in range(32, 127))
        metrics = analyse_physical_answer(f"```text\nDiagram\n{APPROVED_GLYPHS}\n{ascii_printable}\n```")
        self.assertEqual(metrics["bad_glyphs"], [])

    def test_display_width_cjk_combining_and_tab(self):
        metrics = analyse_physical_answer("```text\n漢字x\na\tb\ne\u0301\n```")
        self.assertEqual(metrics["blocks"][0]["max_cols"], 9)
        self.assertIn("\t", metrics["bad_glyphs"])
        cjk = analyse_physical_answer("```text\n" + "漢" * 41 + "\n```")
        self.assertEqual(cjk["max_cols"], 82)

    def test_first_nonempty_line_and_english_case_insensitive(self):
        metrics = analyse_physical_answer("~~~TEXT title=x\n\nSIDE VIEW\n# = wall\nNOT TO SCALE\n~~~")
        block = metrics["blocks"][0]
        self.assertEqual(block["first_line"], "SIDE VIEW")
        self.assertTrue(block["has_view_label"])
        self.assertTrue(block["has_legend"])
        self.assertTrue(block["has_not_to_scale"])
        self.assertFalse(analyse_physical_answer("```text\nisi\nPenampang\n```")["blocks"][0]["has_view_label"])

    def test_nontext_fences_and_empty_prose_do_not_count(self):
        for text in ("Tanpa gambar.", "```python\nprint('x')\n```", "```\nPenampang\n```"):
            with self.subTest(text=text):
                metrics = analyse_physical_answer(text)
                self.assertEqual(metrics["text_blocks"], 0)
                self.assertEqual(metrics["max_cols"], 0)
                self.assertEqual(metrics["blocks"], [])

    def test_empty_text_block_has_no_view_or_legend(self):
        block = analyse_physical_answer("```text\n```")["blocks"][0]
        self.assertEqual(block["lines"], 0)
        self.assertEqual(block["max_cols"], 0)
        self.assertFalse(block["has_view_label"])
        self.assertFalse(block["has_legend"])

    def test_duplicate_first_lines_are_diagnostic_without_limit(self):
        metrics = analyse_physical_answer("\n\n".join([GOOD] * 6))
        self.assertEqual(metrics["text_blocks"], 6)
        self.assertEqual(metrics["duplicate_view_blocks"], 5)
        self.assertEqual(metrics["duplicate_views"], {"Penampang pipa": 6})


class PhysicalProbeTests(unittest.TestCase):
    @staticmethod
    def _records():
        # Kelompok wujud tempat nyata wajib membawa foto (frame done.images); skema boleh menyertai.
        photo_frames = '[{"type": "done", "images": [{"url": "https://contoh.test/a.jpg"}]}]'
        return [
            physical_probe._record(
                prompt_id, 0, group, prompt,
                GOOD if group == "physical" else "Jawaban tanpa ilustrasi.",
                frames=photo_frames if group == "appearance" else "",
            )
            for prompt_id, group, prompt in physical_probe.CORPUS
        ]

    def test_complete_positive_corpus_passes(self):
        result = physical_probe.evaluate(self._records())
        self.assertTrue(result["passed"])
        self.assertEqual(result["numbers"]["physical_answers"], 10)
        self.assertEqual(result["numbers"]["exception_answers"], 3)
        self.assertEqual(result["numbers"]["appearance_photo_rate"], 1.0)

    def test_appearance_without_photo_fails_but_schematic_is_allowed(self):
        records = self._records()
        appearance = [record for record in records if record["group"] == "appearance"]
        appearance[0]["metrics"] = analyse_physical_answer(GOOD)
        self.assertTrue(physical_probe.evaluate(records)["checks"]["appearance_photo_rate"], "skema + foto boleh")
        appearance[1]["photos"] = False
        self.assertFalse(physical_probe.evaluate(records)["checks"]["appearance_photo_rate"])

    def test_ninety_percent_physical_boundary_and_empty_denominator(self):
        records = self._records()
        records[0]["metrics"] = analyse_physical_answer("Penjelasan tanpa gambar.")
        self.assertTrue(physical_probe.evaluate(records)["passed"])
        for record in records:
            record["metrics"] = analyse_physical_answer("Tanpa gambar.")
        result = physical_probe.evaluate(records)
        self.assertFalse(result["passed"])
        self.assertIsNone(result["numbers"]["physical_legend_rate"])
        self.assertIsNone(result["numbers"]["clean_glyph_rate"])
        self.assertFalse(result["checks"]["physical_legend_rate"])
        self.assertFalse(physical_probe.evaluate([])["passed"])

    def test_bad_glyph_and_width_in_software_count_for_all_block_gates(self):
        records = self._records()
        records[10]["metrics"] = analyse_physical_answer("```text\n" + "◆" * 81 + "\n```")
        result = physical_probe.evaluate(records)
        self.assertEqual(result["numbers"]["all_text_blocks"], 11)
        self.assertFalse(result["checks"]["clean_glyph_rate"])
        # Satu pelanggaran lebar dari 11 masih memenuhi 90%; dua tidak.
        self.assertTrue(result["checks"]["width_rate"])
        records[11]["metrics"] = analyse_physical_answer("```text\n" + "x" * 81 + "\n```")
        self.assertFalse(physical_probe.evaluate(records)["checks"]["width_rate"])

    def test_missing_duplicate_failed_and_wrong_group_records_fail(self):
        base = self._records()
        self.assertFalse(physical_probe.evaluate(base[:-1])["checks"]["complete_corpus"])
        self.assertFalse(physical_probe.evaluate(base + [base[0]])["checks"]["complete_corpus"])
        base[0]["failed"] = True
        self.assertFalse(physical_probe.evaluate(base)["passed"])
        base[0]["failed"] = False
        base[0]["group"] = "software"
        self.assertFalse(physical_probe.evaluate(base)["checks"]["complete_corpus"])
        with self.assertRaises(ValueError):
            physical_probe.evaluate([], expected_runs=0)

    def test_exceptions_must_have_no_text_and_physical_blocks_are_conservative(self):
        records = self._records()
        records[-1]["metrics"] = analyse_physical_answer(GOOD)
        self.assertFalse(physical_probe.evaluate(records)["checks"]["exception_no_text_rate"])
        records = self._records()
        records[0]["metrics"] = analyse_physical_answer(GOOD + "\n\n```text\nTanpa label dan legenda\n██\n```")
        result = physical_probe.evaluate(records)
        self.assertEqual(result["numbers"]["physical_blocks"], 11)
        self.assertAlmostEqual(result["numbers"]["physical_legend_rate"], 10 / 11)

    def test_duplicate_views_are_reported_per_answer(self):
        records = self._records()
        records[0]["metrics"] = analyse_physical_answer(GOOD + "\n\n" + GOOD)
        result = physical_probe.evaluate(records)
        self.assertTrue(result["passed"])
        self.assertEqual(result["numbers"]["duplicate_view_blocks"], 1)
        self.assertEqual(result["duplicate_view_answers"][0]["id"], "ac")

    def test_reanalyze_preserves_failures_and_does_not_call_api(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder)
            (out / "ac_0.md").write_text(GOOD, encoding="utf-8")
            (out / "kulkas_0.md").write_text("", encoding="utf-8")
            (out / "rice_cooker_1.md").write_text(GOOD, encoding="utf-8")
            (out / "report.md").write_text(GOOD, encoding="utf-8")
            (out / "unknown_0.md").write_text(GOOD, encoding="utf-8")
            records = physical_probe._reanalyze(out)
            self.assertEqual(len(records), 3)
            self.assertTrue(next(record for record in records if record["id"] == "kulkas")["failed"])
            result = physical_probe.evaluate(records, expected_runs=2)
            self.assertFalse(result["passed"])
            self.assertEqual(len(result["missing_records"]), 31)


class LegendRequirementTests(unittest.TestCase):
    """Attempt 2: legenda wajib hanya untuk simbol isian/bentuk."""

    def test_box_lines_and_labelled_arrows_do_not_need_legend(self):
        text = "```text\nPenampang rem\n┌──┐\n│ A │ → tekanan\n└──┘\ntidak berskala\n```"
        block = analyse_physical_answer(text)["blocks"][0]
        self.assertFalse(block["needs_legend"])

    def test_fill_and_shape_symbols_need_legend(self):
        for glyph in "█▓▒░■□○●•":
            with self.subTest(glyph=glyph):
                text = f"```text\nPenampang\n{glyph}{glyph}\ntidak berskala\n```"
                self.assertTrue(analyse_physical_answer(text)["blocks"][0]["needs_legend"])


if __name__ == "__main__":
    unittest.main()
