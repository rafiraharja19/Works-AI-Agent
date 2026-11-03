"""14b.B2g (audit B2): jawaban ganda pada kartu yang sama tidak menjalankan apa pun dua kali dan tidak bisa membalik keputusan.

DB SQLite :memory: sungguhan (tanpa mock klaim/finalisasi), lewat `_prepare_ask_user_response` yang dipakai endpoint `POST /api/chat/ask-user-response`.
"""

import os
import unittest
from unittest import mock

from fastapi import HTTPException

import pending_tool_calls
import test_resume_guard as guard
from chat_pipeline.resume_response import _prepare_ask_user_response
from schemas import AskUserQuestionResponseRequest

CARD = {
    "question": "Allow the agent to do this?",
    "header": "Approval",
    "kind": "approval",
    "multiSelect": False,
    "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}],
}


def body(pending_id: str, choice: str) -> AskUserQuestionResponseRequest:
    return AskUserQuestionResponseRequest(pending_id=pending_id, answers=[{"question": CARD["question"], "selected": [choice]}])


class DoubleAnswerTests(guard.PendingStoreTestCase):
    def setUp(self) -> None:
        super().setUp()
        patcher = mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})  # pemeriksaan cabang aktif ikut berjalan, seperti di aplikasi
        patcher.start()
        self.addCleanup(patcher.stop)

    def messages(self) -> int:
        return self.db.row("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?", (self.cid,))["n"]

    def answer_and_finalize(self, pending_id: str, choice: str = "approve") -> dict:
        claimed = _prepare_ask_user_response(body(pending_id, choice))
        self.assertEqual(claimed["outcome"], "claimed")
        result = pending_tool_calls.finalize_pending_tool_call(
            self.cid, pending_id, claimed["attempt_id"], self.user_message, {"content": "Jawaban"}, {"message": "Jawaban"}, unread=True)
        self.assertEqual(result["outcome"], "finalized")
        return result

    def test_the_same_answer_twice_replays_the_receipt_and_adds_no_message(self) -> None:
        pending_id = self.save(questions=[CARD])
        first = self.answer_and_finalize(pending_id)
        count = self.messages()
        second = _prepare_ask_user_response(body(pending_id, "approve"))
        self.assertEqual(second["receipt"]["message_id"], first["message_id"])
        self.assertEqual(self.messages(), count)

    def test_a_different_answer_after_the_first_cannot_flip_the_decision(self) -> None:
        pending_id = self.save(questions=[CARD])
        first = self.answer_and_finalize(pending_id, "approve")
        second = _prepare_ask_user_response(body(pending_id, "deny"))
        self.assertEqual(second["receipt"]["message_id"], first["message_id"])
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(pending_id))

    def test_a_second_answer_while_the_first_is_still_running_gets_409(self) -> None:
        pending_id = self.save(questions=[CARD])
        _prepare_ask_user_response(body(pending_id, "approve"))
        with self.assertRaises(HTTPException) as caught:
            _prepare_ask_user_response(body(pending_id, "approve"))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertEqual(self.db.row("SELECT status FROM pending_tool_calls WHERE id = ?", (pending_id,))["status"], "running")

    def test_an_unknown_pending_id_is_404_not_a_replay(self) -> None:
        with self.assertRaises(HTTPException) as caught:
            _prepare_ask_user_response(body("tidak-ada", "approve"))
        self.assertEqual(caught.exception.status_code, 404)

    def test_the_action_result_is_recorded_once_so_a_retry_never_runs_the_tool_again(self) -> None:
        pending_id = self.save(questions=[CARD])
        pending_tool_calls.save_action_result(pending_id, self.cid, "run_shell", {"ok": True, "n": 1})
        pending_tool_calls.save_action_result(pending_id, self.cid, "run_shell", {"ok": True, "n": 2})
        self.assertEqual(pending_tool_calls.load_action_result(pending_id), {"ok": True, "n": 1})


if __name__ == "__main__":
    unittest.main()
