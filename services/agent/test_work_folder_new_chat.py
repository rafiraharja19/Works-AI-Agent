"""38.2n: folder kerja untuk chat baru (``work_folder`` pada ``POST /api/chat/stream``) dan daftar folder terakhir."""

from __future__ import annotations

import contextvars
import os
import subprocess
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient

import folder_gate
import main
import remote_access
import run_context
from chat_pipeline import stream_response
from store import audit, bot_teams, bots, chat_data, db


def _junction(link: Path, target: Path) -> None:
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], check=True, capture_output=True)
    else:
        os.symlink(target, link, target_is_directory=True)


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        # ``prepare`` memakai run_in_channel di thread utama; kembalikan kanal agar tidak bocor ke modul lain.
        self.addCleanup(run_context._current.reset, run_context.set_current(run_context.RunContext()))
        self.root = Path(self.tmp.name).resolve()
        for patcher in (
            mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"}),
            mock.patch.object(folder_gate, "_SECRET", "rahasia-proses-utama"),  # aplikasi desktop: gerbang folder hidup
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.work = self.root / "Kerja"
        self.other = self.root / "luar"
        for folder in (self.root / "data", self.work / "sub", self.other):
            folder.mkdir(parents=True)
        db.reset(str(self.root / "data" / "works.db"))
        self.addCleanup(db.close)
        audit.add_folder(str(self.work), "readwrite")
        self.client = TestClient(main.app)

    def conversations(self) -> list[dict]:
        return db.rows("SELECT id, work_folder FROM conversations")

    def prepare(self, work_folder, *, channel="desktop", **overrides):
        args = dict(
            message="halo", conversation_id=None, incognito="false", history="[]", files=[], file_url=None,
            file_references=None, user_name="Pengguna", repair_hint=None, x_response_protocol="2", work_folder=work_folder,
        )
        return run_context.run_in_channel(channel, stream_response._prepare_chat_stream, **{**args, **overrides})


class StreamCase(Base):
    def setUp(self) -> None:
        super().setUp()
        self.turns: list[tuple[str, str]] = []

        async def turn(**prepared):
            cid = prepared["conversation"].get("id")
            self.turns.append((cid, chat_data.get_work_folder(cid) if cid else None))
            yield 'data: {"type": "done"}\n\n'

        patcher = mock.patch.object(stream_response, "_stream_chat_response", turn)
        patcher.start()
        self.addCleanup(patcher.stop)

    def send(self, work_folder, **data):
        return self.client.post("/api/chat/stream", data={"message": "halo", "work_folder": str(work_folder), **data})

    def test_first_turn_runs_in_the_chosen_folder(self) -> None:
        other_grant = self.root / "aaa"  # folder izin readwrite pertama = bawaan bila pilihan diabaikan
        other_grant.mkdir()
        audit.add_folder(str(other_grant), "readwrite")
        res = self.send(self.work / "sub")
        self.assertEqual(res.status_code, 200, res.text)
        [row] = self.conversations()
        self.assertEqual(row["work_folder"], str(self.work / "sub"))
        self.assertEqual(self.turns, [(row["id"], str(self.work / "sub"))])
        self.assertEqual(audit.recent(1, tool="work_folder")[0]["conversation_id"], row["id"])

    def test_choosing_a_folder_adds_no_grant(self) -> None:
        before = audit.list_folders()
        self.send(self.work / "sub")
        self.assertEqual(audit.list_folders(), before)

    def test_refused_folders_leave_no_conversation(self) -> None:
        (self.work / "berkas.txt").write_text("x", encoding="utf-8")
        _junction(self.work / "tautan", self.other)
        _junction(self.other / "ke-data", self.root / "data")
        bad = {
            "outside": (self.other, 403, "folder_confirmation_required"),
            "dotdot": (str(self.work) + "\\..\\luar", 403, "folder_confirmation_required"),
            "junction out": (self.work / "tautan", 403, "folder_confirmation_required"),
            "junction to data": (self.other / "ke-data", 400, "work_folder_invalid"),
            "unc": ("\\\\server\\share\\x", 400, "work_folder_invalid"),
            "unc localhost": ("\\\\localhost\\C$\\Users", 400, "work_folder_invalid"),
            "unc slashes": ("//localhost/C$", 400, "work_folder_invalid"),
            "device prefix": ("\\\\?\\" + str(self.work), 400, "work_folder_invalid"),
            "missing": (self.work / "tidak-ada", 400, "work_folder_invalid"),
            "file": (self.work / "berkas.txt", 400, "work_folder_invalid"),
            "relative": ("sub", 400, "work_folder_invalid"),
            "data": (self.root / "data", 400, "work_folder_invalid"),
            "windows": (os.environ.get("SystemRoot", "C:\\Windows"), 400, "work_folder_invalid"),
            "drive root": (self.root.anchor, 400, None),
        }
        for name, (path, status, code) in bad.items():
            with self.subTest(name):
                res = self.send(path)
                self.assertEqual(res.status_code, status, res.text)
                if code:
                    self.assertEqual(res.json()["detail"]["code"], code)
                self.assertEqual(self.conversations(), [])
        self.assertEqual(self.turns, [])

    def test_existing_conversation_never_changes_folder(self) -> None:
        cid = db.insert("conversations", {"work_folder": str(self.work)})["id"]
        for target in (self.work / "sub", self.other):
            res = self.send(target, conversation_id=cid)
            self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.conversations(), [{"id": cid, "work_folder": str(self.work)}])

    def test_incognito_neither_uses_nor_records_the_folder(self) -> None:
        res = self.send(self.other, incognito="true")
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.conversations(), [])
        self.assertEqual(audit.recent(5, tool="work_folder"), [])

    def test_empty_field_means_no_project(self) -> None:
        self.assertEqual(self.send("").status_code, 200)
        self.assertIsNone(self.conversations()[0]["work_folder"])


