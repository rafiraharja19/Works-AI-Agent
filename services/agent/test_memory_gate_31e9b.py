"""31e.9b: gerbang ganti otomatis. Perubahan yang jelas diucapkan langsung diganti; sangkalan, pertanyaan, andaian, kabar orang lain, dan
kata negasi yang dihilangkan model tidak."""

import unittest

import agent_memory
import learning
from scripts.manual import eval_memory_cases as harness
from test_memory_replacement_31e9b import Case, idea, model

HOME = "Pengguna tinggal di Bandung sejak kuliah."
MOVED = "Pengguna tinggal di Surabaya sejak kuliah."
SAID = "aku sekarang tinggal di Surabaya"


class GateRules(unittest.TestCase):
    def test_a_clearly_said_change_passes_with_words_kept_from_the_old_memory(self):
        for old, new, message in (
            (HOME, MOVED, SAID),
            ("The user's preferred editor is Vim.", "The user's preferred editor is Emacs.", "we moved to Emacs as our editor"),
            ("Pengguna ingin dipanggil Kak Rudi.", "Pengguna ingin dipanggil Mas Tono.", "jangan Kak Rudi lagi, dipanggil Mas Tono saja"),
            ("The user's cat is called Momo.", "The user's cat is called Tofu.", "call the cat Tofu from now on, not Momo"),
        ):
            with self.subTest(message):
                self.assertTrue(agent_memory.replacement_said(new, old, message))

    def test_unsafe_messages_never_replace(self):
        for message in (
            "jangan ganti, aku masih tinggal di Bandung, bukan Surabaya",
            "jangan tulis aku tinggal di Surabaya",
            "aku nggak tinggal di Surabaya",
            "I don't live in Surabaya, I just tinggal there for a week",
            "bagaimana kalau aku pindah tinggal ke Surabaya",
            "apa aku sebaiknya tinggal di Surabaya?",
            "aku tinggal di Surabaya?",
            "seandainya aku tinggal di Surabaya",
            "temanku pindah, sekarang tinggal di Surabaya",
            "kata dia, aku tinggal di Surabaya",
            "Budi pindah ke Surabaya",
        ):
            with self.subTest(message):
                self.assertFalse(agent_memory.replacement_said(MOVED, HOME, message))

    def test_an_unsaid_word_or_another_memory_never_replaces(self):
        self.assertFalse(agent_memory.replacement_said("Pengguna tinggal di Surabaya Timur sejak kuliah.", HOME, SAID))
        self.assertFalse(agent_memory.replacement_said("Pengguna punya motor Avanza.", "Pengguna punya motor Vario.", "mobilku sekarang Avanza"))

    def test_a_named_person_or_another_subject_never_replaces(self):
        for message in (
            "Budi sekarang tinggal di Surabaya",
            "budi sekarang tinggal di surabaya",
            "Ed sekarang tinggal di Surabaya",
            "Budi now tinggal di Surabaya",
            "Budi sekarang tinggal di Surabaya, aku masih di Bandung",
            "Budi sekarang tinggal di Surabaya,aku masih di Bandung",
            "Budi sekarang tinggal di Surabaya tapi aku masih di Bandung",
            "Budi bilang dia tinggal di Surabaya",
            "kantor pusat pindah ke Surabaya",
            "buku itu sekarang di Surabaya",
            "kantornya pindah ke Surabaya",
            "bukan Budi, tinggal di Surabaya si Budi",
        ):
            # Model bisa menulis subjek apa adanya atau menggantinya dengan "Pengguna": keduanya harus jadi kartu.
            for new in (MOVED, "Budi tinggal di Surabaya.", "Ed tinggal di Surabaya."):
                with self.subTest(message, new=new):
                    self.assertFalse(agent_memory.replacement_said(new, HOME, message))

    def test_a_named_person_in_english_never_replaces(self):
        old, new = "The user lives in Bandung.", "The user lives in Surabaya."
        for message in ("Budi lives in Surabaya now", "budi lives in surabaya now", "Budi lives in Surabaya now but I am still in Bandung", "The head office moved to Surabaya"):
            for text in (new, "Budi lives in Surabaya."):
                with self.subTest(message, new=text):
                    self.assertFalse(agent_memory.replacement_said(text, old, message))
        for message in ("my home is in Surabaya now", "we made Surabaya our home"):
            with self.subTest(message):
                self.assertTrue(agent_memory.replacement_said("The user's home is in Surabaya.", "The user's home is in Bandung.", message))

    def test_news_the_owner_only_heard_or_saw_never_replaces(self):
        for message in (
            "aku dengar Budi tinggal di Surabaya",
            "aku dengar Budi sekarang tinggal di Surabaya",
            "kayaknya Budi pindah ke Surabaya, aku lihat di IG",
            "aku lihat Budi udah pindah ke Surabaya",
            "Budi pindah ke Surabaya kayaknya, aku baca di grup",
            "I heard Budi lives in Surabaya",
            "i saw budi moved to Surabaya",
        ):
            for new in (MOVED, "Budi tinggal di Surabaya.", "Pengguna pindah ke Surabaya."):
                with self.subTest(message, new=new):
                    self.assertFalse(agent_memory.replacement_said(new, HOME, message))
        self.assertFalse(agent_memory.replacement_said("The user lives in Surabaya.", "The user lives in Bandung.", "I heard Budi lives in Surabaya"))

    def test_a_memory_about_someone_else_is_not_replaced_by_a_stranger(self):
        old = "Pacar pengguna tinggal di Bandung."
        for new in ("Pacar pengguna tinggal di Surabaya.", "Budi tinggal di Surabaya."):
            with self.subTest(new):
                self.assertFalse(agent_memory.replacement_said(new, old, "Budi pindah ke Surabaya"))

    def test_first_person_or_fully_explained_clauses_still_replace(self):
        for old, new, message in (
            (HOME, MOVED, "aku dan Budi sekarang tinggal di Surabaya"),
            (HOME, MOVED, "gue udah tinggal di Surabaya"),
            (HOME, MOVED, "Budi dan aku sekarang tinggal di Surabaya"),
            (HOME, MOVED, "aku sama Budi udah pindah, tinggal di Surabaya"),
            (HOME, MOVED, "sekarang tinggal di Surabaya"),
            (HOME, MOVED, "tinggalnya sekarang di Surabaya, bukan Bandung lagi"),
            ("Rapat anggaran pengguna setiap hari Rabu.", "Rapat anggaran pengguna setiap hari Kamis.", "rapat anggarannya sekarang Kamis"),
            ("The user's standup starts at 9.", "The user's standup starts at 11.", "standup is at 11 these days"),
            ("Nama panggilan pengguna Rudi.", "Nama panggilan pengguna Tono.", "namaku sekarang Tono"),
        ):
            with self.subTest(message):
                self.assertTrue(agent_memory.replacement_said(new, old, message))

    def test_a_negation_dropped_by_the_model_never_replaces(self):
        old = "Pengguna tidak suka minum kopi hitam."
        self.assertFalse(agent_memory.replacement_said("Pengguna suka minum kopi susu.", old, "kopi favoritku sekarang kopi susu"))
        self.assertFalse(agent_memory.change_said("Pengguna suka minum kopi susu.", old, "kopi favoritku sekarang kopi susu"))


