"""Fase 21.7-9 (G-02, G-05/AB-11-05, G-08, G-09, G-12, E-13): lease checkpoint diperpanjang, pemulihan ZIP aman terhadap kegagalan di tengah,
hapus pesan tidak mengosongkan daun aktif, lampiran tanpa nama diabaikan, start/stop tahan satu langkah gagal, dan berkas kedaluwarsa membebaskan kuota."""

import asyncio
import io
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import chat_files
import main
import pending_tool_calls
from chat_pipeline import files as pipeline_files
from routers import conversations
from store import bundle, chat_data, db, rpc
from store.maintenance import RestoreError


class FileDbCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root), "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(self.root / "works.db"))
        self.addCleanup(db.close)


class DeleteMessagesTests(FileDbCase):
    def conversation_with_three_messages(self):
        cid = db.insert("conversations", {})["id"]
        ids = []
        for index, role in enumerate(("user", "assistant", "user")):
            ids.append(db.insert("messages", {"conversation_id": cid, "role": role, "content": f"pesan {index}", "created_at": f"2026-11-01T10:00:0{index}.000000+00:00"})["id"])
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (ids[-1], cid))
        return cid, ids

    def test_the_active_leaf_moves_to_the_newest_remaining_message(self):  # G-08
        cid, ids = self.conversation_with_three_messages()
        deleted = chat_data.delete_messages_from(cid, "2026-11-01T10:00:01.000000+00:00")
        self.assertEqual(deleted, 2)
        self.assertEqual(db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (cid,))["active_leaf_id"], ids[0])

    def test_deleting_everything_leaves_no_leaf(self):
        cid, _ = self.conversation_with_three_messages()
        chat_data.delete_messages_from(cid, "2026-11-01T10:00:00.000000+00:00")
        self.assertIsNone(db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (cid,))["active_leaf_id"])

    def test_deleting_is_refused_while_an_answer_is_being_generated(self):
        import channels

        cid, _ = self.conversation_with_three_messages()
        with mock.patch.object(channels.layer.runs, "active_for", return_value=True), self.assertRaises(Exception) as caught:
            asyncio.run(conversations.delete_messages_from(cid, "2026-11-01T10:00:01.000000+00:00"))
        self.assertEqual(getattr(caught.exception, "status_code", None), 409)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (cid,)), 3)

    def test_delete_all_stops_running_tasks_first(self):
        import channels

        with mock.patch.object(channels.layer.runs, "stop_all", return_value=1) as stop_all:
            result = asyncio.run(conversations.delete_all(confirm="all"))
        stop_all.assert_called_once()
        self.assertIn("deleted", result)


class NamelessUploadTests(unittest.TestCase):
    def test_a_form_part_without_a_file_name_is_not_processed(self):  # G-09
        nameless = SimpleNamespace(filename="", file=io.BytesIO(b"isi"))
        with mock.patch.object(pipeline_files.tempfile, "NamedTemporaryFile", side_effect=AssertionError("tidak boleh diproses")):
            refs, contexts, paths = pipeline_files.prepare_file_contexts([nameless, None])
        self.assertEqual((refs, contexts, paths), ([], [], []))


class ExpireTests(FileDbCase):
    def add(self, file_id, expires_at, status="stored", size=100):
        cid = db.scalar("SELECT id FROM conversations LIMIT 1") or db.insert("conversations", {})["id"]
        path = f"chat-uploads/{cid}/{file_id}"
        blob = chat_files.blob_path(path)
        blob.parent.mkdir(parents=True, exist_ok=True)
        blob.write_bytes(b"x" * size)
        db.insert("chat_files", {"id": file_id, "conversation_id": cid, "name": "a.txt", "mime_type": "text/plain", "size": size, "content_hash": "h", "storage_path": path, "status": status, "expires_at": expires_at})
        return blob

    def test_due_files_are_expired_their_blobs_removed_and_quota_freed(self):  # E-13
        old = self.add("old", "2000-01-01T00:00:00.000000+00:00", size=300)
        fresh = self.add("fresh", "2999-01-01T00:00:00.000000+00:00", size=100)
        self.assertEqual(chat_files._used_bytes(), 400)
        self.assertEqual(chat_files.expire_due(), 1)
        self.assertEqual(db.row("SELECT status FROM chat_files WHERE id = 'old'")["status"], "expired")
        self.assertFalse(old.exists())
        self.assertTrue(fresh.exists())
        self.assertEqual(chat_files._used_bytes(), 100)
        self.assertEqual(chat_files.expire_due(), 0)  # idempoten

    def test_the_retention_run_includes_the_sweep(self):
        from store import retention

        self.add("old", "2000-01-01T00:00:00.000000+00:00")
        report = retention.run_all()
        self.assertEqual(report.get("chat_files"), 1)


