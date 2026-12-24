"""Folder izin dan folder kerja baru hanya bisa ditambah dengan bukti konfirmasi Windows (keputusan pemilik 24 Des 2026)."""

from __future__ import annotations

import ctypes
import hashlib
import hmac
import os
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import folder_gate
import main
from store import audit, chat_data, db, maintenance, recovery

SECRET = "rahasia-proses-utama"


class Base(unittest.TestCase):
    secret = SECRET

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        for patcher in (
            mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"}),
            mock.patch.object(folder_gate, "_SECRET", self.secret),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.work = self.root / "work"
        for folder in (self.root / "data", self.work / "sub", self.root / "other"):
            folder.mkdir(parents=True)
        db.reset(str(self.root / "data" / "works.db"))
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def proof(self, path, access="read", kind="allowed", conversation_id="", *, secret=SECRET, ttl=60):
        nonce, exp = uuid.uuid4().hex, int(time.time()) + ttl
        message = "\n".join([kind, access, audit.normalize(str(path)), conversation_id, str(exp), nonce])
        return {"nonce": nonce, "exp": exp, "mac": hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()}

    def add(self, path, access="read", proof=None):
        body = {"path": str(path), "access": access}
        if proof is not None:
            body["proof"] = proof
        return self.client.post("/api/permissions/folders", json=body)

    def code(self, res):
        return res.json()["detail"]["code"]

    def denied_audits(self, tool="allowed_folders"):
        return [row for row in audit.recent(tool=tool) if row["decision"] == "denied"]


class AllowedFolderTest(Base):
    def test_without_proof_nothing_is_added(self):
        res = self.add(self.work)
        self.assertEqual((res.status_code, self.code(res)), (403, "folder_confirmation_required"))
        self.assertEqual(audit.list_folders(), [])
        self.assertTrue(self.denied_audits())

    def test_valid_proof_adds_once_only(self):
        proof = self.proof(self.work)
        self.assertEqual(self.add(self.work, proof=proof).status_code, 200)
        audit.remove_folder(str(self.work))
        self.assertEqual(self.add(self.work, proof=proof).status_code, 403)  # sekali pakai

    def test_proof_is_bound_to_path_access_kind_secret_and_time(self):
        bad = (
            self.proof(self.root / "other"),
            self.proof(self.work, "read"),  # dipakai untuk readwrite
            self.proof(self.work, "readwrite", kind="work"),
            self.proof(self.work, "readwrite", secret="salah"),
            self.proof(self.work, "readwrite", ttl=-1),
            self.proof(self.work, "readwrite", ttl=3600),
            {"nonce": "n", "exp": int(time.time()) + 60, "mac": "é"},
        )
        for proof in bad:
            self.assertEqual(self.add(self.work, "readwrite", proof).status_code, 403, proof)
        self.assertEqual(audit.list_folders(), [])

    def test_upgrade_needs_proof_downgrade_and_same_do_not(self):
        audit.add_folder(str(self.work), "read")
        self.assertEqual(self.add(self.work, "readwrite").status_code, 403)
        self.assertEqual(self.add(self.work, "read").status_code, 200)
        self.assertEqual(self.add(self.work, "readwrite", self.proof(self.work, "readwrite")).status_code, 200)
        self.assertEqual(self.add(self.work, "read").status_code, 200)

    def test_new_row_inside_an_allowed_folder_still_needs_proof(self):
        audit.add_folder(str(self.work), "readwrite")
        self.assertEqual(self.add(self.work / "sub").status_code, 403)  # baris baru bertahan sesudah induknya dicabut

    def test_sensitive_places_are_refused_even_with_proof(self):
        home = Path(os.path.expanduser("~"))
        windows = Path(os.environ.get("SystemRoot") or "C:/Windows")
        for path in (Path(windows.anchor), home, home.parent, windows, windows / "System32", self.root / "data", self.root, r"\\localhost\c$\Users"):
            res = self.add(path, "read", self.proof(path))
            self.assertEqual((res.status_code, self.code(res)), (400, "folder_not_allowed"), str(path))
        self.assertEqual(audit.list_folders(), [])

    def test_bidi_control_characters_are_refused(self):
        trick = self.root / "safe‮gpj"
        trick.mkdir()
        self.assertEqual(self.add(trick, proof=self.proof(trick)).status_code, 400)

    @unittest.skipUnless(os.name == "nt", "junction dan nama pendek hanya di Windows")
    def test_junction_and_short_name_resolve_to_the_final_path(self):
        link = self.root / "link"
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.work)], check=True, capture_output=True)
        res = self.client.post("/api/permissions/folders/prepare", json={"path": str(link), "access": "read", "kind": "allowed"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(os.path.normcase(res.json()["path"]), os.path.normcase(str(self.work)))
        self.assertTrue(res.json()["needs_confirmation"])
        long_dir = self.root / "a folder with a long name"
        long_dir.mkdir()
        buffer = ctypes.create_unicode_buffer(1024)
        ctypes.windll.kernel32.GetShortPathNameW(str(long_dir), buffer, 1024)
        short = buffer.value
        res = self.client.post("/api/permissions/folders/prepare", json={"path": short, "access": "read", "kind": "allowed"})
        self.assertEqual(os.path.normcase(res.json()["path"]), os.path.normcase(str(long_dir)))

    def test_declined_is_audited(self):
        res = self.client.post("/api/permissions/folders/declined", json={"path": str(self.work), "access": "read", "kind": "allowed"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(self.denied_audits())


class WorkFolderTest(Base):
    def setUp(self) -> None:
        super().setUp()
        self.conv = db.insert("conversations", {"title": "uji"})["id"]

    def put(self, path, proof=None):
        body = {"path": str(path)}
        if proof is not None:
            body["proof"] = proof
        return self.client.put(f"/api/conversations/{self.conv}/work-folder", json=body)

    def test_new_work_folder_needs_proof_bound_to_the_conversation(self):
        self.assertEqual(self.put(self.work).status_code, 403)
        self.assertEqual(self.put(self.work, self.proof(self.work, "readwrite", "work", "lain")).status_code, 403)
        self.assertTrue(self.denied_audits("work_folder"))
        self.assertEqual(self.put(self.work, self.proof(self.work, "readwrite", "work", str(self.conv))).status_code, 200)

    def test_inside_readwrite_allowed_folder_is_free_read_only_is_not(self):
        audit.add_folder(str(self.work), "read")
        self.assertEqual(self.put(self.work / "sub").status_code, 403)
        audit.add_folder(str(self.work), "readwrite")
        self.assertEqual(self.put(self.work / "sub").status_code, 200)

    def test_git_worktree_switch_is_gated_too(self):
        chat_data.set_work_folder(self.conv, str(self.work))
        with mock.patch("worktrees.resolve_worktree", return_value=str(self.root / "other")):
            res = self.client.post(f"/api/conversations/{self.conv}/git/worktree", json={"path": str(self.root / "other")})
        self.assertEqual(res.status_code, 403, res.text)


class NoBypassTest(Base):
    def test_flag_that_disables_local_access_does_not_open_the_gate_when_the_app_set_a_secret(self):
        self.assertEqual(os.environ["WORKS_DISABLE_LOCAL_ACCESS"], "1")
        self.assertEqual(self.add(self.work).status_code, 403)

    def test_only_these_modules_write_folder_grants(self):
        """Tool agen, kanal, dan import tidak boleh menulis folder izin di luar rute bergerbang."""
        root = Path(__file__).resolve().parent
        callers = {
            path.relative_to(root).as_posix()
            for path in root.rglob("*.py")
            if path.relative_to(root).parts[0] not in (".venv", "scripts") and not path.name.startswith("test_")
            and any(call in path.read_text(encoding="utf-8") for call in ("audit.add_folder", "set_work_folder(", "INTO allowed_folders", "SET work_folder"))
        }
        self.assertEqual(callers, {"routers/admin.py", "routers/conversations.py", "store/audit.py", "store/chat_data.py", "folder_gate.py"})


class SecretNeverInheritedTest(unittest.TestCase):
    def test_backend_drops_the_secret_so_child_processes_never_see_it(self):
        code = (
            "import os, subprocess, sys, main, folder_gate\n"
            "child = subprocess.run([sys.executable, '-c', 'import os; print(sorted(os.environ.items()))'], capture_output=True, text=True, check=True).stdout\n"
            "print(folder_gate._SECRET == 'rahasia-anak', 'WORKS_FOLDER_CONFIRM_SECRET' in os.environ, 'rahasia-anak' in child)\n"
        )
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as data:
            env = {**os.environ, "WORKS_FOLDER_CONFIRM_SECRET": "rahasia-anak", "WORKS_DATA_DIR": data}
            run = subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).parent, env=env, capture_output=True, text=True, timeout=120)
        self.assertEqual(run.stdout.strip().splitlines()[-1:], ["True False False"], run.stderr[-2000:])


class DevAndTestWithoutDesktopTest(Base):
    secret = ""

    def test_without_secret_only_the_existing_dev_flag_allows(self):
        self.assertEqual(self.add(self.work).status_code, 200)
        with mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "", "WORKS_API_TOKEN": "t"}):
            res = self.client.post(
                "/api/permissions/folders", json={"path": str(self.root / "other"), "access": "read", "proof": self.proof(self.root / "other", secret="")},
                headers={"Authorization": "Bearer t", "Host": "127.0.0.1"},
            )
        self.assertEqual(res.status_code, 403, res.text)


