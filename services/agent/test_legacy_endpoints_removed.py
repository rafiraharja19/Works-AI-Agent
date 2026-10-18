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
    import usage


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
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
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


class ConfigurableDailyQuotaTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        self.client = mock.Mock(name="supabase_usage")
        stack.enter_context(mock.patch.object(usage, "supabase", self.client))
        stack.enter_context(mock.patch.object(usage, "_today_utc", return_value="2026-10-07"))
        # Jalur baca->upsert lama (RPC atomik Phase 284 belum ada di DB); jalur RPC diuji di AtomicQuotaTests.
        stack.enter_context(mock.patch.object(usage, "_rpc_supported", False))

    def test_disabled_limits_do_not_touch_database_client(self) -> None:
        self.client.table.side_effect = AssertionError("Kuota nonaktif tidak boleh mengakses database.")
        for limits in ({"text_calls": 0}, {"text_calls": -1}, {"text_calls": None}, {}):
            with self.subTest(limits=limits), mock.patch.object(usage, "DAILY_LIMITS", limits):
                self.assertTrue(usage.check_and_increment("offline-user", "text_calls"))
                self.assertEqual(self.client.mock_calls, [])

    def query_with_usage(self, count: int) -> mock.Mock:
        """Siapkan respons query palsu dengan rantai API Supabase asli."""
        query = self.client.table.return_value
        query.select.return_value = query
        query.eq.return_value = query
        query.limit.return_value = query
        query.upsert.return_value = query
        query.execute.return_value = SimpleNamespace(
            data=[{"user_id": "offline-user", "day": "2026-10-07", "text_calls": count}]
        )
        return query

    def test_positive_limit_increments_usage_below_limit(self) -> None:
        query = self.query_with_usage(1)
        with mock.patch.object(usage, "DAILY_LIMITS", {"text_calls": 2}):
            self.assertTrue(usage.check_and_increment("offline-user", "text_calls"))

        self.assertEqual(self.client.table.call_args_list, [mock.call("ai_usage"), mock.call("ai_usage")])
        query.select.assert_called_once_with("*")
        self.assertEqual(query.eq.call_args_list, [mock.call("user_id", "offline-user"), mock.call("day", "2026-10-07")])
        query.limit.assert_called_once_with(1)
        query.upsert.assert_called_once_with(
            {"user_id": "offline-user", "day": "2026-10-07", "text_calls": 2},
            on_conflict="user_id,day",
        )
        self.assertEqual(query.execute.call_count, 2)

    def test_positive_limit_rejects_usage_at_limit_without_upsert(self) -> None:
        query = self.query_with_usage(2)
        with mock.patch.object(usage, "DAILY_LIMITS", {"text_calls": 2}):
            self.assertFalse(usage.check_and_increment("offline-user", "text_calls"))

        self.client.table.assert_called_once_with("ai_usage")
        query.upsert.assert_not_called()
        query.execute.assert_called_once_with()

    def test_dead_pro_quota_is_absent(self) -> None:
        self.assertNotIn("pro_calls", usage.DAILY_LIMITS)


class AtomicQuotaTests(unittest.TestCase):
    """Phase 284 M2 (AUD-006): increment atomik lewat RPC ai_usage_try_increment."""

    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        self.client = mock.Mock(name="supabase_usage")
        stack.enter_context(mock.patch.object(usage, "supabase", self.client))
        stack.enter_context(mock.patch.object(usage, "_rpc_supported", None))
        stack.enter_context(mock.patch.object(usage, "DAILY_LIMITS", {"text_calls": 5, "tts_calls": 3}))

    def test_rpc_result_decides_and_no_read_upsert_happens(self) -> None:
        for allowed in (True, False):
            with self.subTest(allowed=allowed):
                self.client.reset_mock()
                self.client.rpc.return_value.execute.return_value = SimpleNamespace(data=allowed)
                self.assertIs(usage.check_and_increment("u1", "tts_calls"), allowed)
                self.client.rpc.assert_called_once_with(
                    "ai_usage_try_increment", {"p_user": "u1", "p_kind": "tts_calls", "p_limit": 3}
                )
                self.client.table.assert_not_called()

    def test_missing_rpc_falls_back_to_legacy_path(self) -> None:
        self.client.rpc.return_value.execute.side_effect = Exception(
            "PGRST202 Could not find the function public.ai_usage_try_increment"
        )
        query = self.client.table.return_value
        query.select.return_value = query
        query.eq.return_value = query
        query.limit.return_value = query
        query.upsert.return_value = query
        query.execute.return_value = SimpleNamespace(data=[{"user_id": "u1", "day": "2026-10-08", "text_calls": 0}])
        self.assertTrue(usage.check_and_increment("u1", "text_calls"))
        self.assertFalse(usage._rpc_supported)
        query.upsert.assert_called_once()

    def test_other_rpc_errors_are_not_swallowed(self) -> None:
        self.client.rpc.return_value.execute.side_effect = RuntimeError("koneksi putus")
        with self.assertRaises(RuntimeError):
            usage.check_and_increment("u1", "text_calls")

    def test_tts_quota_is_configured(self) -> None:
        import config
        self.assertIn("tts_calls", usage.DAILY_LIMITS)
        self.assertIsInstance(config.DAILY_TTS_CALL_LIMIT, int)


if __name__ == "__main__":
    unittest.main()
