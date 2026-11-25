"""Nyalakan server lokal sekali klik (25.2): pin lokasi pasang, proses palsu, tanpa argumen dari permintaan."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import local_runtime as lr
import main
import provider_presets
import provider_router
from store import db

OLLAMA = r"C:\fake\Programs\Ollama\ollama.exe"
LMS = r"C:\fake\.lmstudio\bin\lms.exe"


class Clock:
    """Jam palsu: `sleep` memajukan waktu, jadi batas waktu diuji tanpa menunggu."""

    def __init__(self):
        self.t = 0.0

    def now(self):
        return self.t

    def sleep(self, seconds):
        self.t += seconds


class StartTests(unittest.TestCase):
    def setUp(self):
        lr._spawned.clear()
        self.addCleanup(lr._spawned.clear)

    def test_second_click_after_timeout_does_not_spawn_a_copy_while_the_first_still_runs(self):
        class Handle:
            running = True

            def poll(self):
                return None if self.running else 1

        handle, spawned = Handle(), []
        kwargs = dict(locator=lambda _id: OLLAMA, alive=lambda _p: False, sleep=lambda _s: None)
        ticks = iter(range(0, 10_000))
        first = lr.start("ollama", spawn=lambda argv: (spawned.append(argv), handle)[1], now=lambda: next(ticks), timeout=3, **kwargs)
        second = lr.start("ollama", spawn=lambda argv: self.fail("tidak boleh jalan"), now=lambda: next(ticks), timeout=3, **kwargs)
        self.assertEqual((first["status"], first["spawned"], second["status"], second["spawned"]), ("timeout", True, "timeout", False))
        handle.running = False  # proses pertama sudah mati: klik berikutnya boleh menjalankan lagi
        third = lr.start("ollama", spawn=lambda argv: (spawned.append(argv), handle)[1], now=lambda: next(ticks), timeout=3, **kwargs)
        self.assertEqual((third["spawned"], len(spawned)), (True, 2))

    def test_each_runtime_has_its_own_lock(self):
        self.assertIsNot(lr._locks["ollama"], lr._locks["lmstudio"])

    def run_start(self, preset="ollama", *, installed=True, alive_after=None, alive_from_start=False, spawn_error=None):
        clock = Clock()
        spawned = []

        def alive(port):
            return alive_from_start or (alive_after is not None and bool(spawned) and clock.t >= alive_after)

        def spawn(argv):
            if spawn_error:
                raise spawn_error
            spawned.append(argv)

        exe = {"ollama": OLLAMA, "lmstudio": LMS}[preset]
        result = lr.start(preset, locator=lambda _id: exe if installed else None, alive=alive, spawn=spawn, sleep=clock.sleep, now=clock.now)
        return result, spawned

    def test_ollama_installed_stopped_starts_and_waits_for_port(self):
        result, spawned = self.run_start(alive_after=1.0)
        self.assertEqual((result["status"], result["spawned"]), ("started", True))
        self.assertEqual(spawned, [[OLLAMA, "serve"]])

    def test_lmstudio_uses_lms_server_start(self):
        result, spawned = self.run_start("lmstudio", alive_after=0.5)
        self.assertEqual(result["status"], "started")
        self.assertEqual(spawned, [[LMS, "server", "start"]])

    def test_not_installed_starts_nothing(self):
        result, spawned = self.run_start(installed=False)
        self.assertEqual((result["status"], result["spawned"], spawned), ("not_installed", False, []))

    def test_port_already_alive_starts_nothing(self):
        result, spawned = self.run_start(alive_from_start=True)
        self.assertEqual((result["status"], result["spawned"], spawned), ("already_running", False, []))

    def test_port_never_answers_times_out_after_20_seconds(self):
        clock = Clock()
        spawned = []
        result = lr.start("ollama", locator=lambda _id: OLLAMA, alive=lambda _port: False, spawn=spawned.append, sleep=clock.sleep, now=clock.now)
        self.assertEqual((result["status"], result["spawned"]), ("timeout", True))
        self.assertEqual(len(spawned), 1)
        self.assertGreaterEqual(clock.t, lr.START_TIMEOUT_SECONDS)
        self.assertLess(clock.t, lr.START_TIMEOUT_SECONDS + 1)

    def test_spawn_failure_reports_failed(self):
        result, _ = self.run_start(spawn_error=OSError("tidak bisa"))
        self.assertEqual((result["status"], result["spawned"]), ("failed", False))

    def test_called_twice_spawns_once(self):
        up = []
        spawned = []
        kwargs = dict(locator=lambda _id: OLLAMA, alive=lambda _port: bool(up), spawn=lambda argv: (spawned.append(argv), up.append(1)), sleep=lambda _s: None)
        first = lr.start("ollama", **kwargs)
        second = lr.start("ollama", **kwargs)
        self.assertEqual((first["status"], second["status"]), ("started", "already_running"))
        self.assertEqual(len(spawned), 1)

    def test_unknown_or_other_runtime_is_rejected(self):
        for preset in ("llamacpp", "jan", "vllm", "nope", "", "ollama.exe", None, "../ollama"):
            with self.assertRaises(lr.UnknownRuntime):
                lr.start(preset, locator=lambda _id: OLLAMA, alive=lambda _p: False, spawn=lambda _a: self.fail("tidak boleh jalan"))

    def test_ports_match_presets_file(self):
        ports = {p["id"]: int(p["base_url"].rsplit(":", 1)[1].split("/")[0]) for p in provider_presets.load() if p["id"] in lr.RUNTIMES}
        self.assertEqual(ports, {r.preset_id: r.port for r in lr.RUNTIMES.values()})

    def test_file_is_lf(self):
        self.assertNotIn(b"\r", Path(lr.__file__).read_bytes())


class LocateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def make(self, *parts):
        path = self.root.joinpath(*parts)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"")
        return str(path)

    def env(self):
        return {"LOCALAPPDATA": str(self.root / "Local"), "USERPROFILE": str(self.root / "Home")}

    def test_default_ollama_location_wins_over_registry(self):
        default = self.make("Local", "Programs", "Ollama", "ollama.exe")
        other = self.make("Other", "ollama.exe")
        self.assertEqual(lr.locate("ollama", env=self.env(), registry=lambda: [str(Path(other).parent)]), default)

    def test_registry_install_location_used_when_default_missing(self):
        other = self.make("Other", "App", "ollama.exe")
        self.assertEqual(lr.locate("ollama", env=self.env(), registry=lambda: [str(Path(other).parent)]), other)

    def test_registry_with_trailing_backslash_is_accepted(self):
        other = self.make("Other", "ollama.exe")
        self.assertEqual(lr.locate("ollama", env=self.env(), registry=lambda: [str(Path(other).parent) + "\\"]), other)

    def test_no_default_and_no_registry_means_not_installed(self):
        self.assertIsNone(lr.locate("ollama", env=self.env(), registry=lambda: []))

    def test_registry_value_must_hold_the_exe(self):
        (self.root / "Empty").mkdir()
        self.assertIsNone(lr.locate("ollama", env=self.env(), registry=lambda: [str(self.root / "Empty")]))

    def test_registry_values_that_are_not_plain_local_dirs_are_rejected(self):
        self.make("Other", "ollama.exe")
        outside = str(self.root / "Other")
        bad = [
            r"\\evil\share\Ollama",  # UNC
            r"\\?\C:\Ollama",  # awalan perangkat
            "//evil/share/Ollama",
            outside + r"\..\Other",  # `..`
            r"Ollama",  # relatif
            r"\Ollama",  # tanpa drive
            r"D:Ollama",  # relatif terhadap drive
            outside + r"\ollama.exe",  # berkas, bukan folder
            outside + '"',
            outside + "\x00",
            outside + r":stream",
            "",
            "   ",
            None,
            123,
        ]
        for value in bad:
            self.assertIsNone(lr.locate("ollama", env=self.env(), registry=lambda v=value: [v]), repr(value))

    def test_path_is_never_read(self):
        self.make("OnPath", "ollama.exe")
        env = {**self.env(), "PATH": str(self.root / "OnPath")}
        self.assertIsNone(lr.locate("ollama", env=env, registry=lambda: []))

    def test_lmstudio_only_from_home_lmstudio_bin(self):
        self.assertIsNone(lr.locate("lmstudio", env=self.env()))
        lms = self.make("Home", ".lmstudio", "bin", "lms.exe")
        self.assertEqual(lr.locate("lmstudio", env=self.env()), lms)

    def test_unknown_runtime_raises(self):
        with self.assertRaises(lr.UnknownRuntime):
            lr.locate("jan", env=self.env())

    def test_registry_reader_returns_empty_when_key_is_absent(self):
        self.assertIsInstance(lr.read_install_location(), list)  # kunci nyata mungkin ada; yang diuji: tidak melempar


class SpawnTests(unittest.TestCase):
    def test_spawn_is_detached_without_shell_or_stdio(self):
        with mock.patch.object(lr.subprocess, "Popen") as popen:
            lr.spawn_detached([OLLAMA, "serve"])
        args, kwargs = popen.call_args
        self.assertEqual(args[0], [OLLAMA, "serve"])
        self.assertIs(kwargs["shell"], False)
        for stream in ("stdin", "stdout", "stderr"):
            self.assertIs(kwargs[stream], lr.subprocess.DEVNULL)
        if lr.sys.platform == "win32":
            flags = kwargs["creationflags"]
            self.assertTrue(flags & lr.subprocess.DETACHED_PROCESS and flags & lr.subprocess.CREATE_NEW_PROCESS_GROUP)


class PortAliveTests(unittest.TestCase):
    """`port_alive` = HTTP menjawab, bukan sekadar port terbuka (Ollama membuka port sebelum siap)."""

    def test_http_answer_counts_even_for_404(self):
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        self.assertTrue(lr.port_alive(server.server_address[1], timeout=2.0))

    def test_open_port_that_never_answers_is_not_alive(self):
        import socket

        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            self.assertFalse(lr.port_alive(listener.getsockname()[1], timeout=0.3))

    def test_closed_port_is_not_alive(self):
        import socket

        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        self.assertFalse(lr.port_alive(port, timeout=0.3))


class RouteTests(unittest.TestCase):
    def setUp(self):
        lr._spawned.clear()
        self.addCleanup(lr._spawned.clear)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.addCleanup(provider_router.invalidate_role_cache)
        self.client = TestClient(main.app)
        self.spawned = []
        self.up = []

        def spawn(argv):
            self.spawned.append(argv)
            self.up.append(1)

        for patcher in (
            mock.patch.object(lr, "locate", lambda preset_id, **_k: OLLAMA if preset_id == "ollama" else None),
            mock.patch.object(lr, "port_alive", lambda _port: bool(self.up)),
            mock.patch.object(lr, "spawn_detached", spawn),
            mock.patch.object(lr.time, "sleep", lambda _s: None),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def start(self, body):
        return self.client.post("/api/providers/local/start", json=body)

    def audit_rows(self):
        return db.rows("SELECT tool, decision, actor, summary, detail FROM audit_log ORDER BY id")

    def test_start_runs_once_and_is_audited(self):
        response = self.start({"preset_id": "ollama"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual((response.json()["status"], self.spawned), ("started", [[OLLAMA, "serve"]]))
        rows = self.audit_rows()
        self.assertEqual([(r["tool"], r["actor"]) for r in rows], [("providers", "user")])
        self.assertIn("ollama", rows[0]["summary"])
        self.assertNotIn("ollama.exe", str(rows[0]))  # path tidak dicatat

    def test_second_call_starts_nothing_and_is_not_audited_again(self):
        self.start({"preset_id": "ollama"})
        again = self.start({"preset_id": "ollama"})
        self.assertEqual(again.json()["status"], "already_running")
        self.assertEqual(len(self.spawned), 1)
        self.assertEqual(len(self.audit_rows()), 1)

    def test_not_installed_starts_nothing(self):
        response = self.start({"preset_id": "lmstudio"})
        self.assertEqual((response.status_code, response.json()["status"], self.spawned, self.audit_rows()), (200, "not_installed", [], []))

    def test_other_local_presets_are_rejected(self):
        for preset in ("llamacpp", "jan", "vllm", "groq"):
            response = self.start({"preset_id": preset})
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (400, "not_startable"), preset)
        self.assertEqual(self.spawned, [])

    def test_unknown_preset_id_is_404(self):
        response = self.start({"preset_id": "nope"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (404, "not_found"))
        self.assertEqual(self.spawned, [])

    def test_no_request_argument_reaches_the_command(self):
        for body in (
            {"preset_id": "ollama", "args": ["--evil"]},
            {"preset_id": "ollama", "path": r"C:\evil.exe"},
            {"preset_id": "ollama", "command": "calc"},
            {"preset_id": r"C:\evil.exe"},
            {"preset_id": "ollama; calc"},
            {"preset_id": "ollama " * 10},
            {},
        ):
            self.assertIn(self.start(body).status_code, (400, 404, 422), body)
        self.assertEqual(self.spawned, [])
        self.start({"preset_id": "ollama"})
        self.assertEqual(self.spawned, [[OLLAMA, "serve"]])

    def test_status_lists_both_runtimes_without_paths(self):
        body = self.client.get("/api/providers/local/status").json()
        self.assertEqual(body, {"runtimes": [
            {"preset_id": "ollama", "name": "Ollama", "installed": True, "running": False},
            {"preset_id": "lmstudio", "name": "LM Studio", "installed": False, "running": False},
        ]})
        self.assertNotIn("\\", str(body))


    def test_routes_are_not_reachable_from_remote_devices_or_the_agent_tools(self):
        import remote_access

        self.assertFalse(remote_access.is_allowed("POST", "/api/providers/local/start"))
        self.assertFalse(remote_access.is_allowed("GET", "/api/providers/local/status"))

    def test_only_the_providers_router_imports_local_runtime(self):
        root = Path(__file__).resolve().parent
        users = {path.name for folder in (root, *(root / name for name in ("routers", "chat_pipeline", "store", "providers", "supervisor"))) for path in folder.glob("*.py") if not path.name.startswith("test_") and path.name != "local_runtime.py" and "import local_runtime" in path.read_text(encoding="utf-8")}
        self.assertEqual(users, {"providers.py"})  # bukan tool agent: tidak ada modul tool yang mengimpornya


if __name__ == "__main__":
    unittest.main()
