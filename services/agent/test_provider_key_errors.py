"""Tes audit dan perbaikan kunci provider Gemini, pemetaan galat 200/400/401/403/404/429/500, dan log diagnostik aman (penyedia palsu 127.0.0.1)."""

from __future__ import annotations

import http.server
import json
import os
import threading
import unittest
from typing import Any
from unittest import mock

import gemini_client
import key_pool
import provider_admin
import provider_router
import secret_store
from providers.base import TurnRequest
from providers.errors import ProviderError, answer_error_code, upstream_diagnostic, user_reason
from providers.messages import message, text_part
from store import db


class _FakeGeminiServer:
    """Server HTTP lokal di 127.0.0.1 yang meniru respons streaming SSE dan galat JSON Gemini."""

    def __init__(self) -> None:
        self.mode: str = "200"
        self.requests: list[tuple[str, dict[str, str]]] = []
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length") or 0)
                if length:
                    self.rfile.read(length)
                headers = {k.lower(): v for k, v in self.headers.items()}
                outer.requests.append((self.path, headers))
                mode = outer.mode
                if mode == "200":
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.end_headers()
                    chunks = [
                        {"candidates": [{"content": {"role": "model", "parts": [{"text": "Halo "}]}}]},
                        {"candidates": [{"content": {"role": "model", "parts": [{"text": "PyTorch!"}]}, "finishReason": "STOP"}]},
                    ]
                    for chunk in chunks:
                        self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode("utf-8"))
                    return
                payloads: dict[str, tuple[int, dict[str, Any]]] = {
                    "400_bad_request": (400, {"error": {"code": 400, "message": "Invalid value at 'generation_config.temperature'", "status": "INVALID_ARGUMENT"}}),
                    "400_bad_key": (400, {"error": {"code": 400, "message": "API key not valid. Please pass a valid API key.", "status": "INVALID_ARGUMENT", "details": [{"reason": "API_KEY_INVALID"}]}}),
                    "401": (401, {"error": {"code": 401, "message": "Request had invalid authentication credentials.", "status": "UNAUTHENTICATED"}}),
                    "403_key": (403, {"error": {"code": 403, "message": "Requests to this API are blocked for this API key.", "status": "PERMISSION_DENIED", "details": [{"reason": "API_KEY_SERVICE_BLOCKED"}]}}),
                    "403_disabled": (403, {"error": {"code": 403, "message": "Generative Language API has not been used in project 123 or it is disabled.", "status": "PERMISSION_DENIED", "details": [{"reason": "SERVICE_DISABLED"}]}}),
                    "403_region": (403, {"error": {"code": 403, "message": "User location is not supported for the API use.", "status": "PERMISSION_DENIED"}}),
                    "404": (404, {"error": {"code": 404, "message": "models/gemini-3.5-flash-lite is not found for API version v1beta", "status": "NOT_FOUND"}}),
                    "429": (429, {"error": {"code": 429, "message": "Resource has been exhausted (e.g. check quota).", "status": "RESOURCE_EXHAUSTED"}}),
                    "500": (500, {"error": {"code": 500, "message": "An internal error has occurred.", "status": "INTERNAL"}}),
                }
                status, body = payloads[mode]
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(body).encode("utf-8"))

            def log_message(self, *args: Any) -> None:
                pass

        self._server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        self.base_url = f"http://127.0.0.1:{self._server.server_address[1]}"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()


