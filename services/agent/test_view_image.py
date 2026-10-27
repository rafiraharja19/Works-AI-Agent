"""view_image dan role `vision` (15.2-b)."""

import asyncio
import base64
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import chat_files
from store import chat_data, app_settings
import provider_router
import run_context
import tools_local as tl
from schemas import RouteResult
from store import audit, db

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + b"x" * 40
JPEG = b"\xff\xd8\xff\xe0" + b"j" * 40
GIF = b"GIF89a" + b"g" * 40
WEBP = b"RIFF" + b"\x10\x00\x00\x00" + b"WEBP" + b"w" * 40


class ImageCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        app_settings.set_outside_access(False)  # kasus lama menguji mode tertutup (Fase 16b menambah akses luar folder lewat kartu)
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.work = root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "read")
        self.c1 = chat_data.create_conversation()["id"]
        self.c2 = chat_data.create_conversation()["id"]
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id=self.c1))
        self.addCleanup(run_context._current.reset, token)

    def view(self, **args) -> dict:
        return tl.dispatch_local_tool_call("view_image", args)[0]

    def write(self, name: str, data: bytes) -> Path:
        path = self.work / name
        path.write_bytes(data)
        return path


class ViewFileTests(ImageCase):
    def test_each_raster_format_is_returned_as_an_inline_part_by_content_not_extension(self):  # C12-13
        for name, data, mime in (("a.png", PNG, "image/png"), ("b.dat", JPEG, "image/jpeg"), ("c.txt", GIF, "image/gif"), ("d.webp", WEBP, "image/webp")):
            result = self.view(path=str(self.write(name, data)))
            self.assertEqual(result["__images__"], [{"type": "inline", "mime_type": mime, "data": base64.b64encode(data).decode("ascii")}], name)
            self.assertEqual((result["mime_type"], result["size"]), (mime, len(data)))
        self.assertEqual(audit.recent(1, "view_image")[0]["decision"], "allowed")

    def test_outside_allowed_folders_is_refused_and_audited(self):  # C12-13
        outside = Path(self.tmp.name) / "luar.png"
        outside.write_bytes(PNG)
        result = self.view(path=str(outside))
        self.assertEqual(result["error"], "permission_denied")
        self.assertNotIn("__images__", result)
        self.assertEqual(audit.recent(1, "view_image")[0]["decision"], "blocked")

    def test_non_images_svg_and_oversize_are_refused(self):  # C12-13
        self.assertEqual(self.view(path=str(self.write("note.png", b"hello world")))["error"], "not_an_image")
        self.assertEqual(self.view(path=str(self.write("v.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>")))["error"], "not_an_image")
        self.assertEqual(self.view(path=str(self.write("big.png", PNG + b"z" * tl.IMAGE_MAX_BYTES)))["error"], "too_large")
        self.assertEqual(self.view(path=str(self.work))["error"], "not_a_file")
        self.assertEqual(self.view(path=str(self.work / "nope.png"))["error"], "not_a_file")

    def test_arguments_are_validated(self):  # C12-13
        self.assertEqual(self.view()["error"], "invalid_arguments")
        both = self.view(path=str(self.write("a.png", PNG)), attachment="x")
        self.assertEqual(both["error"], "invalid_arguments")
        self.assertEqual(self.view(attachment=5)["error"], "invalid_arguments")

    def test_result_is_marked_untrusted(self):
        self.assertIn("untrusted_notice", self.view(path=str(self.write("a.png", PNG))))


class ViewAttachmentTests(ImageCase):
    def store(self, conversation: str, name: str, data: bytes) -> str:
        source = self.write("upload-" + name, data)
        chat_files.store_chat_files(conversation, [{"name": name, "mime_type": "image/png", "path": str(source)}])
        return db.rows("SELECT id FROM chat_files WHERE conversation_id = ? AND name = ?", (conversation, name))[0]["id"]

    def test_attachment_of_this_conversation_is_viewable(self):  # C12-13
        file_id = self.store(self.c1, "foto.png", PNG)
        result = self.view(attachment=file_id)
        self.assertEqual(result["__images__"][0]["data"], base64.b64encode(PNG).decode("ascii"))
        self.assertEqual(result["name"], "foto.png")

    def test_attachment_of_another_conversation_or_unknown_is_not_found(self):  # C12-13
        other = self.store(self.c2, "rahasia.png", PNG)
        self.assertEqual(self.view(attachment=other)["error"], "attachment_not_found")
        self.assertEqual(self.view(attachment="no-such-id")["error"], "attachment_not_found")

    def test_expired_attachment_is_not_found(self):  # C12-13
        file_id = self.store(self.c1, "lama.png", PNG)
        db.execute("UPDATE chat_files SET expires_at = ? WHERE id = ?", ("2000-01-01T00:00:00.000000+00:00", file_id))
        self.assertEqual(self.view(attachment=file_id)["error"], "attachment_not_found")

    def test_non_image_attachment_is_refused(self):  # C12-13
        file_id = self.store(self.c1, "catatan.png", b"just text")
        self.assertEqual(self.view(attachment=file_id)["error"], "not_an_image")


class VisionRoleTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        app_settings.set_outside_access(False)  # kasus lama menguji mode tertutup (Fase 16b menambah akses luar folder lewat kartu)
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.addCleanup(provider_router.invalidate_role_cache)
        provider_router.upsert_provider("p", "openai_compat", "P", base_url="https://p")
        for model in ("step-m", "vision-m"):
            provider_router.upsert_model(model, "p")

    def route(self):
        return RouteResult("GENERAL_CHAT", "LOW", "gemini-3.1-flash-lite", max_output_tokens=4000, fallback_model="gemini-3.5-flash-lite", fallback_verified=True)

    def pick(self, has_image):
        return asyncio.run(provider_router.apply_turn_role_async(self.route(), has_image))

    def test_image_turn_uses_the_vision_role_when_configured(self):  # C12-14
        provider_router.set_role_route("agent_step", ["step-m"])
        provider_router.set_role_route("vision", ["vision-m"])
        routed = self.pick(True)
        self.assertEqual(routed.model, "vision-m")
        self.assertIn("[role:vision]", routed.route_reason)

    def test_text_turn_ignores_the_vision_role(self):  # C12-14
        provider_router.set_role_route("agent_step", ["step-m"])
        provider_router.set_role_route("vision", ["vision-m"])
        self.assertEqual(self.pick(False).model, "step-m")

    def test_image_turn_without_a_vision_role_falls_back_to_agent_step_or_the_registry_route(self):  # C12-14
        provider_router.set_role_route("agent_step", ["step-m"])
        self.assertEqual(self.pick(True).model, "step-m")
        provider_router.set_role_route("agent_step", [])
        route = self.route()
        self.assertEqual(asyncio.run(provider_router.apply_turn_role_async(route, True)).model, route.model)

    def test_which_attachments_count_as_images(self):  # C12-14
        ref = lambda mime: mock.Mock(mime_type=mime)  # noqa: E731
        self.assertTrue(provider_router.turn_has_image([ref("application/pdf"), ref("image/png")]))
        self.assertFalse(provider_router.turn_has_image([ref("application/pdf"), ref(None), object()]))
        self.assertFalse(provider_router.turn_has_image([]))


if __name__ == "__main__":
    unittest.main()