class RestoreNeverWidensTest(Base):
    """Cadangan tidak boleh menghidupkan lagi folder yang sekarang tidak diizinkan."""

    def test_restore_skips_what_is_not_allowed_now(self) -> None:
        old, keep = self.root / "old", self.root / "keep"
        old.mkdir()
        keep.mkdir()
        audit.add_folder(str(old), "readwrite")
        audit.add_folder(str(keep), "readwrite")
        conv_old, conv_keep = db.insert("conversations", {})["id"], db.insert("conversations", {})["id"]
        chat_data.set_work_folder(conv_old, str(old))
        chat_data.set_work_folder(conv_keep, str(keep))
        backup = self.root / "backup.db"
        maintenance.backup_database(backup)
        audit.remove_folder(str(old))
        audit.add_folder(str(keep), "read")
        db.execute("UPDATE conversations SET work_folder = NULL WHERE id = ?", (conv_old,))

        summary = maintenance.restore_database(backup, self.root / "safety.db")

        self.assertEqual({row["path"]: row["access"] for row in audit.list_folders()}, {audit.normalize(str(keep)): "read"})
        self.assertIsNone(chat_data.get_conversation(conv_old)["work_folder"])
        self.assertIsNotNone(chat_data.get_conversation(conv_keep)["work_folder"])  # tidak berubah oleh pemulihan
        self.assertEqual({audit.normalize(item) for item in summary["skipped_folders"]}, {audit.normalize(str(old)), audit.normalize(str(keep))})

    def test_recovery_with_an_unreadable_database_skips_every_folder(self) -> None:
        keep = self.root / "keep"
        keep.mkdir()
        audit.add_folder(str(keep), "readwrite")
        chat_data.set_work_folder(db.insert("conversations", {})["id"], str(keep))
        (self.root / "data" / "backups").mkdir()
        db.connection().execute("VACUUM INTO ?", (str(self.root / "data" / "backups" / "works-20260101-000000.db"),))
        db.close()
        live = self.root / "data" / "works.db"
        live.write_bytes(b"rusak" * 200)
        for side in ("-wal", "-shm"):
            live.with_name(live.name + side).unlink(missing_ok=True)

        with mock.patch.dict(os.environ, {"WORKS_DB_PATH": str(live)}):
            result = recovery._restore_latest_locked()
        db.reset(str(live))

        self.assertEqual(audit.list_folders(), [])
        self.assertEqual(db.connection().execute("SELECT count(*) FROM conversations WHERE work_folder IS NOT NULL").fetchone()[0], 0)
        self.assertEqual([audit.normalize(item) for item in result["skipped_folders"]], [audit.normalize(str(keep))])


if __name__ == "__main__":
    unittest.main()
