"""Tes Phase 224: fallback legacy 3.1 ⇄ 3.5 sebelum keluaran, tanpa jaringan.

Jalankan dari Backend/ai dengan GEMINI_API_KEY=x:
    .venv/Scripts/python.exe -m unittest test_legacy_fallback -v
"""

from __future__ import annotations

import contextvars
import dataclasses
import json
import os
import socket
import unittest
from test_support_patching import patch_main
from collections.abc import Callable, Iterator
from contextlib import ExitStack
from types import SimpleNamespace
from typing import Any, Optional, TypeVar
from unittest import mock

from google.genai.errors import ClientError, ServerError

import gemini_client
import model_registry as reg
import rollout
from router import classify_message
from schemas import RouteResult

T = TypeVar("T")
LONG_MESSAGE = " ".join(["kata"] * 40)
StreamBehavior = BaseException | list[SimpleNamespace] | Iterator[SimpleNamespace]
StreamScript = dict[str, list[StreamBehavior]]


def in_context(fn: Callable[[], T]) -> T:
    """Salin konteks agar ContextVar kohort tidak bocor ke tes berikutnya."""

    return contextvars.copy_context().run(fn)


def legacy_route(message: str = "Halo", *, explicit_mode: bool = False) -> RouteResult:
    def build() -> RouteResult:
        env = {"AI_CANARY_MODE": "all" if explicit_mode else "off"}
        with mock.patch.dict(os.environ, env):
            if explicit_mode:
                os.environ["AI_ROUTING_MODE"] = "legacy"
            else:
                os.environ.pop("AI_ROUTING_MODE", None)
                rollout.begin_request("u1")
            return classify_message(message)

    return in_context(build)


def quota_error() -> ClientError:
    return ClientError(
        429,
        {"error": {
            "code": 429,
            "message": "Resource has been exhausted (e.g. check quota).",
            "status": "RESOURCE_EXHAUSTED",
        }},
    )


def permanent_error() -> ClientError:
    return ClientError(
        400,
        {"error": {
            "code": 400,
            "message": "Request contains an invalid argument.",
            "status": "INVALID_ARGUMENT",
        }},
    )


def transient_error() -> ServerError:
    return ServerError(
        503,
        {"error": {
            "code": 503,
            "message": "The service is currently unavailable.",
            "status": "UNAVAILABLE",
        }},
    )


def text_chunk(text: str) -> SimpleNamespace:
    return SimpleNamespace(
        text=text,
        candidates=[SimpleNamespace(content=None, finish_reason="STOP")],
        usage_metadata=None,
        model_version="model-palsu",
    )


def broken_after(chunks: list[SimpleNamespace], exc: Exception) -> Iterator[SimpleNamespace]:
    yield from chunks
    raise exc


def unexpected_tool(_user_id: str, name: str, _args: dict[str, Any]) -> Any:
    raise AssertionError(f"Pemanggilan tool tidak diharapkan: {name}")


class FakeModels:
    """Perilaku tiap panggilan: exception, daftar chunk, atau generator parsial."""

    def __init__(self, script: StreamScript) -> None:
        self.script: StreamScript = {model: list(behaviors) for model, behaviors in script.items()}
        self.calls: list[str] = []

    def generate_content_stream(self, *, model: str, contents: list, config: Any) -> Iterator[SimpleNamespace]:
        self.calls.append(model)
        if model not in self.script or not self.script[model]:
            raise AssertionError(f"Model atau attempt tidak diharapkan: {model}")
        behavior = self.script[model].pop(0)
        if isinstance(behavior, BaseException):
            raise behavior
        return iter(behavior)

    def generate_content(self, *args: Any, **kwargs: Any) -> Any:
        raise AssertionError("Pemanggilan generate_content non-stream tidak diharapkan")