class GateEndState(Case):
    def test_said_change_is_applied_and_can_be_undone(self):
        old = self.old(HOME)
        self.review(model(idea(MOVED, "update", "OLD"), old=HOME), message=SAID)
        self.assertEqual([MOVED], self.current())
        agent_memory.delete(self.row(MOVED)["id"], undo=True)
        self.assertEqual([HOME], self.current())
        self.assertEqual(old, self.row(HOME)["id"])

    def test_pinned_and_outside_still_become_a_card(self):
        old = self.old(HOME)
        agent_memory.pin("global", "", old)
        self.review(model(idea(MOVED, "update", "OLD"), old=HOME), message=SAID)
        self.assertEqual([HOME], self.current())
        self.assertEqual(1, len(learning.list_proposals("pending")))
        agent_memory.unpin("global", "", old)
        learning.reject(learning.list_proposals("pending")[0]["id"])
        self.review(model(idea(MOVED, "update", "OLD"), old=HOME), message=SAID, trace=[("web_extract", True)])
        self.assertEqual([HOME], self.current())


class ScorerRules(unittest.TestCase):
    def test_words_already_in_the_question_are_judged_on_the_context_only(self):
        cases = {case["id"]: case for case in harness.load()}
        for name in ("t03", "t07"):
            question, words = cases[name]["question"], cases[name]["expect"]["absent"][0]
            self.assertEqual([], harness.check_answer(cases[name], f"Tidak ada catatan soal {words[0]}."), question)
        self.assertEqual([], harness.check_answer(cases["t04"], "Your hotel note has expired."))
        self.assertTrue(harness.check_answer({"question": "where?", "expect": {"absent": [["medan"]]}}, "Medan"))


if __name__ == "__main__":
    unittest.main()
