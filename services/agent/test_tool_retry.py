"""14c-5 (AS-41): checkpoint per langkah tool dan Retry. DB :memory: sungguhan; dispatcher dipalsukan agar tanpa efek samping."""

import json
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
import run_context
import tool_retry
from chat_pipeline.finalize import ResponseFinalizer
from store import db, tool_checkpoints


class FakeTelemetry:
    def record_tool_call(self, *_a, **_k): ...
    def record_tool_result(self, *_a, **_k): ...


def finalizer() -> ResponseFinalizer:
    return ResponseFinalizer(protocol_version=2, telemetry=FakeTelemetry())


class Base(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]
        token = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id=self.cid))
        self.addCleanup(run_context._current.reset, token)

    def run_step(self, name: str, args: dict, response: dict, call_id: str = "c1") -> dict:
        """Giliran asli: panggilan + hasil lewat finalizer, lalu simpan daftar aktivitas ke pesan seperti ``messages.tool_activity``."""
        fin = finalizer()
        list(fin.iter_accept_item(("__tool_call__", name, args, call_id)))
        list(fin.iter_accept_item(("__tool_result__", name, response, call_id, 12)))
        self.mid = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "x", "tool_activity": fin.activity.items})["id"]
        return fin.activity.items[0]

    def message_items(self) -> list:
        return db.row("SELECT tool_activity FROM messages WHERE id = ?", (self.mid,))["tool_activity"]


def fake_dispatcher(response, calls: list):
    def factory():
        def dispatch(name, args):
            calls.append((name, args, run_context.current().channel, run_context.tainted_by()))
            return response, None
        return dispatch
    return factory


class CheckpointRecordTests(Base):
    def test_failed_step_is_checkpointed_with_full_args_and_tier(self) -> None:
        item = self.run_step("run_shell", {"command": "pytest -x " + "a" * 600, "cwd": "D:/w"}, {"error": "execution_failed", "message": "Failed"})
        self.assertTrue(item["retryable"])  # UI menampilkan Retry hanya bila ada checkpoint
        row = tool_checkpoints.get(self.cid, "c1")
        self.assertEqual((row["tool"], row["tier"], row["status"], row["attempts"]), ("run_shell", "exec", "failed", 0))
        self.assertEqual(row["args"], {"command": "pytest -x " + "a" * 600, "cwd": "D:/w"})  # utuh, bukan ringkasan 400 karakter

    def test_ok_step_and_exit_nonzero_codes(self) -> None:
        self.run_step("read_file", {"path": "a"}, {"content": "ok"}, "ok1")
        self.assertIsNone(tool_checkpoints.get(self.cid, "ok1"))
        self.run_step("run_shell", {"command": "false"}, {"exit_code": 1, "output": "x"}, "nz")
        self.assertIsNotNone(tool_checkpoints.get(self.cid, "nz"))

    def test_not_checkpointed_cases(self) -> None:
        self.run_step("run_shell", {"command": "x", "secrets": ["K"]}, {"error": "execution_failed"}, "s1")  # secrets tidak disimpan
        cli = self.run_step("coding_agent", {"task": "t"}, {"error": "execution_failed"}, "cli")  # mesin CLI
        self.assertNotIn("retryable", cli)
        self.run_step("mcp_call", {"server": "a", "tool": "b"}, {"error": "execution_failed"}, "mcp")
        for code in ("denied_by_user", "approval_expired", "denied_by_rule", "blocked_by_policy"):
            self.run_step("run_shell", {"command": "x"}, {"error": code}, code)
        for call_id in ("s1", "cli", "mcp", "denied_by_user", "approval_expired", "denied_by_rule", "blocked_by_policy"):
            self.assertIsNone(tool_checkpoints.get(self.cid, call_id), call_id)

    def test_retention_purges_old_rows(self) -> None:
        db.execute(
            "INSERT INTO tool_checkpoints (call_id, conversation_id, tool, args, tier, status, attempts, created_at, updated_at) VALUES ('old', ?, 'run_shell', '{}', 'exec', 'failed', 0, '2000-01-01', '2000-01-01')",
            (self.cid,))
        self.run_step("run_shell", {"command": "x"}, {"error": "execution_failed"})
        self.assertIsNone(tool_checkpoints.get(self.cid, "old"))


class RetryTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.args = {"command": "pytest -x", "cwd": "D:/w"}
        self.run_step("run_shell", self.args, {"error": "execution_failed", "message": "Failed"})

    def retry(self, response, calls):
        with mock.patch("chat_pipeline.helpers._make_agentic_dispatcher", fake_dispatcher(response, calls)):
            return tool_retry.retry(self.cid, "c1")

    def test_retry_runs_same_tool_with_same_args_and_overwrites_card(self) -> None:
        calls: list = []
        out = self.retry({"exit_code": 0, "output": "passed"}, calls)
        self.assertEqual([c[:2] for c in calls], [("run_shell", self.args)])
        self.assertEqual((out["already_done"], out["item"]["status"], out["item"]["retried"]), (False, "ok", 1))
        self.assertNotIn("error_code", out["item"])
        stored = self.message_items()[0]
        self.assertEqual((stored["status"], stored["result_preview"], stored["retried"]), ("ok", "passed", 1))
        self.assertEqual(tool_checkpoints.get(self.cid, "c1")["status"], "done")

    def test_retry_that_fails_again_can_be_retried_again(self) -> None:
        calls: list = []
        out = self.retry({"error": "execution_failed", "message": "still"}, calls)
        self.assertEqual((out["item"]["status"], out["item"]["retried"]), ("error", 1))
        self.assertEqual(tool_checkpoints.get(self.cid, "c1")["status"], "failed")
        out = self.retry({"exit_code": 0, "output": "ok"}, calls)
        self.assertEqual((out["item"]["status"], out["item"]["retried"], len(calls)), ("ok", 2, 2))

    def test_double_retry_after_success_is_idempotent(self) -> None:
        calls: list = []
        self.retry({"exit_code": 0, "output": "ok"}, calls)
        again = self.retry({"error": "must_not_run"}, calls)
        self.assertEqual((again["already_done"], again["item"]["status"], len(calls)), (True, "ok", 1))

    def test_concurrent_retry_is_rejected_while_one_is_running(self) -> None:
        self.assertTrue(tool_checkpoints.claim(self.cid, "c1"))
        calls: list = []
        with self.assertRaises(tool_retry.RetryError) as ctx:
            self.retry({"exit_code": 0}, calls)
        self.assertEqual((ctx.exception.status, ctx.exception.code, calls), (409, "retry_in_progress", []))

    def test_stale_retrying_claim_can_be_taken_over(self) -> None:
        tool_checkpoints.claim(self.cid, "c1")
        db.execute("UPDATE tool_checkpoints SET updated_at = ? WHERE call_id = 'c1'", (db.now_iso(-3600),))
        out = self.retry({"exit_code": 0, "output": "ok"}, [])
        self.assertEqual(out["item"]["status"], "ok")

    def test_tier_cannot_rise_or_change(self) -> None:
        db.execute("UPDATE tool_checkpoints SET tier = 'read' WHERE call_id = 'c1'")  # tercatat read, tool kini exec
        calls: list = []
        with self.assertRaises(tool_retry.RetryError) as ctx:
            self.retry({"exit_code": 0}, calls)
        self.assertEqual((ctx.exception.code, calls), ("tier_changed", []))

    def test_new_approval_needed_is_not_run_silently(self) -> None:
        calls: list = []
        with self.assertRaises(tool_retry.RetryError) as ctx:
            self.retry({"__approval__": {"tool": "run_shell", "args": self.args}}, calls)
        self.assertEqual((ctx.exception.status, ctx.exception.code), (409, "approval_required"))
        item = self.message_items()[0]
        self.assertEqual((item["status"], "retried" in item), ("error", False))  # kartu tidak berubah
        self.assertEqual(tool_checkpoints.get(self.cid, "c1")["status"], "failed")  # bisa dicoba lagi setelah izin ada

    def test_expired_or_denied_steps_have_no_checkpoint_to_retry(self) -> None:
        self.run_step("run_shell", {"command": "x"}, {"error": "approval_expired"}, "exp")
        with self.assertRaises(tool_retry.RetryError) as ctx:
            tool_retry.retry(self.cid, "exp")
        self.assertEqual(ctx.exception.status, 404)

    def test_policy_still_applies_for_real_run_shell(self) -> None:
        """Dispatcher nyata: cwd di luar folder yang diizinkan tetap ditolak kebijakan saat retry; proses tidak pernah dijalankan."""
        with mock.patch("tools_local._do_shell") as shell:
            out = tool_retry.retry(self.cid, "c1")
        shell.assert_not_called()
        self.assertEqual((out["item"]["status"], out["item"]["error_code"]), ("error", "permission_denied"))

    def test_taint_and_channel_are_restored(self) -> None:
        db.execute("UPDATE tool_checkpoints SET tainted = 'web', channel = 'telegram' WHERE call_id = 'c1'")
        calls: list = []
        self.retry({"exit_code": 0}, calls)
        self.assertEqual((calls[0][2], calls[0][3]), ("telegram", "web"))


class RetryApiTests(Base):
    def test_endpoint_statuses(self) -> None:
        client = TestClient(main.app)
        url = f"/api/conversations/{self.cid}/tool-steps/c1/retry"
        self.assertEqual(client.post(url, json={}).status_code, 404)
        self.run_step("run_shell", {"command": "x"}, {"error": "execution_failed"})
        with mock.patch("chat_pipeline.helpers._make_agentic_dispatcher", fake_dispatcher({"exit_code": 0, "output": "ok"}, [])):
            body = client.post(url, json={}).json()
            self.assertEqual((body["already_done"], body["item"]["status"]), (False, "ok"))
            self.assertTrue(client.post(url, json={}).json()["already_done"])
        with mock.patch("chat_pipeline.helpers._make_agentic_dispatcher", fake_dispatcher({"__approval__": {}}, [])):
            self.run_step("run_shell", {"command": "y"}, {"error": "execution_failed"}, "c2")
            reply = client.post(f"/api/conversations/{self.cid}/tool-steps/c2/retry", json={})
            self.assertEqual((reply.status_code, reply.json()["detail"]["code"]), (409, "approval_required"))


if __name__ == "__main__":
    unittest.main()
