"""Blok gambar hasil tool MCP diteruskan ke model sebagai part multimodal (15.2-a); sebelumnya hanya dihitung sebagai non_text_blocks."""

import base64
import sys
import types as module_types
import unittest
from types import SimpleNamespace
from unittest.mock import patch

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

with patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

import mcp_manager  # noqa: E402

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"x" * 40).decode("ascii")
TOOL = types.Tool(function_declarations=[types.FunctionDeclaration(name="shot", description="screenshot", parameters={"type": "OBJECT", "properties": {}})])


def block(kind, **fields):
    return SimpleNamespace(type=kind, **fields)


def result(*blocks, is_error=False):
    return SimpleNamespace(content=list(blocks), is_error=is_error, structured_content=None)


class ResultConversionTests(unittest.TestCase):
    def test_image_blocks_become_inline_parts_and_text_is_kept(self):  # C8-04
        out = mcp_manager._result_to_dict(result(block("text", text="Took screenshot"), block("image", data=PNG, mimeType="image/png")))
        self.assertEqual(out["content"], "Took screenshot")
        self.assertEqual(out["__images__"], [{"type": "inline", "mime_type": "image/png", "data": PNG}])
        self.assertEqual(out["images_attached"], 1)
        self.assertNotIn("non_text_blocks", out)

    def test_other_non_text_blocks_are_still_counted(self):
        out = mcp_manager._result_to_dict(result(block("text", text="x"), block("audio", data="AAAA", mimeType="audio/wav"), block("image", data=PNG, mimeType="image/png")))
        self.assertEqual(out["non_text_blocks"], 1)
        self.assertEqual(out["images_attached"], 1)

    def test_unsafe_images_are_omitted_and_counted(self):  # C8-04
        huge = base64.b64encode(b"y" * (mcp_manager.MAX_IMAGE_BYTES + 10)).decode("ascii")
        blocks = [
            block("image", data=PNG, mimeType="image/svg+xml"),  # bukan format raster yang dikenal
            block("image", data="not base64 !!", mimeType="image/png"),
            block("image", data=huge, mimeType="image/png"),
            block("image", data=None, mimeType="image/png"),
            block("image", data=PNG, mimeType="text/html"),
        ]
        out = mcp_manager._result_to_dict(result(*blocks))
        self.assertNotIn("__images__", out)
        self.assertEqual(out["images_omitted"], 5)
        self.assertNotIn("images_attached", out)

    def test_at_most_four_images_per_result(self):  # C8-04
        out = mcp_manager._result_to_dict(result(*[block("image", data=PNG, mimeType="image/jpeg") for _ in range(6)]))
        self.assertEqual((out["images_attached"], out["images_omitted"]), (mcp_manager.MAX_IMAGES, 2))
        self.assertEqual(len(out["__images__"]), mcp_manager.MAX_IMAGES)


def call_chunk():
    part = types.Part.from_function_call(name="shot", args={})
    return SimpleNamespace(text=None, candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part]), finish_reason=None)], usage_metadata=None, model_version="m")


def text_chunk(text):
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=None, finish_reason="STOP")], usage_metadata=None, model_version="m")


class FakeModels:
    def __init__(self):
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        self.calls.append(list(contents))
        return iter([call_chunk()] if len(self.calls) == 1 else [text_chunk("Terlihat halaman login.")])


class LoopTests(unittest.TestCase):
    def setUp(self):
        self.original = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", self.original)

    def run_loop(self, response):
        models = FakeModels()
        gemini_client.client = SimpleNamespace(models=models)
        seen = []
        items = list(
            gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "ambil screenshot"}],
                model="m",
                tool_dispatcher=lambda name, args: (dict(response), None),
                system_instruction="sys",
                tools=[TOOL],
            )
        )
        seen.extend(item for item in items if isinstance(item, tuple) and item[0] == "__tool_result__")
        return models, seen, items

    def test_model_receives_the_image_after_the_tool_result_in_the_same_user_turn(self):  # C8-04
        models, events, items = self.run_loop({"content": "ok", "images_attached": 1, "__images__": [{"type": "inline", "mime_type": "image/png", "data": PNG}]})
        last = models.calls[1][-1]
        self.assertEqual(last.role, "user")
        self.assertIsNotNone(last.parts[0].function_response)
        self.assertEqual(last.parts[1].inline_data.mime_type, "image/png")
        self.assertEqual(last.parts[1].inline_data.data, base64.b64decode(PNG))
        self.assertIn("Terlihat halaman login.", "".join(item for item in items if isinstance(item, str)))

    def test_image_bytes_never_reach_the_tool_result_event_or_function_response(self):  # C8-04
        models, events, _ = self.run_loop({"content": "ok", "__images__": [{"type": "inline", "mime_type": "image/png", "data": PNG}]})
        self.assertNotIn(PNG, str(events))
        self.assertNotIn("__images__", str(events))
        self.assertNotIn("__images__", str(models.calls[1][-1].parts[0].function_response))

    def test_a_result_without_images_is_unchanged(self):
        models, _, _ = self.run_loop({"content": "ok"})
        self.assertEqual(len(models.calls[1][-1].parts), 1)


if __name__ == "__main__":
    unittest.main()
