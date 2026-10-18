"""Uji jaring pengaman ukuran body non-chat tanpa .env, jaringan, atau layanan asli."""

from __future__ import annotations

import json
import os
import unittest
from collections.abc import Iterable, Iterator
from contextlib import ExitStack
from typing import Any
from unittest import mock

from fastapi import Body, Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient
from httpx import Response
from starlette.types import Message, Scope

from upload_limits import (
    MB,
    MAX_JSON_BODY_BYTES,
    UPLOAD_LIMITED_PATHS,
    BodySizeLimitMiddleware,
    _env_number,
)


_OFFLINE_ENV: dict[str, str] = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHON_DOTENV_DISABLED": "1",
    "CHAT_FILE_SWEEP_ENABLED": "false",
    "AI_STATUS_SWEEP_ENABLED": "false",
    "AI_BRIEF_HABIT": "off",
    "AI_ACCOUNT_MEMORY": "off",
    "AI_CONVERSATION_SUMMARY": "off",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_ORIGIN: str = "http://asal.test"
_JSON_HEADERS: dict[str, str] = {"Content-Type": "application/json"}
_fake_supabase: mock.Mock = mock.Mock(name="supabase_offline")
_fake_supabase.table.side_effect = AssertionError("Uji body tidak boleh mengakses Supabase.")
_fake_supabase.rpc.side_effect = AssertionError("Uji body tidak boleh mengakses RPC Supabase.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi harus dipalsukan.")
_fake_gemini: mock.Mock = mock.Mock(name="gemini_offline")
_fake_gemini.models.generate_content.side_effect = AssertionError("Uji body tidak boleh memanggil Gemini.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Uji body tidak boleh memanggil Gemini.")

# Impor aplikasi asli dengan konfigurasi dummy dan constructor klien palsu.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import auth
    from routers import tts as tts_routes


