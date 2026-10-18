"""Tes classifier currentness (Phase 7): implisit vs konsep stabil. Tanpa jaringan.

Jalankan: python -m unittest test_currentness (dari Backend/ai)
"""

import unittest

from currentness import CURRENT_REQUIRED, STABLE, classify_currentness

CURRENT = [
    "CEO Tokopedia",
    "siapa presiden Indonesia",
    "Gubernur DKI Jakarta",
    "inflasi bulan ini",
    "berapa suku bunga acuan BI sekarang",
    "harga emas hari ini",
    "apa persyaratan visa Jepang untuk WNI",
    "versi terbaru Node.js",
    "Node.js LTS versi berapa",
    "jadwal libur nasional tahun depan",
    "berapa biaya kuliah di UI",
    "kapan waktu terbaik beli tiket ke Bali",
    "berita terbaru tentang OJK",
    "statistik pengangguran",
    "mengapa harga emas naik",
    "regulasi pajak UMKM",
]

STABLE_CASES = [
    "apa itu CEO",
    "apa itu inflasi",
    "peran CEO dalam perusahaan",
    "jelaskan konsep kebijakan fiskal",
    "apa itu visa",
    "apa yang dimaksud dengan regulasi",
    "sejarah kebijakan moneter",
    "bagaimana cara kerja suku bunga",
    "what is inflation",
    "tugas seorang gubernur",
    "Halo",
    "buatkan puisi tentang hujan",
]


class CurrentnessTests(unittest.TestCase):
    def test_implicit_current_topics_require_search(self):
        for message in CURRENT:
            with self.subTest(message=message):
                self.assertEqual(classify_currentness(message).label, CURRENT_REQUIRED)

    def test_stable_concepts_do_not_trigger_search(self):
        for message in STABLE_CASES:
            with self.subTest(message=message):
                self.assertEqual(classify_currentness(message).label, STABLE)

    def test_explicit_time_signal_beats_definition_form(self):
        self.assertEqual(classify_currentness("apa itu inflasi bulan ini").label, CURRENT_REQUIRED)

    def test_reason_is_reported(self):
        self.assertIn("pemegang jabatan", classify_currentness("CEO Tokopedia").reason)
        self.assertEqual(classify_currentness("").label, STABLE)


if __name__ == "__main__":
    unittest.main()
