"""Edit gambar lewat generate_image (15.2-f): gambar masukan + instruksi."""

import asyncio
import json
import os
import sys
import tempfile
import types as module_types
import unittest
import uuid
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

with mock.patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

sys.modules["gemini_client"] = gemini_client

import image_edit  # noqa: E402
from chat_pipeline import stream_response  # noqa: E402
from conversations import insert_message  # noqa: E402
from schemas import ContextResult, RouteResult  # noqa: E402
from store import chat_data, db  # noqa: E402
from test_support_patching import patch_main  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"p" * 30
JPEG = b"\xff\xd8\xff\xe0" + b"j" * 30


class IntentTests(unittest.TestCase):
    def test_edit_requests_are_recognised(self):  # C12-18
        for text in ("ubah warna gambar ini jadi biru", "hapus orang di latar belakang foto ini", "edit this photo to be black and white", "tambahkan topi pada kucing itu", "make it brighter", "Remove the background", "ganti langit jadi senja"):
            self.assertTrue(image_edit.wants_edit(text), text)

    def test_questions_and_reading_requests_are_not_edits(self):  # C12-18
        for text in ("apa isi gambar ini?", "jelaskan foto ini", "terjemahkan teks di gambar", "describe this image", "what is in this picture", "bacakan tulisan di gambar ini", "buatkan gambar kucing lucu", "halo apa kabar"):
            self.assertFalse(image_edit.wants_edit(text), text)


class SourceTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.dir = Path(self.tmp.name)

    def upload(self, name, mime, data):
        path = self.dir / name
        path.write_bytes(data)
        return {"name": name, "mime_type": mime, "path": str(path)}

    def test_attached_images_are_the_sources_and_other_files_are_ignored(self):  # C12-18
        uploads = [self.upload("a.png", "image/png", PNG), self.upload("b.pdf", "application/pdf", b"%PDF"), self.upload("c.jpg", "image/jpeg", JPEG), self.upload("d.gif", "image/gif", b"GIF89a")]
        sources = image_edit.resolve_sources("ubah warna gambar ini jadi biru", uploads, None)
        self.assertEqual(sources, [("image/png", PNG), ("image/jpeg", JPEG)])

    def test_limits_apply(self):  # C12-18
        many = [self.upload(f"{i}.png", "image/png", PNG) for i in range(image_edit.MAX_SOURCE_IMAGES + 2)]
        self.assertEqual(len(image_edit.resolve_sources("edit gambar ini", many, None)), image_edit.MAX_SOURCE_IMAGES)
        big = self.upload("big.png", "image/png", b"x" * (image_edit.MAX_SOURCE_BYTES + 1))
        self.assertEqual(image_edit.resolve_sources("edit gambar ini", [big], None), [])
        missing = {"name": "x.png", "mime_type": "image/png", "path": str(self.dir / "tidak-ada.png")}
        self.assertEqual(image_edit.resolve_sources("edit gambar ini", [missing], None), [])

    def test_not_an_edit_request_means_no_sources(self):  # C12-18
        self.assertEqual(image_edit.resolve_sources("apa isi gambar ini?", [self.upload("a.png", "image/png", PNG)], None), [])

    def test_without_attachment_the_last_generated_image_is_used_only_when_the_message_names_an_image(self):  # C12-18
        conversation = chat_data.create_conversation()["id"]
        path = f"ai-generated/{conversation}/{uuid.uuid4()}.png"
        target = self.dir / "files" / path
        target.parent.mkdir(parents=True)
        target.write_bytes(PNG)
        insert_message(conversation, "user", "buatkan gambar kucing")
        insert_message(conversation, "assistant", "Berikut gambarnya", artifacts=[{"type": "image", "url": "/api/files/" + path, "storage_path": path}])
        self.assertEqual(image_edit.resolve_sources("ubah gambar tadi jadi hitam putih", None, conversation), [("image/png", PNG)])
        self.assertEqual(image_edit.resolve_sources("tambahkan penjelasan tentang kucing", None, conversation), [])  # tidak menyebut gambar
        insert_message(conversation, "user", "terima kasih")
        insert_message(conversation, "assistant", "Sama-sama")  # pesan asisten terakhir bukan gambar
        self.assertEqual(image_edit.resolve_sources("ubah gambar tadi jadi hitam putih", None, conversation), [])

    def test_a_tampered_storage_path_is_ignored(self):  # C12-18
        conversation = chat_data.create_conversation()["id"]
        (self.dir / "rahasia.png").write_bytes(PNG)
        for bad in ("ai-generated/../../rahasia.png", "../rahasia.png", "chat-uploads/x/y.png", "/etc/passwd"):
            insert_message(conversation, "assistant", "x", artifacts=[{"type": "image", "storage_path": bad}])
            self.assertIsNone(image_edit.last_generated_image(conversation), bad)