class SourceCase(Base):
    def test_only_the_desktop_owner_may_choose(self) -> None:
        for channel in ("web-remote", "telegram", "whatsapp", "email", "webhook", "scheduler"):
            with self.subTest(channel):
                with self.assertRaises(HTTPException) as caught:
                    self.prepare(str(self.work), channel=channel)
                self.assertEqual(caught.exception.status_code, 403)
                self.assertEqual(caught.exception.detail["code"], "not_available_remotely")
                self.assertEqual(self.conversations(), [])

    def test_bot_chat_ignores_the_field(self) -> None:
        team = bot_teams.create_team("tim", "Tim")
        bot = bots.create_bot(team["id"], "helper", "Helper")
        ids = {"team_id": team["id"], "bot_id": bot["id"]}
        with self.subTest("form"):
            contextvars.copy_context().run(self.prepare, str(self.work / "sub"), **ids)
        with self.subTest("run context"):
            contextvars.copy_context().run(run_context.run_in_scope, "desktop", stream_response._prepare_chat_stream, "halo", None, "false", "[]", [], None, None, "Pengguna", None, "2", work_folder=str(self.work / "sub"), **ids)
        self.assertEqual([row["work_folder"] for row in self.conversations()], [None, None])
        self.assertEqual(audit.recent(5, tool="work_folder"), [])

    def test_concurrent_new_chats_keep_their_own_folder(self) -> None:
        folders = [str(self.work), str(self.work / "sub")]
        with ThreadPoolExecutor(2) as pool:
            made = list(pool.map(self.prepare, folders))
        self.assertEqual([chat_data.get_work_folder(item["conversation"]["id"]) for item in made], folders)


class RecentCase(Base):
    def recent(self) -> list[dict]:
        res = self.client.get("/api/work-folders/recent")
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()["folders"]

    def add(self, folder, updated_at: str, **extra) -> None:
        db.insert("conversations", {"work_folder": str(folder), "updated_at": updated_at, **extra})

    def test_newest_first_deduplicated_with_grants_and_missing_mark(self) -> None:
        gone = self.root / "hilang"
        readonly = self.root / "baca"
        readonly.mkdir()
        audit.add_folder(str(readonly), "read")
        self.add(self.work / "sub", "2026-01-01T00:00:00+00:00")
        self.add(gone, "2026-03-01T00:00:00+00:00")
        self.add(self.other, "2026-02-01T00:00:00+00:00")
        self.add(str(self.other).upper(), "2026-01-15T00:00:00+00:00")
        self.add(readonly, "2026-04-01T00:00:00+00:00", bot_id="bot-1")
        found = self.recent()
        expected = [(gone, True), (self.other, False), (self.work / "sub", False), (self.work, False)]
        self.assertEqual([(os.path.normcase(item["path"]), item["missing"]) for item in found], [(os.path.normcase(str(path)), missing) for path, missing in expected])
        self.assertEqual([item["name"] for item in found], ["hilang", "luar", "sub", "Kerja"])

    def test_network_target_is_never_probed_or_listed(self) -> None:
        linked = self.root / "dulu-lokal"  # folder tersimpan yang kini tautan ke komputer lain
        self.add(linked, "2026-01-01T00:00:00+00:00")
        self.add("\\\\server\\share", "2026-01-02T00:00:00+00:00")
        real_path, isdir, probed = audit.real_path, os.path.isdir, []

        def watch(path):
            probed.append(str(path))
            return isdir(path)

        with mock.patch.object(audit, "real_path", lambda path: "\\\\server\\share\\x" if path == str(linked) else real_path(path)), mock.patch("os.path.isdir", watch):
            found = self.recent()
        self.assertEqual([item["name"] for item in found], ["Kerja"])
        self.assertEqual([path for path in probed if path.startswith("\\\\server")], [])

    def test_at_most_twenty(self) -> None:
        for index in range(25):
            self.add(self.root / f"f{index:02}", f"2026-01-01T00:00:{index:02}+00:00")
        found = self.recent()
        self.assertEqual(len(found), 20)
        self.assertEqual(found[0]["name"], "f24")

    def test_not_available_remotely(self) -> None:
        self.assertFalse(remote_access.is_allowed("GET", "/api/work-folders/recent"))


if __name__ == "__main__":
    unittest.main()
