"""36.10a: pembaca proses (``process_table``), penempelan ke Works (``resource_usage``), dan ``GET /api/resources``.

36.10b: Stop dan "Not in use". Tabel proses di sini palsu; di Windows, satu tes membaca tabel nyata dan satu tes menghentikan proses
yang dibuatnya sendiri. Tidak ada proses lain yang disentuh."""

import json
import logging
import os
import struct
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

_ENV = {"GEMINI_API_KEY": "offline-dummy-key", "WORKS_DISABLE_LOCAL_ACCESS": "1", "WORKS_API_TOKEN": ""}

with mock.patch.dict(os.environ, _ENV), mock.patch("dotenv.load_dotenv", return_value=False), mock.patch("google.genai.Client", return_value=mock.Mock()):
    import browser_control
    import browser_tab
    import main
    import process_manager
    import process_table
    import remote_access
    import resource_usage
    import run_context
    import run_manager
    import tools_coding_agent
    from cli_engine.session_manager import sessions
    from store import agent_runs, audit, bot_teams, chat_data, db

MB = 1024 * 1024
GB = 1024 * MB
BASE = 0x10000


def proc(pid, ppid, name="node.exe", created=1000.0, cpu=0.0, ws=10 * MB, private=20 * MB, session=1):
    return process_table.Proc(pid, ppid, name, created, cpu, ws, private, session)


def raw_entry(pid, ppid, name, *, last=False, created=1000.0, user=2.0, kernel=1.0, ws=5 * MB, private=7 * MB, session=1, offset=0):
    """Satu SYSTEM_PROCESS_INFORMATION x64 tanpa thread; nama ditaruh di belakang kepala seperti aslinya."""
    text = name.encode("utf-16-le")
    size = process_table.HEADER_BYTES + (len(text) + 7) // 8 * 8
    data = bytearray(size)
    struct.pack_into("<II", data, 0x00, 0 if last else size, 3)
    struct.pack_into("<q", data, 0x08, ws)
    struct.pack_into("<qqq", data, 0x20, int((created + 11644473600) * 1e7), int(user * 1e7), int(kernel * 1e7))
    struct.pack_into("<HH4xQ", data, 0x38, len(text), len(text), BASE + offset + process_table.HEADER_BYTES if text else 0)
    struct.pack_into("<QQ", data, 0x50, pid, ppid)
    struct.pack_into("<I", data, 0x64, session)
    struct.pack_into("<Q", data, 0xC8, private)
    data[process_table.HEADER_BYTES : process_table.HEADER_BYTES + len(text)] = text
    return bytes(data)


def raw_table(*specs):
    data = b""
    for index, (pid, ppid, name) in enumerate(specs):
        data += raw_entry(pid, ppid, name, last=index == len(specs) - 1, offset=len(data))
    return data


class ParseTests(unittest.TestCase):
    def test_fields_come_from_the_documented_offsets_and_idle_is_dropped(self):
        rows = process_table.parse(raw_table((0, 0, ""), (44, 4, "node.exe")), BASE)
        self.assertEqual(rows, [process_table.Proc(44, 4, "node.exe", 1000.0, 3.0, 5 * MB, 7 * MB, 1)])

    def test_bad_layout_fails_instead_of_returning_numbers(self):
        good = raw_table((44, 4, "node.exe"), (48, 44, "cmd.exe"))
        short_next = bytearray(good)
        struct.pack_into("<I", short_next, 0, 8)
        long_next = bytearray(good)
        struct.pack_into("<I", long_next, 0, 1 << 20)
        outside_name = bytearray(good)
        struct.pack_into("<Q", outside_name, 0x40, BASE + (1 << 30))
        for data in (good[:-40], bytes(short_next), bytes(long_next), bytes(outside_name), b""):
            with self.assertRaises(process_table.LayoutError):
                process_table.parse(data, BASE)

    def test_self_check_rejects_numbers_that_do_not_match_this_process(self):
        rows = [proc(100, 50, "python.exe", created=500.0)]
        good = {"pid": 100, "ppid": 50, "created": 500.0, "name": "Python.exe", "total_memory": 8 * GB}
        process_table.check(rows, **good)
        for change in ({"pid": 101}, {"ppid": 51}, {"created": 900.0}, {"name": "other.exe"}, {"total_memory": MB}):
            with self.assertRaises(process_table.LayoutError):
                process_table.check(rows, **{**good, **change})

    @unittest.skipUnless(sys.platform == "win32", "Windows only")
    def test_real_table_contains_this_process(self):
        rows = {row.pid: row for row in process_table.read()}
        own = rows[os.getpid()]
        self.assertEqual(own.ppid, os.getppid())
        self.assertGreater(own.private_ws, MB)
        self.assertGreater(len(rows), 10)


