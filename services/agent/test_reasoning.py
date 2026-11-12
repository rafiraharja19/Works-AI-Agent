"""14b.B4c: ringkasan pikiran model (thought) tampil sebagai frame reasoning, tidak bocor ke jawaban/riwayat, dan disimpan bersama pesan."""

import os
import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import conversations
import gemini_client
from chat_pipeline.finalize import ResponseFinalizer
from providers.base import Delta, TurnRequest
from providers.gemini import GeminiAdapter, supports_thoughts
from providers.messages import message, text_part
from response_telemetry import ResponseTelemetry
from store import chat_data, db


def chunk(*parts, text=None):
    return SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=list(parts)))], text=text)


class FakeClient:
    def __init__(self, chunks):
        self.chunks, self.config = chunks, None
        self.models = SimpleNamespace(generate_content_stream=self.generate_content_stream)

    def generate_content_stream(self, model, contents, config):
        self.config = config
        return iter(self.chunks)


class GeminiThoughtTests(unittest.TestCase):
    def test_thought_parts_are_reported_separately(self):
        client = FakeClient([chunk(types.Part(text="Mikir dulu", thought=True)), chunk(types.Part(text="Jawab"), text="Jawab")])
        deltas = list(GeminiAdapter(lambda: client).stream(TurnRequest(model="gemini-3.5-flash-lite", messages=[message("user", [text_part("hai")])], include_thoughts=True)))
        self.assertEqual([d.thought for d in deltas], ["Mikir dulu", None])
        self.assertEqual(deltas[0].parts, [])  # tidak masuk riwayat
        self.assertEqual([p.get("text") for p in deltas[1].parts], ["Jawab"])
        self.assertTrue(client.config.thinking_config.include_thoughts)

    def test_unsupported_models_and_default_requests_get_no_thinking_config(self):
        self.assertTrue(supports_thoughts("gemini-3.1-flash-lite") and supports_thoughts("gemini-2.5-pro"))
        self.assertFalse(supports_thoughts("gemini-2.0-flash") or supports_thoughts("llama-3"))
        for request in (TurnRequest(model="gemini-2.0-flash", messages=[], include_thoughts=True), TurnRequest(model="gemini-3.5-flash-lite", messages=[])):
            client = FakeClient([])
            list(GeminiAdapter(lambda: client).stream(request))
            self.assertIsNone(client.config.thinking_config)

    def test_switch_off_by_environment(self):
        with mock.patch.dict(os.environ, {"WORKS_REASONING": "0"}):
            self.assertFalse(gemini_client.reasoning_enabled())
        with mock.patch.dict(os.environ, {"WORKS_REASONING": "1"}):
            self.assertTrue(gemini_client.reasoning_enabled())


class FinalizerReasoningTests(unittest.TestCase):
    def test_frames_accumulate_and_cap(self):
        fin = ResponseFinalizer(protocol_version=1, telemetry=ResponseTelemetry())
        frame = fin.accept_item(("__reasoning__", "Satu. "))[0]
        self.assertEqual((frame["type"], frame["text"]), ("reasoning", "Satu. "))  # R4a menambah duration_ms dan text_offset (lihat test_r4a_urutan_durasi)
        fin.accept_item(("__reasoning__", "Dua."))
        self.assertEqual(fin.reasoning, "Satu. Dua.")
        self.assertEqual(fin.accumulated, "")  # bukan bagian jawaban
        fin.accept_item(("__reasoning__", "x" * 30000))
        self.assertLessEqual(len(fin.reasoning), 20000)
        self.assertEqual(fin.accept_item(("__reasoning__", "lagi")), [])


class PersistReasoningTests(unittest.TestCase):
    def test_saved_with_the_message(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        cid = db.insert("conversations", {})["id"]
        saved = conversations.insert_message(cid, "assistant", "jawab", reasoning="Aku menimbang dua opsi.")
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (saved["id"], cid))
        self.assertEqual(chat_data.active_path(cid)[0]["reasoning"], "Aku menimbang dua opsi.")


if __name__ == "__main__":
    unittest.main()
