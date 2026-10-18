"""Phase 278/281/282: fallback model gambar dan TTS yang dapat dikonfigurasi, pesan galat gambar yang ramah, dan sakelar dokumentasi API."""

import os
import unittest
from types import SimpleNamespace
from unittest import mock

_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=mock.Mock(name="supabase_offline")),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import auth
    import gemini_client
    import main
    from fastapi.testclient import TestClient

SECRET_PROMPT = "PROMPT-RAHASIA-PENGGUNA-XYZ"


class ApiError(Exception):
    def __init__(self, code: int, message: str = "detail yang tidak boleh dicatat") -> None:
        super().__init__(message)
        self.code = code


def image_response(data: bytes = b"\x89PNG-palsu"):
    part = SimpleNamespace(inline_data=SimpleNamespace(data=data))
    return SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=[part]))])


def audio_response(pcm: bytes = b"\x00\x00" * 100):
    part = SimpleNamespace(inline_data=SimpleNamespace(data=pcm))
    return SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=[part]))])


class FakeModels:
    """Palsukan client.models.generate_content: perilaku per nama model (exception atau respons)."""

    def __init__(self, behaviour: dict) -> None:
        self.behaviour, self.calls = behaviour, []

    def generate_content(self, model, **kwargs):
        self.calls.append(model)
        result = self.behaviour.get(model, ApiError(404))
        if isinstance(result, Exception):
            raise result
        return result


def fake_client(behaviour: dict):
    return SimpleNamespace(models=FakeModels(behaviour))


class ImageFallbackTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ)
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop(gemini_client.IMAGE_MODELS_ENV, None)

    def test_default_order_keeps_the_original_model_first(self) -> None:
        self.assertEqual(gemini_client.image_models()[0], "gemini-2.5-flash-image")
        self.assertGreater(len(gemini_client.image_models()), 1)

    def test_first_model_success_makes_a_single_call(self) -> None:
        fake = fake_client({"gemini-2.5-flash-image": image_response(b"A")})
        with mock.patch.object(gemini_client, "client", fake):
            self.assertEqual(gemini_client.generate_image("kucing"), b"A")
        self.assertEqual(fake.models.calls, ["gemini-2.5-flash-image"])

    def test_falls_back_to_the_next_model_and_logs_only_type_and_code(self) -> None:
        first, second = gemini_client.image_models()[:2]
        fake = fake_client({first: ApiError(429), second: image_response(b"B")})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING") as logs:
            self.assertEqual(gemini_client.generate_image(SECRET_PROMPT), b"B")
        self.assertEqual(fake.models.calls, [first, second])
        joined = "\n".join(logs.output)
        self.assertIn("ApiError:429", joined)
        self.assertNotIn(SECRET_PROMPT, joined)
        self.assertNotIn("detail yang tidak boleh dicatat", joined)

    def test_all_models_failing_raises_a_summary_without_prompt_content(self) -> None:
        fake = fake_client({})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING"):
            with self.assertRaises(gemini_client.ImageGenerationError) as caught:
                gemini_client.generate_image(SECRET_PROMPT)
        message = str(caught.exception)
        self.assertNotIn(SECRET_PROMPT, message)
        self.assertIn("ApiError:404", message)
        for model in gemini_client.image_models():
            self.assertIn(model, message)
        self.assertEqual(fake.models.calls, gemini_client.image_models())

    def test_empty_candidates_count_as_a_failure_and_trigger_fallback(self) -> None:
        first, second = gemini_client.image_models()[:2]
        empty = SimpleNamespace(candidates=[])
        fake = fake_client({first: empty, second: image_response(b"C")})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING"):
            self.assertEqual(gemini_client.generate_image("x"), b"C")

    def test_env_overrides_order_and_ignores_invalid_names(self) -> None:
        os.environ[gemini_client.IMAGE_MODELS_ENV] = " model-baru-1 , ../../etc/passwd, MODEL BESAR, x ,model-lama-2 "
        self.assertEqual(gemini_client.image_models(), ["model-baru-1", "model-lama-2"])
        os.environ[gemini_client.IMAGE_MODELS_ENV] = "!!!, ???"
        self.assertEqual(gemini_client.image_models(), list(gemini_client.DEFAULT_IMAGE_MODELS))
        os.environ[gemini_client.IMAGE_MODELS_ENV] = ""
        self.assertEqual(gemini_client.image_models(), list(gemini_client.DEFAULT_IMAGE_MODELS))

    def test_telemetry_marks_later_attempts_as_fallback(self) -> None:
        first, second = gemini_client.image_models()[:2]
        telemetry = mock.Mock()
        telemetry.start_generation_attempt.return_value = 1
        fake = fake_client({first: ApiError(500), second: image_response()})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING"):
            gemini_client.generate_image("x", telemetry=telemetry)
        flags = [call.kwargs["fallback"] for call in telemetry.start_generation_attempt.call_args_list]
        self.assertEqual(flags, [False, True])
        telemetry.fail_generation_attempt.assert_called_once()
        telemetry.finish_generation_attempt.assert_called_once()


class TtsFallbackTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ)
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop(gemini_client.TTS_MODELS_ENV, None)

    def test_old_model_first_then_replacement(self) -> None:
        self.assertEqual(gemini_client.tts_models(), ["gemini-2.5-flash-preview-tts", "gemini-3.8-flash-tts"])

    def test_falls_back_when_the_first_model_is_gone(self) -> None:
        first, second = gemini_client.tts_models()
        fake = fake_client({first: ApiError(404), second: audio_response()})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING"):
            wav = gemini_client.generate_speech("halo")
        self.assertTrue(wav.startswith(b"RIFF"))
        self.assertEqual(fake.models.calls, [first, second])

    def test_all_failing_reraises_the_last_error(self) -> None:
        fake = fake_client({})
        with mock.patch.object(gemini_client, "client", fake), self.assertLogs("gemini_client", "WARNING"):
            with self.assertRaises(ApiError):
                gemini_client.generate_speech("halo")

    def test_env_override(self) -> None:
        os.environ[gemini_client.TTS_MODELS_ENV] = "tts-baru"
        self.assertEqual(gemini_client.tts_models(), ["tts-baru"])


class ApiDocsSwitchTests(unittest.TestCase):
    def check(self, env: dict, expected: bool) -> None:
        with mock.patch.dict(os.environ, env, clear=False):
            for name in ("ENABLE_API_DOCS", "RENDER", "APP_ENV"):
                if name not in env:
                    os.environ.pop(name, None)
            self.assertEqual(main.api_docs_enabled(), expected, env)

    def test_defaults_open_locally_and_closed_in_production(self) -> None:
        self.check({}, True)
        self.check({"RENDER": "true"}, False)
        self.check({"APP_ENV": "production"}, False)
        self.check({"APP_ENV": "development"}, True)

    def test_explicit_switch_wins_in_both_directions(self) -> None:
        self.check({"ENABLE_API_DOCS": "true", "RENDER": "true"}, True)
        self.check({"ENABLE_API_DOCS": "1"}, True)
        self.check({"ENABLE_API_DOCS": "false"}, False)
        self.check({"ENABLE_API_DOCS": "off", "APP_ENV": "development"}, False)
        self.check({"ENABLE_API_DOCS": "bukan-boolean", "RENDER": "true"}, False)

    def test_app_uses_the_switch_and_openapi_method_still_works(self) -> None:
        with open(os.path.join(os.path.dirname(__file__), "main.py"), encoding="utf-8") as handle:
            source = handle.read()
        for url in ("docs_url", "redoc_url", "openapi_url"):
            self.assertIn(f'{url}="/', source)
        self.assertIn("api_docs_enabled()", source)
        # Inventaris rute memakai app.openapi(); metode ini tetap tersedia walau rute /openapi.json dimatikan.
        self.assertIn("/api/chat/stream", main.app.openapi()["paths"])


class CorsExposeHeaderTests(unittest.TestCase):
    def test_request_id_header_is_exposed_to_the_browser(self) -> None:
        with mock.patch.object(main, "sweep_enabled", return_value=False), mock.patch.object(main, "ai_status_sweep_enabled", return_value=False):
            with TestClient(main.app) as client:
                response = client.get("/health", headers={"Origin": "http://localhost:5173"})
        exposed = response.headers.get("access-control-expose-headers", "")
        origin_allowed = response.headers.get("access-control-allow-origin")
        if origin_allowed:  # origin uji hanya diizinkan bila ada di CORS_ALLOWED_ORIGINS
            self.assertIn("X-Request-ID", exposed)
        with open(os.path.join(os.path.dirname(__file__), "main.py"), encoding="utf-8") as handle:
            self.assertIn('expose_headers=["X-Request-ID"]', handle.read())


class ImageErrorMessageTests(unittest.TestCase):
    def test_stream_turns_image_failure_into_a_friendly_error_frame(self) -> None:
        import json

        import test_stream_offload as offload

        failing = mock.Mock(side_effect=gemini_client.ImageGenerationError("Semua model gambar gagal: m=ApiError:429"))
        route = offload.RouteResult("GENERAL_CHAT", "LOW", False, "gemini-3.1-flash-lite", task_kind="IMAGE_GEN")
        overrides = {"generate_image": failing, "classify_message": mock.Mock(return_value=route)}
        with offload._stream_patches(overrides), mock.patch.object(main, "sweep_enabled", return_value=False), \
                mock.patch.object(main, "ai_status_sweep_enabled", return_value=False):
            with TestClient(main.app) as client:
                response = client.post("/api/chat/stream", data={"message": "gambar kucing", "incognito": "true"})
        frames = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
        errors = [frame for frame in frames if frame["type"] == "error"]
        self.assertEqual(len(errors), 1)
        self.assertIn("gambar", errors[0]["message"].lower())
        self.assertNotIn("ApiError", errors[0]["message"])
        self.assertNotIn("Maaf, terjadi kendala saat memproses pesan kamu.", errors[0]["message"])


if __name__ == "__main__":
    unittest.main()
