"""Tes kontrak ekstraksi berkas (Phase 8): fixture jelas, buram, terpotong, tabel besar, dua versi, angka konflik. Tanpa jaringan.

Jalankan: python -m unittest test_file_extraction (dari Backend/ai)
"""

import os
import unittest
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

import file_extraction as fx
from file_extraction import (
    STATUS_CONFIRMED,
    STATUS_UNCERTAIN,
    STATUS_UNREADABLE,
    build_roster,
    check_extraction,
    normalize_status,
    parse_extraction_table,
    prepare_file_turn,
    trace_inputs,
    wait_until_readable,
)
from schemas import FileContext

CLEAR = """| Data | Nilai | Status | Sumber |
|---|---|---|---|
| Pendapatan Jan | 120.000.000 | confirmed | laporan.xlsx, sheet Jan, B4 |
| Biaya Jan | 85.000.000 | confirmed | laporan.xlsx, sheet Jan, B9 |

Laba Januari = 120.000.000 - 85.000.000 = 35.000.000
"""
BLURRY = """| Data | Nilai | Status | Sumber |
|---|---|---|---|
| Pendapatan | 120.000.000 | confirmed | nota.jpg, bagian atas |
| Biaya | 85.000.000 | uncertain | nota.jpg, baris 3 |
| Pajak | 12.5?.000 | unreadable | nota.jpg, baris 5 |
"""


class ParseTests(unittest.TestCase):
    def test_status_normalisation(self):
        self.assertEqual(normalize_status("Confirmed"), STATUS_CONFIRMED)
        self.assertEqual(normalize_status("tidak terbaca"), STATUS_UNREADABLE)
        self.assertEqual(normalize_status("kurang jelas"), STATUS_UNCERTAIN)
        self.assertEqual(normalize_status("terpotong"), STATUS_UNREADABLE)
        self.assertIsNone(normalize_status("entahlah"))

    def test_parse_table_fields_and_numbers(self):
        result = parse_extraction_table(CLEAR)
        self.assertEqual([f.status for f in result.fields], [STATUS_CONFIRMED] * 2)
        self.assertEqual(result.fields[0].number, Decimal("120000000"))
        self.assertIn("B4", result.fields[0].source)

    def test_unknown_status_is_treated_as_uncertain_not_confirmed(self):
        result = parse_extraction_table("| Data | Nilai | Status | Sumber |\n|---|---|---|---|\n| x | 5 | mungkin | a.pdf hal 1 |")
        self.assertEqual(result.fields[0].status, STATUS_UNCERTAIN)
        self.assertTrue(result.warnings)

    def test_wide_table_with_domain_columns_is_parsed(self):
        # Kasus nyata (uji live Gemini): kolom bernama sesuai data, bukan "Nilai".
        text = (
            "| Produk | Jumlah | Harga (Rp) | Subtotal (Rp) | Status | Sumber |\n|:---|:---|:---|:---|:---|:---|\n"
            "| Kopi | 10 | 25.000 | 250.000 | Confirmed | penjualan.csv |\n"
            "| Teh | 4 | 18.000 | 72.000 | uncertain | penjualan.csv |"
        )
        result = parse_extraction_table(text)
        self.assertEqual(len(result.fields), 6)  # 3 sel numerik x 2 baris
        self.assertEqual({f.status for f in result.fields[:3]}, {STATUS_CONFIRMED})
        self.assertEqual({f.status for f in result.fields[3:]}, {STATUS_UNCERTAIN})
        self.assertEqual(result.fields[0].label, "Kopi / Jumlah")
        self.assertIn("penjualan.csv", result.fields[0].source)
        # nilai tak pasti pada tabel lebar tetap tidak boleh menjadi masukan tunggal perhitungan
        issues = {i.code for i in check_extraction(text + "\n\nTotal = 72.000 + 250.000 = 322.000", file_based=True)[1]}
        self.assertIn("uncertain_used", issues)

    def test_table_without_status_is_still_ignored(self):
        self.assertFalse(parse_extraction_table("| Produk | Jumlah | Sumber |\n|---|---|---|\n| Kopi | 10 | a.csv |").present)

    def test_other_tables_are_ignored(self):
        self.assertFalse(parse_extraction_table("| Nama | Umur |\n|---|---|\n| A | 3 |").present)


