"""Kontrak ekstraksi pertanyaan publik dari state checkpoint (penyimpanan: test_resume_guard.PendingSaveAndDeleteTests)."""

import unittest
import pending_tool_calls

QUESTIONS = [{"question": "Pilih waktu?", "options": ["Pagi", "Sore"]}]
STATE = {
    "system_instruction": "RAHASIA",
    "contents": [
        {"role": "user", "parts": [{"text": "jadwalkan"}]},
        {"role": "model", "parts": [{"text": "hmm"}, {"function_call": {"name": "ask_user_question", "args": {"questions": QUESTIONS}}}]},
    ],
}


class ExtractTests(unittest.TestCase):
    def test_returns_the_latest_question_list(self) -> None:
        older = {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": [{"question": "lama"}]}}}]}
        state = {"contents": [older, {"role": "user", "parts": [{"text": "x"}]}, STATE["contents"][1]]}
        self.assertEqual(pending_tool_calls.extract_questions(state), QUESTIONS)

    def test_neutral_tool_call_part_is_understood(self) -> None:
        state = {"contents": [{"role": "assistant", "parts": [{"type": "tool_call", "name": "ask_user_question", "args": {"questions": QUESTIONS}, "id": "c1"}]}]}
        self.assertEqual(pending_tool_calls.extract_questions(state), QUESTIONS)

    def test_neutral_tool_call_without_questions_yields_none(self) -> None:
        state = {"contents": [{"role": "assistant", "parts": [{"type": "tool_call", "name": "send_message", "args": {"text": "x"}, "id": "c1"}]}]}
        self.assertIsNone(pending_tool_calls.extract_questions(state))

    def test_malformed_or_missing_state_yields_none(self) -> None:
        for state in (None, "x", {}, {"contents": "x"}, {"contents": []}, {"contents": [{"parts": "x"}]},
                      {"contents": [{"parts": [{"function_call": {"args": {"questions": "bukan list"}}}]}]},
                      {"contents": [{"parts": [{"function_call": None}]}]}, {"contents": [None, 3]}):
            with self.subTest(state=repr(state)[:40]):
                self.assertIsNone(pending_tool_calls.extract_questions(state))


if __name__ == "__main__":
    unittest.main()
