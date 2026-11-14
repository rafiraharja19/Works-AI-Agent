"""11.2za: frame error lanjutan jawaban kartu membawa `code` stabil per jenis galat (tanpa jaringan)."""

from __future__ import annotations

import unittest
from typing import Any, Iterator
from unittest import mock

import httpx

from providers.errors import ProviderError, answer_error_code
from test_stream_offload import _RESUME_BODY, _frames, _stream_patches


class _Client(Exception):
    """Mirip google.genai ClientError: `code` int, pesan memuat teks mentah."""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class AnswerErrorCodeTests(unittest.TestCase):
    def test_mapping_per_exception(self) -> None:
        cases = [
            (ProviderError("x", status=401), True, "provider_rejected"),
            (ProviderError("x", status=403), True, "provider_rejected"),
            (_Client(400, "API key not valid. Please pass a valid API key."), True, "provider_rejected"),
            (ProviderError("quota", status=429, kind="quota"), True, "rate_limited"),
            (_Client(429, "RESOURCE_EXHAUSTED"), True, "rate_limited"),
            (ProviderError("x", status=503), True, "provider_unavailable"),
            (TimeoutError("t"), True, "network"),
            (ProviderError("connection: ReadError", kind="transient"), True, "network"),
            (RuntimeError("bug"), True, "unknown"),
            (_Client(400, "API key not valid"), False, "provider_unconfigured"),
            (RuntimeError("bug"), False, "provider_unconfigured"),
        ]
        for exc, configured, expected in cases:
            self.assertEqual(answer_error_code(exc, configured), expected, repr(exc))


class ResumeErrorFrameCodeTests(unittest.IsolatedAsyncioTestCase):
    async def _error_frame(self, exc: Exception, ready: bool) -> dict[str, Any]:
        def boom(**kwargs: Any) -> Iterator[Any]:
            raise exc
            yield  # pragma: no cover

        with _stream_patches({"resume_agentic_stream": boom}), mock.patch("routers.inbox.setup_status", return_value={"ready": ready}):
            import main
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post("/api/chat/ask-user-response", json=_RESUME_BODY)
        return _frames(response)[-1]

    async def test_frame_carries_code_and_no_raw_text(self) -> None:
        frame = await self._error_frame(ProviderError("HTTP 429: SECRET-BODY", status=429, kind="quota"), True)
        self.assertEqual(frame["type"], "error")
        self.assertEqual(frame["code"], "rate_limited")
        self.assertNotIn("SECRET-BODY", frame["message"])

    async def test_unconfigured_wins_over_provider_error(self) -> None:
        frame = await self._error_frame(_Client(400, "API key not valid"), False)
        self.assertEqual(frame["code"], "provider_unconfigured")


if __name__ == "__main__":
    unittest.main()