class ContractTests(unittest.TestCase):
    def issues(self, text, **kw):
        kw.setdefault("file_based", True)
        return {i.code: i for i in check_extraction(text, **kw)[1]}

    def test_clear_extraction_passes(self):
        self.assertEqual(self.issues(CLEAR, table_required=True), {})

    def test_table_required_when_many_inputs_but_missing(self):
        self.assertIn("extraction_table_missing", self.issues("Laba = 1.000 + 2.000 + 3.000 + 4.000 = 10.000", table_required=True))
        self.assertEqual(self.issues("Laba = 1 + 2 = 3", table_required=False), {})

    def test_not_file_based_is_never_checked(self):
        self.assertEqual(self.issues("apa saja", file_based=False, table_required=True), {})

    def test_uncertain_value_cannot_be_the_only_basis(self):
        answer = BLURRY + "\nLaba = 120.000.000 - 85.000.000 = 35.000.000"
        self.assertIn("uncertain_used", self.issues(answer))

    def test_uncertain_value_is_allowed_inside_a_labelled_scenario(self):
        answer = BLURRY + "\nSkenario A (jika biaya 85.000.000): 120.000.000 - 85.000.000 = 35.000.000"
        self.assertNotIn("uncertain_used", self.issues(answer))

    def test_unreadable_value_is_never_calculated_even_in_scenario(self):
        answer = (
            "| Data | Nilai | Status | Sumber |\n|---|---|---|---|\n| Pajak | 12.500 | unreadable | nota.jpg, baris 5 |\n\n"
            "Skenario A: 100.000 - 12.500 = 87.500"
        )
        self.assertIn("uncertain_used", self.issues(answer))

    def test_silent_correction_is_flagged_and_explicit_correction_is_not(self):
        silent = "| Data | Nilai | Status | Catatan | Sumber |\n|---|---|---|---|---|\n| Biaya | 85.000 | confirmed | dikoreksi | a.xlsx, B9 |"
        self.assertIn("silent_correction", self.issues(silent))
        explicit = silent.replace("| dikoreksi |", "| dikoreksi dari 58.000 |")
        self.assertNotIn("silent_correction", self.issues(explicit))

    def test_missing_source_is_soft(self):
        text = "| Data | Nilai | Status | Sumber |\n|---|---|---|---|\n| x | 5 | confirmed |  |"
        self.assertEqual(self.issues(text)["source_missing"].severity, "soft")

    def test_large_table_parses_every_row(self):
        rows = "\n".join(f"| Item {i} | {i * 1000} | confirmed | data.xlsx, A{i} |" for i in range(1, 61))
        result = parse_extraction_table("| Data | Nilai | Status | Sumber |\n|---|---|---|---|\n" + rows)
        self.assertEqual(len(result.fields), 60)


class TraceTests(unittest.TestCase):
    def test_golden_calculation_is_traceable_to_source_cells(self):
        result = parse_extraction_table(CLEAR)
        traces = trace_inputs(CLEAR, result)
        self.assertEqual(traces[0]["inputs"], ["r1", "r2"])
        self.assertEqual(traces[0]["untraced"], [])
        by_id = {f.id: f for f in result.fields}
        self.assertIn("B4", by_id["r1"].source)

    def test_untraced_operand_is_reported(self):
        result = parse_extraction_table(CLEAR)
        traces = trace_inputs("Total = 120.000.000 + 999.999 = 120.999.999", result)
        self.assertEqual(traces[0]["inputs"], ["r1"])
        self.assertEqual(len(traces[0]["untraced"]), 1)


class ReadinessTests(unittest.TestCase):
    def ref(self, state, name="files/1"):
        return SimpleNamespace(name=name, display_name="a.pdf", state=SimpleNamespace(name=state))

    def test_active_files_pass(self):
        self.assertEqual(wait_until_readable([self.ref("ACTIVE")], lambda n: None, sleep=lambda s: None), [])
        self.assertEqual(wait_until_readable([SimpleNamespace(name="f")], lambda n: None), [])  # tanpa state = siap

    def test_failed_file_is_reported(self):
        self.assertEqual(wait_until_readable([self.ref("FAILED")], lambda n: None), ["a.pdf"])

    def test_processing_then_active(self):
        states = iter(["PROCESSING", "ACTIVE"])
        self.assertEqual(wait_until_readable([self.ref("PROCESSING")], lambda n: self.ref(next(states)), sleep=lambda s: None), [])

    def test_processing_forever_is_not_treated_as_read(self):
        self.assertEqual(
            wait_until_readable([self.ref("PROCESSING")], lambda n: self.ref("PROCESSING"), attempts=2, sleep=lambda s: None),
            ["a.pdf"],
        )


class TurnPreparationTests(unittest.TestCase):
    def contexts(self, *names):
        return [FileContext(available=True, name=n, mime_type="application/pdf") for n in names]

    def test_roster_lists_all_files(self):
        roster = build_roster(self.contexts("a_v1.pdf", "a_v2.pdf"))
        self.assertEqual([r["index"] for r in roster], [1, 2])

    def test_prepare_turn_sets_selection_note_and_resolution(self):
        ctxs = self.contexts("a_v1.pdf", "a_v2.pdf")
        ctx = ctxs[0]
        ctx.files = build_roster(ctxs)
        resolution = prepare_file_turn(ctx, "hitung total")
        self.assertTrue(resolution.needs_clarification)
        self.assertIn("one clarification question", ctx.selection_note)
        resolution = prepare_file_turn(ctx, "pakai versi 2")
        self.assertEqual(resolution.chosen, [2])
        self.assertIn("confirmed a version", ctx.selection_note)

    def test_flag_off_disables_preparation(self):
        ctx = self.contexts("a_v1.pdf")[0]
        with mock.patch.dict(os.environ, {"AI_FILE_EXTRACTION": "off"}):
            self.assertIsNone(prepare_file_turn(ctx, "x"))
            self.assertFalse(fx.enabled())

    def test_prompt_lists_every_attached_file(self):
        from prompt_builder import _format_file_context

        ctxs = self.contexts("a_v1.pdf", "a_v2.pdf")
        ctxs[0].files = build_roster(ctxs)
        text = _format_file_context(ctxs[0])
        self.assertIn("2 files are attached", text)
        self.assertIn("2. a_v2.pdf", text)
        single = _format_file_context(self.contexts("solo.pdf")[0])
        self.assertIn("File name: solo.pdf", single)


if __name__ == "__main__":
    unittest.main()