class AttributeTests(unittest.TestCase):
    def test_child_goes_to_the_nearest_root(self):
        rows = [proc(10, 1, created=1), proc(11, 10, created=2), proc(12, 11, created=3), proc(13, 12, created=4), proc(99, 1)]
        roots = [resource_usage.Root(10, "works", "window", "Works window"), resource_usage.Root(12, "agents", "process:bg_1", "tests")]
        claims = resource_usage.attribute(rows, roots)
        self.assertEqual({pid: root.key for pid, root in claims.items()}, {10: "window", 11: "window", 12: "process:bg_1", 13: "process:bg_1"})

    def test_reused_root_pid_is_not_claimed(self):
        rows = [proc(10, 1, created=5000.0), proc(11, 10, created=5001.0)]
        stale = resource_usage.Root(10, "terms", "terminal:a", "pwsh", before=1002.0)
        self.assertEqual(resource_usage.attribute(rows, [stale]), {})

    def test_reused_parent_pid_does_not_adopt_older_processes(self):
        # Induk asli proses 11 sudah mati; PID 10 kini milik proses Works yang lebih muda.
        rows = [proc(10, 1, created=2000.0), proc(11, 10, created=1000.0)]
        claims = resource_usage.attribute(rows, [resource_usage.Root(10, "works", "service", "Background service")])
        self.assertEqual(list(claims), [10])

    def test_root_that_vanished_and_parent_cycles_are_harmless(self):
        rows = [proc(10, 11), proc(11, 10)]
        self.assertEqual(resource_usage.attribute(rows, [resource_usage.Root(77, "works", "window", "Works window")]), {})


class CpuTests(unittest.TestCase):
    def test_first_read_has_no_cpu_then_delta_over_all_cores(self):
        sampler = resource_usage.CpuSampler()
        self.assertIsNone(sampler.percent([proc(10, 1, cpu=10.0), proc(11, 1, cpu=1.0)], 100.0, 4))
        # 11 hilang di antara dua pembacaan, 12 baru lahir, dan PID 10 tetap.
        second = sampler.percent([proc(10, 1, cpu=14.0), proc(12, 1, created=2000.0, cpu=2.0)], 102.0, 4)
        self.assertEqual(second, {10: 50.0, 12: 25.0})

    def test_reused_pid_does_not_inherit_the_old_cpu_time(self):
        sampler = resource_usage.CpuSampler()
        sampler.percent([proc(10, 1, created=1.0, cpu=100.0)], 100.0, 4)
        self.assertEqual(sampler.percent([proc(10, 1, created=9.0, cpu=4.0)], 102.0, 4), {10: 50.0})

    def test_old_sample_is_discarded_and_close_reads_keep_the_older_one(self):
        sampler = resource_usage.CpuSampler()
        sampler.percent([proc(10, 1, cpu=0.0)], 100.0, 1)
        self.assertIsNone(sampler.percent([proc(10, 1, cpu=1.0)], 200.0, 1))  # panel sempat ditutup
        sampler.percent([proc(10, 1, cpu=1.5)], 200.5, 1)  # jarak terlalu dekat: acuan tetap t=200
        self.assertEqual(sampler.percent([proc(10, 1, cpu=2.0)], 202.0, 1), {10: 50.0})


    def test_machine_total_uses_the_same_window_as_the_rows(self):
        sampler = resource_usage.CpuSampler()
        rows = [proc(10, 1)]
        self.assertIsNone(sampler.percent(rows, 100.0, 4, (100.0, 200.0)))
        sampler.percent(rows, 100.5, 4, (150.0, 260.0))  # terlalu dekat: acuan sistem juga tetap t=100
        self.assertEqual(sampler.percent(rows, 102.0, 4, (130.0, 260.0))[resource_usage.MACHINE], 50.0)
        self.assertIsNone(sampler.percent(rows, 200.0, 4, (500.0, 900.0)))

    @unittest.skipUnless(sys.platform == "win32", "Windows only")
    def test_real_system_times_are_busy_within_total(self):
        busy, total = process_table.system_times()
        self.assertTrue(0 < busy < total)


