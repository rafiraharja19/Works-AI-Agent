"""Fase 21.9-2 (R-02..R-06): rujukan lokal tidak dikirim ke Gemini, TTS panjang dipotong, /compact tahu saat sibuk, pemulihan ZIP serasi, hapus pesan menurut run hidup."""

import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import channels
import compaction
import conversation_summary
from providers import gemini, messages
from routers import conversations, tts
from run_manager import Run
from store import bundle, db
from store.maintenance import RestoreError


class LocalRefTests(unittest.TestCase):  # R-02
    def setUp(self):
        messages._local_files.clear()
        self.addCleanup(messages._local_files.clear)

    def test_a_local_image_is_sent_as_bytes_not_as_a_uri(self):
        messages.remember_local_file("local://abc", "image/png", b"png-bytes")
        part = gemini._to_sdk_part(messages.file_part("local://abc", "image/png"))
        self.assertIsNone(part.file_data)
        self.assertEqual(part.inline_data.data, b"png-bytes")

    def test_a_local_text_file_becomes_text(self):
        messages.remember_local_file("local://t", "text/plain", "halo dunia".encode())
        part = gemini._to_sdk_part(messages.file_part("local://t", "text/plain"))
        self.assertIn("halo dunia", part.text)

    def test_an_unknown_local_ref_becomes_a_note(self):
        part = gemini._to_sdk_part(messages.file_part("local://hilang", "application/pdf"))
        self.assertIsNone(part.file_data)
        self.assertIn("not readable", part.text)

    def test_gemini_files_uris_still_use_from_uri(self):
        uri = "https://generativelanguage.googleapis.com/v1beta/files/x"
        part = gemini._to_sdk_part(messages.file_part(uri, "image/png"))
        self.assertEqual(part.file_data.file_uri, uri)

    def test_wait_until_readable_does_not_poll_local_refs(self):
        import file_extraction

        ref = SimpleNamespace(uri="local://abc", name=None, mime_type="image/png", state=None)
        get = mock.Mock()
        self.assertEqual(file_extraction.wait_until_readable([ref], get, attempts=3, sleep=lambda _: None), [])
        get.assert_not_called()


class TtsTests(unittest.TestCase):  # R-03
    def test_clip_ends_at_a_sentence_boundary(self):
        clipped = tts.clip_for_speech("Kalimat satu. " * 600)
        self.assertLessEqual(len(clipped), tts.TTS_MAX_CHARS)
        self.assertTrue(clipped.endswith("."))
        self.assertEqual(tts.clip_for_speech("pendek."), "pendek.")

    def test_clip_falls_back_to_a_space_then_a_hard_cut(self):
        self.assertTrue(tts.clip_for_speech("kata " * 3000).endswith("kata"))
        self.assertEqual(len(tts.clip_for_speech("x" * 9000)), tts.TTS_MAX_CHARS)

    def test_the_endpoint_speaks_the_first_part_and_flags_it(self):
        seen = []
        with mock.patch.object(tts, "generate_speech", lambda text: seen.append(text) or b"RIFF"), mock.patch.object(tts, "begin_provider_call_count"):
            long_response = tts.text_to_speech(SimpleNamespace(text="Kalimat. " * 1500))
            short_response = tts.text_to_speech(SimpleNamespace(text="Halo."))
        self.assertEqual(long_response.headers.get(tts.TRUNCATED_HEADER), "1")
        self.assertLessEqual(len(seen[0]), tts.TTS_MAX_CHARS)
        self.assertIsNone(short_response.headers.get(tts.TRUNCATED_HEADER))

    def test_the_schema_accepts_long_text_but_not_absurd_text(self):
        from schemas import TtsRequest

        TtsRequest(text="a" * 60_000)
        with self.assertRaises(Exception):
            TtsRequest(text="a" * 200_001)


class CompactBusyTests(unittest.TestCase):  # R-04
    def test_a_second_refresh_reports_busy_only_when_asked(self):
        with conversation_summary._refresh_guard:
            conversation_summary._refreshing.add("c1")
        self.addCleanup(conversation_summary._refreshing.discard, "c1")
        kwargs = dict(fetch_fn=lambda *_: [], save_fn=lambda *_: None, generate_fn=lambda _: None)
        self.assertIsNone(conversation_summary.refresh_summary("c1", None, None, None, **kwargs))
        with self.assertRaises(conversation_summary.SummaryBusy):
            conversation_summary.refresh_summary("c1", None, None, None, raise_if_busy=True, **kwargs)

    def test_compact_returns_busy_instead_of_nothing_to_compact(self):
        busy = conversation_summary.SummaryBusy("c1")
        with mock.patch.object(conversation_summary, "enabled", return_value=True), mock.patch.object(conversation_summary, "refresh_summary", side_effect=busy):
            result = compaction.compact_conversation(
                {"id": "c1"}, None, fetch_fn=lambda *_: [], save_fn=lambda *_: None, set_compact_fn=lambda *_: None, generate_fn=lambda _: None
            )
        self.assertEqual(result, {"compacted": False, "reason": "busy"})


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


