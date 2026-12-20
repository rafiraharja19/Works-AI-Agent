"""Fase 31b.5: parser header rate-limit, persistensi provider_rate_limits, hook adapter, dan GET /api/usage/limits."""

from __future__ import annotations

import json
import os
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import mock

import httpx
from fastapi.testclient import TestClient
from google.genai.errors import APIError

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import key_pool
    import main
    import provider_router
    import secret_store
    from providers import messages as msg
    from providers.anthropic import AnthropicAdapter
    from providers.base import TurnRequest
    from providers.common import (
        RateLimitSnapshot,
        RateLimitWindow,
        format_utc_iso,
        parse_rate_limit_headers,
        parse_reset_time,
        parse_retry_after,
    )
    from providers.errors import ProviderError
    from providers.gemini import GeminiAdapter, parse_gemini_rate_limit_error
    from providers.openai_compat import OpenAICompatAdapter
    from routers import usage as usage_router
    from store import db, rate_limits

FIXED_NOW = datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc)
USER_MSG = [msg.message("user", [msg.text_part("hai")])]
RAW_SECRET = "sk-LIVE-SUPER-SECRET-TOKEN-9988"


def _sse(*events: dict | str) -> bytes:
    lines = []
    for data in events:
        lines.append("data: " + (data if isinstance(data, str) else json.dumps(data)))
        lines.append("")
    return ("\n".join(lines) + "\n").encode()


def _make_api_error(code: int, message: str, *, status: str = "RESOURCE_EXHAUSTED", details: object = None, headers: dict | None = None) -> APIError:
    resp = SimpleNamespace(status_code=code, headers=headers or {})
    body = {"error": {"code": code, "message": message, "status": status, "details": details or []}}
    return APIError(code, body, response=resp)


class RetryAfterAndResetParserTests(unittest.TestCase):
    def test_parse_retry_after_three_formats_and_invalid(self) -> None:
        self.assertEqual(parse_retry_after("30", now=FIXED_NOW), 30.0)
        self.assertEqual(parse_retry_after("1.5", now=FIXED_NOW), 1.5)
        self.assertEqual(parse_retry_after("6m0s", now=FIXED_NOW), 360.0)
        self.assertEqual(parse_retry_after("42s", now=FIXED_NOW), 42.0)
        self.assertEqual(parse_retry_after("500ms", now=FIXED_NOW), 1.0)  # clamped min 1s
        self.assertEqual(parse_retry_after("500ms", now=FIXED_NOW, clamp=False), 0.5)
        self.assertEqual(parse_retry_after("2h15m30s", now=FIXED_NOW), 8130.0)
        http_date = "Sun, 20 Dec 2026 12:02:00 GMT"
        self.assertEqual(parse_retry_after(http_date, now=FIXED_NOW), 120.0)
        for bad in (None, "", "0", "-5", "abc", True, float("nan")):
            self.assertIsNone(parse_retry_after(bad, now=FIXED_NOW))

    def test_parse_reset_time_distinguishes_formats_without_24h_clamp(self) -> None:
        self.assertEqual(parse_reset_time("6m0s", now=FIXED_NOW), format_utc_iso(FIXED_NOW + timedelta(seconds=360)))
        self.assertEqual(parse_reset_time("2d", now=FIXED_NOW), format_utc_iso(FIXED_NOW + timedelta(days=2)))
        epoch_sec = 1797768600
        self.assertEqual(parse_reset_time(str(epoch_sec), now=FIXED_NOW), format_utc_iso(datetime.fromtimestamp(epoch_sec, tz=timezone.utc)))
        epoch_ms = epoch_sec * 1000 + 250
        self.assertEqual(parse_reset_time(str(epoch_ms), now=FIXED_NOW), format_utc_iso(datetime.fromtimestamp(epoch_ms / 1000.0, tz=timezone.utc)))
        self.assertEqual(parse_reset_time("2026-12-20T12:30:00Z", now=FIXED_NOW), format_utc_iso(FIXED_NOW + timedelta(minutes=30)))
        self.assertEqual(parse_reset_time("Sun, 20 Dec 2026 12:05:00 GMT", now=FIXED_NOW), format_utc_iso(FIXED_NOW + timedelta(minutes=5)))
        self.assertIsNone(parse_reset_time("-1", now=FIXED_NOW))
        self.assertIsNone(parse_reset_time("bogus", now=FIXED_NOW))


