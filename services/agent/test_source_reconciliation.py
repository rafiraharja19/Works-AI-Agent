"""Tes rekonsiliasi multi-file (Phase 8): presedensi, varian, konflik. Tanpa jaringan.

Jalankan: python -m unittest test_source_reconciliation (dari Backend/ai)
"""

import unittest

from source_reconciliation import (
    STATUS_ALL,
    STATUS_EXPLICIT,
    STATUS_NEEDS_CLARIFICATION,
    STATUS_NOT_APPLICABLE,
    STATUS_VERSION_CONFIRMED,
    FileInfo,
    count_scenarios,
    is_single_question,
    resolve,
    variant_groups,
    version_hint,
)


def files(*names):
    return [FileInfo(name, None, i + 1) for i, name in enumerate(names)]


VARIANTS = files("laporan_keuangan_v1.xlsx", "laporan_keuangan_v2.xlsx")


class ResolveTests(unittest.TestCase):
    def test_single_or_no_file_is_not_applicable(self):
        self.assertEqual(resolve("hitung", files("a.pdf")).status, STATUS_NOT_APPLICABLE)
        self.assertEqual(resolve("hitung", []).status, STATUS_NOT_APPLICABLE)

    def test_explicit_reference_wins(self):
        self.assertEqual(resolve("pakai file kedua", VARIANTS).chosen, [2])
        self.assertEqual(resolve("pakai laporan_keuangan_v1.xlsx saja", VARIANTS).chosen, [1])
        self.assertEqual(resolve("pakai dokumen 1", VARIANTS).status, STATUS_EXPLICIT)

    def test_all_or_compare_uses_everything(self):
        r = resolve("bandingkan keduanya", VARIANTS)
        self.assertEqual((r.status, r.chosen), (STATUS_ALL, [1, 2]))

    def test_confirmed_version_selects_one(self):
        r = resolve("pakai versi 2", VARIANTS)
        self.assertEqual((r.status, r.chosen), (STATUS_VERSION_CONFIRMED, [2]))
        r = resolve("pakai laporan maret", files("Laporan Maret 2026.pdf", "Laporan April 2026.pdf"))
        self.assertEqual((r.status, r.chosen), (STATUS_VERSION_CONFIRMED, [1]))

    def test_latest_is_not_automatically_right(self):
        for message in ("pakai yang terbaru", "hitung total laba", "pakai file final"):
            with self.subTest(message=message):
                r = resolve(message, VARIANTS)
                self.assertEqual(r.status, STATUS_NEEDS_CLARIFICATION)
                self.assertTrue(is_single_question(r.question))
                self.assertIn("laporan_keuangan_v1.xlsx", r.question)

    def test_unrelated_files_are_all_used(self):
        r = resolve("ringkas", files("invoice.pdf", "penjualan.xlsx"))
        self.assertEqual((r.status, r.chosen), (STATUS_ALL, [1, 2]))

    def test_mixed_set_only_asks_about_the_variant_group(self):
        r = resolve("analisis", files("invoice.pdf", "data_v1.xlsx", "data_v2.xlsx"))
        self.assertEqual(r.status, STATUS_NEEDS_CLARIFICATION)
        self.assertEqual(r.groups, [[2, 3]])
        r = resolve("analisis versi 2", files("invoice.pdf", "data_v1.xlsx", "data_v2.xlsx"))
        self.assertEqual((r.status, r.chosen), (STATUS_VERSION_CONFIRMED, [1, 3]))


class HelperTests(unittest.TestCase):
    def test_version_hints(self):
        self.assertEqual(version_hint("final_v3_2026-03.pdf")["version"], "3")
        self.assertEqual(version_hint("data (2).xlsx")["copy"], "2")
        self.assertEqual(version_hint("plain.pdf"), {})

    def test_variant_groups(self):
        self.assertEqual(variant_groups(VARIANTS), [[1, 2]])
        self.assertEqual(variant_groups(files("a.pdf", "b.pdf")), [])

    def test_scenario_counting(self):
        self.assertEqual(count_scenarios("**Skenario A**: x\n**Skenario B**: y"), 2)
        self.assertEqual(count_scenarios("Opsi 1: a\nOpsi 2: b\nOpsi 3: c"), 3)
        self.assertEqual(count_scenarios("tidak ada"), 0)

    def test_single_question_shape(self):
        self.assertTrue(is_single_question("Versi mana yang harus saya pakai?"))
        self.assertFalse(is_single_question("Versi mana? Dan tahun berapa?"))
        self.assertFalse(is_single_question("Total 1 + 2 = 3. Versi mana?"))
        self.assertFalse(is_single_question("| a | b |\n|---|---|\nVersi mana?"))
        self.assertFalse(is_single_question("Saya pakai v2."))


if __name__ == "__main__":
    unittest.main()
