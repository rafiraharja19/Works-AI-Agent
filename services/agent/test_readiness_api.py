"""Tes komprehensif GET /api/readiness dan provider_admin.readiness (Fase 31b.4, K31b-3 Opsi A).

Semua tes memakai SQLite ``:memory:``, ``secret_store.MemoryBackend``, dan clock suntikan deterministik:
- 0 panggilan jaringan keluar (socket & httpx diblokir penuh)
- 0 kebocoran nilai kunci API mentah di respons
- tidak mutasi rotasi key_pool atau state model_health
- tidak masuk remote allowlist
"""

from __future__ import annotations

import http.client
import json
import os
import socket
import unittest
import urllib.request
from datetime import datetime, timezone
from unittest import mock

import httpx

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "",
    "TAVILY_API_KEY": "",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    from fastapi.testclient import TestClient
    import budget_guard
    import key_pool
    import main
    import model_health
    import provider_admin
    import provider_router
    import remote_access
    import secret_store
    from store import app_settings, db, usage_calls

FIXED_NOW = 1_797_740_000.0  # 2026-12-20T04:13:20Z (deterministic UTC)
SECRET_GEMINI_1 = "AIzaSyFakeSecretGeminiKeyOne00000000001"
SECRET_GEMINI_2 = "AIzaSyFakeSecretGeminiKeyTwo00000000002"
SECRET_ANTHROPIC = "sk-ant-FakeSecretAnthropicKey000000000001"
SECRET_OPENAI = "sk-proj-FakeSecretOpenAIKey000000000000001"
ALL_SECRETS = (SECRET_GEMINI_1, SECRET_GEMINI_2, SECRET_ANTHROPIC, SECRET_OPENAI)


def _block_network(*args, **kwargs):
    raise AssertionError(f"Outbound network call forbidden during readiness check: {args!r}")


class ReadinessApiTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)

        self._prev_secret_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, self._prev_secret_backend)

        key_pool.reset_memory()
        model_health.reset_memory()
        provider_router.invalidate_role_cache()

        self._now = FIXED_NOW
        self._kp_patch = mock.patch.object(key_pool, "_now", side_effect=lambda: self._now)
        self._mh_patch = mock.patch.object(model_health, "_now", side_effect=lambda: self._now)
        self._kp_patch.start()
        self._mh_patch.start()
        self.addCleanup(self._kp_patch.stop)
        self.addCleanup(self._mh_patch.stop)

        self._net_patches = [
            mock.patch.object(socket, "create_connection", side_effect=_block_network),
            mock.patch.object(http.client.HTTPConnection, "connect", side_effect=_block_network),
            mock.patch.object(http.client.HTTPSConnection, "connect", side_effect=_block_network),
            mock.patch.object(urllib.request, "urlopen", side_effect=_block_network),
            mock.patch.object(httpx.HTTPTransport, "handle_request", side_effect=_block_network),
            mock.patch.object(httpx.AsyncHTTPTransport, "handle_async_request", side_effect=_block_network),
        ]
        for patcher in self._net_patches:
            patcher.start()
            self.addCleanup(patcher.stop)

        self._auth_patch = mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "1"})
        self._auth_patch.start()
        self.addCleanup(self._auth_patch.stop)

        self.client = TestClient(main.app)

    def _assert_no_secret_leak(self, payload: dict) -> None:
        raw = json.dumps(payload)
        for secret in ALL_SECRETS:
            self.assertNotIn(secret, raw)
            self.assertNotIn(secret[-4:], raw)

    def _seed_gemini_key(self, value: str = SECRET_GEMINI_1, extra: list[str] | None = None) -> None:
        secret_store.put("gemini_api_key", value)
        db.execute("UPDATE providers SET api_key_ref = 'env:GEMINI_API_KEY', enabled = 1 WHERE id = 'gemini'")
        if extra is not None:
            provider_router.set_extra_keys("gemini", extra)

    def _seed_anthropic(self, *, enabled: bool = True, key: str | None = SECRET_ANTHROPIC, model_id: str = "claude-sonnet-4-5") -> None:
        if key is not None:
            secret_store.put("anthropic_api_key", key)
        provider_router.upsert_provider(
            "anthropic",
            "anthropic",
            "Anthropic",
            base_url="https://api.anthropic.com",
            api_key_ref="secret:anthropic_api_key",
            enabled=enabled,
        )
        provider_router.upsert_model(model_id, "anthropic", model_id, {})

    def _seed_gemini_model(self, model_id: str = "gemini-3.5-flash-lite") -> None:
        provider_router.upsert_model(model_id, "gemini", model_id, {})

    def _get(self, **params) -> dict:
        resp = self.client.get("/api/readiness", params=params)
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        self._assert_no_secret_leak(data)
        return data

    def test_not_in_remote_allowlist(self) -> None:
        self.assertFalse(remote_access.is_allowed("GET", "/api/readiness"))

    def test_ready_default_and_configured_roles(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        self._seed_anthropic()
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "claude-sonnet-4-5"])
        provider_router.set_role_route("custom_eval", ["claude-sonnet-4-5"])

        data = self._get()
        self.assertEqual(data["overall"], "ready")
        self.assertEqual(data["budget"]["state"], "none")
        self.assertFalse(data["budget"]["affects_chat"])
        self.assertFalse(data["budget"]["affects_automation"])
        self.assertEqual(data["warnings"], [])
        self.assertIsNone(data["conversation"])
        self.assertIn("agent_step", data["roles"])
        self.assertIn("vision", data["roles"])
        self.assertIn("decide", data["roles"])
        self.assertIn("custom_eval", data["roles"])

        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "ready")
        self.assertEqual(agent["primary_model"], "gemini-3.5-flash-lite")
        self.assertEqual(agent["primary_provider"], "gemini")
        self.assertIsNone(agent["primary_issue"])
        self.assertEqual(agent["ready_model"], "gemini-3.5-flash-lite")
        self.assertEqual(agent["ready_provider"], "gemini")
        self.assertIsNone(agent["next_ready_at"])
        self.assertIsNone(agent["ready_in_seconds"])
        self.assertEqual(agent["issues"], [])

    def test_degraded_primary_cooldown_backup_ready(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        self._seed_anthropic()
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "claude-sonnet-4-5"])
        key_pool.cooldown("gemini", "env:GEMINI_API_KEY", 42, model_id="gemini-3.5-flash-lite")

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "degraded")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "degraded")
        self.assertEqual(agent["primary_model"], "gemini-3.5-flash-lite")
        self.assertEqual(agent["primary_issue"], "all_keys_cooldown")
        self.assertEqual(agent["ready_model"], "claude-sonnet-4-5")
        self.assertEqual(agent["ready_provider"], "anthropic")
        self.assertEqual(agent["ready_in_seconds"], 42)
        expected_at = datetime.fromtimestamp(FIXED_NOW + 42, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.assertEqual(agent["next_ready_at"], expected_at)
        self.assertEqual(len(agent["issues"]), 1)
        self.assertEqual(agent["issues"][0]["code"], "all_keys_cooldown")
        self.assertEqual(agent["issues"][0]["severity"], "warning")
        self.assertEqual(agent["issues"][0]["provider_id"], "gemini")
        self.assertEqual(agent["issues"][0]["provider_name"], "Google Gemini")
        self.assertEqual(agent["issues"][0]["model_id"], "gemini-3.5-flash-lite")
        self.assertEqual(agent["issues"][0]["ready_in_seconds"], 42)
        self.assertEqual(agent["issues"][0]["next_ready_at"], expected_at)

    def test_no_key_blocked(self) -> None:
        db.execute("UPDATE providers SET api_key_ref = 'env:MISSING_TEST_KEY', enabled = 1 WHERE id = 'gemini'")
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite"])

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "blocked")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "blocked")
        self.assertEqual(agent["primary_issue"], "no_key")
        self.assertIsNone(agent["ready_model"])
        self.assertEqual(agent["issues"][0]["severity"], "error")

    def test_all_keys_disabled_blocked(self) -> None:
        secret_store.put("gemini_k_2", SECRET_GEMINI_2)
        self._seed_gemini_key(SECRET_GEMINI_1, extra=["secret:gemini_k_2"])
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite"])
        key_pool.disable("gemini", "env:GEMINI_API_KEY", "auth_401", error_code=401)
        key_pool.disable("gemini", "secret:gemini_k_2", "auth_401", error_code=401)

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "blocked")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "blocked")
        self.assertEqual(agent["primary_issue"], "all_keys_disabled")
        self.assertEqual(agent["issues"][0]["severity"], "error")

    def test_all_keys_cooldown_picks_earliest_and_does_not_mutate_rotation(self) -> None:
        secret_store.put("gemini_k_2", SECRET_GEMINI_2)
        self._seed_gemini_key(SECRET_GEMINI_1, extra=["secret:gemini_k_2"])
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite"])
        key_pool.cooldown("gemini", "env:GEMINI_API_KEY", 120)
        key_pool.cooldown("gemini", "secret:gemini_k_2", 35)

        before_rot = dict(key_pool._rotation)
        data = self._get(role="agent_step")
        self.assertEqual(dict(key_pool._rotation), before_rot)

        self.assertEqual(data["overall"], "blocked")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "blocked")
        self.assertEqual(agent["primary_issue"], "all_keys_cooldown")
        self.assertEqual(agent["ready_in_seconds"], 35)
        expected_at = datetime.fromtimestamp(FIXED_NOW + 35, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.assertEqual(agent["next_ready_at"], expected_at)

    def test_daily_limit_reached_blocked(self) -> None:
        self._seed_gemini_key()
        db.execute("UPDATE providers SET daily_request_limit = 5 WHERE id = 'gemini'")
        db.execute(
            "INSERT INTO provider_usage (provider_id, day, requests) VALUES ('gemini', ?, 5)",
            (provider_router.today(),),
        )
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite"])

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "blocked")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "blocked")
        self.assertEqual(agent["primary_issue"], "daily_limit_reached")
        self.assertIsNotNone(agent["next_ready_at"])
        self.assertGreater(agent["ready_in_seconds"], 0)

    def test_budget_exceeded_non_blocking_warning_k31b3_option_a(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite"])

        app_settings.update_settings({"max_usd_per_month": 10.0})
        usage_calls.record(
            day=provider_router.today(),
            provider_id="gemini",
            model_id="gemini-3.5-flash-lite",
            input_tokens=1000,
            output_tokens=1000,
            cached=0,
            written=0,
            cost_usd=12.5,
        )

        self.assertEqual(budget_guard.status()["state"], "over")
        data = self._get()
        self.assertEqual(data["overall"], "ready")
        self.assertEqual(data["roles"]["agent_step"]["status"], "ready")
        self.assertEqual(data["budget"]["state"], "over")
        self.assertEqual(data["budget"]["spent_usd"], 12.5)
        self.assertEqual(data["budget"]["limit_usd"], 10.0)
        self.assertEqual(data["budget"]["pct"], 125)
        self.assertFalse(data["budget"]["affects_chat"])
        self.assertTrue(data["budget"]["affects_automation"])
        self.assertEqual(len(data["warnings"]), 1)
        warn = data["warnings"][0]
        self.assertEqual(warn["code"], "budget_exceeded")
        self.assertEqual(warn["severity"], "warning")
        self.assertFalse(warn["affects_chat"])
        self.assertTrue(warn["affects_automation"])

    def test_circuit_open_all_models_and_earliest_open_until(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        self._seed_anthropic()
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "claude-sonnet-4-5"])

        # Open claude with 60s transient backoff, gemini with 900s unavailable open.
        for _ in range(model_health.FAILURE_THRESHOLD):
            model_health.record_failure("claude-sonnet-4-5", "transient", error_code=503)
        model_health.record_failure("gemini-3.5-flash-lite", "model_unavailable", error_code=404)

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "blocked")
        agent = data["roles"]["agent_step"]
        self.assertEqual(agent["status"], "blocked")
        self.assertEqual(agent["primary_issue"], "circuit_open")
        expected_earliest = datetime.fromtimestamp(FIXED_NOW + 60, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.assertEqual(agent["next_ready_at"], expected_earliest)
        self.assertEqual(agent["ready_in_seconds"], 60)
        self.assertIn("open_until", agent["issues"][0])
        self.assertIn("open_until", agent["issues"][1])

        # Advance past open_until: readiness MUST stay read-only and NOT transition DB row to half_open.
        self._now = FIXED_NOW + 120
        self.assertEqual(model_health.get("claude-sonnet-4-5")["state"], "open")
        after = self._get(role="agent_step")
        self.assertEqual(after["roles"]["agent_step"]["status"], "degraded")
        self.assertEqual(after["roles"]["agent_step"]["ready_model"], "claude-sonnet-4-5")
        self.assertEqual(model_health.get("claude-sonnet-4-5")["state"], "open")

    def test_provider_disabled_blocked_and_degraded(self) -> None:
        self._seed_gemini_key()
        db.execute("UPDATE providers SET enabled = 0 WHERE id = 'gemini'")
        self._seed_gemini_model("gemini-3.5-flash-lite")
        self._seed_anthropic(enabled=False)
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "claude-sonnet-4-5"])

        blocked = self._get(role="agent_step")
        self.assertEqual(blocked["overall"], "blocked")
        self.assertEqual(blocked["roles"]["agent_step"]["primary_issue"], "provider_disabled")
        self.assertEqual(blocked["roles"]["agent_step"]["issues"][0]["severity"], "error")

        db.execute("UPDATE providers SET enabled = 1 WHERE id = 'anthropic'")
        degraded = self._get(role="agent_step")
        self.assertEqual(degraded["overall"], "degraded")
        self.assertEqual(degraded["roles"]["agent_step"]["primary_issue"], "provider_disabled")
        self.assertEqual(degraded["roles"]["agent_step"]["ready_model"], "claude-sonnet-4-5")

    def test_local_provider_ready_without_key(self) -> None:
        provider_router.upsert_provider(
            "ollama",
            "openai_compat",
            "Ollama",
            base_url="http://127.0.0.1:11434/v1",
            api_key_ref=None,
            enabled=True,
        )
        provider_router.upsert_model("llama3.2", "ollama", "llama3.2", {})
        provider_router.set_role_route("agent_step", ["llama3.2"])

        data = self._get(role="agent_step")
        self.assertEqual(data["overall"], "ready")
        self.assertEqual(data["roles"]["agent_step"]["status"], "ready")
        self.assertEqual(data["roles"]["agent_step"]["ready_provider"], "ollama")

    def test_conversation_model_override_states(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        self._seed_anthropic()
        provider_router.upsert_provider(
            "openai",
            "openai_compat",
            "OpenAI",
            base_url="https://api.openai.com/v1",
            api_key_ref="secret:openai_api_key",
            enabled=True,
        )
        secret_store.put("openai_api_key", SECRET_OPENAI)
        provider_router.upsert_model("gpt-4o-mini", "openai", "gpt-4o-mini", {})
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "claude-sonnet-4-5"])

        now_iso = db.now_iso()
        db.execute(
            "INSERT INTO conversations (id, model_override, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("conv-ov", "gpt-4o-mini", now_iso, now_iso),
        )
        db.execute(
            "INSERT INTO conversations (id, model_override, created_at, updated_at) VALUES (?, NULL, ?, ?)",
            ("conv-plain", now_iso, now_iso),
        )

        # Override healthy while agent_step primary cooling down -> conversation stays ready.
        key_pool.cooldown("gemini", "env:GEMINI_API_KEY", 60)
        data = self._get(conversation_id="conv-ov")
        self.assertEqual(data["conversation"]["id"], "conv-ov")
        self.assertEqual(data["conversation"]["model_override"], "gpt-4o-mini")
        self.assertEqual(data["conversation"]["status"], "ready")
        self.assertEqual(data["conversation"]["ready_model"], "gpt-4o-mini")

        # Override cooling down while role backup (claude) ready -> conversation degraded (K31b-2 Opsi A).
        key_pool.cooldown("openai", "secret:openai_api_key", 25)
        data2 = self._get(conversation_id="conv-ov")
        self.assertEqual(data2["conversation"]["status"], "degraded")
        self.assertEqual(data2["conversation"]["primary_issue"], "all_keys_cooldown")
        self.assertEqual(data2["conversation"]["ready_model"], "claude-sonnet-4-5")
        self.assertEqual(data2["conversation"]["ready_in_seconds"], 25)

        # All providers in chain disabled -> conversation blocked and overall blocked.
        key_pool.disable("anthropic", "secret:anthropic_api_key", "auth_401", error_code=401)
        data3 = self._get(conversation_id="conv-ov")
        self.assertEqual(data3["conversation"]["status"], "blocked")
        self.assertEqual(data3["overall"], "blocked")

        # Conversation without override reports model_override=None.
        plain = self._get(conversation_id="conv-plain")
        self.assertEqual(plain["conversation"]["id"], "conv-plain")
        self.assertIsNone(plain["conversation"]["model_override"])

        # Unknown conversation_id returns null and does NOT create a row.
        missing = self._get(conversation_id="conv-does-not-exist")
        self.assertIsNone(missing["conversation"])
        self.assertIsNone(db.row("SELECT id FROM conversations WHERE id = 'conv-does-not-exist'"))

    def test_invalid_role_query_returns_400(self) -> None:
        resp = self.client.get("/api/readiness", params={"role": "BAD!ROLE"})
        self.assertEqual(resp.status_code, 400)

    def test_direct_readiness_blocks_all_sockets(self) -> None:
        self._seed_gemini_key()
        self._seed_gemini_model("gemini-3.5-flash-lite")
        provider_router.upsert_provider(
            "ollama",
            "openai_compat",
            "Ollama",
            base_url="http://127.0.0.1:11434/v1",
            api_key_ref=None,
            enabled=True,
        )
        provider_router.upsert_model("llama3.2", "ollama", "llama3.2", {})
        provider_router.set_role_route("agent_step", ["gemini-3.5-flash-lite", "llama3.2"])
        with mock.patch.object(socket.socket, "connect", side_effect=_block_network):
            data = provider_admin.readiness()
        self._assert_no_secret_leak(data)
        self.assertEqual(data["overall"], "ready")


if __name__ == "__main__":
    unittest.main()
