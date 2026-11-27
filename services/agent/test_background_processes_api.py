"""Tes rute proses shell latar per percakapan (25c.6): GET /api/background/processes & POST .../stop."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "WORKS_DISABLE_LOCAL_ACCESS": "1",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import main
    import process_manager
    import run_context
    from store import audit, db


class BackgroundProcessesApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name, "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        process_manager.reset()
        self.client = TestClient(main.app)
        # Gunakan cwd di luar TemporaryDirectory test agar tidak memicu WinError 32
        self.work_cwd = Path(tempfile.gettempdir())

    def tearDown(self) -> None:
        process_manager.reset()

    def _start_sleep_process(
        self,
        conversation_id: str | None,
        *,
        kind: str = "shell",
        command: str | None = None,
        env: dict[str, str] | None = None,
    ) -> process_manager.ProcInfo:
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation_id))
        try:
            if kind == "agent":
                return process_manager.start(
                    "agent-run",
                    self.work_cwd,
                    argv=[sys.executable, "-c", "import time; time.sleep(30)"],
                    kind="agent",
                    label="agent",
                )
            prefix = f'& "{sys.executable}"' if sys.platform == "win32" else f'"{sys.executable}"'
            cmd = command or f'{prefix} -c "import time; time.sleep(30)"'
            return process_manager.start(cmd, self.work_cwd, env=env, kind="shell")
        finally:
            run_context._current.reset(token)

    def test_list_only_returns_shell_processes_owned_by_conversation_and_redacts_secrets(self) -> None:
        prefix = f'& "{sys.executable}"' if sys.platform == "win32" else f'"{sys.executable}"'
        p1 = self._start_sleep_process(
            "conv-a",
            command=f'{prefix} -c "import time; time.sleep(30)" # supersecretval123',
            env={"MY_TOKEN": "supersecretval123"},
        )
        self._start_sleep_process("conv-b")
        self._start_sleep_process(None)
        self._start_sleep_process("conv-a", kind="agent")

        res = self.client.get("/api/background/processes", params={"conversation_id": "conv-a"})
        self.assertEqual(res.status_code, 200)
        items = res.json()["processes"]
        self.assertEqual([item["id"] for item in items], [p1.id])
        self.assertEqual(items[0]["status"], "running")
        self.assertNotIn("supersecretval123", items[0]["command"])
        self.assertIsInstance(items[0]["started_at"], float)

        res_other = self.client.get("/api/background/processes", params={"conversation_id": "conv-none"})
        self.assertEqual(res_other.status_code, 200)
        self.assertEqual(res_other.json()["processes"], [])

    def test_stop_enforces_conversation_ownership_and_stops_owned_process(self) -> None:
        p1 = self._start_sleep_process("conv-a")
        p_ownerless = self._start_sleep_process(None)
        p_agent = self._start_sleep_process("conv-a", kind="agent")

        # Percakapan lain tidak boleh menghentikan p1
        res_wrong = self.client.post(f"/api/background/processes/{p1.id}/stop", json={"conversation_id": "conv-b"})
        self.assertEqual(res_wrong.status_code, 404)
        self.assertEqual(p1.status, "running")

        # Proses tanpa pemilik tidak boleh dihentikan lewat rute percakapan
        res_ownerless = self.client.post(f"/api/background/processes/{p_ownerless.id}/stop", json={"conversation_id": "conv-a"})
        self.assertEqual(res_ownerless.status_code, 404)
        self.assertEqual(p_ownerless.status, "running")

        # Proses kind=agent tidak boleh dihentikan lewat rute proses shell
        res_agent = self.client.post(f"/api/background/processes/{p_agent.id}/stop", json={"conversation_id": "conv-a"})
        self.assertEqual(res_agent.status_code, 404)
        self.assertEqual(p_agent.status, "running")

        # ID tidak ada -> 404
        res_missing = self.client.post("/api/background/processes/p999999/stop", json={"conversation_id": "conv-a"})
        self.assertEqual(res_missing.status_code, 404)

        # Pemilik sah -> berhenti dan status menjadi stopped
        res_ok = self.client.post(f"/api/background/processes/{p1.id}/stop", json={"conversation_id": "conv-a"})
        self.assertEqual(res_ok.status_code, 200)
        body = res_ok.json()
        self.assertEqual(body["id"], p1.id)
        self.assertEqual(body["status"], "stopped")
        self.assertIsNotNone(body["finished_at"])

    def test_validation_rejects_missing_conversation_id_and_extra_fields(self) -> None:
        res_get = self.client.get("/api/background/processes")
        self.assertEqual(res_get.status_code, 422)
        res_post = self.client.post(
            "/api/background/processes/p1/stop",
            json={"conversation_id": "conv-a", "extra": True},
        )
        self.assertEqual(res_post.status_code, 422)

    def test_stop_success_writes_one_audit_log_row_without_command_or_secrets(self) -> None:
        prefix = f'& "{sys.executable}"' if sys.platform == "win32" else f'"{sys.executable}"'
        p1 = self._start_sleep_process(
            "conv-a",
            command=f'{prefix} -c "import time; time.sleep(30)" # supersecretval123',
            env={"MY_TOKEN": "supersecretval123"},
        )
        self.assertEqual(audit.recent(10, "process_manage"), [])

        res = self.client.post(f"/api/background/processes/{p1.id}/stop", json={"conversation_id": "conv-a"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "stopped")

        rows = audit.recent(10, "process_manage")
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["tool"], "process_manage")
        self.assertEqual(row["tier"], "read")
        self.assertEqual(row["decision"], "executed")
        self.assertEqual(row["actor"], "user")
        self.assertEqual(row["channel"], "desktop")
        self.assertEqual(row["conversation_id"], "conv-a")
        self.assertEqual(row["summary"], f"stop {p1.id}")
        self.assertEqual(json.loads(row["detail"]), {"process_id": p1.id})
        self.assertNotIn("supersecretval123", row["summary"])
        self.assertNotIn("supersecretval123", row["detail"])
        self.assertNotIn("time.sleep", row["summary"])
        self.assertNotIn("time.sleep", row["detail"])

    def test_rejected_stop_writes_no_audit_log(self) -> None:
        p_shell = self._start_sleep_process("conv-a")
        p_ownerless = self._start_sleep_process(None)
        p_agent = self._start_sleep_process("conv-a", kind="agent")

        for pid, conv in (
            (p_shell.id, "conv-b"),
            (p_ownerless.id, "conv-a"),
            (p_agent.id, "conv-a"),
            ("p999999", "conv-a"),
        ):
            res = self.client.post(f"/api/background/processes/{pid}/stop", json={"conversation_id": conv})
            self.assertEqual(res.status_code, 404)

        self.assertEqual(p_shell.status, "running")
        self.assertEqual(p_ownerless.status, "running")
        self.assertEqual(p_agent.status, "running")
        self.assertEqual(audit.recent(10), [])


if __name__ == "__main__":
    unittest.main()
