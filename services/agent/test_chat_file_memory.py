"""Tes ingatan file percakapan (chat_file_memory.py) pada SQLite :memory: dan folder files sementara. Tanpa jaringan/API."""

import inspect
import os
import tempfile
import unittest
from unittest import mock

import chat_file_memory as memory
import chat_files
from prompt_builder import build_prompt
from store import db, rpc


class MemoryTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.data_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.data_dir.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.data_dir.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]

    def add_file(self, file_id: str = "f1", blob: bytes | None = b"isi", **fields) -> dict:
        row = {"id": file_id, "conversation_id": self.cid, "name": "a.pdf", "mime_type": "application/pdf", "size": 2048,
               "storage_path": f"chat-uploads/{self.cid}/{file_id}", "expires_at": db.now_iso(60),
               "created_at": "2026-09-20T01:00:00.000000+00:00"}
        row.update(fields)
        if blob is not None and row["storage_path"]:
            chat_files._write_blob(row["storage_path"], blob)
        return db.insert("chat_files", row)


class PureTests(unittest.TestCase):
    def test_inline_supported(self) -> None:
        self.assertTrue(memory.inline_supported("application/pdf") and memory.inline_supported("image/png"))
        self.assertTrue(memory.inline_supported("text/plain"))
        self.assertFalse(memory.inline_supported("application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
        self.assertFalse(memory.inline_supported(None))

    def test_format_block(self) -> None:
        self.assertEqual(memory.format_stored_files_block([]), "")
        row = {"id": "f1", "name": "a.pdf", "mime_type": "application/pdf", "size": 2048, "digest": "Daftar nilai\nEAP",
               "created_at": "2026-09-20T01:00:00+00:00"}
        text = memory.format_stored_files_block([row])
        for expected in ("id=f1", "a.pdf", "2 KB", "2026-09-20", "Daftar nilai EAP"):
            self.assertIn(expected, text)
        self.assertNotIn("\n", text)
        self.assertIn("belum tersedia", memory.format_stored_files_block([{**row, "digest": None}]))

    def test_prompt_contains_stored_files_section(self) -> None:
        self.assertIn("stored_files_text", inspect.signature(build_prompt).parameters)

    def test_digest_uses_fallback_model_and_truncates(self) -> None:
        calls = []

        class C:
            class models:
                @staticmethod
                def generate_content(model, contents):
                    calls.append(model)
                    if model == memory.DIGEST_MODELS[0]:
                        raise RuntimeError("gemma gagal")
                    return type("R", (), {"text": "x" * 2000})()

        digest = memory.generate_digest("a.pdf", "application/pdf", b"data", client=C)
        self.assertEqual(calls, memory.DIGEST_MODELS)
        self.assertEqual(len(digest), memory.DIGEST_MAX_CHARS)

    def test_digest_skipped_for_unsupported_or_empty(self) -> None:
        self.assertIsNone(memory.generate_digest("a.docx", "application/msword", b"x"))
        self.assertIsNone(memory.generate_digest("a.pdf", "application/pdf", b""))


class ListFilesTests(MemoryTestCase):
    def test_list_filters_conversation_and_status_newest_first(self) -> None:
        other = db.insert("conversations", {})["id"]
        self.add_file("f1", created_at="2026-09-20T01:00:00.000000+00:00")
        self.add_file("f2", created_at="2026-09-21T01:00:00.000000+00:00")
        self.add_file("f3", conversation_id=other, storage_path=f"chat-uploads/{other}/f3")
        self.add_file("f4", status="expired")
        self.add_file("f5", status="deleted")
        self.assertEqual([r["id"] for r in memory.list_conversation_files("u1", self.cid)], ["f2", "f1"])
        self.assertEqual(set(memory.list_conversation_files("u1", self.cid)[0]), {"id", "name", "mime_type", "size", "digest", "created_at"})

    def test_list_is_limited(self) -> None:
        for index in range(memory.LIST_LIMIT + 3):
            self.add_file(f"f{index}", blob=None)
        self.assertEqual(len(memory.list_conversation_files("u1", self.cid)), memory.LIST_LIMIT)

    def test_tree_mode_lists_only_files_on_the_active_path(self) -> None:
        root = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "q"})["id"]
        kept = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "a", "parent_id": root})["id"]
        side = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "cabang", "parent_id": root})["id"]
        self.add_file("on-path", message_id=root)
        self.add_file("off-path", message_id=side)
        self.add_file("unlinked")
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"}):
            self.assertEqual(memory.list_conversation_files("u1", self.cid), [])  # belum ada daun aktif
            rpc.advance_active_leaf(self.cid, None, kept)
            self.assertEqual([r["id"] for r in memory.list_conversation_files("u1", self.cid)], ["on-path"])
        self.assertEqual({r["id"] for r in memory.list_conversation_files("u1", self.cid)}, {"on-path", "off-path", "unlinked"})

    def test_database_failure_gives_empty_list(self) -> None:
        with mock.patch.object(memory.db, "rows", side_effect=RuntimeError("db mati")):
            self.assertEqual(memory.list_conversation_files("u1", self.cid), [])


