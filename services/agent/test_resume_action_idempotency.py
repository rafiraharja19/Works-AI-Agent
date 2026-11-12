"""Fase 21.1 (AB-02-01): tindakan yang disetujui lewat kartu tidak dijalankan dua kali bila lanjutan model gagal lalu jawaban dikirim ulang."""

import unittest
from unittest import mock

import conversations
import gemini_client
import pending_tool_calls
import run_context
import tools_local
from store import db

ANSWER = {"answers": [{"question": "q", "selected": [tools_local.APPROVE_LABEL]}]}


def state(tool="write_file"):
    return {
        "contents": [],
        "system_instruction": "s",
        "model": "m",
        "approval": {"tool": tool, "args": {"path": "C:/x/a.txt", "content": "hi", "overwrite": True}, "summary": "tulis", "slot": 0, "results": [None], "image_parts": [], "asked_at": 0},
    }


class ResumeIdempotencyTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.conv = conversations.get_or_create_conversation(None)["id"]
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t", conversation_id=self.conv))
        self.addCleanup(run_context._current.reset, token)
        self.executed = []

        def run_approval(approval, approved, remember_for_session=False, note=""):
            self.executed.append(approval["tool"])
            return {"ok": True, "n": len(self.executed)}

        patcher = mock.patch.object(tools_local, "run_approval", run_approval)
        patcher.start()
        self.addCleanup(patcher.stop)

    def resume(self, pending_id, *, fail_after_action):
        def loop(*args, **kwargs):
            if fail_after_action:
                raise RuntimeError("model gagal")
            yield ("text", "selesai")

        with mock.patch.object(gemini_client, "_run_agentic_loop", loop):
            return list(gemini_client.resume_agentic_stream(state(), ANSWER, tool_dispatcher=None, pending_id=pending_id))

    def test_action_runs_once_even_when_resume_is_retried_after_a_model_failure(self):
        with self.assertRaises(RuntimeError):
            self.resume("p1", fail_after_action=True)
        self.assertEqual(len(self.executed), 1)
        self.resume("p1", fail_after_action=False)  # pengguna mengirim ulang jawaban yang sama
        self.assertEqual(len(self.executed), 1)

    def test_a_different_checkpoint_runs_its_own_action(self):
        self.resume("p1", fail_after_action=False)
        self.resume("p2", fail_after_action=False)
        self.assertEqual(len(self.executed), 2)

    def test_denied_answer_is_never_stored_or_reused(self):
        deny = {"answers": [{"question": "q", "selected": [tools_local.DENY_LABEL]}]}
        with mock.patch.object(gemini_client, "_run_agentic_loop", lambda *a, **k: iter(())):
            list(gemini_client.resume_agentic_stream(state(), deny, tool_dispatcher=None, pending_id="p1"))
        self.assertIsNone(pending_tool_calls.load_action_result("p1"))


if __name__ == "__main__":
    unittest.main()
