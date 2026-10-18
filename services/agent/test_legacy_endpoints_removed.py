"""Uji penghapusan endpoint lama dan kuota chat yang dapat dimatikan, tanpa jaringan."""

import os
import unittest
from contextlib import ExitStack
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient


_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "CHAT_FILE_SWEEP_ENABLED": "false",
    "AI_STATUS_SWEEP_ENABLED": "false",
    "AI_BRIEF_HABIT": "off",
    "AI_ACCOUNT_MEMORY": "off",
    "AI_CONVERSATION_SUMMARY": "off",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_fake_supabase = mock.Mock(name="supabase_offline")
_fake_supabase.table.side_effect = AssertionError("Query Supabase belum dipalsukan.")
_fake_supabase.rpc.side_effect = AssertionError("RPC Supabase belum dipalsukan.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi Supabase belum dipalsukan.")
_fake_gemini = mock.Mock(name="gemini_offline")
_fake_gemini.models.generate_content.side_effect = AssertionError("Panggilan Gemini belum dipalsukan.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Panggilan Gemini belum dipalsukan.")

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import auth


class LegacyEndpointRemovalTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        stack.enter_context(
            mock.patch.dict(
                main.app.dependency_overrides,
                {auth.get_current_user: lambda: {"user_id": "offline-user"}},
            )
        )
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def test_legacy_posts_return_not_found_or_method_not_allowed(self) -> None:
        for path in ("/api/chat-v2", "/api/chat"):
            with self.subTest(path=path):
                response = self.client.post(path, data={"message": "Pesan uji offline."})
                self.assertIn(response.status_code, (404, 405))

    def test_legacy_routes_are_absent_and_stream_post_remains(self) -> None:
        # FastAPI membungkus router yang di-include; OpenAPI adalah inventaris rute yang stabil.
        paths = main.app.openapi()["paths"]
        self.assertNotIn("/api/chat-v2", paths)
        self.assertNotIn("/api/chat", paths)
        self.assertIn("post", paths.get("/api/chat/stream", {}))


if __name__ == "__main__":
    unittest.main()
