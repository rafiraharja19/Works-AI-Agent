"""Checkpoint berkas tanpa git (15.1-d): salinan berkas target sebelum write_file, edit, apply_patch, dan run_shell, plus retensi."""

import hashlib
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import run_context
import tools_local as tl
from store import audit, checkpoints, db, retention


def python_command(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class CheckpointCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(self.root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.work = self.root / "kerja"
        self.work.mkdir()
        self.outside = self.root / "luar"
        self.outside.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def rows(self):
        return db.rows("SELECT * FROM checkpoints ORDER BY id")

    def blob(self, row) -> bytes:
        return checkpoints.read_blob(row["blob_hash"])

    def approve(self, tool: str, args: dict) -> dict:
        response, _ = tl.dispatch_local_tool_call(tool, args)
        approval = dict(response["__approval__"])
        approval.pop("question", None)
        return tl.run_approval(approval, approved=True)


class WriteCheckpointTests(CheckpointCase):
    def test_overwrite_keeps_the_old_content_and_a_new_file_is_recorded_as_not_existing(self):  # C7-15
        target = self.work / "a.txt"
        target.write_bytes(b"lama")
        self.assertTrue(self.approve("write_file", {"path": str(target), "content": "baru", "overwrite": True})["ok"])
        fresh = self.work / "baru.txt"
        self.assertTrue(self.approve("write_file", {"path": str(fresh), "content": "isi"})["ok"])
        first, second = self.rows()
        self.assertEqual((first["tool"], first["existed"], first["conversation_id"], first["task_id"], first["channel"]), ("write_file", 1, "c1", "t1", "desktop"))
        self.assertEqual(first["blob_hash"], hashlib.sha256(b"lama").hexdigest())
        self.assertEqual((first["size"], self.blob(first)), (4, b"lama"))
        self.assertEqual((second["existed"], second["blob_hash"], second["size"]), (0, None, 0))
        self.assertEqual(Path(first["path"]).name, "a.txt")

    def test_denied_write_creates_no_checkpoint(self):
        target = self.work / "tolak.txt"
        target.write_bytes(b"x")
        response, _ = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "y", "overwrite": True})
        approval = dict(response["__approval__"])
        approval.pop("question")
        tl.run_approval(approval, approved=False)
        self.assertEqual(self.rows(), [])

    def test_identical_content_shares_one_blob(self):
        for name in ("a.txt", "b.txt"):
            (self.work / name).write_bytes(b"sama")
            self.approve("write_file", {"path": str(self.work / name), "content": "x", "overwrite": True})
        first, second = self.rows()
        self.assertEqual(first["blob_hash"], second["blob_hash"])
        self.assertEqual(len([p for p in (self.root / "files" / "checkpoints").rglob("*") if p.is_file()]), 1)

    def test_checkpoint_failure_aborts_the_action_and_audits_it(self):  # C7-18
        target = self.work / "a.txt"
        target.write_bytes(b"lama")
        with mock.patch.object(checkpoints, "_store_blob", side_effect=OSError("disk penuh")):
            result = self.approve("write_file", {"path": str(target), "content": "baru", "overwrite": True})
        self.assertEqual(result["error"], "checkpoint_failed")
        self.assertEqual(target.read_bytes(), b"lama")
        self.assertEqual(audit.recent(1, "write_file")[0]["decision"], "failed")
        self.assertEqual(self.rows(), [])

    def test_audit_does_not_contain_file_content(self):
        target = self.work / "a.txt"
        target.write_bytes(b"RAHASIA-LAMA")
        self.approve("write_file", {"path": str(target), "content": "baru", "overwrite": True})
        self.assertNotIn("RAHASIA-LAMA", str(audit.recent(20)))


class EditCheckpointTests(CheckpointCase):
    def test_edit_and_apply_patch_snapshot_each_changed_file_once(self):  # C7-16
        one, two = self.work / "satu.txt", self.work / "dua.txt"
        one.write_bytes(b"alfa beta")
        two.write_bytes(b"gamma delta")
        self.approve("edit", {"path": str(one), "old_text": "alfa", "new_text": "ALFA"})
        self.approve("apply_patch", {"changes": [{"path": str(one), "old_text": "beta", "new_text": "BETA"}, {"path": str(two), "old_text": "delta", "new_text": "DELTA"}, {"path": str(two), "old_text": "gamma", "new_text": "GAMMA"}]})
        rows = self.rows()
        self.assertEqual([(row["tool"], Path(row["path"]).name, self.blob(row)) for row in rows], [("edit", "satu.txt", b"alfa beta"), ("apply_patch", "satu.txt", b"ALFA beta"), ("apply_patch", "dua.txt", b"gamma delta")])

    def test_failed_edit_leaves_no_checkpoint(self):
        target = self.work / "a.txt"
        target.write_bytes(b"isi")
        response, _ = tl.dispatch_local_tool_call("edit", {"path": str(target), "old_text": "isi", "new_text": "baru"})
        approval = dict(response["__approval__"])
        approval.pop("question")
        target.write_bytes(b"sudah beda")
        self.assertEqual(tl.run_approval(approval, approved=True)["error"], "not_found")
        self.assertEqual(self.rows(), [])


