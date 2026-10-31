"""Fase 21.3 (AB-04-04): router dan side chat mengenali pesan Inggris; tabel kasus ID/EN."""

import unittest

import router
import side_chat


class CasualChatTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("halo", True),
            ("terima kasih banyak", True),
            ("hello", True),
            ("hi there", True),
            ("thanks a lot", True),
            ("good morning", True),
            ("hello, can you explain the theory of relativity", False),
            ("hi, what is photosynthesis", False),
            ("thanks, please translate this", False),
            ("halo, tolong jelaskan teori relativitas", False),
            ("hitung 5 + 3", False),  # 'hi' bukan substring
            ("this is the highest", False),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(router.is_casual_chat(router.normalize_text(text)), expected)

    def test_english_academic_question_is_not_casual_in_classify(self):
        self.assertEqual(router.classify_intent("Hello, why does the moon have phases?", has_file=False), "GENERAL_KNOWLEDGE")
        self.assertEqual(router.classify_intent("hello", has_file=False), "CASUAL_CHAT")


class MainChatTable(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("buatkan aku file pdf", True),
            ("file yang kamu buat tadi", True),
            ("create a pdf of this", True),
            ("make me a diagram", True),
            ("the file you created earlier", True),
            ("download the file", True),
            ("export this chart", False),  # tidak ada kata benda yang dikenali dalam pola
            ("what is a file system", False),
            ("apa itu fotosintesis", False),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(side_chat.needs_main_chat(text), expected)


if __name__ == "__main__":
    unittest.main()
