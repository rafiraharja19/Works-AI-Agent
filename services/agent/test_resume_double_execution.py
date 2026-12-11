"""14b 11.2zb0/11.2zb: bukti eksekusi ganda tool saat jawaban kartu izin dikirim ulang sesudah model gagal.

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
        env = mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on", "AGENT_LEARNING_REVIEW": "off"})  # seperti test_double_answer: cek cabang aktif, sama dengan aplikasi  # tinjauan belajar bawaan menyala dan memanggil model nyata di thread latar (urutan modul menentukan apakah bocor)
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
            "tool": "run_shell", "args": {"command": "echo hi"}, "args_sha": tools_local._args_sha("run_shell", {"command": "echo hi"}), "summary": "echo hi", "slot": 0,
            "results": [None], "image_parts": [], "asked_at": time.time() if asked_at is None else asked_at, "call_id": "c1",
        }, "tool_activity": [{"id": "c1", "kind": "shell", "name": "run_shell", "status": "waiting_approval"}]}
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

    # --- Deny dan kedaluwarsa: selesai lokal, tanpa model (11.2zb) ---------------------------------------------------

    def gone(self, pid: str) -> bool:
        return self.db.row("SELECT id FROM pending_tool_calls WHERE id = ?", (pid,)) is None

    def test_deny_closes_locally_without_calling_the_model(self) -> None:
        pid = self.checkpoint()
        frames = self.answer(pid, "deny")
        self.assertEqual((self.executed, self.model_calls), ([], 0))
        self.assertTrue(self.gone(pid))  # checkpoint selesai, bukan kembali pending
        self.assertFalse(any("something went wrong" in str(f) for f in frames))
        self.assertTrue(any("denied_by_user" in str(f) for f in frames))  # hasil tool tampil di aktivitas, bukan teks galat
        self.answer(pid, "deny")  # kirim ulang memutar receipt: tetap tanpa model
        self.assertEqual(self.model_calls, 0)

    def _expired(self, choice: str) -> None:
        pid = self.checkpoint(asked_at=time.time() - 24 * 3600)
        frames = self.answer(pid, choice)
        self.assertEqual((self.executed, self.model_calls), ([], 0))
        self.assertTrue(self.gone(pid))
        self.assertFalse(any("something went wrong" in str(f) for f in frames))
        self.assertTrue(any("approval_expired" in str(f) or "denied_by_user" in str(f) for f in frames))
        self.assertIsNone(self.stored(pid))  # kedaluwarsa tidak lagi disimpan sebagai hasil aksi

    def test_expired_card_with_allow_closes_locally(self) -> None:
        self._expired("approve")

    def test_expired_card_with_deny_closes_locally(self) -> None:
        self._expired("deny")

    def test_deny_after_a_failed_allow_gives_the_model_the_stored_result_not_a_local_denial(self) -> None:
        """Penjaga: tool SUDAH jalan (Allow, model gagal); Deny sesudahnya tidak boleh diselesaikan lokal atau dilaporkan 'ditolak'."""
        pid = self.checkpoint()
        self.answer(pid, "approve")
        seen: list = []

        def loop(messages=None, **kwargs):
            seen.append(messages)
            yield ("text", "selesai")

        with mock.patch.object(gemini_client, "_run_agentic_loop", loop):
            self.answer(pid, "deny")
        self.assertEqual(len(self.executed), 1)
        self.assertEqual(len(seen), 1)  # model dipanggil dengan hasil tersimpan
        self.assertNotIn("denied_by_user", repr(seen[0][-1]))
        self.assertIn("'run': 1", repr(seen[0][-1]))
        self.assertTrue(self.gone(pid))

    def test_allow_still_runs_the_tool_and_calls_the_model(self) -> None:
        pid = self.checkpoint()
        self.model_fails = False
        self.answer(pid, "approve")
        self.assertEqual((len(self.executed), self.model_calls), (1, 1))

    # --- Celah ------------------------------------------------------------------------------------------------------

    def test_save_failure_of_the_action_result_must_not_cause_a_second_run(self) -> None:
        """11.2zc: `save_action_result` gagal -> penanda write-ahead tetap ada; Retry = `execution_uncertain`, tool tidak jalan lagi, model tidak dipanggil."""
        pid = self.checkpoint()
        real = pending_tool_calls.db.execute

        def flaky(sql, *a, **k):
            if "pending_action_results" in str(sql) and "INSERT" in str(sql):
                raise RuntimeError("disk penuh")
            return real(sql, *a, **k)

        with mock.patch.object(pending_tool_calls.db, "execute", flaky):
            self.answer(pid)
        self.assertIsNone(self.stored(pid))
        calls = self.model_calls
        frames = self.answer(pid)
        self.assertEqual(len(self.executed), 1)
        self.assertEqual(self.model_calls, calls)
        self.assertTrue(any("execution_uncertain" in str(f) for f in frames))
        self.assertTrue(self.gone(pid))

    def test_marker_write_failure_means_the_tool_does_not_run(self) -> None:
        pid = self.checkpoint()
        real = pending_tool_calls.db.execute

        def flaky(sql, *a, **k):
            if "pending_action_starts" in str(sql) and "INSERT" in str(sql):
                raise RuntimeError("disk penuh")
            return real(sql, *a, **k)

        with mock.patch.object(pending_tool_calls.db, "execute", flaky):
            self.answer(pid)
        self.assertEqual(self.executed, [])
        self.assertIsNone(self.stored(pid))
        self.assertFalse(pending_tool_calls.action_started(pid))

    def test_process_death_after_marker_retry_does_not_rerun(self) -> None:
        pid = self.checkpoint()
        self.assertTrue(pending_tool_calls.mark_action_started(pid, self.cid, "run_shell"))  # proses "mati" sebelum hasil tersimpan
        frames = self.answer(pid, "approve")
        self.assertTrue(any("execution_uncertain" in str(f) for f in frames))
        self.assertTrue(self.gone(pid))
        self.answer(pid, "deny")  # kirim ulang: receipt diputar
        self.assertEqual((self.executed, self.model_calls), ([], 0))

    def test_marker_exists_after_normal_allow(self) -> None:
        pid = self.checkpoint()
        self.model_fails = False
        self.answer(pid)
        self.assertTrue(pending_tool_calls.action_started(pid))
        self.assertEqual(len(self.executed), 1)


class MigrationTests(unittest.TestCase):
    def test_upgrade_from_0072_keeps_old_data_and_adds_marker_table(self) -> None:
        import shutil
        import sqlite3
        import tempfile
        from pathlib import Path

        from store import migrate

        with tempfile.TemporaryDirectory() as tmp:
            old_dir = Path(tmp) / "migrations"
            old_dir.mkdir()
            for number, path in migrate.migration_files():
                if number <= 72:
                    shutil.copy(path, old_dir / path.name)
            conn = sqlite3.connect(str(Path(tmp) / "works.db"), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, old_dir), 72)
            conn.execute("INSERT INTO conversations (id) VALUES ('c1')")
            conn.execute("INSERT INTO pending_action_results (pending_id, conversation_id, tool, result) VALUES ('p1', 'c1', 'run_shell', '{}')")
            self.assertEqual(migrate.migrate(conn), migrate.latest_version())
            self.assertEqual(conn.execute("SELECT pending_id FROM pending_action_results").fetchall(), [("p1",)])
            conn.execute("INSERT INTO pending_action_starts (pending_id, conversation_id, tool) VALUES ('p1', 'c1', 'run_shell')")
            conn.execute("DELETE FROM conversations WHERE id = 'c1'")  # cascade
            self.assertEqual(conn.execute("SELECT count(*) FROM pending_action_starts").fetchone()[0], 0)
            conn.close()


if __name__ == "__main__":
    unittest.main()