class FakeModels:
    def __init__(self):
        self.calls = []

    def generate_content(self, *, model, contents, config):
        self.calls.append(contents)
        part = SimpleNamespace(inline_data=SimpleNamespace(data=b"hasil-png"))
        return SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=[part]))], usage_metadata=None)


class GenerateImageTests(unittest.TestCase):
    def setUp(self):
        original = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", original)
        self.models = FakeModels()
        gemini_client.client = SimpleNamespace(models=self.models)

    def test_sources_follow_the_instruction_as_inline_parts(self):  # C12-18
        data = gemini_client.generate_image("jadikan hitam putih", source_images=[("image/png", PNG), ("image/jpeg", JPEG)])
        self.assertEqual(data, b"hasil-png")
        parts = self.models.calls[0][0].parts
        self.assertEqual(parts[0].text, "jadikan hitam putih")
        self.assertEqual([(p.inline_data.mime_type, p.inline_data.data) for p in parts[1:]], [("image/png", PNG), ("image/jpeg", JPEG)])

    def test_plain_generation_is_unchanged(self):  # C12-18
        gemini_client.generate_image("kucing")
        self.assertEqual(len(self.models.calls[0][0].parts), 1)


class PipelineTests(unittest.TestCase):
    def test_an_edit_request_with_an_attachment_is_routed_to_image_generation_with_the_sources(self):  # C12-18
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        source = Path(tmp.name) / "foto.png"
        source.write_bytes(PNG)
        conversation_id = str(uuid.UUID(int=77))
        saved: list[dict] = []

        def insert(**kwargs):
            saved.append(kwargs)
            return {"id": str(uuid.uuid4()), "created_at": "2026-10-07T12:00:00+00:00"}

        text_route = RouteResult("GENERAL_CHAT", "LOW", "model-palsu", task_kind="TEXT")
        generate = mock.Mock(return_value=b"png-hasil")
        with ExitStack() as stack:
            stack.enter_context(mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp.name, "WORKS_FILES_DIR": "", "AI_CANARY_MODE": "all", "AI_FOLLOW_UP_CHIPS": "off", "AI_RESPONSE_TELEMETRY_ENABLED": "false"}))
            patches = {
                "classify_message": mock.Mock(return_value=text_route),
                "generate_image": generate,
                "get_recent_messages": mock.Mock(return_value=[]),
                "build_context": mock.Mock(return_value=ContextResult(recent_history=[])),
                "prefers_brief_for_user": mock.Mock(return_value=False),
                "list_conversation_files": mock.Mock(return_value=[]),
                "preferences_block_for": mock.Mock(return_value=""),
                "account_memory_enabled": mock.Mock(return_value=False),
                "set_ai_status": mock.Mock(return_value=True),
                "insert_message": insert,
                "touch_conversation": mock.Mock(),
                "schedule_summary_refresh": mock.Mock(),
                "_maybe_generate_title": mock.Mock(),
            }
            for name, replacement in patches.items():
                stack.enter_context(patch_main(name, replacement))

            async def run():
                return [
                    json.loads(frame.strip()[5:])
                    async for frame in stream_response._stream_chat_response(
                        message="ubah warna gambar ini jadi hitam putih",
                        conversation={"id": conversation_id, "running_summary": None},
                        user_name="Uji", file_refs=[], file_context=None, temporary_file_paths=[], incognito=False, client_history=[], protocol_version=2,
                        upload_candidates=[{"name": "foto.png", "mime_type": "image/png", "path": str(source)}],
                    )
                ]

            frames = asyncio.run(run())
        generate.assert_called_once()
        self.assertEqual(generate.call_args.kwargs["source_images"], [("image/png", PNG)])
        self.assertIn("image", str(frames))
        self.assertIn("edit", str(frames).lower())  # teks balasan menyebut hasil edit


if __name__ == "__main__":
    unittest.main()
