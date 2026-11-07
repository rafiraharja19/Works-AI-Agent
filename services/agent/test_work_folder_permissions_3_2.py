"""Sub-fase 3.2 (K11): folder kerja percakapan = "dalam". Matriks resolve_path / inside_allowed / mode Auto."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import auto_mode
import permissions
import run_context
import smart_approval
import tools_local as tl
import work_mode
from store import app_settings, audit, db


class WorkFolderPermissionTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.addCleanup(permissions.clear_session_grants)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.allowed = self.root / "izin"
        self.work = self.root / "kerja"
        self.outside = self.root / "luar"
        for folder in (self.allowed, self.work, self.outside):
            folder.mkdir()
        audit.add_folder(str(self.allowed), "readwrite")
        self.cid = db.insert("conversations", {})["id"]
        db.execute("UPDATE conversations SET work_folder = ? WHERE id = ?", (str(self.work), self.cid))
        app_settings.set_outside_access(True)
        self.enter(self.cid)

    def enter(self, cid):
        token = run_context.set_current(run_context.RunContext(conversation_id=cid, task_id="t1"))
        self.addCleanup(run_context._current.reset, token)

    def kind(self, path, access="read"):
        try:
            return "inside" if permissions.resolve_path(str(path), access) else "?"
        except permissions.OutsideFolder:
            return "card"
        except permissions.PermissionDenied:
            return "denied"

    def test_inside_allowed_folder_and_inside_work_folder_pass_without_card(self):
        for access in ("read", "readwrite"):
            self.assertEqual(self.kind(self.allowed / "a.txt", access), "inside")
            self.assertEqual(self.kind(self.work / "baru" / "a.txt", access), "inside")

    def test_outside_both_folders_gets_card_when_switch_on_and_is_denied_when_off(self):
        self.assertEqual(self.kind(self.outside / "a.txt"), "card")
        app_settings.set_outside_access(False)
        self.assertEqual(self.kind(self.outside / "a.txt"), "denied")
        self.assertEqual(self.kind(self.work / "a.txt", "readwrite"), "inside")  # switch mati tidak mengunci folder kerja

    def test_session_grant_still_opens_outside(self):
        permissions.grant_session(self.cid, str(self.outside), "readwrite")
        self.assertEqual(self.kind(self.outside / "a.txt", "readwrite"), "inside")

    def test_forbidden_path_inside_work_folder_stays_forbidden(self):
        (self.work / "rahasia").mkdir()
        with mock.patch.object(permissions, "forbidden_prefixes", return_value=[audit.normalize(str(self.work / "rahasia"))]):
            self.assertEqual(self.kind(self.work / "rahasia" / "x.txt"), "denied")
            self.assertFalse(permissions.inside_allowed(str(self.work / "rahasia" / "x.txt"), "readwrite"))
        self.assertEqual(self.kind(self.work / ".env"), "denied")  # nama berkas rahasia

    def test_protected_path_in_work_folder_cannot_be_written_but_can_be_read(self):
        (self.work / "prot").mkdir()
        with mock.patch.object(permissions, "protected_paths", return_value=[(self.work / "prot").resolve()]):
            self.assertEqual(self.kind(self.work / "prot" / "x.py", "readwrite"), "denied")
            self.assertEqual(self.kind(self.work / "prot" / "x.py", "read"), "inside")
            self.assertFalse(permissions.inside_allowed(str(self.work / "prot" / "x.py"), "readwrite"))

    def test_dotdot_escape_from_work_folder_is_outside(self):
        self.assertEqual(self.kind(self.work / ".." / "luar" / "a.txt"), "card")
        self.assertEqual(self.kind(self.work / ".." / "luar" / "a.txt", "readwrite"), "card")

    def test_case_difference_still_counts_as_inside_on_windows(self):
        if os.name != "nt":
            self.skipTest("huruf besar/kecil hanya diabaikan di Windows")
        self.assertEqual(self.kind(str(self.work).upper() + "/A.txt", "readwrite"), "inside")

    def test_link_out_of_work_folder_is_outside(self):
        link = self.work / "tautan"
        if os.name == "nt":
            done = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.outside)], capture_output=True)
            if done.returncode != 0:
                self.skipTest("junction tidak bisa dibuat")
        else:
            os.symlink(self.outside, link)
        self.assertEqual(self.kind(link / "a.txt"), "card")
        self.assertFalse(permissions.inside_allowed(str(link / "a.txt"), "readwrite"))

    def test_no_conversation_id_means_no_work_folder(self):
        self.enter(None)
        self.assertEqual(self.kind(self.work / "a.txt"), "card")
        self.assertEqual(self.kind(self.allowed / "a.txt"), "inside")

    def test_work_folder_of_another_conversation_does_not_count(self):
        other = db.insert("conversations", {})["id"]  # tanpa folder kerja -> jatuh ke folder izin pertama
        self.enter(other)
        self.assertEqual(self.kind(self.work / "a.txt"), "card")
        self.assertEqual(self.kind(self.allowed / "a.txt", "readwrite"), "inside")

    def test_null_work_folder_falls_back_to_first_readwrite_allowed_folder(self):
        db.execute("UPDATE conversations SET work_folder = NULL WHERE id = ?", (self.cid,))
        self.assertEqual(self.kind(self.work / "a.txt"), "card")
        self.assertEqual(self.kind(self.allowed / "a.txt", "readwrite"), "inside")

    def test_outside_switch_default_is_on_only_without_a_stored_value(self):
        db.execute("DELETE FROM app_settings WHERE key = ?", (app_settings.OUTSIDE_ACCESS_KEY,))
        self.assertTrue(app_settings.outside_access_enabled())
        app_settings.set_outside_access(False)
        self.assertFalse(app_settings.outside_access_enabled())


class AutoInWorkFolderTests(WorkFolderPermissionTests):
    def setUp(self):
        super().setUp()
        work_mode.set_mode(self.cid, "auto")
        for patcher in (
            mock.patch.object(smart_approval, "_light_model", return_value="light-uji"),
            mock.patch.object(smart_approval, "_generate", return_value='{"risk": "low"}'),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_write_inside_work_folder_runs_without_card(self):
        target = self.work / "a.txt"
        result = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "isi"})[0]
        self.assertNotIn("__approval__", result, result)
        self.assertEqual(target.read_text(encoding="utf-8"), "isi")

    def test_write_outside_work_folder_still_asks(self):
        result = tl.dispatch_local_tool_call("write_file", {"path": str(self.outside / "a.txt"), "content": "x"})[0]
        self.assertEqual(result["__approval__"]["tool"], "outside_access")
        self.assertFalse(auto_mode.allows("write_file", {"path": str(self.outside / "a.txt")}, conversation_id=self.cid)[0])


if __name__ == "__main__":
    unittest.main()
