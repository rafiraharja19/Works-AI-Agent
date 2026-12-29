"""Fase 21.7-10 (AB-02-02, AB-02-04, AB-02-05, AB-04-01): lanjutan setelah kartu menawarkan tool yang sama, galat persiapan melepas checkpoint,
side chat tanpa anchor tidak membawa seluruh riwayat, dan lampiran kecil sampai ke model non-Gemini."""

import ast
import io
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import side_chat
from chat_pipeline import files as pipeline_files
from chat_pipeline import resume_response
from providers import anthropic, messages, openai_compat

HERE = Path(__file__).parent


class ResumeParityTests(unittest.TestCase):
    def test_grounding_texts_come_from_the_saved_user_turns(self):  # AB-02-02
        contents = [
            {"role": "user", "text": "Berapa total 12 + 30?"},
            {"role": "model", "text": "jawaban lama"},
            {"role": "user", "parts": [{"text": "lanjutkan"}, {"type": "inline"}]},
            "bukan dict",
        ]
        self.assertEqual(resume_response._grounding_texts(contents), ["Berapa total 12 + 30?", "lanjutkan"])
        self.assertEqual(resume_response._grounding_texts(None), [])

    def test_resume_offers_the_same_optional_tools_and_passes_grounding(self):
        source = (HERE / "chat_pipeline" / "turn" / "resume_common.py").read_text(encoding="utf-8")
        self.assertIn("agentic_tools.append(OPEN_FILE_TOOL)", source)
        self.assertIn('resumable_state.get("calc_tool_mode") is True', source)
        self.assertIn("grounding_prefix=_grounding_texts(", source)
        stream = (HERE / "chat_pipeline" / "turn" / "run.py").read_text(encoding="utf-8")
        self.assertIn('resumable_state["calc_tool_mode"] = bool(st.calc_tool_mode)', stream)


class PreparationInsideTryTests(unittest.TestCase):
    def test_everything_after_the_early_return_runs_inside_the_try(self):  # AB-02-04
        tree = ast.parse((HERE / "chat_pipeline" / "resume_response.py").read_text(encoding="utf-8"))
        function = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == "_stream_ask_user_response")
        top_level = [type(node).__name__ for node in function.body]
        self.assertEqual(top_level[-1], "Try")
        # tidak ada panggilan await/ResponseTelemetry/begin_rollout_request di luar try selain definisi variabel penjaga
        outside = ast.dump(ast.Module(body=[n for n in function.body if not isinstance(n, ast.Try)], type_ignores=[]))
        self.assertNotIn("begin_rollout_request", outside)
        self.assertNotIn("function_response", outside)

    def test_a_preparation_error_still_releases_the_claimed_checkpoint(self):
        import asyncio

        released = []
        pending = {"id": "p1", "attempt_id": "a1", "conversation_id": "c1", "state": {"model": "m"}}
        with mock.patch.object(resume_response, "_schedule_checkpoint_release", lambda *a: released.append(a)), \
             mock.patch.object(resume_response, "_schedule_stream_idle"), \
             mock.patch.object(resume_response.goals, "turn_started", side_effect=RuntimeError("rusak")), \
             mock.patch.object(resume_response, "lease_heartbeat", lambda *a: asyncio.sleep(0)):
            async def run():
                items = []
                async for item in resume_response._stream_ask_user_response(pending, [], 2):
                    items.append(item)
                return items

            try:
                asyncio.run(run())
            except Exception:
                pass
        self.assertEqual(released, [("c1", "p1", "a1")])


class SideChatAnchorTests(unittest.TestCase):
    def test_a_missing_anchor_keeps_only_the_tail(self):  # AB-02-05
        rows = [{"id": str(n)} for n in range(1, 21)]
        self.assertEqual(len(side_chat.cut_at_anchor(rows, "hilang")), side_chat.MISSING_ANCHOR_ROWS)
        self.assertEqual(side_chat.cut_at_anchor(rows, "hilang")[-1], rows[-1])


