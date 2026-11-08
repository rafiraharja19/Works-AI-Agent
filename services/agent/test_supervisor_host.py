"""Worker supervisor sebagai proses terpisah (Fase 12, D10): lingkungan anak, mode, pemantauan/nyalakan ulang, dan satu proses anak NYATA
yang memproses permintaan lewat database bersama (gerbang menolak kandidat berisi kunci API: tidak butuh Docker atau Claude)."""

import asyncio
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import tools_skills as ts
from store import db
from store import skill_requests as requests_store
from supervisor import host as worker_host


class ChildEnvTests(unittest.TestCase):
    def test_provider_keys_and_session_token_are_not_inherited(self):
        base = {
            "PATH": "C:\\Windows", "SystemRoot": "C:\\Windows", "TEMP": "C:\\Temp", "APPDATA": "C:\\Users\\x\\AppData\\Roaming",
            "GEMINI_API_KEY": "g", "GROQ_API_KEY": "q", "TAVILY_API_KEY": "t", "ANTHROPIC_API_KEY": "a", "CLAUDE_CODE_OAUTH_TOKEN": "c",
            "TELEGRAM_BOT_TOKEN": "b", "HTTP_PROXY": "http://x", "AWS_SECRET_ACCESS_KEY": "s",
            "WORKS_DB_PATH": "D:\\data\\works.db", "WORKS_DATA_DIR": "D:\\data", "WORKS_API_TOKEN": "sesi", "WORKS_PARENT_PID": "1",
        }
        env = worker_host.child_env(base, parent_pid=4242)
        for leaked in ("GEMINI_API_KEY", "GROQ_API_KEY", "TAVILY_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "TELEGRAM_BOT_TOKEN", "HTTP_PROXY", "AWS_SECRET_ACCESS_KEY", "WORKS_API_TOKEN"):
            self.assertNotIn(leaked, env)
        self.assertEqual((env["PATH"], env["WORKS_DB_PATH"], env["WORKS_DATA_DIR"]), ("C:\\Windows", "D:\\data\\works.db", "D:\\data"))
        self.assertEqual(env["WORKS_PARENT_PID"], "4242")  # induk = backend, bukan nilai lama

    def test_mode_follows_database_and_env(self):
        with mock.patch.dict(os.environ, {"WORKS_DB_PATH": ":memory:"}):
            os.environ.pop("WORKS_SUPERVISOR_MODE", None)
            self.assertFalse(worker_host.process_mode())  # :memory: tidak bisa dibagi antar proses
        with tempfile.TemporaryDirectory() as folder:
            with mock.patch.dict(os.environ, {"WORKS_DB_PATH": str(Path(folder) / "works.db")}):
                os.environ.pop("WORKS_SUPERVISOR_MODE", None)
                self.assertTrue(worker_host.process_mode())
                os.environ["WORKS_SUPERVISOR_MODE"] = "inline"
                self.assertFalse(worker_host.process_mode())


class FakeProc:
    def __init__(self, lives_for: float, clock):
        self.pid = 1000
        self._die_at = clock() + lives_for
        self._clock = clock
        self.terminated = False

    def poll(self):
        return 0 if self.terminated or self._clock() >= self._die_at else None

    def terminate(self):
        self.terminated = True

    def wait(self, timeout=None):
        return 0

    def kill(self):
        self.terminated = True


class HostSupervisionTests(unittest.IsolatedAsyncioTestCase):
    def make_host(self, lifetimes):
        now = [0.0]
        spawned = []

        def clock():
            return now[0]

        async def sleep(seconds):
            now[0] += seconds
            await asyncio.sleep(0)

        def spawn():
            proc = FakeProc(lifetimes[min(len(spawned), len(lifetimes) - 1)], clock)
            spawned.append(proc)
            return proc

        return worker_host.WorkerHost(spawn=spawn, sleep=sleep, clock=clock), spawned

    async def test_restarts_after_a_crash_and_gives_up_after_repeated_fast_failures(self):
        host, spawned = self.make_host([1.0])  # selalu mati dalam 1 detik
        host.start()
        await asyncio.wait_for(host._task, 5)
        self.assertEqual(len(spawned), worker_host.GIVE_UP_AFTER)
        self.assertTrue(host.status()["failed"])
        self.assertFalse(host.status()["running"])

    async def test_a_stable_run_resets_the_failure_count(self):
        host, spawned = self.make_host([1.0, 1.0, 60.0, 1.0, 1.0, 1.0, 1.0])
        host.start()
        await asyncio.wait_for(host._task, 5)
        # dua gagal cepat, satu hidup stabil (reset), lalu gagal cepat lagi sampai menyerah
        self.assertEqual(len(spawned), 3 + worker_host.GIVE_UP_AFTER)
        self.assertTrue(host.status()["failed"])

    async def test_spawn_errors_count_as_failures(self):
        def broken():
            raise OSError("tidak ada python")

        host = worker_host.WorkerHost(spawn=broken, sleep=lambda s: asyncio.sleep(0), clock=lambda: 0.0)
        host.start()
        await asyncio.wait_for(host._task, 5)
        self.assertTrue(host.status()["failed"])

    async def test_stop_terminates_the_child(self):
        host, spawned = self.make_host([10_000.0])
        host.start()
        for _ in range(20):
            await asyncio.sleep(0)
        self.assertTrue(host.status()["running"])
        await host.stop()
        self.assertTrue(spawned[0].terminated)
        self.assertFalse(host.status()["running"])

    async def test_nudge_writes_a_wake_file(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, {"WORKS_DATA_DIR": folder}):
            host, _ = self.make_host([1.0])
            host.nudge()
            self.assertTrue((Path(folder) / worker_host.WAKE_FILE).exists())


class RealChildProcessTests(unittest.TestCase):
    def test_child_process_handles_a_request_through_the_shared_database(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            root = Path(folder)
            self.addCleanup(db.close)  # tutup sebelum folder dihapus (Windows mengunci berkas yang terbuka)
            env = {
                "WORKS_DATA_DIR": str(root / "data"), "WORKS_DB_PATH": str(root / "data" / "works.db"), "WORKS_FILES_DIR": str(root / "files"),
                "WORKS_SKILLS_DIR": str(root / "skills"), "WORKS_FIXER": "off", "WORKS_DISABLE_LOCAL_ACCESS": "1",
            }
            with mock.patch.dict(os.environ, env):
                os.environ.pop("WORKS_SUPERVISOR_MODE", None)
                db.reset(env["WORKS_DB_PATH"])
                ts._proposals.clear()
                result = ts.dispatch_skill_tool_call(
                    "create_skill",
                    {
                        "name": "bocor-kunci",
                        "description": "Menyimpan kunci akses untuk layanan eksternal. Gunakan saat pengguna meminta kunci.",
                        "instructions": "# Langkah\nGunakan kunci AIza" + "A" * 35 + " untuk memanggil layanan.",
                    },
                )[0]
                self.assertTrue(result.get("ok"), result)
                request_id = result["request_id"]
                self.assertEqual(requests_store.get(request_id)["status"], "baru")

                history: list[str] = []

                async def scenario() -> tuple[str, dict]:
                    host = worker_host.WorkerHost()
                    host.start()
                    try:
                        deadline = time.monotonic() + 90
                        status = "baru"
                        seen = [status]
                        while time.monotonic() < deadline:
                            status = requests_store.get(request_id)["status"]
                            if status != seen[-1]:
                                seen.append(status)
                            if status not in requests_store.ACTIVE_STATUSES:  # "diproses" hanya status antara
                                break
                            await asyncio.sleep(0.5)
                        history[:] = seen
                        return status, host.status()
                    finally:
                        await host.stop()

                status, snapshot = asyncio.run(scenario())
                self.assertEqual(status, "ditolak", f"riwayat status: {history}")  # gerbang rahasia menolak: tanpa Docker, tanpa Claude
                self.assertTrue(snapshot["running"])
                self.assertNotEqual(snapshot["pid"], os.getpid())  # benar-benar proses lain
                self.assertTrue((root / "data" / worker_host.LOG_FILE).exists())
                db.close()

    def test_child_exits_when_its_parent_dies(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            parent = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(120)"])
            self.addCleanup(lambda: parent.poll() is None and parent.kill())
            env = {
                "PATH": os.environ.get("PATH", ""), "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""), "WORKS_DATA_DIR": str(root / "data"),
                "WORKS_DB_PATH": str(root / "data" / "works.db"), "WORKS_FILES_DIR": str(root / "files"), "WORKS_SKILLS_DIR": str(root / "skills"),
                "WORKS_PARENT_PID": str(parent.pid), "WORKS_FIXER": "off", "PYTHONUTF8": "1",
            }
            child = subprocess.Popen(
                [sys.executable, "-m", "supervisor.process"], cwd=str(worker_host.AGENT_DIR), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            )
            self.addCleanup(lambda: child.poll() is None and child.kill())
            time.sleep(4)
            self.assertIsNone(child.poll(), "anak seharusnya hidup selama induknya hidup")
            parent.kill()
            parent.wait(timeout=10)
            self.assertEqual(child.wait(timeout=30), 0)  # parent_watch menghentikan anak sendiri


if __name__ == "__main__":
    unittest.main()