class ShellCheckpointTests(CheckpointCase):
    def test_shell_snapshots_existing_files_it_names_inside_allowed_folders_only(self):  # C7-16
        inside = self.work / "data.txt"
        inside.write_bytes(b"isi data")
        (self.outside / "luar.txt").write_bytes(b"di luar")
        command = f'{python_command("print(1)")} data.txt "{self.outside / "luar.txt"}" tidak_ada.txt'
        result = self.approve("run_shell", {"command": command, "cwd": str(self.work)})
        self.assertIn("exit_code", result)
        rows = self.rows()
        self.assertEqual([(row["tool"], Path(row["path"]).name, self.blob(row)) for row in rows], [("run_shell", "data.txt", b"isi data")])

    def test_shell_without_file_names_makes_no_checkpoint(self):
        self.approve("run_shell", {"command": python_command("print(2)"), "cwd": str(self.work)})
        self.assertEqual(self.rows(), [])

    def test_target_extraction_handles_quotes_relative_and_absolute_paths(self):
        (self.work / "ada spasi.txt").write_bytes(b"1")
        (self.work / "sub").mkdir()
        (self.work / "sub" / "b.txt").write_bytes(b"2")
        names = sorted(path.name for path in tl.shell_target_files('type "ada spasi.txt" sub\\b.txt ./sub/b.txt -n nol.txt', self.work))
        self.assertEqual(names, ["ada spasi.txt", "b.txt"])


class RetentionTests(CheckpointCase):
    def seed(self, name: str, content: bytes, age_days: float = 0.0) -> dict:
        path = self.work / name
        path.write_bytes(content)
        checkpoints.snapshot([path], tool="write_file")
        row = db.rows("SELECT * FROM checkpoints ORDER BY id DESC LIMIT 1")[0]
        if age_days:
            old = (datetime.now(timezone.utc) - timedelta(days=age_days)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
            db.execute("UPDATE checkpoints SET created_at = ? WHERE id = ?", (old, row["id"]))
        return db.rows("SELECT * FROM checkpoints WHERE id = ?", (row["id"],))[0]

    def test_rows_older_than_30_days_and_their_unshared_blobs_are_removed(self):  # C7-17
        old = self.seed("lama.txt", b"isi lama", age_days=31)
        shared_old = self.seed("sama1.txt", b"isi bersama", age_days=40)
        shared_new = self.seed("sama2.txt", b"isi bersama")
        fresh = self.seed("baru.txt", b"isi baru")
        report = checkpoints.prune()
        remaining = {row["id"] for row in self.rows()}
        self.assertEqual(remaining, {shared_new["id"], fresh["id"]})
        self.assertEqual(report["rows"], 2)
        self.assertFalse(checkpoints.blob_exists(old["blob_hash"]))
        self.assertTrue(checkpoints.blob_exists(shared_old["blob_hash"]))  # masih dirujuk baris yang baru
        self.assertTrue(checkpoints.blob_exists(fresh["blob_hash"]))

    def test_total_size_over_the_quota_removes_the_oldest_first(self):  # C7-17
        a = self.seed("a.txt", b"a" * 40, age_days=3)
        b = self.seed("b.txt", b"b" * 40, age_days=2)
        c = self.seed("c.txt", b"c" * 40, age_days=1)
        with mock.patch.object(checkpoints, "MAX_TOTAL_BYTES", 100):
            report = checkpoints.prune()
        self.assertEqual({row["id"] for row in self.rows()}, {b["id"], c["id"]})
        self.assertEqual(report["rows"], 1)
        self.assertFalse(checkpoints.blob_exists(a["blob_hash"]))
        self.assertEqual(checkpoints.total_bytes(), 80)

    def test_retention_run_all_includes_checkpoints(self):
        self.seed("lama.txt", b"x", age_days=31)
        report = retention.run_all()
        self.assertEqual(report["checkpoints"]["rows"], 1)
        self.assertEqual(self.rows(), [])

    def test_young_orphan_blobs_survive_the_grace_period(self):
        row = self.seed("a.txt", b"sedang disimpan")
        db.execute("DELETE FROM checkpoints")
        self.assertEqual(checkpoints.prune()["blobs"], 0)
        self.assertTrue(checkpoints.blob_exists(row["blob_hash"]))

    def test_prune_removes_orphan_blobs_left_without_rows(self):
        row = self.seed("a.txt", b"yatim")
        db.execute("DELETE FROM checkpoints")
        self.assertEqual(checkpoints.prune(orphan_grace_seconds=0)["blobs"], 1)
        self.assertFalse(checkpoints.blob_exists(row["blob_hash"]))

    def test_the_sweep_does_not_follow_a_junction(self):  # 36.12c2
        outside = self.outside / "penting.txt"
        outside.write_bytes(b"jangan dihapus")
        (self.outside / "kosong").mkdir()
        root = self.root / "files" / checkpoints.BLOB_FOLDER
        root.mkdir(parents=True)
        link = root / "ab"
        if os.name == "nt":
            subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.outside)], capture_output=True, check=True)
        else:
            os.symlink(self.outside, link, target_is_directory=True)
        checkpoints._sweep_blobs(0)
        self.assertEqual(outside.read_bytes(), b"jangan dihapus")
        self.assertTrue((self.outside / "kosong").is_dir())

    def test_blob_hash_is_validated_before_touching_the_disk(self):
        for bad in ("../x", "zz", "a" * 63, ""):
            with self.assertRaises(ValueError):
                checkpoints.read_blob(bad)


if __name__ == "__main__":
    unittest.main()
