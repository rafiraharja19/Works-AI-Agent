"""14b 11.2zb0: bukti eksekusi ganda tool saat jawaban kartu izin dikirim ulang sesudah model gagal.

Jalur NYATA: DB :memory:, `_prepare_ask_user_response` (klaim) -> `_stream_ask_user_response` -> `resume_agentic_stream` -> `tools_local.run_approval`
-> `release_pending_tool_call` di `finally`. Yang dipalsukan hanya model (`_run_agentic_loop`) dan efek tool (`_execute_approved`, penghitung).
Tanpa jaringan, tanpa kunci, DB nyata tidak disentuh.
"""

import asyncio
import os
import time
import unittest
from unittest import mock

import gemini_client
import pending_tool_calls
import run_context
import test_resume_guard as guard
import tools_local
from chat_pipeline import resume_response
from chat_pipeline.resume_response import _prepare_ask_user_response, _stream_ask_user_response
from schemas import AskUserQuestionResponseRequest

CARD = {
    "question": "Run this command?",
    "header": "Approval",
    "kind": "approval",
    "multiSelect": False,
    "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}],
}


class DoubleExecutionTests(guard.PendingStoreTestCase):
    def setUp(self) -> None:
        super().setUp()
        env = mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})  # seperti test_double_answer: cek cabang aktif, sama dengan aplikasi
        env.start()
        self.addCleanup(env.stop)
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t", conversation_id=self.cid))  # seperti RunManager.start di start_resume
        self.addCleanup(run_context._current.reset, token)
        self.executed: list[str] = []
        self.model_fails = True
        self.model_calls = 0

        def execute(tool, args):  # tool palsu: hanya menghitung panggilan
            self.executed.append(tool)
            return {"ok": True, "run": len(self.executed)}

        def loop(*args, **kwargs):  # model palsu: gagal SESUDAH tool dieksekusi (resume_agentic_stream sudah menjalankannya)
            self.model_calls += 1
            if self.model_fails:
                raise RuntimeError("model gagal")
            yield ("text", "selesai")

        for target, name, value in (
            (tools_local, "_execute_approved", execute),
            (gemini_client, "_run_agentic_loop", loop),
            (resume_response, "_schedule_stream_idle", lambda *a, **k: None),
        ):
            patcher = mock.patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def checkpoint(self, *, asked_at: float | None = None) -> str:
        self.state = {**self.state, "approval": {
            "tool": "run_shell", "args": {"command": "echo hi"}, "summary": "echo hi", "slot": 0,
            "results": [None], "image_parts": [], "asked_at": time.time() if asked_at is None else asked_at,
        }}
        return self.save(questions=[CARD])

    def answer(self, pending_id: str, choice: str = "approve") -> list:
        """Satu kiriman jawaban penuh seperti endpoint: klaim lalu drain stream SSE; kembalikan frame."""
        body = AskUserQuestionResponseRequest(pending_id=pending_id, answers=[{"question": CARD["question"], "selected": [choice]}])
        claimed = _prepare_ask_user_response(body)

        async def drain() -> list:
            return [frame async for frame in _stream_ask_user_response(claimed, body.model_dump()["answers"], 2)]

        return asyncio.run(drain())

    def row(self, pending_id: str) -> dict:
        return self.db.row("SELECT status, attempt_id FROM pending_tool_calls WHERE id = ?", (pending_id,))

    def stored(self, pending_id: str):
        return pending_tool_calls.load_action_result(pending_id)

    # --- Allow + model gagal ---------------------------------------------------------------------------------------

    def test_allow_then_model_fails_then_manual_retry_runs_the_tool_once(self) -> None:
        pid = self.checkpoint()
        frames = self.answer(pid)
        self.assertTrue(any("something went wrong" in str(f) for f in frames))
        self.assertEqual((self.executed, self.row(pid)["status"]), (["run_shell"], "pending"))  # tool jalan 1x, kartu kembali pending
        self.assertIsNotNone(self.stored(pid))  # penanda idempoten: pending_action_results
        self.answer(pid)  # Retry, model masih gagal
        self.assertEqual(len(self.executed), 1)
        self.model_fails = False
        self.answer(pid)  # Retry, model pulih
        self.assertEqual(len(self.executed), 1)
        self.assertIsNone(self.db.row("SELECT id FROM pending_tool_calls WHERE id = ?", (pid,)))  # checkpoint selesai
        self.assertEqual(self.model_calls, 3)

    def test_allow_then_model_fails_with_client_auto_retry_3x_runs_the_tool_once(self) -> None:
        pid = self.checkpoint()
        for _ in range(4):  # 1 percobaan + 3 ulang otomatis (ANSWER_RETRY_LIMIT)
            self.answer(pid)
        self.assertEqual(len(self.executed), 1)
        self.assertEqual(self.row(pid)["status"], "pending")

    # --- Deny dan kedaluwarsa --------------------------------------------------------------------------------------

    def test_deny_then_model_fails_never_runs_the_tool_and_stores_nothing(self) -> None:
        pid = self.checkpoint()
        for _ in range(4):
            self.answer(pid, "deny")
        self.assertEqual(self.executed, [])
        self.assertIsNone(self.stored(pid))  # penolakan tidak punya penanda: tiap kirim ulang memanggil model lagi
        self.assertEqual((self.row(pid)["status"], self.model_calls), ("pending", 4))

    def test_deny_failure_does_not_block_a_later_allow(self) -> None:
        pid = self.checkpoint()
        self.answer(pid, "deny")
        self.answer(pid, "approve")  # penolakan yang gagal belum final: pengguna masih bisa menyetujui
        self.assertEqual(len(self.executed), 1)

    def test_expired_card_with_allow_never_runs_the_tool_even_across_retries(self) -> None:
        pid = self.checkpoint(asked_at=time.time() - 24 * 3600)
        for _ in range(4):
            self.answer(pid, "approve")
        self.assertEqual(self.executed, [])
        self.assertIn("approval_expired", str(self.stored(pid)))  # kedaluwarsa tersimpan sebagai hasil aksi (pilihan bukan deny)
        self.assertEqual((self.row(pid)["status"], self.model_calls), ("pending", 4))  # kedaluwarsa pun memanggil model tiap kali

    def test_expired_card_with_deny_never_runs_the_tool(self) -> None:
        pid = self.checkpoint(asked_at=time.time() - 24 * 3600)
        self.answer(pid, "deny")
        self.assertEqual(self.executed, [])

    # --- Celah ------------------------------------------------------------------------------------------------------

    def test_deny_after_a_failed_allow_tells_the_model_it_was_declined_though_the_tool_ran(self) -> None:
        """Perilaku sekarang (dokumentasi): tool SUDAH jalan, lalu Retry dengan Deny -> tool tidak jalan lagi, tetapi model diberi hasil 'ditolak'."""
        pid = self.checkpoint()
        self.answer(pid, "approve")
        seen: list = []

        def loop(messages=None, **kwargs):
            seen.append(messages)
            yield ("text", "selesai")

        with mock.patch.object(gemini_client, "_run_agentic_loop", loop):
            self.answer(pid, "deny")
        self.assertEqual(len(self.executed), 1)
        self.assertIn("denied_by_user", repr(seen[0][-1]))

    @unittest.expectedFailure
    def test_save_failure_of_the_action_marker_must_not_cause_a_second_run(self) -> None:
        """BUG (xfail): bila `save_action_result` gagal (galat DB; ia hanya mencatat peringatan) atau proses mati antara eksekusi dan penyimpanan,
        Retry menjalankan tool lagi: tidak ada penanda lain (receipt/attempt_id tidak mencatat eksekusi)."""
        pid = self.checkpoint()
        real = pending_tool_calls.db.execute

        def flaky(sql, *a, **k):
            if "pending_action_results" in str(sql) and "INSERT" in str(sql):
                raise RuntimeError("disk penuh")
            return real(sql, *a, **k)

        with mock.patch.object(pending_tool_calls.db, "execute", flaky):
            self.answer(pid)
        self.assertIsNone(self.stored(pid))
        self.answer(pid)
        self.assertEqual(len(self.executed), 1)  # kenyataan: 2


if __name__ == "__main__":
    unittest.main()
