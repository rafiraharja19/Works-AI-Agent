"""5.7c S2: POST /api/chat/stream menolak giliran kedua (409 conversation_busy) selagi Run hidup di percakapan tersimpan."""

import asyncio
import unittest
from unittest import mock

from fastapi import HTTPException

from channels import layer
from routers import chat_stream

_DEFAULTS = dict(
    message="halo", conversation_id=None, incognito="false", history="[]", files=[], file_url=None, file_references=None,
    user_name="Uji", repair_hint=None, regenerate_of=None, edit_of=None, side_chat_of=None, side_anchor=None, side_history=None,
    model=None, x_response_protocol=None,
)


class ChatStreamBusyTests(unittest.TestCase):
    def call(self, busy, **form):
        """Panggil rute langsung; `_prepare_chat_stream` diganti RuntimeError sebagai penanda 'lolos penjaga'."""
        with mock.patch.object(layer.runs, "active_for", return_value=busy), mock.patch.object(
            chat_stream, "_prepare_chat_stream", side_effect=RuntimeError("lolos")
        ) as prepare:
            try:
                asyncio.run(chat_stream.chat_stream(mock.Mock(), **{**_DEFAULTS, **form}))
            except (HTTPException, RuntimeError) as exc:
                return exc, prepare
        raise AssertionError("tidak ada galat")

    def test_rejected_while_run_alive(self):
        exc, prepare = self.call(True, conversation_id="c1")
        self.assertIsInstance(exc, HTTPException)
        self.assertEqual(exc.status_code, 409)
        self.assertEqual(exc.detail["code"], "conversation_busy")
        prepare.assert_not_called()  # pesan pengguna tidak ditulis

    def test_accepted_after_run_finished(self):
        exc, prepare = self.call(False, conversation_id="c1")
        self.assertIsInstance(exc, RuntimeError)
        prepare.assert_called_once()

    def test_incognito_side_chat_and_new_conversation_not_guarded(self):
        for form in ({"conversation_id": "c1", "incognito": "true"}, {"conversation_id": "c1", "side_chat_of": "c1"}, {}):
            exc, prepare = self.call(True, **form)
            self.assertIsInstance(exc, RuntimeError, form)
            prepare.assert_called_once()

    def test_busy_is_per_conversation_so_two_conversations_stream_together(self):
        # 34.17e tahap 1: larangan hanya per percakapan; percakapan lain tetap boleh streaming serentak (batas 4 = batas UI, O-C).
        import run_manager

        mgr = run_manager.RunManager()
        mgr.runs["r1"] = run_manager.Run(id="r1", kind="chat", conversation_id="c1", persistent=True)
        mgr.runs["r2"] = run_manager.Run(id="r2", kind="chat", conversation_id="c2", persistent=True)
        self.assertTrue(mgr.active_for("c1"))
        self.assertTrue(mgr.active_for("c2"))
        self.assertFalse(mgr.active_for("c3"))


if __name__ == "__main__":
    unittest.main()
