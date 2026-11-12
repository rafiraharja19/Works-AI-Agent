"""Fase 21.3 (AB-03-07, D3-02..04): tabel kasus untuk celah parse_limits dan penghitung."""

import unittest

import explicit_limits as el


class ParseTableTests(unittest.TestCase):
    def test_cases(self):
        L = el.ExplicitLimits
        cases = [
            # minimum, bukan batas atas (D3-02)
            ("tidak boleh kurang dari 500 kata", L(min_words=500)),
            ("jawaban tidak kurang dari 300 kata", L(min_words=300)),
            ("must be not fewer than 200 words", L(min_words=200)),
            ("minimal 500 kata", L(min_words=500)),
            ("at least 300 words", L(min_words=300)),
            ("paling sedikit 120 kata", L(min_words=120)),
            ("500 kata atau lebih", L(min_words=500)),
            # batas atas tetap (regresi)
            ("kurang dari 100 kata", L(max_words=99)),
            ("less than 50 words", L(max_words=49)),
            ("maksimal 80 kata", L(max_words=80)),
            ("antara 100 dan 200 kata", L(min_words=100, max_words=200)),
            # titik dua dan jam (D3-03)
            ("Catatan: maksimal 50 kata", L(max_words=50)),
            ("Note: at most 40 words", L(max_words=40)),
            ("Jam 10:30 jawab maksimal 50 kata", L(max_words=50)),
            ("Terjemahkan: maksimal 80 kata dan dua versi", L()),  # payload sungguhan tetap dibuang
            # konteks deskriptif bukan batas (D3-04)
            ("Teks ini terdiri dari 3 kalimat, tolong ringkas", L()),
            ("Artikel berisi 3 alternatif; pilih yang terbaik", L()),
            ("Ringkas dalam 3 kalimat", L(max_sentences=3)),
            ("Beri saya 3 versi", L(versions=3)),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(el.parse_limits(message), expected)


class CountTests(unittest.TestCase):
    def test_decimals_do_not_split_sentences(self):
        self.assertEqual(el.count_sentences("Nilainya 3.5 persen. Itu naik 1.000 poin."), 2)
        self.assertEqual(el.count_sentences("Satu. Dua! Tiga?"), 3)

    def test_bullet_versions_are_counted(self):
        self.assertEqual(el.count_versions("- Versi santai untuk teman\n- Versi formal untuk atasan"), 2)
        self.assertEqual(el.count_versions("* Pertama\n* Kedua\n* Ketiga"), 3)
        self.assertEqual(el.count_versions("- hanya satu butir"), 0)
        self.assertEqual(el.count_versions("1. Satu\n2. Dua"), 2)

    def test_min_words_violation_is_reported(self):
        limits = el.parse_limits("tidak boleh kurang dari 20 kata")
        self.assertTrue(el.check_limits("terlalu pendek", limits))
        self.assertEqual(el.check_limits(" ".join(["kata"] * 25), limits), [])


if __name__ == "__main__":
    unittest.main()
