"""Fase 21.4 (AB-03-13, AB-03-14, AB-03-17): maksud gambar/TTS dikenali dari frasa natural; edit gambar tidak menangkap permintaan non-gambar."""

import unittest

import image_edit
import router


class ImageGenTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("buatkan gambar kucing", "IMAGE_GEN"),
            ("gambarkan pemandangan gunung saat senja", "IMAGE_GEN"),
            ("bikin logo untuk toko kopi", "IMAGE_GEN"),
            ("bikinkan logo sederhana", "IMAGE_GEN"),
            ("draw me a cat wearing a hat", "IMAGE_GEN"),
            ("I want a picture of a sunset over the sea", "IMAGE_GEN"),
            ("create a logo for my bakery", "IMAGE_GEN"),
            ("generate image of a robot", "IMAGE_GEN"),
            # diagram/tabel tetap teks (regresi)
            ("buatkan gambar diagram alur login", "TEXT"),
            ("gambarkan alur proses dalam flowchart", "TEXT"),
            ("jelaskan cara kerja logo", "TEXT"),
            ("apa itu fotosintesis", "TEXT"),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(router.classify_task_kind(message), expected)


class TtsTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("bacakan paragraf ini", "TTS"),
            ("ubah jadi audio", "TTS"),
            ("jadikan audio dong", "TTS"),
            ("read it aloud please", "TTS"),
            ("read this out loud", "TTS"),
            ("convert this to speech", "TTS"),
            ("ringkas teks ini", "TEXT"),
            ("read the file and summarize", "TEXT"),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(router.classify_task_kind(message), expected)


class WantsEditTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("ubah warna latar jadi biru", True),
            ("hapus objek di pojok kiri", True),
            ("make it brighter", True),
            ("tambahkan topi pada kucing itu", True),
            # non-gambar (AB-03-13)
            ("ubah jadi tabel", False),
            ("ubah menjadi teks", False),
            ("tambahkan totalnya", False),
            ("jadikan daftar poin", False),
            ("convert this to a table", False),
            ("turn it into text", False),
            ("change this to csv", False),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(image_edit.wants_edit(message), expected)


if __name__ == "__main__":
    unittest.main()
