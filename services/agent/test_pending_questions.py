"""Kontrak pertanyaan publik pada RPC checkpoint generation berpagar."""

import unittest
from types import SimpleNamespace
from unittest import mock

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

    def test_malformed_or_missing_state_yields_none(self) -> None:
        for state in (None, "x", {}, {"contents": "x"}, {"contents": []}, {"contents": [{"parts": "x"}]},
                      {"contents": [{"parts": [{"function_call": {"args": {"questions": "bukan list"}}}]}]},
                      {"contents": [{"parts": [{"function_call": None}]}]}, {"contents": [None, 3]}):
            with self.subTest(state=repr(state)[:40]):
                self.assertIsNone(pending_tool_calls.extract_questions(state))


class FakeSupabase:
    def __init__(self, errors: list[Exception] | None = None) -> None:
        self.errors = list(errors or [])
        self.rows: list[dict] = []

    def rpc(self, name, params):
        assert name == "pending_tool_call_replace"
        outer = self

        class Call:
            def execute(self):
                if outer.errors:
                    raise outer.errors.pop(0)
                outer.rows.append(dict(params))
                return SimpleNamespace(data=[{"outcome": "replaced", "id": "pending-1"}])

        return Call()


class SaveTests(unittest.TestCase):
    def save(self, fake):
        with mock.patch.object(pending_tool_calls, "supabase", fake):
            return pending_tool_calls.save_pending_tool_call("u1", "c1", "ask_user_question", STATE)

    def test_questions_are_stored_next_to_state(self) -> None:
        fake = FakeSupabase()
        self.assertEqual(self.save(fake), "pending-1")
        self.assertEqual(fake.rows[0]["p_questions"], QUESTIONS)
        self.assertEqual(fake.rows[0]["p_state"], STATE)

    def test_missing_rpc_fails_closed_without_legacy_upsert(self) -> None:
        fake = FakeSupabase([RuntimeError("PGRST202 pending_tool_call_replace missing")])
        with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
            self.save(fake)
        self.assertEqual(fake.rows, [])

    def test_database_errors_become_capability_unavailable(self) -> None:
        fake = FakeSupabase([RuntimeError("connection reset")])
        with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
            self.save(fake)


if __name__ == "__main__":
    unittest.main()
