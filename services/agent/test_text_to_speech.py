"""Tool text_to_speech (15.2-e): teks -> berkas WAV di ai-generated/ + artifact `audio` untuk pemutar di chat."""

import io
import os
import sys
import tempfile
import types as module_types
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

with mock.patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

sys.modules["gemini_client"] = gemini_client  # patch.dict membuang modul baru saat keluar; tool memuatnya lewat sys.modules

import run_context  # noqa: E402
import tools_local as tl  # noqa: E402
from pydantic import ValidationError  # noqa: E402
from response_segments import SegmentStreamer, validate_persistable  # noqa: E402
from schemas import AudioArtifact  # noqa: E402
from store import audit, db  # noqa: E402


def make_wav(seconds: float = 1.0, rate: int = 24000) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(b"\x00\x01" * int(rate * seconds))
    return buffer.getvalue()


class SpeechCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(Path(self.tmp.name) / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.calls: list[tuple] = []
        tl._tts_calls.clear()
        self.wav = make_wav(1.5)

        def fake_speech(text, voice_name="Kore"):
            self.calls.append((text, voice_name))
            return self.wav

        speech = mock.patch.object(gemini_client, "generate_speech", side_effect=fake_speech)
        self.speech = speech.start()
        self.addCleanup(speech.stop)
        self.enter("c1")

    def enter(self, conversation_id):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def enter_task(self, task_id):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id=task_id, conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def say(self, **args) -> dict:
        return tl.dispatch_local_tool_call("text_to_speech", args)[0]


class ToolTests(SpeechCase):
    def test_speech_is_saved_and_returned_as_an_audio_artifact(self):  # C12-17
        result = self.say(text="Halo dunia, ini uji suara.", voice="Puck")
        self.assertEqual(self.calls, [("Halo dunia, ini uji suara.", "Puck")])
        artifact = result.pop("__artifact__")
        self.assertEqual(artifact["type"], "audio")
        self.assertRegex(artifact["storage_path"], r"^ai-generated/c1/[0-9a-f-]{36}\.wav$")
        saved = Path(self.tmp.name) / "files" / artifact["storage_path"]
        self.assertEqual(saved.read_bytes(), self.wav)
        self.assertAlmostEqual(artifact["duration_seconds"], 1.5, places=2)
        self.assertEqual((artifact["text"], artifact["voice"], artifact["mime_type"]), ("Halo dunia, ini uji suara.", "Puck", "audio/wav"))
        AudioArtifact.model_validate(artifact)
        self.assertTrue(result["ok"])
        self.assertNotIn("Halo dunia", str(result))  # model tidak perlu mengulang teks; hasil tool ringkas

    def test_default_voice_and_incognito_folder(self):  # C12-17
        self.say(text="Satu")
        self.assertEqual(self.calls[-1][1], "Kore")
        self.enter(None)
        artifact = self.say(text="Dua")["__artifact__"]
        self.assertTrue(artifact["storage_path"].startswith("ai-generated/incognito/"))

    def test_audit_records_size_not_text(self):  # C12-17
        self.say(text="Rahasia kecil di sini")
        newest = audit.recent(1, "text_to_speech")[0]
        self.assertEqual(newest["decision"], "allowed")
        self.assertNotIn("Rahasia kecil", str(newest))
        self.assertIn("21", str(newest["detail"]))  # jumlah karakter

    def test_arguments_are_validated_and_no_model_call_is_made(self):  # C12-17
        for args in ({}, {"text": ""}, {"text": "   "}, {"text": 5}, {"text": "x" * (tl.TTS_MAX_CHARS + 1)}, {"text": "ok", "voice": "../x"}, {"text": "ok", "voice": 3}):
            self.assertEqual(self.say(**args)["error"], "invalid_arguments", args)
        self.assertEqual(self.calls, [])

    def test_text_at_the_limit_is_accepted(self):  # C12-17
        self.assertNotIn("error", self.say(text="x" * tl.TTS_MAX_CHARS))

    def test_at_most_five_clips_per_task(self):  # C12-17
        tl._tts_calls.clear()
        for _ in range(tl.TTS_MAX_PER_TASK):
            self.assertNotIn("error", self.say(text="Halo"))
        self.assertEqual(self.say(text="Halo lagi")["error"], "tts_limit")
        self.assertEqual(len(self.calls), tl.TTS_MAX_PER_TASK)
        self.assertEqual(audit.recent(1, "text_to_speech")[0]["decision"], "blocked")
        self.enter_task("t-lain")
        self.assertNotIn("error", self.say(text="Halo"))

    def test_service_failure_is_a_clean_error_without_artifact(self):  # C12-17
        self.speech.side_effect = RuntimeError("boom 429")
        result = self.say(text="Halo")
        self.assertEqual(result["error"], "tts_unavailable")
        self.assertNotIn("__artifact__", result)
        self.assertNotIn("boom", str(result))
        self.assertEqual(audit.recent(1, "text_to_speech")[0]["decision"], "failed")
        self.assertEqual(list((Path(self.tmp.name) / "files").rglob("*.wav")), [])


class SchemaTests(unittest.TestCase):
    def test_storage_path_must_be_a_wav_inside_ai_generated(self):  # C12-17
        good = {"type": "audio", "storage_path": "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.wav"}
        AudioArtifact.model_validate(good)
        for bad in ("../x.wav", "ai-generated/../x.wav", "ai-generated/c1/x.mp3", "chat-uploads/c1/x.wav", "http://evil.test/x.wav", "/etc/passwd", "ai-generated/c1/x.wav?x=1", "ai-generated\\c1\\x.wav"):
            with self.assertRaises(ValidationError, msg=bad):
                AudioArtifact.model_validate({**good, "storage_path": bad})

    def test_audio_becomes_an_artifact_ref_segment_that_survives_persistence(self):  # C12-17
        artifact = AudioArtifact.model_validate({"type": "audio", "title": "Rekaman", "storage_path": "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.wav", "text": "Halo"})
        streamer = SegmentStreamer()
        streamer.append_artifact(artifact)
        result = streamer.result()
        self.assertEqual([(s["type"], s.get("artifact_type")) for s in result.segments], [("artifact_ref", "audio")])
        self.assertEqual(len(validate_persistable(result.segments)), 1)
        self.assertEqual(result.artifacts[0].type, "audio")


def call_chunk():
    part = types.Part.from_function_call(name="text_to_speech", args={"text": "Halo"})
    return SimpleNamespace(text=None, candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part]), finish_reason=None)], usage_metadata=None, model_version="m")


