"""Tes sanitasi/validasi argumen ask_user_question (Phase 151, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_ask_user_args (dari Backend/ai)
"""

import unittest

from ask_user_args import sanitize_ask_args, validate_ask_args

GOOD = {
    "questions": [
        {
            "question": "Bidang apa yang paling menarik untuk dipelajari pertama kali?",
            "header": "Minat",
            "multiSelect": False,
            "options": [
                {"label": "Web", "description": "Hasil langsung terlihat di browser."},
                {"label": "Data", "description": "Analisis data dan statistik."},
            ],
        }
    ]
}


class ValidateTests(unittest.TestCase):
    def test_valid_choice_question_passes(self):
        self.assertIsNone(validate_ask_args(sanitize_ask_args(GOOD)))

    def test_valid_input_question_passes(self):
        args = {"questions": [{"question": "Berapa budget kamu?", "header": "Budget", "multiSelect": False, "input_type": "number"}]}
        self.assertIsNone(validate_ask_args(sanitize_ask_args(args)))

    def test_option_shaped_items_are_rejected(self):
        # Bentuk salah yang terobservasi live: opsi diletakkan langsung di dalam `questions`.
        args = {"questions": [{"label": "Web", "description": "x", "header": "Web"}, {"label": "Data", "description": "y"}]}
        self.assertIsNotNone(validate_ask_args(sanitize_ask_args(args)))

    def test_empty_questions_rejected(self):
        self.assertIsNotNone(validate_ask_args({"questions": []}))
        self.assertIsNotNone(validate_ask_args({}))
        self.assertIsNotNone(validate_ask_args("bukan dict"))

    def test_blank_question_rejected(self):
        args = {"questions": [dict(GOOD["questions"][0], question="   ")]}
        self.assertIn("question", validate_ask_args(sanitize_ask_args(args)))

    def test_single_option_rejected(self):
        args = {"questions": [dict(GOOD["questions"][0], options=[{"label": "Web"}])]}
        self.assertIsNotNone(validate_ask_args(sanitize_ask_args(args)))

    def test_option_without_label_rejected(self):
        args = {"questions": [dict(GOOD["questions"][0], options=[{"label": " "}, {"label": "Data"}])]}
        self.assertIsNotNone(validate_ask_args(sanitize_ask_args(args)))


class SanitizeTests(unittest.TestCase):
    def test_header_is_truncated_not_rejected(self):
        args = {"questions": [dict(GOOD["questions"][0], header="Web Development (Direkomendasikan)")]}
        cleaned = sanitize_ask_args(args)
        self.assertEqual(len(cleaned["questions"][0]["header"]), 12)
        self.assertIsNone(validate_ask_args(cleaned))

    def test_sanitize_does_not_mutate_input(self):
        original = {"questions": [dict(GOOD["questions"][0], header="x" * 30)]}
        sanitize_ask_args(original)
        self.assertEqual(len(original["questions"][0]["header"]), 30)

    def _five_options(self, assumption_label: str | None):
        labels = ["3 hari", "4 hari", "5 hari", "Setiap hari"] + ([assumption_label] if assumption_label else ["Bebas"])
        return {"questions": [{"question": "Berapa hari per minggu?", "header": "Frekuensi", "multiSelect": False,
                               "options": [{"label": label, "description": ""} for label in labels]}]}

    def test_extra_options_trimmed_keeping_assumption_option(self):
        # Phase 280A meminta opsi "Pakai asumsi wajar"; 4 opsi + asumsi dulu ditolak validasi dan galatnya bocor ke pengguna.
        cleaned = sanitize_ask_args(self._five_options("Pakai asumsi wajar / lewati"))
        labels = [option["label"] for option in cleaned["questions"][0]["options"]]
        self.assertEqual(labels, ["3 hari", "4 hari", "5 hari", "Pakai asumsi wajar / lewati"])
        self.assertIsNone(validate_ask_args(cleaned))

    def test_extra_options_trimmed_to_four_without_assumption(self):
        cleaned = sanitize_ask_args(self._five_options(None))
        self.assertEqual(len(cleaned["questions"][0]["options"]), 4)
        self.assertIsNone(validate_ask_args(cleaned))


if __name__ == "__main__":
    unittest.main()
