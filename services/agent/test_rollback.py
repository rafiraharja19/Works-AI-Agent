"""Rollback giliran dari checkpoint (15.1-e): daftar giliran, diff, pemulihan satu atau semua berkas, dan API-nya."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import rollback
import run_context
import tools_local as tl
from store import app_settings, audit, checkpoints, db


class RollbackCase(unittest.TestCase):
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
        audit.add_folder(str(self.work), "readwrite")

    def in_turn(self, task_id: str, conversation_id: str = "c1"):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id=task_id, conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def approve(self, tool: str, args: dict) -> dict:
        response, _ = tl.dispatch_local_tool_call(tool, args)
        approval = dict(response["__approval__"])
        approval.pop("question", None)
        result = tl.run_approval(approval, approved=True)
        self.assertNotIn("error", result, result)
        return result

    def a_and_b_turn(self):
        """Satu giliran t1: menimpa a.txt (lama -> baru), mengedit a.txt lagi, dan membuat b.txt."""
        a, b = self.work / "a.txt", self.work / "b.txt"
        a.write_bytes(b"lama")
        self.in_turn("t1")
        self.approve("write_file", {"path": str(a), "content": "baru", "overwrite": True})
        self.approve("edit", {"path": str(a), "old_text": "baru", "new_text": "lebih baru"})
        self.approve("write_file", {"path": str(b), "content": "berkas baru"})
        return a, b

    def turn_ids(self, turn: dict) -> list[int]:
        return [item["id"] for item in turn["files"]]


class ListTurnsTests(RollbackCase):
    def test_a_turn_collapses_to_the_earliest_checkpoint_per_file(self):  # C7-19
        a, b = self.a_and_b_turn()
        turns = rollback.list_turns("c1")
        self.assertEqual(len(turns), 1)
        turn = turns[0]
        self.assertEqual(turn["id"], "t1")
        files = {Path(item["path"]).name: item for item in turn["files"]}
        self.assertEqual(sorted(files), ["a.txt", "b.txt"])
        self.assertEqual((files["a.txt"]["existed"], files["a.txt"]["status"], files["a.txt"]["tool"]), (True, "changed", "write_file"))
        self.assertEqual((files["b.txt"]["existed"], files["b.txt"]["status"]), (False, "changed"))
        self.assertEqual(checkpoints.read_blob(db.row("SELECT blob_hash FROM checkpoints WHERE id = ?", (files["a.txt"]["id"],))["blob_hash"]), b"lama")

    def test_turns_are_newest_first_and_scoped_to_the_conversation(self):
        a, _ = self.a_and_b_turn()
        self.in_turn("t2")
        c = self.work / "c.txt"
        c.write_bytes(b"c0")
        self.approve("write_file", {"path": str(c), "content": "c1", "overwrite": True})
        self.in_turn("t9", conversation_id="lain")
        self.approve("write_file", {"path": str(self.work / "z.txt"), "content": "z"})
        self.assertEqual([turn["id"] for turn in rollback.list_turns("c1")], ["t2", "t1"])
        self.assertEqual([turn["id"] for turn in rollback.list_turns("lain")], ["t9"])
        self.assertEqual(rollback.list_turns("tidak-ada"), [])

    def test_status_is_unchanged_when_the_file_already_matches_its_checkpoint(self):
        a, b = self.a_and_b_turn()
        a.write_bytes(b"lama")
        b.unlink()
        statuses = {Path(item["path"]).name: item["status"] for item in rollback.list_turns("c1")[0]["files"]}
        self.assertEqual(statuses, {"a.txt": "unchanged", "b.txt": "unchanged"})

    def test_unavailable_files_say_why(self):
        a, _ = self.a_and_b_turn()
        db.execute("UPDATE checkpoints SET blob_hash = NULL WHERE path LIKE '%a.txt' AND existed = 1")
        item = {Path(entry["path"]).name: entry for entry in rollback.list_turns("c1")[0]["files"]}["a.txt"]
        self.assertEqual((item["status"], item["reason"]), ("unavailable", "no_copy"))


class RestoreTests(RollbackCase):
    def test_restoring_a_whole_turn_brings_back_old_content_and_removes_new_files(self):  # C7-19
        a, b = self.a_and_b_turn()
        turn = rollback.list_turns("c1")[0]
        report = rollback.restore(self.turn_ids(turn))
        self.assertEqual(report["skipped"], [])
        self.assertEqual(sorted(item["action"] for item in report["restored"]), ["deleted", "restored"])
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertFalse(b.exists())
        row = audit.recent(5, "rollback")[0]
        self.assertEqual((row["decision"], row["actor"], row["tier"]), ("executed", "user", "write"))
        t1 = next(turn for turn in rollback.list_turns("c1") if turn["id"] == "t1")  # giliran rollback sendiri kini yang terbaru
        self.assertEqual({Path(item["path"]).name: item["status"] for item in t1["files"]}, {"a.txt": "unchanged", "b.txt": "unchanged"})
        self.assertEqual(rollback.list_turns("c1")[0]["tools"], ["rollback"])

    def test_restoring_one_file_leaves_the_others(self):  # C7-20
        a, b = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        rollback.restore([files["a.txt"]])
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertEqual(b.read_bytes(), b"berkas baru")

    def test_a_rollback_can_be_undone_because_it_makes_its_own_checkpoint(self):  # C7-20
        a, b = self.a_and_b_turn()
        rollback.restore(self.turn_ids(rollback.list_turns("c1")[0]))
        undo_ids = [row["id"] for row in db.rows("SELECT id FROM checkpoints WHERE tool = 'rollback' ORDER BY id")]
        self.assertEqual(len(undo_ids), 2)
        rollback.restore(undo_ids)
        self.assertEqual(a.read_bytes(), b"lebih baru")
        self.assertEqual(b.read_bytes(), b"berkas baru")

    def test_folder_no_longer_allowed_blob_gone_and_no_copy_are_skipped_with_reasons(self):  # C7-21
        app_settings.set_outside_access(False)  # folder yang dicabut dianggap di luar izin; dengan akses luar aktif (16b) pemulihan berkas yang dulu disetujui tetap boleh
        a, b = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        db.execute("UPDATE checkpoints SET blob_hash = NULL WHERE id = ?", (files["a.txt"],))
        report = rollback.restore([files["a.txt"]])
        self.assertEqual([(item["reason"]) for item in report["skipped"]], ["no_copy"])
        other = self.work / "c.txt"
        other.write_bytes(b"c0")
        self.approve("write_file", {"path": str(other), "content": "c1", "overwrite": True})
        row = db.rows("SELECT * FROM checkpoints WHERE path LIKE '%c.txt'")[0]
        checkpoints._blob_path(row["blob_hash"]).unlink()
        self.assertEqual([item["reason"] for item in rollback.restore([row["id"]])["skipped"]], ["blob_missing"])
        audit.remove_folder(str(self.work))
        self.assertEqual([item["reason"] for item in rollback.restore([files["b.txt"]])["skipped"]], ["folder_not_allowed"])
        self.assertEqual((a.read_bytes(), b.read_bytes(), other.read_bytes()), (b"lebih baru", b"berkas baru", b"c1"))

    def test_unknown_ids_are_skipped_and_an_empty_request_is_rejected(self):
        self.assertEqual(rollback.restore([999])["skipped"][0]["reason"], "not_found")
        with self.assertRaises(ValueError):
            rollback.restore([])

    def test_when_the_same_file_is_requested_twice_the_earliest_checkpoint_wins(self):
        a, _ = self.a_and_b_turn()
        ids = [row["id"] for row in db.rows("SELECT id FROM checkpoints WHERE path LIKE '%a.txt' ORDER BY id")]
        self.assertEqual(len(ids), 2)
        rollback.restore(list(reversed(ids)))
        self.assertEqual(a.read_bytes(), b"lama")

    def test_a_failed_pre_restore_snapshot_aborts_that_file(self):
        a, _ = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        with mock.patch.object(checkpoints, "_store_blob", side_effect=OSError("disk penuh")):
            report = rollback.restore([files["a.txt"]])
        self.assertEqual([item["reason"] for item in report["skipped"]], ["checkpoint_failed"])
        self.assertEqual(a.read_bytes(), b"lebih baru")


class DiffTests(RollbackCase):
    def test_diff_shows_current_content_as_removed_and_the_restored_content_as_added(self):  # C7-20
        a, _ = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        result = rollback.diff_for(files["a.txt"])
        for fragment in ("--- a/a.txt", "+++ b/a.txt", "-lebih baru", "+lama"):
            self.assertIn(fragment, result["diff"])
        self.assertFalse(result["binary"])
        deletion = rollback.diff_for(files["b.txt"])
        self.assertIn("-berkas baru", deletion["diff"])

    def test_binary_files_have_no_diff(self):  # C7-20
        path = self.work / "d.bin"
        path.write_bytes(b"\x00\x01lama")
        self.in_turn("t1")
        self.approve("write_file", {"path": str(path), "content": "x", "overwrite": True})
        row = db.rows("SELECT id FROM checkpoints")[0]
        self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False})

    def test_unknown_checkpoint_raises_lookup_error(self):
        with self.assertRaises(LookupError):
            rollback.diff_for(12345)


class ApiTests(RollbackCase):
    def test_endpoints_list_diff_and_restore(self):  # C7-19, C7-20
        a, b = self.a_and_b_turn()
        client = TestClient(main.app)
        turns = client.get("/api/checkpoints", params={"conversation_id": "c1"}).json()["turns"]
        self.assertEqual([turn["id"] for turn in turns], ["t1"])
        ids = [item["id"] for item in turns[0]["files"]]
        diff = client.get(f"/api/checkpoints/{ids[0]}/diff").json()
        self.assertIn("diff", diff)
        report = client.post("/api/checkpoints/restore", json={"checkpoint_ids": ids}).json()
        self.assertEqual(len(report["restored"]), 2)
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertFalse(b.exists())

    def test_endpoint_validation_and_errors(self):
        client = TestClient(main.app)
        self.assertEqual(client.get("/api/checkpoints").status_code, 422)
        self.assertEqual(client.get("/api/checkpoints/999/diff").status_code, 404)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": []}).status_code, 422)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": ["x"]}).status_code, 422)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": [1], "tambahan": 1}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
