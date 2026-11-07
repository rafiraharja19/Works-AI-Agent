"""3.3: cwd bawaan run_shell = folder kerja percakapan giliran itu; cwd eksplisit tetap lewat izin; tanpa folder kerja -> "Pilih folder kerja dulu"."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import permissions
import run_context
import tools_local as tl
from store import audit, chat_data, db


class CwdWorkFolderCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.a, self.b, self.out = root / "A", root / "B", root / "Luar"
        for folder in (self.a, self.b, self.out):
            folder.mkdir()
        self.cid = db.insert("conversations", {})["id"]
        token = run_context.set_current(run_context.RunContext(conversation_id=self.cid, task_id="t1", channel="desktop"))
        self.addCleanup(run_context._current.reset, token)

    def shell_cwd(self, args):
        """cwd yang dipakai executor pada eksekusi run_shell (sesudah disetujui)."""
        executor = mock.Mock()
        executor.run.return_value = mock.Mock(exit_code=0, stdout="", stderr="", timed_out=False, truncated=False)
        with mock.patch.object(tl.executor_module, "get_executor", return_value=executor):
            tl._do_shell({"command": "echo hi", **args})
        return Path(executor.run.call_args.args[1])

    def test_default_cwd_is_work_folder_and_follows_changes(self):
        chat_data.set_work_folder(self.cid, str(self.a))
        self.assertEqual(permissions.resolve_cwd(""), self.a)
        self.assertEqual(self.shell_cwd({}), self.a)
        chat_data.set_work_folder(self.cid, str(self.b))
        self.assertEqual(self.shell_cwd({"cwd": ""}), self.b)
        self.assertEqual(Path(tl._prepare_shell({"command": "echo hi"})["__approval__"]["args"]["cwd"]), self.b)

    def test_explicit_cwd_still_checked(self):
        chat_data.set_work_folder(self.cid, str(self.a))
        self.assertEqual(self.shell_cwd({"cwd": str(self.a)}), self.a)
        with self.assertRaises(permissions.OutsideFolder):
            permissions.resolve_cwd(str(self.out))

    def test_without_work_folder_asks_to_choose(self):
        with self.assertRaises(permissions.PermissionDenied) as caught:
            permissions.resolve_cwd("")
        self.assertIn("Pilih folder kerja dulu", str(caught.exception))
        result = tl.dispatch_local_tool_call("run_shell", {"command": "echo hi"})[0]
        self.assertEqual(result["error"], "permission_denied")
        self.assertIn("Pilih folder kerja dulu", result["message"])

    def test_falls_back_to_allowed_readwrite_folder(self):
        audit.add_folder(str(self.a), "readwrite")
        self.assertEqual(permissions.resolve_cwd(""), self.a)


if __name__ == "__main__":
    unittest.main()
