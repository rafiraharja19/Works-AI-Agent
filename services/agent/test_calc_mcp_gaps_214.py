"""Fase 21.4 (AB-03-16, AB-03-18): paksa define_calculation hanya untuk soal hitungan; pencarian tool MCP malas toleran sinonim."""

import unittest

import calc_tool
import mcp_manager


class ShouldForceTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("hitung cicilan 120 juta selama 5 tahun", True),
            ("berapa 15% dari 2000?", True),
            ("12 + 30", True),
            ("how much is 15 percent of 200", True),
            ("rata-rata dari 4, 8, 15", True),
            # angka tanpa konteks hitung (AB-03-16)
            ("jelaskan Perang Dunia 2 pada tahun 1945", False),
            ("apa fitur Windows 11", False),
            ("tulis puisi tentang 3 sahabat", False),
            ("", False),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(calc_tool.should_force(message), expected)


class SearchTokenTests(unittest.TestCase):
    def test_indonesian_terms_gain_english_equivalents(self):
        tokens = mcp_manager.expand_search_tokens(["cari", "berkas", "a"])
        for expected in ("cari", "search", "find", "berkas", "file"):
            self.assertIn(expected, tokens)
        self.assertNotIn("a", tokens)

    def test_unknown_words_pass_through_and_cap(self):
        self.assertEqual(mcp_manager.expand_search_tokens(["github", "issue"]), ["github", "issue"])
        self.assertLessEqual(len(mcp_manager.expand_search_tokens(["cari"] * 50 + [f"w{i}x" for i in range(50)])), 24)


if __name__ == "__main__":
    unittest.main()
