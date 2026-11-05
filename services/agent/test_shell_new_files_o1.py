"""O1: berkas baru buatan run_shell tercatat di checkpoints (existed=0) dan Roll back menghapusnya."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import executor as executor_module
import permissions
import rollback
import run_context
import tools_local as tl
from store import audit, db


class FakeExecutor:
    name = "host"

    def __init__(self, action):
        self.action = action

    def run(self, command, cwd, timeout=None, env=None, **_):
        self.action(Path(cwd))
        return executor_module.ExecResult(exit_code=0, stdout="", stderr="")


class ShellNewFilesTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve() / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def run_shell(self, action):
        with mock.patch.object(executor_module, "get_executor", return_value=FakeExecutor(action)):
            return tl._do_shell({"cwd": str(self.work), "command": "x"})

    def rows(self):
        return db.rows("SELECT path, existed, blob_hash FROM checkpoints WHERE tool = 'run_shell' ORDER BY path")

    def test_new_file_recorded_existing_not(self):
        (self.work / "lama.txt").write_text("a")
        result = self.run_shell(lambda cwd: ((cwd / "out.docx").write_text("b"), (cwd / "lama.txt").write_text("c")))
        self.assertEqual(result["exit_code"], 0)
        rows = self.rows()
        self.assertEqual([(Path(r["path"]).name, r["existed"], r["blob_hash"]) for r in rows], [("out.docx", 0, None)])

    def test_second_run_does_not_duplicate(self):
        self.run_shell(lambda cwd: (cwd / "out.docx").write_text("b"))
        self.run_shell(lambda cwd: None)
        self.assertEqual(len(self.rows()), 1)

    def test_limits(self):
        def many(cwd):
            for i in range(80):
                (cwd / f"f{i}.txt").write_text("x")
            (cwd / "node_modules").mkdir()
            (cwd / "node_modules" / "skip.js").write_text("x")
            deep = cwd / "a" / "b" / "c"
            deep.mkdir(parents=True)
            (deep / "terlalu-dalam.txt").write_text("x")
            (cwd / "a" / "b" / "ok.txt").write_text("x")
        self.run_shell(many)
        rows = self.rows()
        self.assertLessEqual(len(rows), tl.SCAN_MAX_NEW)
        self.assertEqual(len(rows), 50)
        names = {Path(r["path"]).name for r in rows}
        self.assertNotIn("skip.js", names)
        self.assertNotIn("terlalu-dalam.txt", names)

    def test_entry_cap(self):
        for i in range(tl.SCAN_MAX_ENTRIES + 20):
            (self.work / f"n{i}.txt").write_text("x")
        self.assertIsNone(tl.snapshot_dir(self.work))
        self.assertLessEqual(len(tl.snapshot_dir(self.work, allow_truncated=True)), tl.SCAN_MAX_ENTRIES)

    def test_exactly_at_cap_is_complete(self):
        for i in range(tl.SCAN_MAX_ENTRIES):
            (self.work / f"n{i}.txt").write_text("x")
        self.assertEqual(len(tl.snapshot_dir(self.work)), tl.SCAN_MAX_ENTRIES)

    def test_before_failed_after_ok_records_nothing(self):  # regresi: berkas lama tidak boleh dianggap baru
        (self.work / "lama.txt").write_text("a")
        real = tl.snapshot_dir
        calls = []

        def flaky(cwd, **kw):
            calls.append(1)
            return None if len(calls) == 1 else real(cwd, **kw)

        with mock.patch.object(tl, "snapshot_dir", side_effect=flaky):
            self.run_shell(lambda cwd: (cwd / "out.docx").write_text("b"))
        self.assertEqual(self.rows(), [])

    def test_before_truncated_and_shell_deletes_records_nothing(self):  # regresi: hapus berkas -> after menjangkau berkas lama di luar batas
        for i in range(tl.SCAN_MAX_ENTRIES + 20):
            (self.work / f"n{i:04d}.txt").write_text("x")
        self.run_shell(lambda cwd: [f.unlink() for f in list(cwd.glob("n00*.txt"))[:100]])
        self.assertEqual(self.rows(), [])

    def test_scan_failure_is_safe(self):
        with mock.patch("os.scandir", side_effect=OSError("boom")):
            result = self.run_shell(lambda cwd: (cwd / "out.txt").write_text("b"))
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual(self.rows(), [])

    def test_record_failure_is_safe(self):
        with mock.patch.object(tl.checkpoints, "record_created", side_effect=RuntimeError("db")):
            result = self.run_shell(lambda cwd: (cwd / "out.txt").write_text("b"))
        self.assertEqual(result["exit_code"], 0)

    def test_outside_allowed_folder_is_not_scanned(self):
        outside = Path(self.tmp.name).resolve() / "luar"
        outside.mkdir()
        with mock.patch.object(executor_module, "get_executor", return_value=FakeExecutor(lambda cwd: (cwd / "x.txt").write_text("b"))):
            with self.assertRaises(permissions.OutsideFolder):
                tl._do_shell({"cwd": str(outside), "command": "x"})
        self.assertEqual(self.rows(), [])

    def test_rollback_deletes_only_the_new_file(self):
        keep = self.work / "lama.txt"
        keep.write_text("a")
        self.run_shell(lambda cwd: (cwd / "out.docx").write_text("b"))
        files = rollback.list_turns("c1")[0]["files"]
        self.assertEqual([(Path(f["path"]).name, f["existed"]) for f in files], [("out.docx", False)])
        self.assertEqual(len(rollback.restore([files[0]["id"]])["restored"]), 1)
        self.assertFalse((self.work / "out.docx").exists())
        self.assertTrue(keep.exists())


if __name__ == "__main__":
    unittest.main()