class RestoreOrderTests(FileDbCase):  # R-05
    def make_bundle(self):
        files = db.files_dir()
        (files / "chat-uploads").mkdir(parents=True, exist_ok=True)
        (files / "chat-uploads" / "baru.txt").write_bytes(b"isi dari backup")
        db.insert("conversations", {"title": "dari backup"})
        target = bundle.create_bundle(self.root / "b.zip")
        (files / "chat-uploads" / "baru.txt").unlink()
        (files / "lama.txt").write_bytes(b"berkas sekarang")
        return target

    def test_a_failing_folder_swap_leaves_database_and_files_untouched(self):
        target = self.make_bundle()
        before = db.scalar("SELECT COUNT(*) FROM conversations")
        real = os.replace

        def flaky(src, dst):
            if Path(src) == db.files_dir():  # Windows: files/ tidak bisa dipindah selama ada berkas terbuka
                raise PermissionError("berkas dipakai")
            return real(src, dst)

        with mock.patch.object(bundle.os, "replace", flaky), self.assertRaises(RestoreError):
            bundle.restore_bundle(target, self.root / "safety.zip")
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversations"), before)
        self.assertEqual((db.files_dir() / "lama.txt").read_bytes(), b"berkas sekarang")

    def test_a_failing_database_restore_puts_the_old_files_back(self):
        target = self.make_bundle()
        with mock.patch.object(bundle, "restore_database", side_effect=RestoreError("rusak")), self.assertRaises(RestoreError):
            bundle.restore_bundle(target, self.root / "safety.zip")
        self.assertEqual((db.files_dir() / "lama.txt").read_bytes(), b"berkas sekarang")
        self.assertFalse((db.files_dir() / "chat-uploads" / "baru.txt").exists())
        self.assertEqual([p.name for p in db.files_dir().parent.glob("files.before-restore-*")], [])

    def test_a_good_restore_still_swaps_everything(self):
        target = self.make_bundle()
        summary = bundle.restore_bundle(target, self.root / "safety.zip")
        self.assertEqual(summary["files_restored"], 1)
        self.assertEqual((db.files_dir() / "chat-uploads" / "baru.txt").read_bytes(), b"isi dari backup")
        self.assertFalse((db.files_dir() / "lama.txt").exists())


class DeleteBusyTests(FileDbCase):  # R-06
    def conversation(self):
        cid = db.insert("conversations", {})["id"]
        db.insert("messages", {"conversation_id": cid, "role": "user", "content": "satu", "created_at": "2026-11-01T10:00:00.000000+00:00"})
        return cid

    def delete(self, cid):
        return asyncio.run(conversations.delete_messages_from(cid, "2026-11-01T10:00:00.000000+00:00"))

    def run_for(self, cid, **flags):
        run = Run(id="r1", kind="chat", conversation_id=cid, persistent=False)
        run.task = object()
        for key, value in flags.items():
            setattr(run, key, value)
        return run

    def test_a_live_run_blocks_the_delete(self):
        cid = self.conversation()
        with mock.patch.dict(channels.layer.runs.runs, {"r1": self.run_for(cid)}, clear=False), self.assertRaises(Exception) as caught:
            self.delete(cid)
        self.assertEqual(getattr(caught.exception, "status_code", None), 409)

    def test_a_run_that_was_asked_to_stop_does_not_block(self):
        cid = self.conversation()
        with mock.patch.dict(channels.layer.runs.runs, {"r1": self.run_for(cid, stop_requested=True)}, clear=False):
            self.assertEqual(self.delete(cid), {"deleted": 1})

    def test_a_stale_generating_status_without_a_run_does_not_block(self):
        cid = self.conversation()
        db.execute("UPDATE conversations SET ai_status = 'generating' WHERE id = ?", (cid,))
        self.assertEqual(self.delete(cid), {"deleted": 1})

    def test_other_conversations_runs_do_not_block(self):
        cid = self.conversation()
        with mock.patch.dict(channels.layer.runs.runs, {"r1": self.run_for("lain")}, clear=False):
            self.assertEqual(self.delete(cid), {"deleted": 1})


if __name__ == "__main__":
    unittest.main()
