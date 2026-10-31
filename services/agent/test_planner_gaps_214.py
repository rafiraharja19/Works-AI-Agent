"""Fase 21.4 (AB-03-03, AB-03-04): kuis hanya pada konteks belajar; target panjang berupa panduan, bukan kuota."""

import unittest

import response_planner as rp


class AutoQuizTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("jelaskan rumus luas lingkaran secara mendalam", "explanation", "detailed", False),
            ("jelaskan sejarah Windows 98 secara lengkap", "explanation", "detailed", False),
            ("Apa itu inflasi? jelaskan detail untuk materi ujian saya", "explanation", "detailed", True),
            ("explain photosynthesis in depth, I am studying for an exam", "explanation", "detailed", True),
            ("buatkan kuis tentang inflasi", "explanation", "standard", True),  # permintaan eksplisit tetap
        ]
        for message, intent, length, quiz in cases:
            with self.subTest(message=message):
                self.assertEqual("quiz" in rp._rich_artifacts(message, intent, length, "none"), quiz)


class LengthGuideTests(unittest.TestCase):
    def test_source_has_guide_not_quota(self):
        src = open(rp.__file__, encoding="utf-8").read()
        self.assertIn("Length guide (not a quota)", src)
        self.assertNotIn("is too short for this request", src)


if __name__ == "__main__":
    unittest.main()
