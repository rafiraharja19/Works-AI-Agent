"""Phase 272: id request untuk korelasi log — header X-Request-ID, ContextVar ikut ke thread/SSE, log memuat id, telemetri memakai id yang sama."""

import asyncio
import logging
import os
import unittest
import uuid
from contextlib import ExitStack
from unittest import mock

from starlette.applications import Starlette
from starlette.responses import JSONResponse, StreamingResponse
from starlette.routing import Route
from starlette.testclient import TestClient

import request_context
from request_context import RequestIdMiddleware, current_request_id, resolve_request_id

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
    import main
    import response_telemetry

probe_logger = logging.getLogger("request_id_probe")


async def whoami(request):
    seen_in_thread = await asyncio.to_thread(current_request_id)
    probe_logger.warning("di-dalam-request")
    return JSONResponse({"loop": current_request_id(), "thread": seen_in_thread})


async def stream(request):
    async def body():
        yield current_request_id().encode()
        yield (await asyncio.to_thread(current_request_id)).encode()

    return StreamingResponse(body(), media_type="text/plain")


def build_app() -> Starlette:
    app = Starlette(routes=[Route("/whoami", whoami), Route("/stream", stream)])
    app.add_middleware(RequestIdMiddleware)
    return app


class MiddlewareTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(build_app())

    def test_generates_an_id_and_returns_it_in_the_header(self) -> None:
        response = self.client.get("/whoami")
        header = response.headers["x-request-id"]
        self.assertEqual(str(uuid.UUID(header)), header)
        self.assertEqual(response.json(), {"loop": header, "thread": header})

    def test_each_request_gets_a_distinct_id_and_context_is_cleared_afterwards(self) -> None:
        first = self.client.get("/whoami").headers["x-request-id"]
        second = self.client.get("/whoami").headers["x-request-id"]
        self.assertNotEqual(first, second)
        self.assertIsNone(current_request_id())

    def test_valid_incoming_id_is_honoured(self) -> None:
        response = self.client.get("/whoami", headers={"X-Request-ID": "abc-123_DEF.456"})
        self.assertEqual(response.headers["x-request-id"], "abc-123_DEF.456")
        self.assertEqual(response.json()["loop"], "abc-123_DEF.456")

    def test_unsafe_or_oversized_incoming_ids_are_replaced(self) -> None:
        for bad in ("short", "has space in it", "x" * 65, "bad;id=1234", "naïve-id-12345"):
            with self.subTest(candidate=bad):
                self.assertNotEqual(resolve_request_id(bad), bad)
        response = self.client.get("/whoami", headers={"X-Request-ID": "has space in it"})
        self.assertNotIn(" ", response.headers["x-request-id"])

    def test_sse_stream_sees_the_same_id_in_generator_and_thread(self) -> None:
        response = self.client.get("/stream")
        header = response.headers["x-request-id"]
        self.assertEqual(response.text, header + header)

    def test_non_http_scopes_pass_through(self) -> None:
        calls = []

        async def inner(scope, receive, send):
            calls.append(scope["type"])

        asyncio.run(RequestIdMiddleware(inner)({"type": "lifespan"}, None, None))
        self.assertEqual(calls, ["lifespan"])


class LoggingTests(unittest.TestCase):
    def setUp(self) -> None:
        request_context.install_log_record_factory()
        self.client = TestClient(build_app())

    def test_log_records_carry_the_request_id_inside_a_request_and_a_dash_outside(self) -> None:
        with self.assertLogs("request_id_probe", "WARNING") as captured:
            response = self.client.get("/whoami", headers={"X-Request-ID": "trace-0001-aaaa"})
        self.assertEqual(captured.records[0].request_id, "trace-0001-aaaa")
        self.assertEqual(response.headers["x-request-id"], "trace-0001-aaaa")
        with self.assertLogs("request_id_probe", "WARNING") as outside:
            probe_logger.warning("di-luar")
        self.assertEqual(outside.records[0].request_id, "-")

    def test_installing_the_factory_twice_does_not_stack(self) -> None:
        request_context.install_log_record_factory()
        request_context.install_log_record_factory()
        self.assertTrue(request_context._factory_installed)

    def test_application_log_format_includes_the_request_id_field(self) -> None:
        with open(os.path.join(os.path.dirname(__file__), "main.py"), encoding="utf-8") as handle:
            source = handle.read()
        self.assertIn("[%(request_id)s]", source)
        self.assertIn("install_log_record_factory()", source)


class IntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def test_app_responses_carry_the_header_including_early_413(self) -> None:
        ok = self.client.get("/health")
        self.assertIn("x-request-id", ok.headers)
        too_large = self.client.post(
            "/api/tts", content=b"x" * 11 * 1024 * 1024, headers={"Content-Type": "application/json", "Origin": "http://localhost:5173"}
        )
        self.assertEqual(too_large.status_code, 413)
        self.assertIn("x-request-id", too_large.headers)

    def test_telemetry_uses_the_request_id_when_present(self) -> None:
        token = request_context._request_id.set("trace-telemetry-1")
        try:
            self.assertEqual(response_telemetry.ResponseTelemetry(enabled=False).request_id, "trace-telemetry-1")
        finally:
            request_context._request_id.reset(token)
        generated = response_telemetry.ResponseTelemetry(enabled=False).request_id
        self.assertEqual(str(uuid.UUID(generated)), generated)


if __name__ == "__main__":
    unittest.main()