class AttachmentTests(unittest.TestCase):
    def setUp(self):
        messages._local_files.clear()
        self.addCleanup(messages._local_files.clear)

    def file_message(self, uri, mime):
        return [messages.message("user", [messages.file_part(uri, mime), messages.text_part("apa isinya?")])]

    def test_small_files_are_remembered_and_large_ones_are_not(self):  # AB-04-01
        self.assertTrue(messages.remember_local_file("u1", "image/png", b"png"))
        self.assertFalse(messages.remember_local_file("u2", "image/png", b"x" * (messages.MAX_LOCAL_FILE_BYTES + 1)))
        self.assertFalse(messages.remember_local_file("", "image/png", b"png"))
        self.assertFalse(messages.remember_local_file("u3", "image/png", b""))

    def test_the_memory_is_bounded(self):
        for index in range(messages.MAX_LOCAL_FILES + 5):
            messages.remember_local_file(f"u{index}", "text/plain", b"x")
        self.assertEqual(len(messages._local_files), messages.MAX_LOCAL_FILES)
        self.assertNotIn("u0", messages._local_files)

    def test_openai_gets_images_and_text_inline_and_a_note_for_pdf(self):
        messages.remember_local_file("img", "image/png", b"png")
        messages.remember_local_file("txt", "text/plain; charset=utf-8", "halo dunia".encode())
        messages.remember_local_file("pdf", "application/pdf", b"%PDF")
        image = openai_compat.to_openai_messages(self.file_message("img", "image/png"), None)[-1]["content"]
        self.assertTrue(any(block.get("type") == "image_url" for block in image))
        text = openai_compat.to_openai_messages(self.file_message("txt", "text/plain"), None)[-1]["content"]
        self.assertIn("halo dunia", str(text))
        pdf = openai_compat.to_openai_messages(self.file_message("pdf", "application/pdf"), None)[-1]["content"]
        self.assertIn("not readable", str(pdf))

    def test_anthropic_gets_images_pdf_and_text_inline(self):
        messages.remember_local_file("img", "image/png", b"png")
        messages.remember_local_file("pdf", "application/pdf", b"%PDF")
        messages.remember_local_file("txt", "text/plain", b"halo dunia")
        image = anthropic.to_anthropic_messages(self.file_message("img", "image/png"))[0]["content"]
        self.assertTrue(any(block.get("type") == "image" for block in image))
        pdf = anthropic.to_anthropic_messages(self.file_message("pdf", "application/pdf"))[0]["content"]
        self.assertTrue(any(block.get("type") == "document" for block in pdf))
        text = anthropic.to_anthropic_messages(self.file_message("txt", "text/plain"))[0]["content"]
        self.assertIn("halo dunia", str(text))

    def test_unknown_files_still_get_the_unavailable_note(self):
        out = anthropic.to_anthropic_messages(self.file_message("tak-dikenal", "application/pdf"))[0]["content"]
        self.assertIn("not readable", str(out))

    def upload(self, content_type, data, fails):
        class Client:
            class files:
                @staticmethod
                def upload(file):
                    if fails:
                        raise RuntimeError("tanpa kunci Gemini")
                    return SimpleNamespace(uri="https://generativelanguage.googleapis.com/v1beta/files/abc", name="files/abc", mime_type=content_type, state=None)

        with tempfile.NamedTemporaryFile(delete=False, suffix=".bin") as handle:
            handle.write(data)
        upload = SimpleNamespace(filename="a.bin", content_type=content_type, file=io.BytesIO(data))
        with mock.patch.object(pipeline_files, "client", Client):
            return pipeline_files.prepare_file_contexts([upload])

    def test_an_upload_remembers_small_content_for_other_providers(self):
        refs, contexts, paths = self.upload("image/png", b"png-bytes", fails=False)
        self.assertEqual(len(refs), 1)
        self.assertIn(refs[0].uri, messages._local_files)

    def test_when_gemini_is_unavailable_an_inline_capable_file_gets_a_local_ref(self):
        refs, contexts, paths = self.upload("image/png", b"png-bytes", fails=True)
        self.assertTrue(refs[0].uri.startswith("local://"))
        self.assertIn(refs[0].uri, messages._local_files)

    def test_when_gemini_is_unavailable_other_types_still_fail_with_502(self):
        from fastapi import HTTPException

        with self.assertRaises(HTTPException) as caught:
            self.upload("application/zip", b"PK", fails=True)
        self.assertEqual(caught.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()