class FakeProviderEndToEndTests(unittest.TestCase):
    def setUp(self) -> None:
        self.prev_db = os.environ.get("WORKS_DB_PATH")
        os.environ["WORKS_DB_PATH"] = ":memory:"
        db.reset()
        self.addCleanup(self._restore_env)
        secret_store.set_backend(secret_store.MemoryBackend())
        key_pool.reset_memory()
        provider_router.clear_gemini_client_cache()
        self.server = _FakeGeminiServer()
        self.addCleanup(self.server.close)
        self.addCleanup(provider_router.clear_gemini_client_cache)

    def _restore_env(self) -> None:
        db.reset()
        if self.prev_db is None:
            os.environ.pop("WORKS_DB_PATH", None)
        else:
            os.environ["WORKS_DB_PATH"] = self.prev_db

    def _stream_once(self, model: str = "gemini-3.5-flash-lite") -> list[str]:
        # Klien baru: test lain (agentic_loop_parts) meninggalkan gemini_client.client berupa palsu.
        live = gemini_client.LiveClient()
        adapter = provider_router.adapter_for_model(model, lambda: live)
        req = TurnRequest(model=model, messages=[message("user", [text_part("halo")])])
        return [d.text for d in adapter.stream(req) if d.text]

    def test_streaming_and_all_http_error_codes_against_fake_provider(self) -> None:
        secret_store.put("gemini_api_key", "AIzaFakeKey0123456789abcdef")
        with mock.patch.dict(os.environ, {"GEMINI_BASE_URL": self.server.base_url, "NO_PROXY": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": ""}):
            gemini_client.refresh_client("gemini_api_key")
            self.server.mode = "200"
            chunks = self._stream_once()
            self.assertEqual("".join(chunks), "Halo PyTorch!")
            self.assertEqual(self.server.requests[-1][1].get("x-goog-api-key"), "AIzaFakeKey0123456789abcdef")

            expected = [
                ("400_bad_request", "provider_bad_request", "http=400 status=INVALID_ARGUMENT"),
                ("400_bad_key", "provider_rejected", "http=400 status=INVALID_ARGUMENT reason=API_KEY_INVALID"),
                ("401", "provider_rejected", "http=401 status=UNAUTHENTICATED"),
                ("403_key", "provider_rejected", "http=403 status=PERMISSION_DENIED reason=API_KEY_SERVICE_BLOCKED"),
                ("403_disabled", "provider_permission_denied", "http=403 status=PERMISSION_DENIED reason=SERVICE_DISABLED"),
                ("403_region", "provider_permission_denied", "http=403 status=PERMISSION_DENIED"),
                ("404", "model_not_found", "http=404 status=NOT_FOUND"),
                ("429", "rate_limited", "http=429 status=RESOURCE_EXHAUSTED"),
                ("500", "provider_unavailable", "http=500 status=INTERNAL"),
            ]
            import model_health

            for mode, code, diag in expected:
                key_pool.reset("gemini")
                model_health.reset_for_provider("gemini")
                self.server.mode = mode
                with self.assertRaises(Exception) as ctx:
                    self._stream_once()
                exc = ctx.exception
                self.assertEqual(answer_error_code(exc, True), code, mode)
                self.assertEqual(upstream_diagnostic(exc), diag, mode)
                self.assertNotIn("AIzaFakeKey", diag)
                self.assertIsNotNone(user_reason(exc), mode)

    def test_builtin_gemini_with_custom_secret_ref_uses_that_key_not_global_placeholder(self) -> None:
        secret_store.put("gemini_k_11223344", "AIzaCustomRefKey9876543210")
        db.execute("UPDATE providers SET api_key_ref = ? WHERE id = 'gemini'", ("secret:gemini_k_11223344",))
        with mock.patch.dict(os.environ, {"GEMINI_BASE_URL": self.server.base_url, "NO_PROXY": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": ""}):
            gemini_client.refresh_client("gemini_api_key")
            self.server.mode = "200"
            chunks = self._stream_once()
            self.assertEqual("".join(chunks), "Halo PyTorch!")
            self.assertEqual(self.server.requests[-1][1].get("x-goog-api-key"), "AIzaCustomRefKey9876543210")

    def test_fixing_env_key_reenables_disabled_pool_key_for_try_again(self) -> None:
        secret_store.put("gemini_api_key", "AIzaBadKey0000000000000000")
        secret_store.put("gemini_k_backup01", "AIzaBadKey1111111111111111")
        provider_router.set_extra_keys("gemini", ["secret:gemini_k_backup01"])
        key_pool.disable("gemini", "env:GEMINI_API_KEY", "http_401")
        key_pool.disable("gemini", "secret:gemini_k_backup01", "http_401")
        self.assertIn("env:GEMINI_API_KEY", key_pool.states("gemini"))

        # Pemilik memperbaiki kunci utama lewat Settings -> kunci env:GEMINI_API_KEY aktif lagi.
        secret_store.put("gemini_api_key", "AIzaFixedKey22222222222222")
        self.assertNotIn("env:GEMINI_API_KEY", key_pool.states("gemini"))
        with mock.patch.dict(os.environ, {"GEMINI_BASE_URL": self.server.base_url, "NO_PROXY": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": ""}):
            gemini_client.refresh_client("gemini_api_key")
            self.server.mode = "200"
            self.assertEqual("".join(self._stream_once()), "Halo PyTorch!")
            self.assertEqual(self.server.requests[-1][1].get("x-goog-api-key"), "AIzaFixedKey22222222222222")

    def test_resolve_env_strips_whitespace_and_has_key_includes_pool(self) -> None:
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "  AIzaTrimmedKey0123456789 \r\n"}):
            self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "AIzaTrimmedKey0123456789")

        # Provider gemini dengan env:GEMINI_API_KEY kosong tetapi punya kunci pool -> has_key True.
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("GEMINI_API_KEY", None)
            secret_store.put("gemini_k_poolonly", "AIzaPoolOnlyKey0123456789")
            provider_router.set_extra_keys("gemini", ["secret:gemini_k_poolonly"])
            pub = provider_admin.get_provider("gemini")
            self.assertIsNotNone(pub)
            self.assertTrue(pub["has_key"])

    def test_upstream_diagnostic_never_leaks_secret_text(self) -> None:
        exc = ProviderError("HTTP 403: x-goog-api-key=AIzaSuperSecretKey123456", status=403)
        diag = upstream_diagnostic(exc)
        self.assertEqual(diag, "http=403")
        self.assertNotIn("AIzaSuperSecretKey", diag)

    def test_quick_add_builtin_gemini_preset_saves_key_and_models_and_streams(self) -> None:
        result = provider_admin.quick_add(
            preset_id="gemini",
            provider_id=None,
            kind=None,
            name=None,
            base_url=None,
            secret_name=None,
            api_key="AIzaQuickAddGeminiKey0123456789",
            models=[
                {"model_id": "gemini-3.1-flash-lite"},
                {"model_id": "gemini-3.5-flash-lite"},
            ],
        )
        self.assertEqual(result["provider"]["id"], "gemini")
        self.assertTrue(result["provider"]["has_key"])
        self.assertEqual([m["model_id"] for m in result["models"]], ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"])
        self.assertEqual(secret_store.get("gemini_api_key"), "AIzaQuickAddGeminiKey0123456789")
        with mock.patch.dict(os.environ, {"GEMINI_BASE_URL": self.server.base_url, "NO_PROXY": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": ""}):
            gemini_client.refresh_client("gemini_api_key")
            self.server.mode = "200"
            self.assertEqual("".join(self._stream_once("gemini-3.5-flash-lite")), "Halo PyTorch!")
            self.assertEqual(self.server.requests[-1][1].get("x-goog-api-key"), "AIzaQuickAddGeminiKey0123456789")

    def test_quick_add_builtin_gemini_overrides_custom_secret_ref_when_api_key_given(self) -> None:
        secret_store.put("gemini_k_custom", "AIzaOldCustomKey000000000000")
        db.execute("UPDATE providers SET api_key_ref = ? WHERE id = 'gemini'", ("secret:gemini_k_custom",))
        result = provider_admin.quick_add(
            preset_id="gemini",
            provider_id=None,
            kind=None,
            name=None,
            base_url=None,
            secret_name=None,
            api_key="AIzaQuickAddOverridesCustom0123",
            models=[{"model_id": "gemini-3.5-flash-lite"}],
        )
        self.assertEqual(result["provider"]["api_key_ref"], "env:GEMINI_API_KEY")
        self.assertTrue(result["provider"]["has_key"])
        self.assertEqual(secret_store.get("gemini_api_key"), "AIzaQuickAddOverridesCustom0123")
        with mock.patch.dict(os.environ, {"GEMINI_BASE_URL": self.server.base_url, "NO_PROXY": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": ""}):
            gemini_client.refresh_client("gemini_api_key")
            self.server.mode = "200"
            self.assertEqual("".join(self._stream_once("gemini-3.5-flash-lite")), "Halo PyTorch!")
            self.assertEqual(self.server.requests[-1][1].get("x-goog-api-key"), "AIzaQuickAddOverridesCustom0123")


if __name__ == "__main__":
    unittest.main()