class OpenFileTests(MemoryTestCase):
    def test_open_file_returns_answer_from_the_blob_on_disk(self) -> None:
        self.add_file()
        seen = {}

        def answer(models, data, mime, prompt):
            seen.update(models=models, data=data, mime=mime, prompt=prompt)
            return "jawaban"

        out, staged = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "apa isinya?"}, answer=answer)
        self.assertEqual(out, {"file": "a.pdf", "answer": "jawaban"})
        self.assertIsNone(staged)
        self.assertEqual((seen["data"], seen["mime"]), (b"isi", "application/pdf"))
        self.assertIn("apa isinya?", seen["prompt"])

    def test_open_file_rejects_missing_expired_unsupported_and_bad_args(self) -> None:
        self.add_file()
        self.add_file("f2", status="expired")
        self.add_file("f3", mime_type="application/zip")
        self.add_file("f6", storage_path=None, blob=None)
        never = lambda *a: (_ for _ in ()).throw(AssertionError("tidak boleh dipanggil"))  # noqa: E731
        for args in ({"file_id": "f2", "question": "q"}, {"file_id": "f3", "question": "q"}, {"file_id": "zzz", "question": "q"},
                     {"file_id": "f6", "question": "q"}, {"file_id": "f1"}, {}):
            out, _ = memory.dispatch_open_file_tool_call("u1", args, answer=never)
            self.assertIn("error", out, args)
            self.assertNotIn("answer", out)

    def test_open_file_with_missing_blob_is_a_soft_error(self) -> None:
        self.add_file(blob=None)
        out, _ = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "q"}, answer=lambda *a: "x")
        self.assertIn("error", out)

    def test_open_file_model_failure_is_soft(self) -> None:
        self.add_file()
        out, _ = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "q"}, answer=lambda *a: None)
        self.assertIn("error", out)

    def test_open_file_never_reads_outside_the_files_folder(self) -> None:
        self.add_file(blob=None, storage_path="../../rahasia.txt")
        out, _ = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "q"}, answer=lambda *a: "bocor")
        self.assertIn("error", out)
        self.assertNotIn("answer", out)

    def test_schedule_digest_writes_digest(self) -> None:
        self.add_file()
        with mock.patch.object(memory, "generate_digest", lambda *a, **k: "ringkasan"):
            memory.schedule_digest("f1", "a.pdf", "application/pdf", b"x").join(5)
        self.assertEqual(db.row("SELECT digest FROM chat_files WHERE id = 'f1'")["digest"], "ringkasan")

    def test_schedule_digest_without_digest_leaves_row_untouched(self) -> None:
        self.add_file()
        with mock.patch.object(memory, "generate_digest", lambda *a, **k: None):
            memory.schedule_digest("f1", "a.pdf", "application/pdf", b"x").join(5)
        self.assertIsNone(db.row("SELECT digest FROM chat_files WHERE id = 'f1'")["digest"])


if __name__ == "__main__":
    unittest.main()