def text_chunk(text):
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=None, finish_reason="STOP")], usage_metadata=None, model_version="m")


class FakeModels:
    def __init__(self):
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        self.calls.append(list(contents))
        return iter([call_chunk()] if len(self.calls) == 1 else [text_chunk("Sudah kuputar.")])


class LoopTests(SpeechCase):
    def test_loop_emits_the_artifact_event_and_hides_the_internal_key(self):  # C12-17
        original = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", original)
        models = FakeModels()
        gemini_client.client = SimpleNamespace(models=models)
        tool = types.Tool(function_declarations=[types.FunctionDeclaration(name="text_to_speech", description="t", parameters={"type": "OBJECT", "properties": {}})])
        items = list(
            gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "bacakan Halo"}],
                model="m",
                tool_dispatcher=tl.dispatch_local_tool_call,
                system_instruction="sys",
                tools=[tool],
            )
        )
        artifacts = [item[1] for item in items if isinstance(item, tuple) and item[0] == "__artifact__"]
        self.assertEqual([a.type for a in artifacts], ["audio"])
        results = [item[2] for item in items if isinstance(item, tuple) and item[0] == "__tool_result__"]
        self.assertNotIn("__artifact__", str(results))
        self.assertNotIn("__artifact__", str(models.calls[1][-1].parts[0].function_response))
        self.assertIn("Sudah kuputar.", "".join(i for i in items if isinstance(i, str)))


if __name__ == "__main__":
    unittest.main()