class LegacyRouteFallbackTests(unittest.TestCase):
    def test_default_legacy_cohort_has_31_to_35_fallback(self) -> None:
        route = legacy_route()
        self.assertEqual(route.model, reg.MODEL_31)
        self.assertEqual(route.fallback_model, reg.MODEL_35)
        self.assertFalse(route.fallback_verified)
        self.assertEqual(route.routing_mode, "legacy")
        self.assertTrue(route.route_reason.startswith("legacy: complexity="))

    def test_explicit_legacy_mode_has_35_to_31_fallback(self) -> None:
        route = legacy_route(LONG_MESSAGE, explicit_mode=True)
        self.assertEqual(route.model, reg.MODEL_35)
        self.assertEqual(route.fallback_model, reg.MODEL_31)
        self.assertFalse(route.fallback_verified)
        self.assertEqual(route.routing_mode, "legacy")

    def test_unknown_model_has_no_fallback_and_mapping_never_repeats_primary(self) -> None:
        self.assertIsNone(reg.legacy_fallback("model-lain"))
        for primary, fallback in reg.LEGACY_FALLBACK.items():
            with self.subTest(model=primary):
                self.assertNotEqual(primary, fallback)

    def test_registry_fallback_and_verification_still_follow_decision(self) -> None:
        def check() -> None:
            with mock.patch.dict(os.environ, {}):
                os.environ.pop("AI_ROUTING_MODE", None)
                self.assertFalse(rollout.is_legacy_request())
                messages = (
                    "Bandingkan TCP dan UDP",
                    "Berapa dosis paracetamol untuk anak 5 tahun?",
                    "Hitung 15% dari 240 ribu ditambah 12 ribu",
                    "Siapa CEO OpenAI sekarang?",
                )
                for message in messages:
                    with self.subTest(message=message):
                        route = classify_message(message)
                        decision = reg.decide(route.task_class)
                        self.assertEqual(route.routing_mode, "registry")
                        self.assertEqual(route.fallback_model, decision.fallback)
                        self.assertEqual(route.fallback_verified, decision.fallback_verified)

        in_context(check)


class LegacyStreamRecoveryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.original_client: Any = gemini_client.client

    def tearDown(self) -> None:
        gemini_client.client = self.original_client

    def run_stream(self, route: RouteResult, script: StreamScript) -> tuple[FakeModels, str, Optional[Exception]]:
        fake = FakeModels(script)
        gemini_client.client = SimpleNamespace(models=fake)
        items: list[Any] = []
        error: Optional[Exception] = None
        try:
            for item in gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "Halo"}],
                model=route.model,
                fallback_model=route.fallback_model,
                transient_retries=0,
                patient_window_seconds=gemini_client.PATIENT_RETRY_WINDOW_SECONDS,
                tool_dispatcher=unexpected_tool,
                user_id="u1",
            ):
                items.append(item)
        except Exception as exc:
            error = exc
        return fake, "".join(item for item in items if isinstance(item, str)), error

    def test_429_before_output_switches_31_to_35(self) -> None:
        expected = "Jawaban dari 3.5."
        fake, text, error = self.run_stream(legacy_route(), {
            reg.MODEL_31: [quota_error()],
            reg.MODEL_35: [[text_chunk(expected)]],
        })
        self.assertIsNone(error)
        self.assertEqual(text, expected)
        self.assertEqual(fake.calls, [reg.MODEL_31, reg.MODEL_35])

    def test_429_before_output_switches_35_to_31(self) -> None:
        expected = "Jawaban dari 3.1."
        fake, text, error = self.run_stream(legacy_route(LONG_MESSAGE, explicit_mode=True), {
            reg.MODEL_35: [quota_error()],
            reg.MODEL_31: [[text_chunk(expected)]],
        })
        self.assertIsNone(error)
        self.assertEqual(text, expected)
        self.assertEqual(fake.calls, [reg.MODEL_35, reg.MODEL_31])

    def test_two_503_errors_switch_to_35_in_patient_recovery(self) -> None:
        expected = "Pulih lewat 3.5."
        with mock.patch.object(gemini_client, "PATIENT_RETRY_INTERVAL_SECONDS", 0):
            fake, text, error = self.run_stream(legacy_route(), {
                reg.MODEL_31: [transient_error(), transient_error()],
                reg.MODEL_35: [[text_chunk(expected)]],
            })
        self.assertIsNone(error)
        self.assertEqual(text, expected)
        self.assertEqual(fake.calls, [reg.MODEL_31, reg.MODEL_31, reg.MODEL_35])

    def test_explicit_none_preserves_error_without_fallback(self) -> None:
        failure = quota_error()
        route = dataclasses.replace(legacy_route(), fallback_model=None)
        fake, text, error = self.run_stream(route, {reg.MODEL_31: [failure]})
        self.assertIsInstance(error, ClientError)
        self.assertIs(error, failure)
        self.assertEqual(text, "")
        self.assertEqual(fake.calls, [reg.MODEL_31])

    def test_partial_output_then_429_does_not_switch_model(self) -> None:
        failure = quota_error()
        partial = "Keluaran parsial."
        fake, text, error = self.run_stream(legacy_route(), {
            reg.MODEL_31: [broken_after([text_chunk(partial)], failure)],
            reg.MODEL_35: [[text_chunk("Tidak boleh terkirim.")]],
        })
        self.assertIsInstance(error, ClientError)
        self.assertIs(error, failure)
        self.assertEqual(text, partial)
        self.assertEqual(fake.calls, [reg.MODEL_31])

    def test_permanent_400_does_not_switch_model(self) -> None:
        failure = permanent_error()
        fake, text, error = self.run_stream(legacy_route(), {reg.MODEL_31: [failure]})
        self.assertIsInstance(error, ClientError)
        self.assertIs(error, failure)
        self.assertEqual(text, "")
        self.assertEqual(fake.calls, [reg.MODEL_31])

    def test_429_on_both_models_stops_after_one_fallback(self) -> None:
        fallback_failure = quota_error()
        fake, text, error = self.run_stream(legacy_route(), {
            reg.MODEL_31: [quota_error()],
            reg.MODEL_35: [fallback_failure],
        })
        self.assertIsInstance(error, ClientError)
        self.assertIs(error, fallback_failure)
        self.assertEqual(text, "")
        self.assertEqual(fake.calls, [reg.MODEL_31, reg.MODEL_35])