class BundleRestoreTests(FileDbCase):
    def make_bundle(self, name="b.zip"):
        files = db.files_dir()
        (files / "chat-uploads").mkdir(parents=True, exist_ok=True)
        (files / "chat-uploads" / "baru.txt").write_bytes(b"isi dari backup")
        db.insert("conversations", {"title": "dari backup"})
        target = bundle.create_bundle(self.root / name)
        for child in list((files).iterdir()):
            if child.is_dir():
                for inner in child.iterdir():
                    inner.unlink()
        return target

    def test_a_failure_while_extracting_leaves_the_current_files_untouched(self):  # G-05, AB-11-05
        target = self.make_bundle()
        keep = db.files_dir() / "tetap.txt"
        keep.write_bytes(b"data sekarang")
        calls = {"n": 0}
        real = bundle._copy_limited

        def flaky(src, out, limit):
            calls["n"] += 1
            if calls["n"] >= 2:  # entri pertama = works.db; kegagalan pada berkas pertama di files/
                raise OSError("disk penuh")
            return real(src, out, limit)

        with mock.patch.object(bundle, "_copy_limited", flaky), self.assertRaises(OSError):
            bundle.restore_bundle(target, self.root / "safety.zip")
        self.assertEqual(keep.read_bytes(), b"data sekarang")
        self.assertEqual(sorted(p.name for p in db.files_dir().parent.glob(".restore-files-*")), [])

    def test_a_good_restore_swaps_in_the_new_files(self):
        target = self.make_bundle()
        (db.files_dir() / "lama.txt").write_bytes(b"akan hilang")
        summary = bundle.restore_bundle(target, self.root / "safety.zip")
        self.assertEqual(summary["files_restored"], 1)
        self.assertEqual((db.files_dir() / "chat-uploads" / "baru.txt").read_bytes(), b"isi dari backup")
        self.assertFalse((db.files_dir() / "lama.txt").exists())
        self.assertEqual([p.name for p in db.files_dir().parent.glob("files.before-restore-*")], [])

    def test_oversized_and_low_disk_backups_are_refused_before_anything_changes(self):
        target = self.make_bundle()
        keep = db.files_dir() / "tetap.txt"
        keep.write_bytes(b"data sekarang")
        with mock.patch.object(bundle, "MAX_RESTORE_BYTES", 5), self.assertRaises(RestoreError):
            bundle.restore_bundle(target, self.root / "safety1.zip")
        with mock.patch.object(bundle.shutil, "disk_usage", return_value=SimpleNamespace(free=0)), self.assertRaises(RestoreError):
            bundle.restore_bundle(target, self.root / "safety2.zip")
        self.assertEqual(keep.read_bytes(), b"data sekarang")

    def test_a_zip_that_lies_about_a_size_is_refused(self):
        class Forged(io.BytesIO):
            pass

        out = io.BytesIO()
        out.write(b"a" * 50)
        out.seek(0)
        with self.assertRaises(RestoreError):
            bundle._copy_limited(out, io.BytesIO(), 10)


class LeaseTests(FileDbCase):
    def claimed_pending(self):
        cid = db.insert("conversations", {})["id"]
        pending_id = db.new_id()
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, status, attempt_id, lease_expires_at) VALUES (?, ?, 'ask_user_question', '{}', 'running', 'a1', ?)",
            (pending_id, cid, db.now_iso(60)),
        )
        return cid, pending_id

    def test_the_owning_attempt_extends_its_lease(self):  # G-02
        cid, pending_id = self.claimed_pending()
        before = db.row("SELECT lease_expires_at FROM pending_tool_calls WHERE id = ?", (pending_id,))["lease_expires_at"]
        self.assertTrue(pending_tool_calls.extend_pending_tool_lease(cid, pending_id, "a1"))
        after = db.row("SELECT lease_expires_at FROM pending_tool_calls WHERE id = ?", (pending_id,))["lease_expires_at"]
        self.assertGreater(after, before)

    def test_another_attempt_or_an_expired_lease_cannot_extend(self):
        cid, pending_id = self.claimed_pending()
        self.assertFalse(pending_tool_calls.extend_pending_tool_lease(cid, pending_id, "lain"))
        db.execute("UPDATE pending_tool_calls SET lease_expires_at = ? WHERE id = ?", ("2000-01-01T00:00:00.000000+00:00", pending_id))
        self.assertFalse(pending_tool_calls.extend_pending_tool_lease(cid, pending_id, "a1"))
        self.assertFalse(pending_tool_calls.extend_pending_tool_lease(cid, pending_id, None))

    def test_the_heartbeat_keeps_extending_until_cancelled_or_lost(self):
        cid, pending_id = self.claimed_pending()
        calls = []

        def extend(conversation_id, pid, attempt):
            calls.append(attempt)
            return len(calls) < 3  # ketiga kali: lease hilang -> heartbeat berhenti sendiri

        async def run():
            real_sleep = asyncio.sleep
            with mock.patch.object(pending_tool_calls, "extend_pending_tool_lease", extend), mock.patch("asyncio.sleep", lambda s: real_sleep(0)):
                await pending_tool_calls.lease_heartbeat(cid, pending_id, "a1")

        asyncio.run(run())
        self.assertEqual(calls, ["a1", "a1", "a1"])

    def test_the_resume_stream_runs_the_heartbeat(self):
        source = Path(main.__file__).with_name("chat_pipeline").joinpath("resume_response.py").read_text(encoding="utf-8")
        self.assertIn("lease_heartbeat(conversation_id, pending_id, attempt_id)", source)
        self.assertIn("heartbeat.cancel()", source)


class GuardedStepTests(unittest.TestCase):
    def test_a_failing_step_is_logged_and_the_next_one_still_runs(self):  # G-12
        ran = []

        async def run():
            def boom():
                raise RuntimeError("rusak")

            await main._guarded_thread("langkah-1", boom)
            await main._guarded("langkah-2", lambda: ran.append("dua"))

            async def later():
                ran.append("tiga")

            await main._guarded("langkah-3", later)

        with self.assertLogs(main.logger, "WARNING") as logs:
            asyncio.run(run())
        self.assertEqual(ran, ["dua", "tiga"])
        self.assertTrue(any("langkah-1" in line and "RuntimeError" in line for line in logs.output))


if __name__ == "__main__":
    unittest.main()