def _json_body(text: str) -> bytes:
    return json.dumps({"text": text}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _chunks(body: bytes, chunk_size: int = 16) -> Iterator[bytes]:
    for offset in range(0, len(body), chunk_size):
        yield body[offset:offset + chunk_size]


def _app(
    max_bytes: int,
    excluded_paths: Iterable[str] = UPLOAD_LIMITED_PATHS,
) -> tuple[FastAPI, dict[str, int]]:
    app: FastAPI = FastAPI()
    calls: dict[str, int] = {"auth": 0, "handler": 0}
    app.add_middleware(
        BodySizeLimitMiddleware,
        max_bytes=max_bytes,
        excluded_paths=excluded_paths,
    )
    # Sama dengan main.app: CORS ditambahkan belakangan supaya berada di luar.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[_ORIGIN],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def current_user() -> dict[str, str]:
        calls["auth"] += 1
        return {"user_id": "body-limit-user"}

    @app.api_route("/api/non-chat", methods=["POST", "PUT", "PATCH", "DELETE", "GET"])
    @app.post("/api/chat/stream")
    async def read_body(
        request: Request,
        payload: dict[str, str] = Body(...),
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        calls["handler"] += 1
        return {
            "body": (await request.body()).decode("utf-8"),
            "payload": payload,
            "user_id": user["user_id"],
        }

    return app, calls


class BodySizeLimitMiddlewareTests(unittest.TestCase):
    def setUp(self) -> None:
        self.limit: int = 64
        self.app: FastAPI
        self.calls: dict[str, int]
        self.app, self.calls = _app(self.limit)
        stack: ExitStack = ExitStack()
        self.addCleanup(stack.close)
        self.client: TestClient = stack.enter_context(TestClient(self.app))

    def _assert_too_large(self, response: Response, size: int | None = None) -> None:
        self.assertEqual(response.status_code, 413)
        detail: dict[str, Any] = response.json()["detail"]
        self.assertEqual(detail["code"], "request_too_large")
        self.assertEqual(detail["max_bytes"], self.limit)
        self.assertTrue(detail["message"].startswith("Ukuran permintaan terlalu besar (maksimal "))
        self.assertTrue(detail["message"].endswith(" MB)."))
        if size is not None:
            self.assertEqual(detail["size"], size)
        self.assertEqual(self.calls, {"auth": 0, "handler": 0})

    def test_post_json_content_length_ditolak_sebelum_auth_dan_handler(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        response: Response = self.client.post("/api/non-chat", content=body, headers=_JSON_HEADERS)
        self.assertEqual(int(response.request.headers["content-length"]), len(body))
        self._assert_too_large(response, size=len(body))

    def test_chunked_tanpa_content_length_ditolak(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        response: Response = self.client.post(
            "/api/non-chat", content=_chunks(body), headers=_JSON_HEADERS
        )
        self.assertNotIn("content-length", response.request.headers)
        self._assert_too_large(response)

    def test_body_di_bawah_dan_tepat_batas_diterima_utuh(self) -> None:
        bodies: tuple[bytes, bytes] = (
            _json_body("Badan utuh: café 🌱"),
            _json_body("x" * (self.limit - len(_json_body("")))),
        )
        self.assertLess(len(bodies[0]), self.limit)
        self.assertEqual(len(bodies[1]), self.limit)
        for index, body in enumerate(bodies, start=1):
            with self.subTest(size=len(body)):
                response: Response = self.client.post(
                    "/api/non-chat", content=body, headers=_JSON_HEADERS
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["body"].encode("utf-8"), body)
                self.assertEqual(response.json()["payload"], json.loads(body))
                self.assertEqual(self.calls, {"auth": index, "handler": index})

    def test_chunked_di_bawah_batas_diterima_utuh(self) -> None:
        body: bytes = _json_body("Utuh tanpa Content-Length")
        response: Response = self.client.post(
            "/api/non-chat", content=_chunks(body), headers=_JSON_HEADERS
        )
        self.assertNotIn("content-length", response.request.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["body"].encode("utf-8"), body)
        self.assertEqual(self.calls, {"auth": 1, "handler": 1})

    def test_put_patch_delete_juga_dibatasi(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        for method in ("PUT", "PATCH", "DELETE"):
            with self.subTest(method=method):
                response: Response = self.client.request(
                    method, "/api/non-chat", content=body, headers=_JSON_HEADERS
                )
                self._assert_too_large(response, size=len(body))

    def test_get_dengan_body_besar_tidak_dibatasi(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        response: Response = self.client.request(
            "GET", "/api/non-chat", content=body, headers=_JSON_HEADERS
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["body"].encode("utf-8"), body)
        self.assertEqual(self.calls, {"auth": 1, "handler": 1})

    def test_options_preflight_tidak_dibatasi(self) -> None:
        response: Response = self.client.options(
            "/api/non-chat",
            headers={
                "Origin": _ORIGIN,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
                "Content-Length": str(self.limit + 1),
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers.get("access-control-allow-origin"), _ORIGIN)
        self.assertEqual(self.calls, {"auth": 0, "handler": 0})

    def test_path_unggahan_dikecualikan_dari_batas_json(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        response: Response = self.client.post("/api/chat/stream", content=body, headers=_JSON_HEADERS)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["body"].encode("utf-8"), body)
        self.assertEqual(self.calls, {"auth": 1, "handler": 1})

    def test_excluded_paths_dapat_diubah(self) -> None:
        app: FastAPI
        calls: dict[str, int]
        app, calls = _app(self.limit, excluded_paths={"/api/non-chat"})
        body: bytes = _json_body("x" * self.limit)
        with TestClient(app) as client:
            response: Response = client.post("/api/non-chat", content=body, headers=_JSON_HEADERS)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["body"].encode("utf-8"), body)
            response = client.post("/api/chat/stream", content=body, headers=_JSON_HEADERS)
            self.assertEqual(response.status_code, 413)
            self.assertEqual(response.json()["detail"]["code"], "request_too_large")
        self.assertEqual(calls, {"auth": 1, "handler": 1})

    def test_respons_413_tetap_membawa_header_cors(self) -> None:
        body: bytes = _json_body("x" * self.limit)
        for chunked in (False, True):
            with self.subTest(chunked=chunked):
                content: bytes | Iterator[bytes] = _chunks(body) if chunked else body
                response: Response = self.client.post(
                    "/api/non-chat",
                    content=content,
                    headers={**_JSON_HEADERS, "Origin": _ORIGIN},
                )
                self._assert_too_large(response)
                self.assertEqual(response.headers.get("access-control-allow-origin"), _ORIGIN)

    def test_pesan_batas_dinyatakan_dalam_mb(self) -> None:
        app: FastAPI
        calls: dict[str, int]
        app, calls = _app(MB)
        with TestClient(app) as client:
            response: Response = client.post(
                "/api/non-chat",
                content=_json_body("kecil"),
                headers={**_JSON_HEADERS, "Content-Length": str(MB + 1)},
            )
        self.assertEqual(response.status_code, 413)
        self.assertEqual(
            response.json()["detail"]["message"],
            "Ukuran permintaan terlalu besar (maksimal 1 MB).",
        )
        self.assertEqual(calls, {"auth": 0, "handler": 0})


class BodySizeLimitAsgiTests(unittest.IsolatedAsyncioTestCase):
    async def _request(
        self,
        app: FastAPI,
        chunks: tuple[bytes, ...],
        content_length: str | None,
    ) -> tuple[Response, int]:
        """Kirim tiap potongan sebagai pesan ASGI tersendiri dan catat pembacaannya."""
        received: int = 0
        sent: list[Message] = []
        headers: list[tuple[bytes, bytes]] = [
            (b"host", b"testserver"),
            (b"content-type", b"application/json"),
            (b"origin", _ORIGIN.encode("ascii")),
        ]
        if content_length is not None:
            headers.append((b"content-length", content_length.encode("ascii")))
        scope: Scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": "/api/non-chat",
            "raw_path": b"/api/non-chat",
            "root_path": "",
            "query_string": b"",
            "headers": headers,
            "client": ("testclient", 123),
            "server": ("testserver", 80),
        }

        async def receive() -> Message:
            nonlocal received
            if received >= len(chunks):
                self.fail("Aplikasi membaca lagi setelah seluruh body tersedia.")
            chunk: bytes = chunks[received]
            received += 1
            return {
                "type": "http.request",
                "body": chunk,
                "more_body": received < len(chunks),
            }

        async def send(message: Message) -> None:
            sent.append(message)

        await app(scope, receive, send)
        starts: list[Message] = [message for message in sent if message["type"] == "http.response.start"]
        bodies: list[Message] = [message for message in sent if message["type"] == "http.response.body"]
        self.assertEqual(len(starts), 1)
        self.assertTrue(bodies)
        self.assertFalse(bodies[-1].get("more_body", False))
        response: Response = Response(
            starts[0]["status"],
            headers=starts[0].get("headers", []),
            content=b"".join(message.get("body", b"") for message in bodies),
        )
        return response, received

    async def test_total_beberapa_pesan_asgi_dibatasi_dan_sisa_tidak_dibaca(self) -> None:
        limit: int = 64
        body: bytes = _json_body("x" * limit)
        chunks: tuple[bytes, ...] = (body[:40], body[40:70], body[70:])
        self.assertTrue(all(0 < len(chunk) <= limit for chunk in chunks))
        self.assertGreater(sum(len(chunk) for chunk in chunks[:2]), limit)
        for content_length in (None, "8"):
            with self.subTest(content_length=content_length):
                app: FastAPI
                calls: dict[str, int]
                app, calls = _app(limit)
                response: Response
                received: int
                response, received = await self._request(app, chunks, content_length)
                self.assertEqual(response.status_code, 413)
                detail: dict[str, Any] = response.json()["detail"]
                self.assertEqual(detail["code"], "request_too_large")
                self.assertEqual(detail["max_bytes"], limit)
                self.assertEqual(detail["size"], 70)
                self.assertEqual(received, 2)
                self.assertLess(received, len(chunks))
                self.assertEqual(calls, {"auth": 0, "handler": 0})
                self.assertEqual(response.headers.get("access-control-allow-origin"), _ORIGIN)

    async def test_body_tepat_batas_dalam_beberapa_pesan_asgi_diterima_utuh(self) -> None:
        limit: int = 64
        body: bytes = _json_body("x" * (limit - len(_json_body(""))))
        chunks: tuple[bytes, ...] = (body[:24], body[24:48], body[48:])
        self.assertEqual(len(body), limit)
        for content_length in (None, "8"):
            with self.subTest(content_length=content_length):
                app: FastAPI
                calls: dict[str, int]
                app, calls = _app(limit)
                response: Response
                received: int
                response, received = await self._request(app, chunks, content_length)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["body"].encode("utf-8"), body)
                self.assertEqual(response.json()["payload"], json.loads(body))
                self.assertEqual(received, len(chunks))
                self.assertEqual(calls, {"auth": 1, "handler": 1})


class MainBodySizeLimitTests(unittest.TestCase):
    def test_tts_body_besar_ditolak_sebelum_get_current_user(self) -> None:
        auth: mock.Mock = mock.Mock(name="get_current_user_offline")

        def current_user() -> dict[str, str]:
            auth()
            return {"user_id": "body-limit-user"}

        with ExitStack() as stack:
            stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
            stack.enter_context(
                mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: current_user})
            )
            stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
            stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
            speech: mock.Mock = stack.enter_context(
                mock.patch.object(
                    tts_routes,
                    "generate_speech",
                    side_effect=AssertionError("TTS tidak boleh dipanggil untuk body terlalu besar."),
                )
            )
            client: TestClient = stack.enter_context(TestClient(main.app))
            response: Response = client.post(
                "/api/tts",
                content=_json_body("kecil"),
                headers={**_JSON_HEADERS, "Content-Length": str(MAX_JSON_BODY_BYTES + 1)},
            )
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json()["detail"]["code"], "request_too_large")
        self.assertEqual(response.json()["detail"]["max_bytes"], MAX_JSON_BODY_BYTES)
        self.assertEqual(response.json()["detail"]["size"], MAX_JSON_BODY_BYTES + 1)
        auth.assert_not_called()
        speech.assert_not_called()


class BodySizeLimitEnvironmentTests(unittest.TestCase):
    def test_env_tidak_sah_kembali_ke_default_10_mb_tanpa_reload(self) -> None:
        for raw in ("abc", "0", "-1"):
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"MAX_JSON_BODY_MB": raw}):
                self.assertEqual(_env_number("MAX_JSON_BODY_MB", 10), 10)
                self.assertEqual(int(_env_number("MAX_JSON_BODY_MB", 10) * MB), 10 * MB)

    def test_env_positif_dapat_mengubah_batas_body(self) -> None:
        with mock.patch.dict(os.environ, {"MAX_JSON_BODY_MB": "1.5"}):
            self.assertEqual(int(_env_number("MAX_JSON_BODY_MB", 10) * MB), 1_572_864)


if __name__ == "__main__":
    unittest.main()