class LegacyHttpStreamTests(unittest.TestCase):
    FALLBACK_TEXT = "Jawaban HTTP dari model 3.5."

    def setUp(self) -> None:
        self.original_client: Any = gemini_client.client

    def tearDown(self) -> None:
        gemini_client.client = self.original_client

    def request(self, *, disable_fallback: bool = False) -> tuple[int, list[dict[str, Any]], str, FakeModels]:
        import main
        import follow_up_chips
        import router as router_module
        from auth import get_current_user
        from fastapi.testclient import TestClient

        fake = FakeModels({
            reg.MODEL_31: [quota_error()],
            reg.MODEL_35: [[text_chunk(self.FALLBACK_TEXT)]],
        })
        original_classify = router_module.classify_message

        def forced(*args: Any, **kwargs: Any) -> RouteResult:
            return dataclasses.replace(original_classify(*args, **kwargs), fallback_model=None)

        def perform_request() -> tuple[int, list[dict[str, Any]], str, FakeModels]:
            main.app.dependency_overrides[get_current_user] = lambda: {"user_id": "u1"}
            try:
                with ExitStack() as patches:
                    patches.enter_context(mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}))
                    os.environ.pop("AI_ROUTING_MODE", None)
                    patches.enter_context(mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake)))
                    patches.enter_context(patch_main("check_burst_guard", return_value=True))
                    patches.enter_context(patch_main("check_and_increment", return_value=True))
                    patches.enter_context(patch_main("retrieve_for_intent", return_value=None))
                    patches.enter_context(patch_main("set_ai_status", return_value=False))
                    patches.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
                    patches.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
                    patches.enter_context(patch_main("_make_agentic_dispatcher", return_value=unexpected_tool))
                    patches.enter_context(mock.patch.object(follow_up_chips, "generate_follow_ups", return_value=[]))
                    if disable_fallback:
                        patches.enter_context(patch_main("classify_message", forced))
                    # Windows membuat socket loopback saat event loop TestClient dibuka.
                    # Penjaga jaringan tanpa pengecualian aktif sepanjang request .post.
                    with TestClient(main.app) as client:
                        with (
                            mock.patch.object(socket.socket, "connect", side_effect=AssertionError("network disabled")) as connect,
                            mock.patch.object(socket, "create_connection", side_effect=AssertionError("network disabled")) as create_connection,
                        ):
                            response = client.post("/api/chat/stream", data={"message": "Halo", "incognito": "true"})
                            connect.assert_not_called()
                            create_connection.assert_not_called()
                    frames = [
                        json.loads(line[5:])
                        for line in response.text.splitlines()
                        if line.startswith("data:")
                    ]
                    return response.status_code, frames, response.text, fake
            finally:
                main.app.dependency_overrides.pop(get_current_user, None)

        return in_context(perform_request)

    def test_429_stream_returns_fallback_text_without_sse_error(self) -> None:
        status, frames, body, fake = self.request()
        self.assertEqual(status, 200)
        self.assertFalse(any(frame["type"] in {"error", "response_error"} for frame in frames))
        text = "".join(frame["text"] for frame in frames if frame["type"] == "token")
        self.assertIn(self.FALLBACK_TEXT, text)
        self.assertNotIn("Maaf, terjadi kendala", body)
        self.assertEqual(fake.calls, [reg.MODEL_31, reg.MODEL_35])

    def test_explicit_none_keeps_original_sse_error(self) -> None:
        status, frames, _body, fake = self.request(disable_fallback=True)
        self.assertEqual(status, 200)
        self.assertIn({
            "type": "error",
            "message": "Maaf, terjadi kendala saat memproses pesan kamu.",
        }, frames)
        self.assertEqual(fake.calls, [reg.MODEL_31])


if __name__ == "__main__":
    unittest.main()