class HeaderParserTests(unittest.TestCase):
    def test_openai_and_groq_headers(self) -> None:
        snap = parse_rate_limit_headers(
            {
                "x-ratelimit-limit-requests": "100",
                "x-ratelimit-remaining-requests": "15",
                "x-ratelimit-reset-requests": "6m0s",
                "x-ratelimit-limit-tokens": "60000",
                "x-ratelimit-remaining-tokens": "12000",
                "x-ratelimit-reset-tokens": "45s",
            },
            now=FIXED_NOW,
        )
        by_kind = {w.window: w for w in snap.windows}
        self.assertEqual(set(by_kind), {"requests_rpm", "tokens_tpm"})
        req = by_kind["requests_rpm"]
        self.assertEqual((req.status, req.limit, req.remaining, req.source), ("known", 100, 15, "header"))
        self.assertEqual(req.reset_at, format_utc_iso(FIXED_NOW + timedelta(minutes=6)))
        tok = by_kind["tokens_tpm"]
        self.assertEqual((tok.status, tok.limit, tok.remaining), ("known", 60000, 12000))
        self.assertEqual(tok.reset_at, format_utc_iso(FIXED_NOW + timedelta(seconds=45)))

    def test_openrouter_ms_and_second_epoch(self) -> None:
        epoch_sec = 1797768900
        snap_ms = parse_rate_limit_headers(
            {
                "x-ratelimit-limit": "50",
                "x-ratelimit-remaining": "10",
                "x-ratelimit-reset": str(epoch_sec * 1000),
            },
            now=FIXED_NOW,
        )
        self.assertEqual(len(snap_ms.windows), 1)
        w = snap_ms.windows[0]
        self.assertEqual((w.window, w.status, w.limit, w.remaining), ("requests_window", "known", 50, 10))
        self.assertEqual(w.reset_at, format_utc_iso(datetime.fromtimestamp(epoch_sec, tz=timezone.utc)))

        snap_s = parse_rate_limit_headers(
            {"x-ratelimit-limit": "50", "x-ratelimit-remaining": "0", "x-ratelimit-reset": str(epoch_sec)},
            now=FIXED_NOW,
        )
        self.assertEqual(snap_s.windows[0].reset_at, format_utc_iso(datetime.fromtimestamp(epoch_sec, tz=timezone.utc)))

    def test_anthropic_headers_and_input_tokens_fallback(self) -> None:
        snap = parse_rate_limit_headers(
            {
                "anthropic-ratelimit-requests-limit": "50",
                "anthropic-ratelimit-requests-remaining": "40",
                "anthropic-ratelimit-requests-reset": "2026-12-20T12:01:00Z",
                "anthropic-ratelimit-input-tokens-limit": "40000",
                "anthropic-ratelimit-input-tokens-remaining": "5000",
                "anthropic-ratelimit-input-tokens-reset": "2026-12-20T12:01:30Z",
            },
            provider_hint="anthropic",
            now=FIXED_NOW,
        )
        by_kind = {w.window: w for w in snap.windows}
        self.assertEqual(set(by_kind), {"requests_rpm", "tokens_tpm"})
        self.assertEqual(by_kind["requests_rpm"].reset_at, format_utc_iso(FIXED_NOW + timedelta(minutes=1)))
        self.assertEqual((by_kind["tokens_tpm"].limit, by_kind["tokens_tpm"].remaining), (40000, 5000))
        self.assertEqual(by_kind["tokens_tpm"].reset_at, format_utc_iso(FIXED_NOW + timedelta(seconds=90)))

    def test_missing_headers_stay_unknown_never_zero(self) -> None:
        for hint in ("", "gemini", "anthropic"):
            snap = parse_rate_limit_headers({}, provider_hint=hint, status_code=200, now=FIXED_NOW)
            self.assertEqual(len(snap.windows), 1)
            w = snap.windows[0]
            self.assertEqual((w.status, w.limit, w.remaining, w.reset_at, w.source), ("unknown", None, None, None, "unknown"))

    def test_429_retry_after_only_fallback(self) -> None:
        snap = parse_rate_limit_headers({"retry-after": "30"}, status_code=429, now=FIXED_NOW)
        self.assertEqual(len(snap.windows), 1)
        w = snap.windows[0]
        self.assertEqual((w.status, w.limit, w.remaining, w.source), ("known", None, 0, "header"))
        self.assertEqual(w.reset_at, format_utc_iso(FIXED_NOW + timedelta(seconds=30)))

    def test_gemini_retry_info_and_quota_failure_windows(self) -> None:
        exc_rpd = _make_api_error(
            429,
            "quota exceeded",
            details=[
                {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "42s"},
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [
                        {"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier", "quotaValue": "20"},
                        {"quotaId": "GenerateContentInputTokensPerModelPerMinute-FreeTier", "quotaValue": "250000"},
                    ],
                },
            ],
        )
        snap = parse_gemini_rate_limit_error(exc_rpd, now=FIXED_NOW)
        by_kind = {w.window: w for w in snap.windows}
        self.assertEqual(set(by_kind), {"requests_rpd", "tokens_tpm"})
        self.assertEqual((by_kind["requests_rpd"].limit, by_kind["requests_rpd"].remaining, by_kind["requests_rpd"].source), (20, 0, "error_body"))
        self.assertEqual(by_kind["requests_rpd"].reset_at, format_utc_iso(FIXED_NOW + timedelta(seconds=42)))
        self.assertEqual(by_kind["tokens_tpm"].limit, 250000)

        # Tanpa RetryInfo/QuotaFailure/header tetap unknown (bukan 0)
        exc_bare = _make_api_error(429, "rate limited", details=[])
        bare_snap = parse_gemini_rate_limit_error(exc_bare, now=FIXED_NOW)
        self.assertEqual(bare_snap.windows[0].status, "unknown")
        self.assertIsNone(bare_snap.windows[0].remaining)


class AdapterHookTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        self.addCleanup(key_pool.reset_memory)
        self.prev_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, self.prev_backend)

    def test_openai_compat_emits_on_2xx_and_429_generate_and_stream(self) -> None:
        seen: list[RateLimitSnapshot] = []
        headers_200 = {"x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": "80", "x-ratelimit-reset-requests": "6m0s"}
        headers_429 = {"x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": "0", "retry-after": "15"}
        calls = [0]

        def handler(request: httpx.Request) -> httpx.Response:
            calls[0] += 1
            if calls[0] == 1:
                return httpx.Response(200, headers=headers_200, json={"model": "m", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}]})
            if calls[0] == 2:
                return httpx.Response(429, headers=headers_429, json={"error": {"message": "limit"}})
            if calls[0] == 3:
                return httpx.Response(200, headers={**headers_200, "content-type": "text/event-stream"}, content=_sse({"choices": [{"delta": {"content": "hi"}}]}, "[DONE]"))
            return httpx.Response(429, headers=headers_429, json={"error": {"message": "limit"}})

        adapter = OpenAICompatAdapter("https://api.example.com/v1", lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)), on_rate_limit=seen.append)
        adapter.generate(TurnRequest(model="m", messages=USER_MSG))
        with self.assertRaises(ProviderError):
            adapter.generate(TurnRequest(model="m", messages=USER_MSG))
        list(adapter.stream(TurnRequest(model="m", messages=USER_MSG)))
        with self.assertRaises(ProviderError):
            list(adapter.stream(TurnRequest(model="m", messages=USER_MSG)))
        self.assertEqual(len(seen), 4)
        self.assertEqual([s.windows[0].remaining for s in seen], [80, 0, 80, 0])

    def test_anthropic_emits_on_2xx_and_429(self) -> None:
        seen: list[RateLimitSnapshot] = []
        headers = {
            "anthropic-ratelimit-requests-limit": "50",
            "anthropic-ratelimit-requests-remaining": "5",
            "anthropic-ratelimit-requests-reset": "2026-12-20T12:10:00Z",
        }
        calls = [0]

        def handler(request: httpx.Request) -> httpx.Response:
            calls[0] += 1
            if calls[0] == 1:
                return httpx.Response(200, headers=headers, json={"model": "c", "content": [{"type": "text", "text": "ok"}], "stop_reason": "end_turn"})
            return httpx.Response(429, headers={**headers, "anthropic-ratelimit-requests-remaining": "0"}, json={"error": {"type": "rate_limit_error", "message": "limit"}})

        adapter = AnthropicAdapter(lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)), on_rate_limit=seen.append)
        adapter.generate(TurnRequest(model="c", messages=USER_MSG))
        with self.assertRaises(ProviderError):
            adapter.generate(TurnRequest(model="c", messages=USER_MSG))
        self.assertEqual([s.windows[0].remaining for s in seen], [5, 0])

    def test_gemini_200_unknown_does_not_overwrite_known_and_callback_failure_is_failsafe(self) -> None:
        # Simpan snapshot known dulu
        known = RateLimitSnapshot(
            windows=(RateLimitWindow(window="requests_rpm", status="known", limit=15, remaining=0, reset_at=format_utc_iso(FIXED_NOW + timedelta(minutes=1)), source="error_body"),),
            source="error_body",
        )
        rate_limits.upsert_rate_limit_snapshot("gemini", "env:GEMINI_API_KEY", known, observed_at=format_utc_iso(FIXED_NOW))

        # Respons Gemini 200 tanpa header -> emit unknown -> tidak menimpa known
        fake_response = SimpleNamespace(text="halo", candidates=[])
        models = SimpleNamespace(generate_content=lambda **kw: fake_response, generate_content_stream=lambda **kw: iter([fake_response]))
        adapter = GeminiAdapter(
            lambda: SimpleNamespace(models=models),
            on_rate_limit=lambda snap: rate_limits.upsert_rate_limit_snapshot("gemini", "env:GEMINI_API_KEY", snap),
        )
        adapter.generate(TurnRequest(model="gemini-3.5-flash", messages=USER_MSG))
        rows = rate_limits.list_rate_limits("gemini")
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["status"], rows[0]["limit_value"], rows[0]["remaining_value"]), ("known", 15, 0))

        # Stream dengan callback melempar error tidak boleh merusak stream
        def boom(_snap: RateLimitSnapshot) -> None:
            raise RuntimeError(RAW_SECRET)

        safe_adapter = GeminiAdapter(lambda: SimpleNamespace(models=models), on_rate_limit=boom)
        self.assertEqual("".join(d.text or "" for d in safe_adapter.stream(TurnRequest(model="gemini-3.5-flash", messages=USER_MSG))), "halo")

    def test_router_hook_persists_local_provider_unknown(self) -> None:
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://127.0.0.1:11434/v1", api_key_ref=None)
        provider_router.upsert_model("llama3", "ollama")

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"model": "llama3", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}]})

        fake_client = httpx.Client(transport=httpx.MockTransport(handler))
        with mock.patch("providers.common._shared_clients", {120.0: fake_client}):
            adapter = provider_router.adapter_for_model("llama3")
            res = adapter.generate(TurnRequest(model="llama3", messages=USER_MSG))
        self.assertEqual(res.text, "ok")
        rows = rate_limits.list_rate_limits("ollama")
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["key_ref"], rows[0]["status"], rows[0]["limit_value"], rows[0]["remaining_value"]), ("__default__", "unknown", None, None))


class UsageLimitsEndpointAndSecurityTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        self.addCleanup(key_pool.reset_memory)
        self.prev_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, self.prev_backend)
        self.client = TestClient(main.app)

    def test_unknown_stale_warning_80_local_daily_cooldown_and_no_secret_leak(self) -> None:
        secret_store.put("groq_primary", RAW_SECRET)
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.com/openai/v1", api_key_ref="secret:groq_primary", daily_request_limit=10)
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://127.0.0.1:11434/v1", api_key_ref=None)
        provider_router.upsert_provider("off", "openai_compat", "Disabled", base_url="https://off.test/v1", api_key_ref="env:OFF_KEY", enabled=False)

        # Pemakaian harian lokal 8/10 = 80% -> warning_80=True
        day_str = FIXED_NOW.strftime("%Y-%m-%d")
        db.execute("INSERT INTO provider_usage (provider_id, day, requests) VALUES ('groq', ?, 8)", (day_str,))

        # RPM 85% dipakai dan reset masih di masa depan -> warning_80=True, stale=False
        fresh_reset = format_utc_iso(FIXED_NOW + timedelta(minutes=5))
        # TPM 95% dipakai tapi reset sudah lewat -> stale=True, warning_80=False
        stale_reset = format_utc_iso(FIXED_NOW - timedelta(seconds=10))
        rate_limits.upsert_rate_limit_snapshot(
            "groq",
            "secret:groq_primary",
            RateLimitSnapshot(
                windows=(
                    RateLimitWindow(window="requests_rpm", status="known", limit=100, remaining=15, reset_at=fresh_reset, source="header"),
                    RateLimitWindow(window="tokens_tpm", status="known", limit=1000, remaining=50, reset_at=stale_reset, source="header"),
                ),
                source="header",
            ),
            observed_at=format_utc_iso(FIXED_NOW),
        )
        # Cooldown pada kunci groq
        key_pool.cooldown("groq", "secret:groq_primary", 120, reason="rate_limited", error_code=429)

        snap = usage_router.limits_snapshot(now=FIXED_NOW)
        providers = {p["id"]: p for p in snap["providers"]}
        self.assertNotIn("off", providers)
        self.assertIn("groq", providers)
        self.assertIn("ollama", providers)

        # Ollama tanpa header -> unknown, bukan 0
        ollama_win = providers["ollama"]["windows"][0]
        self.assertEqual((ollama_win["status"], ollama_win["limit"], ollama_win["remaining"], ollama_win["used_pct"], ollama_win["reset_at"], ollama_win["stale"], ollama_win["warning_80"]), ("unknown", None, None, None, None, False, False))

        # Groq windows + local_daily + key cooldown_until/hint
        groq_wins = {w["window"]: w for w in providers["groq"]["windows"]}
        self.assertEqual((groq_wins["requests_rpm"]["used_pct"], groq_wins["requests_rpm"]["stale"], groq_wins["requests_rpm"]["warning_80"]), (85.0, False, True))
        self.assertEqual((groq_wins["tokens_tpm"]["used_pct"], groq_wins["tokens_tpm"]["stale"], groq_wins["tokens_tpm"]["warning_80"]), (95.0, True, False))
        self.assertEqual((groq_wins["local_daily"]["limit"], groq_wins["local_daily"]["remaining"], groq_wins["local_daily"]["used_pct"], groq_wins["local_daily"]["warning_80"]), (10, 2, 80.0, True))
        groq_key = providers["groq"]["keys"][0]
        self.assertEqual(groq_key["ref"], "secret:groq_primary")
        self.assertEqual(groq_key["hint"], f"…{RAW_SECRET[-4:]}")
        self.assertEqual(groq_key["key_state"], "cooldown")
        self.assertIsNotNone(groq_key["cooldown_until"])

        # HTTP endpoint + negatif kebocoran rahasia
        resp = self.client.get("/api/usage/limits")
        self.assertEqual(resp.status_code, 200)
        self.assertNotIn(RAW_SECRET, resp.text)
        self.assertNotIn(RAW_SECRET, str(rate_limits.list_rate_limits()))

    def test_raw_key_rejected_by_store_and_sqlite_check(self) -> None:
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.com/openai/v1", api_key_ref="secret:groq_primary")
        snap = RateLimitSnapshot(windows=(RateLimitWindow(window="requests_rpm", status="unknown"),))
        with self.assertRaises(ValueError):
            rate_limits.upsert_rate_limit_snapshot("groq", RAW_SECRET, snap)
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO provider_rate_limits (provider_id, key_ref, window_kind, status, source) "
                "VALUES ('groq', ?, 'requests_rpm', 'unknown', 'unknown')",
                (RAW_SECRET,),
            )


if __name__ == "__main__":
    unittest.main()