class _Panel(unittest.TestCase):
    """Tabel proses, desktop, dan database sementara bersama untuk tes endpoint."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = mock.patch.dict(os.environ, {**_ENV, "WORKS_DATA_DIR": tmp.name})
        env.start()
        self.addCleanup(env.stop)
        db.reset(str(Path(tmp.name) / "works.db"))
        self.addCleanup(db.close)
        resource_usage.reset()
        team = bot_teams.create_team("ops", "Operations")
        self.chat = chat_data.create_conversation()["id"]
        db.execute("UPDATE conversations SET title = ?, team_id = ? WHERE id = ?", ("Weekly report", team["id"], self.chat))
        me, electron = os.getpid(), 5_000_001
        self.table = [
            proc(electron, 1, "Works.exe", created=900, ws=100 * MB),
            proc(me, electron, "python.exe", created=950, ws=200 * MB),
            proc(5_000_002, electron, "Works.exe", created=960, ws=50 * MB),  # tab browser dalam Works
            proc(5_000_003, electron, "powershell.exe", created=970, ws=30 * MB),
            proc(5_000_004, 5_000_003, "node.exe", created=980, ws=20 * MB),
            proc(5_000_005, me, "claude.exe", created=985, ws=300 * MB),
            proc(5_000_006, 1, "ollama.exe", created=100, ws=40 * MB),
            proc(5_000_007, 4, "svchost.exe", created=100, ws=60 * MB, session=0),
            proc(5_000_008, 1, "secretapp.exe", created=100, ws=70 * MB),
        ]
        self.desktop = {
            "windows": [{"pid": electron, "startedAt": 900_000}, {"pid": 5_000_002, "startedAt": 960_000}],
            "tabs": [{"id": "tab-1", "pid": 5_000_002}],
            "terminals": [{"id": "pty-1", "pid": 5_000_003, "startedAt": 970_000}],
        }
        self.times = (100.0, 200.0)
        sessions = [("conversation", self.chat, 5_000_005)]
        for target, value in (
            ("process_table.read", lambda: list(self.table)),
            ("process_table.memory_status", lambda: (8 * GB, 3 * GB)),
            ("process_table.system_times", lambda: self.times),
            ("_cli_processes", lambda: [(chat, pid) for _, chat, pid in sessions]),
        ):
            patcher = mock.patch(f"resource_usage.{target}", value)
            patcher.start()
            self.addCleanup(patcher.stop)
        rpc = mock.patch.object(browser_tab, "rpc", side_effect=lambda method, params=None, timeout=0: self.desktop)
        self.rpc = rpc.start()
        self.addCleanup(rpc.stop)
        self.client = TestClient(main.app)

    def rows(self, view="works"):
        response = self.client.get("/api/resources", params={"view": view})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()



class EndpointTests(_Panel):
    def test_works_view_groups_rows_with_team_and_chat_and_no_pids(self):
        body = self.rows()
        rows = {(row["group"], row["kind"]): row for row in body["rows"]}
        self.assertEqual(set(rows), {("works", "window"), ("works", "service"), ("browser", "tab"), ("terms", "terminal"), ("agents", "session"), ("models", "model")})
        self.assertEqual((rows["terms", "terminal"]["processes"], rows["terms", "terminal"]["memory"], rows["terms", "terminal"]["target"]), (2, 50 * MB, "pty-1"))
        self.assertEqual(rows["browser", "tab"]["target"], "tab-1")
        session = rows["agents", "session"]
        self.assertEqual((session["chat"], session["team"]["name"], session["memory"]), ({"id": self.chat, "title": "Weekly report"}, "Operations", 300 * MB))
        self.assertEqual((body["view"], body["desktop"], body["cpu"], body["total_memory"]), ("works", True, None, 8 * GB))
        self.assertEqual(body["memory"], sum(row["memory"] for row in body["rows"]))
        self.assertNotIn("secretapp", str(body))
        for pid in (row.pid for row in self.table):
            self.assertNotRegex(str(body), rf"\b{pid}\b")  # utuh saja: angka PID boleh muncul di tengah id acak
        self.assertEqual([row["id"] for row in body["rows"]], [row["id"] for row in self.rows()["rows"]])

    def test_pc_view_splits_memory_and_keeps_names_out_of_logs(self):
        records = []
        handler = logging.Handler()
        handler.emit = lambda record: records.append(record.getMessage())
        root = logging.getLogger()
        root.addHandler(handler)
        self.addCleanup(root.removeHandler, handler)
        level = root.level
        root.setLevel(logging.DEBUG)
        self.addCleanup(root.setLevel, level)

        body = self.rows("pc")
        rows = {row["name"]: row for row in body["rows"]}
        works = 700 * MB  # semua yang dijalankan Works; Ollama bukan miliknya
        self.assertEqual(set(rows), {"Works", "ollama", "Windows services", "secretapp", "Other Windows memory"})
        self.assertEqual((rows["Works"]["memory"], rows["Works"]["processes"], rows["Works"]["section"]), (works, 6, "works"))
        self.assertEqual((rows["Windows services"]["section"], rows["secretapp"]["section"]), ("windows", "apps"))
        self.assertEqual((body["total"], body["used"], body["available"], body["percent"]), (8 * GB, 5 * GB, 3 * GB, 62.5))
        self.assertEqual((body["works"], body["other_apps"]), (works, 110 * MB))
        self.assertEqual(body["windows"], 5 * GB - works - 110 * MB)
        self.assertEqual(rows["Other Windows memory"]["memory"], 5 * GB - 870 * MB)
        self.assertFalse([line for line in records if "secretapp" in line])

    def test_pc_header_cpu_comes_from_system_times_not_from_the_rows(self):
        with mock.patch("resource_usage.time", mock.Mock(monotonic=mock.Mock(side_effect=[100.0, 102.0]))):
            self.assertIsNone(self.rows("pc")["cpu"])
            self.times = (148.0, 300.0)  # 48 dari 100 sibuk, proses tidak memakai CPU
            body = self.rows("pc")
        self.assertEqual(body["cpu"], 48.0)
        self.assertEqual({row["cpu"] for row in body["rows"] if row["processes"]}, {0.0})

    def test_without_desktop_the_parent_process_still_counts_as_works(self):
        self.rpc.side_effect = browser_tab.TabError("The Works agent tab did not respond.")
        with mock.patch.dict(os.environ, {"WORKS_PARENT_PID": "5000001"}):
            body = self.rows()
        self.assertFalse(body["desktop"])
        rows = {row["kind"]: row for row in body["rows"]}
        self.assertEqual(rows["window"]["processes"], 4)  # electron, tab, terminal, dan anaknya

    def test_local_models_count_in_memory_but_not_in_the_warning_number(self):
        body = self.rows()
        mine = [row for row in self.table if row.pid not in (5_000_006, 5_000_007, 5_000_008)]
        self.assertIn("models", {row["group"] for row in body["rows"]})
        self.assertEqual(body["committed_memory"], sum(row.private_bytes for row in mine))
        self.assertEqual(body["memory"], sum(row["memory"] for row in body["rows"]))

    def test_tabs_sharing_a_process_are_busy_if_any_of_them_is(self):
        self.desktop["tabs"] = [{"id": "tab-1", "pid": 5_000_002}, {"id": "tab-2", "pid": 5_000_002, "busy": True}]
        tabs = [row for row in self.rows()["rows"] if row["kind"] == "tab"]
        self.assertEqual([row["confirm"] for row in tabs], [True])

    def test_read_failure_is_a_clear_error(self):
        with mock.patch("resource_usage.process_table.read", side_effect=process_table.LayoutError("own process is missing")):
            response = self.client.get("/api/resources")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (503, "process_list_unavailable"))

    def test_unknown_view_is_refused_and_remote_devices_cannot_read(self):
        self.assertEqual(self.client.get("/api/resources", params={"view": "all"}).status_code, 422)
        self.assertFalse(remote_access.is_allowed("GET", "/api/resources"))


class StopTests(_Panel):
    """36.10b: Stop per baris dan Stop all. Semua PID di sini palsu; penghenti tiap jenis diganti tiruan."""

    def setUp(self):
        super().setUp()
        self.created = {row.pid: row.created for row in self.table}
        self.stops = []  # panggilan "process.stop" ke desktop
        self.stop_answer = {"stopped": True}

        def rpc(method, params=None, timeout=0):
            if method == "process.stop":
                self.stops.append(params)
                return self.stop_answer
            return self.desktop

        self.rpc.side_effect = rpc
        self.cancel = mock.AsyncMock()
        self.entry = SimpleNamespace(busy=False, session=None)
        for patcher in (
            mock.patch.object(process_manager, "_started_at", side_effect=lambda pid: self.created.get(pid)),
            mock.patch.dict(sessions._entries, {self.chat: self.entry}),
            mock.patch.object(sessions, "cancel", self.cancel),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def row(self, kind):
        return next(row for row in self.rows()["rows"] if row["kind"] == kind)

    def stop(self, resource_id, **body):
        return self.client.post("/api/resources/stop", json={"id": resource_id, **body})

    def refused(self, response, status, code):
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (status, code), response.text)

    def test_only_what_works_started_is_stoppable(self):
        rows = {row["kind"]: row for row in self.rows()["rows"]}
        self.assertEqual({kind for kind, row in rows.items() if row["stoppable"]}, {"tab", "terminal", "session"})
        for kind in ("window", "service", "model"):
            self.refused(self.stop(rows[kind]["id"], confirm=True), 403, "resource_not_stoppable")
        self.assertEqual(self.stops, [])
        self.cancel.assert_not_awaited()

    def test_working_rows_need_confirmation(self):
        terminal = self.row("terminal")  # punya anak: masih bekerja
        self.assertTrue(terminal["confirm"])
        self.refused(self.stop(terminal["id"]), 409, "confirmation_required")
        self.assertEqual(self.stops, [])
        self.assertEqual(self.stop(terminal["id"], confirm=True).status_code, 200)
        self.assertEqual(self.stops, [{"kind": "terminal", "id": "pty-1"}])

    def test_idle_rows_stop_at_once_and_busy_tabs_do_not(self):
        self.table = [row for row in self.table if row.pid != 5_000_004]
        terminal, tab = self.row("terminal"), self.row("tab")
        self.assertEqual((terminal["confirm"], tab["confirm"]), (False, False))
        self.assertEqual(self.stop(terminal["id"]).status_code, 200)
        self.assertEqual(self.stop(tab["id"]).status_code, 200)
        self.assertEqual(self.stops, [{"kind": "terminal", "id": "pty-1"}, {"kind": "tab", "id": "tab-1"}])
        self.desktop["tabs"][0]["busy"] = True
        self.desktop["terminals"][0]["busy"] = True
        for kind in ("tab", "terminal"):
            self.refused(self.stop(self.row(kind)["id"]), 409, "confirmation_required")

    def test_made_up_ids_pids_and_other_programs_are_refused(self):
        other = next(row for row in self.rows("pc")["rows"] if row["name"] == "secretapp")
        for resource_id in ("0123456789abcdef", other["id"], "5000008"):
            response = self.stop(resource_id, confirm=True)
            self.assertIn(response.status_code, (404, 422), response.text)
        self.assertEqual(self.client.post("/api/resources/stop", json={"pid": 5_000_008}).status_code, 422)
        self.assertEqual(self.stop(self.row("terminal")["id"], confirm=True, pid=5_000_008).status_code, 422)
        self.assertEqual(self.stops, [])

    def test_a_pid_reused_between_read_and_stop_is_left_alone(self):
        terminal = self.row("terminal")
        for started in (5000.0, None):
            self.created[5_000_003] = started
            self.refused(self.stop(terminal["id"], confirm=True), 404, "resource_not_found")
        self.assertEqual(self.stops, [])

    def test_a_row_that_ended_by_itself_is_not_found(self):
        terminal = self.row("terminal")
        full = self.table
        self.table = [row for row in full if row.pid not in (5_000_003, 5_000_004)]
        self.refused(self.stop(terminal["id"], confirm=True), 404, "resource_not_found")
        self.table = full
        self.stop_answer = {"stopped": False}  # selesai di antara baca dan Stop: desktop tidak menemukannya
        self.refused(self.stop(terminal["id"], confirm=True), 404, "resource_not_found")

    def test_chat_agent_is_cancelled_through_the_turn_path(self):
        session = self.row("session")
        self.assertFalse(session["confirm"])
        self.assertEqual(self.stop(session["id"]).status_code, 200)
        self.cancel.assert_awaited_once_with(self.chat)

        self.entry.busy = True
        run = SimpleNamespace(id="run-1", conversation_id=self.chat, is_side_chat=False, side_chat_id=None, finished=False, stop_requested=False)
        side = SimpleNamespace(id="run-2", conversation_id=self.chat, is_side_chat=True, side_chat_id="s", finished=False, stop_requested=False)
        with mock.patch.dict(run_manager.manager.runs, {"run-1": run, "run-2": side}), mock.patch.object(run_manager.manager, "stop") as stop:
            self.assertTrue(self.row("session")["confirm"])
            self.refused(self.stop(session["id"]), 409, "confirmation_required")
            stop.assert_not_called()
            self.assertEqual(self.stop(session["id"], confirm=True).status_code, 200)
            stop.assert_called_once_with("run-1")
        self.assertEqual(self.cancel.await_count, 2)

    def test_an_idle_chat_agent_with_a_child_process_needs_confirmation(self):
        self.table.append(proc(5_000_009, 5_000_005, "node.exe", created=990))
        session = self.row("session")
        self.assertTrue(session["confirm"])
        self.refused(self.stop(session["id"]), 409, "confirmation_required")
        self.cancel.assert_not_awaited()

    def stop_unused(self, *ids):
        return self.client.post("/api/resources/stop-unused", json={"confirm": True, "ids": list(ids)})

    def test_stop_all_only_stops_what_the_dialog_listed(self):
        unlisted = self.row("session")["id"]
        chat_data.delete_conversation(self.chat)  # masuk "Not in use" sesudah dialog dibuka
        self.assertEqual(self.stop_unused().json(), {"stopped": 0, "failed": 0})
        self.assertEqual(self.stop_unused("0123456789abcdef").json(), {"stopped": 0, "failed": 0})
        self.cancel.assert_not_awaited()
        self.assertEqual(self.stop_unused(unlisted).json(), {"stopped": 1, "failed": 0})

    def test_stop_all_refuses_a_body_without_a_bounded_list_of_ids(self):
        for body in ({"confirm": True}, {"confirm": True, "ids": ["5000005"]}, {"confirm": True, "ids": ["0" * 16] * 501}):
            self.assertEqual(self.client.post("/api/resources/stop-unused", json=body).status_code, 422, str(body)[:80])
        self.cancel.assert_not_awaited()

    def test_agent_browser_stops_through_the_banner_stop_path(self):
        self.table.append(proc(5_000_009, os.getpid(), "msedge.exe", created=990))
        self.created[5_000_009] = 990
        with mock.patch.object(browser_control, "_process", SimpleNamespace(pid=5_000_009, poll=lambda: None)), \
             mock.patch.object(browser_control, "stop_control") as stop_control:
            browser = self.row("browser")
            self.refused(self.stop(browser["id"]), 409, "confirmation_required")
            stop_control.assert_not_called()
            self.assertEqual(self.stop(browser["id"], confirm=True).status_code, 200)
            stop_control.assert_called_once_with()

    def test_coding_agent_stops_through_its_run(self):
        self.table.append(proc(5_000_009, os.getpid(), "claude.exe", created=990))
        self.created[5_000_009] = 990
        info = SimpleNamespace(id="bg_9", status="running", process=SimpleNamespace(pid=5_000_009), started_at=990.0, label="claude_code",
                               conversation_id=self.chat, kind="agent")
        with mock.patch.dict(process_manager._processes, {"bg_9": info}, clear=True), \
             mock.patch.object(agent_runs, "active", return_value=[{"id": "run-9", "process_id": "bg_9"}]), \
             mock.patch.object(tools_coding_agent, "stop_run", return_value={"status": "cancelled"}) as stop_run, \
             mock.patch.object(process_manager, "stop") as stop:
            self.assertEqual(self.stop(self.row("process")["id"], confirm=True).status_code, 200)
            stop_run.assert_called_once_with("run-9")
            stop.assert_not_called()

    def test_stop_is_audited_without_command_arguments(self):
        self.assertEqual(self.stop(self.row("terminal")["id"], confirm=True).status_code, 200)
        entry = audit.recent(10, "resource_stop")[0]
        self.assertEqual((entry["actor"], entry["decision"]), ("user", "executed"))
        self.assertEqual(json.loads(entry["detail"]), {"kind": "terminal", "target": "pty-1"})
        self.assertNotIn("powershell", f"{entry['summary']} {entry['detail']}")

    def test_unreadable_list_or_desktop_stops_nothing(self):
        terminal = self.row("terminal")
        with mock.patch("resource_usage.process_table.read", side_effect=process_table.LayoutError("x")):
            self.refused(self.stop(terminal["id"], confirm=True), 503, "process_list_unavailable")
            self.refused(self.stop_unused(), 503, "process_list_unavailable")
        self.assertEqual(self.stops, [])

        def lost(method, params=None, timeout=0):
            if method == "process.stop":
                raise browser_tab.TabError("The Works agent tab did not respond.")
            return self.desktop

        self.rpc.side_effect = lost
        self.refused(self.stop(terminal["id"], confirm=True), 503, "desktop_unavailable")

    def test_not_in_use_is_only_work_whose_chat_was_deleted(self):
        self.desktop["terminals"][0]["busy"] = True  # PTY "Run code": hidup tanpa tab, bukan "Not in use" (§8.3)
        self.assertEqual([row["kind"] for row in self.rows()["rows"] if row["unused"]], [])
        chat_data.delete_conversation(self.chat)
        self.assertEqual([row["kind"] for row in self.rows()["rows"] if row["unused"]], ["session"])

        ids = [row["id"] for row in self.rows()["rows"]]
        self.refused(self.client.post("/api/resources/stop-unused", json={"ids": ids}), 409, "confirmation_required")
        self.cancel.assert_not_awaited()
        response = self.stop_unused(*ids)  # id yang masih dipakai ikut dikirim: tetap dibiarkan
        self.assertEqual((response.status_code, response.json()), (200, {"stopped": 1, "failed": 0}))
        self.cancel.assert_awaited_once_with(self.chat)
        self.assertEqual(self.stops, [])

    def test_stop_all_checks_each_row_again(self):
        chat_data.delete_conversation(self.chat)
        self.created[5_000_005] = 5000.0  # PID sesi sudah dipakai ulang
        response = self.stop_unused(*(row["id"] for row in self.rows()["rows"]))
        self.assertEqual(response.json(), {"stopped": 0, "failed": 0})
        self.cancel.assert_not_awaited()

    def test_remote_devices_cannot_stop(self):
        for path in ("/api/resources/stop", "/api/resources/stop-unused"):
            self.assertFalse(remote_access.is_allowed("POST", path), path)


@unittest.skipUnless(sys.platform == "win32", "Windows only")
class RealStopTests(unittest.TestCase):
    """Proses nyata, dibuat tes ini sendiri: induk dan satu anak yang tidur."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = mock.patch.dict(os.environ, {**_ENV, "WORKS_DATA_DIR": tmp.name})
        env.start()
        self.addCleanup(env.stop)
        db.reset(str(Path(tmp.name) / "works.db"))
        self.addCleanup(db.close)
        rpc = mock.patch.object(browser_tab, "rpc", side_effect=browser_tab.TabError("no desktop in tests"))
        rpc.start()
        self.addCleanup(rpc.stop)
        self.addCleanup(process_manager.reset)
        self.client = TestClient(main.app)
        self.cwd = Path(tmp.name)

    def start(self, conversation_id):
        script = "import subprocess, sys, time; c = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); print(c.pid, flush=True); time.sleep(60)"
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation_id))
        try:
            info = process_manager.start("sleeper", self.cwd, argv=[sys.executable, "-c", script])
        finally:
            run_context._current.reset(token)
        deadline = time.monotonic() + 20
        while not (printed := process_manager.output(info)["output"].strip()):
            self.assertLess(time.monotonic(), deadline, "the test child did not start")
            time.sleep(0.05)
        return info, int(printed.split()[0])

    def stop_unused(self):
        ids = [row["id"] for row in self.client.get("/api/resources").json()["rows"]]
        return self.client.post("/api/resources/stop-unused", json={"confirm": True, "ids": ids}).json()

    def alive(self, pid):
        return any(row.pid == pid for row in process_table.read())

    def test_stop_ends_the_process_and_its_child_only_when_confirmed_or_unused(self):
        chat = chat_data.create_conversation()["id"]
        info, child = self.start(chat)
        other, other_child = self.start(None)  # tanpa chat: bukan "Not in use"
        rows = [row for row in self.client.get("/api/resources").json()["rows"] if row["kind"] == "process"]
        self.assertEqual([(row["processes"] >= 2, row["confirm"], row["unused"]) for row in rows], [(True, True, False)] * 2)
        self.assertEqual(self.stop_unused(), {"stopped": 0, "failed": 0})
        self.assertTrue(self.alive(child))

        chat_data.delete_conversation(chat)
        self.assertEqual(self.stop_unused(), {"stopped": 1, "failed": 0})
        self.assertFalse(self.alive(info.process.pid) or self.alive(child))
        self.assertTrue(self.alive(other.process.pid) and self.alive(other_child))

        left = next(row for row in self.client.get("/api/resources").json()["rows"] if row["kind"] == "process")
        self.assertEqual(self.client.post("/api/resources/stop", json={"id": left["id"], "confirm": True}).status_code, 200)
        self.assertFalse(self.alive(other.process.pid) or self.alive(other_child))


if __name__ == "__main__":
    unittest.main()
