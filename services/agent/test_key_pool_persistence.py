"""Fase 31b.1 🔒: persistensi cooldown key_pool, klasifikasi galat 5 kategori, parser Retry-After 3 format,
Gemini APIError -> ProviderError + RetryInfo, perbaikan kunci tunggal + cooldown_model (Opsi B), dan tes negatif keamanan."""

from __future__ import annotations

import json
import os
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import mock

import httpx
from google.genai.errors import ClientError

import gemini_client
import key_pool
import model_health
import provider_router
import secret_store
from providers import messages as msg
from providers.base import TurnRequest
from providers.common import RETRY_AFTER_MAX_SECONDS, RETRY_AFTER_MIN_SECONDS, parse_retry_after
from providers.errors import ProviderError, classify_error, upstream_diagnostic
from providers.gemini import GeminiAdapter, map_api_error
from providers.openai_compat import OpenAICompatAdapter
from store import audit, db

OK_REPLY = {
    "model": "m",
    "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}],
    "usage": {"prompt_tokens": 2, "completion_tokens": 1},
}


class ErrorClassificationAndRetryAfterTests(unittest.TestCase):
    def test_five_category_classification_and_no_raw_429_substring_false_positive(self) -> None:
        # quota
        self.assertEqual(classify_error(ProviderError("limit", status=429)), "quota")
        self.assertEqual(classify_error(RuntimeError("RESOURCE_EXHAUSTED")), "quota")
        self.assertEqual(classify_error(ProviderError("x", status=400, error_code="rate_limit_exceeded")), "quota")
        self.assertEqual(classify_error(ProviderError("x", status=400, error_type="rate_limit_error")), "quota")
        # Tidak ada false-positive dari substring mentah "429"
        self.assertEqual(classify_error(RuntimeError("request id 429123 failed on port 8429")), "permanent")

        # auth
        self.assertEqual(classify_error(ProviderError("unauth", status=401)), "auth")
        self.assertEqual(classify_error(ProviderError("no credit", status=402)), "auth")
        self.assertEqual(classify_error(ProviderError("blocked", status=403, upstream_reason="API_KEY_SERVICE_BLOCKED")), "auth")
        self.assertEqual(classify_error(ProviderError("API key not valid", status=400, upstream_reason="API_KEY_INVALID")), "auth")
        self.assertEqual(classify_error(ProviderError("bad", status=400, error_type="authentication_error")), "auth")

        # model_unavailable
        self.assertEqual(classify_error(ProviderError("missing", status=404)), "model_unavailable")
        self.assertEqual(classify_error(ProviderError("not found", status=404, upstream_status="NOT_FOUND")), "model_unavailable")
        self.assertEqual(classify_error(ProviderError("gone", status=400, error_code="model_decommissioned")), "model_unavailable")
        self.assertEqual(classify_error(ProviderError("models/foo is not supported for generateContent", status=400)), "model_unavailable")

        # transient
        for code in (500, 502, 503, 504, 520, 522, 524, 529):
            self.assertEqual(classify_error(ProviderError("down", status=code)), "transient", code)
        self.assertEqual(classify_error(ProviderError("busy", status=529, error_type="overloaded_error")), "transient")
        self.assertEqual(classify_error(TimeoutError("timed out")), "transient")
        self.assertEqual(classify_error(ConnectionError("reset")), "transient")

        # permanent
        self.assertEqual(classify_error(ProviderError("bad param", status=400)), "permanent")
        self.assertEqual(classify_error(ProviderError("User location is not supported", status=400)), "permanent")
        self.assertEqual(classify_error(ProviderError("region blocked", status=403, upstream_reason="SERVICE_DISABLED")), "permanent")
        self.assertEqual(classify_error(ProviderError("too large", status=413)), "permanent")
        self.assertEqual(classify_error(ProviderError("unprocessable", status=422)), "permanent")

    def test_parse_retry_after_three_formats_and_clamping(self) -> None:
        anchor = datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc)
        # 1. Angka detik + clamping [1s, 86400s]
        self.assertEqual(parse_retry_after("30", now=anchor), 30.0)
        self.assertEqual(parse_retry_after("1.5", now=anchor), 1.5)
        self.assertEqual(parse_retry_after("0.2", now=anchor), RETRY_AFTER_MIN_SECONDS)
        self.assertEqual(parse_retry_after("999999", now=anchor), RETRY_AFTER_MAX_SECONDS)
        self.assertIsNone(parse_retry_after("0", now=anchor))
        self.assertIsNone(parse_retry_after("-5", now=anchor))

        # 2. Go / protobuf duration
        self.assertEqual(parse_retry_after("6m0s", now=anchor), 360.0)
        self.assertEqual(parse_retry_after("42s", now=anchor), 42.0)
        self.assertEqual(parse_retry_after("500ms", now=anchor), RETRY_AFTER_MIN_SECONDS)
        self.assertEqual(parse_retry_after("500ms", now=anchor, clamp=False), 0.5)
        self.assertEqual(parse_retry_after("2h15m30s", now=anchor), 8130.0)
        self.assertEqual(parse_retry_after("3600.5s", now=anchor), 3600.5)
        self.assertEqual(parse_retry_after("2d", now=anchor), RETRY_AFTER_MAX_SECONDS)

        # 3. HTTP-date RFC 7231
        future_date = "Sun, 20 Dec 2026 12:02:30 GMT"
        self.assertEqual(parse_retry_after(future_date, now=anchor), 150.0)
        past_date = "Sun, 20 Dec 2026 11:59:00 GMT"
        self.assertIsNone(parse_retry_after(past_date, now=anchor))

        # Nilai sampah / non-string
        for bad in (None, "", "   ", "not-a-date", "NaN", "inf", True, False):
            self.assertIsNone(parse_retry_after(bad, now=anchor), repr(bad))

    def test_gemini_api_error_extracts_retry_info_and_header_without_leaking_secrets(self) -> None:
        secret = "AIzaSuperSecretKeyValue123456789012345"
        # RetryInfo protobuf duration di details[]
        err_retry_info = ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "message": f"Quota exceeded for key {secret}",
                    "status": "RESOURCE_EXHAUSTED",
                    "details": [
                        {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "42s"},
                    ],
                }
            },
        )
        mapped = map_api_error(err_retry_info)
        self.assertIsInstance(mapped, ProviderError)
        self.assertEqual((mapped.status_code, mapped.kind, mapped.retry_after), (429, "quota", 42.0))
        self.assertEqual(upstream_diagnostic(mapped), "http=429 status=RESOURCE_EXHAUSTED")
        self.assertNotIn(secret, str(mapped))

        # Header retry-after (HTTP-date) menang saat hadir
        anchor = datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc)
        resp = SimpleNamespace(headers={"retry-after": "Sun, 20 Dec 2026 12:03:00 GMT"}, status_code=429)
        err_hdr = ClientError(
            429,
            {"error": {"code": 429, "message": "Slow down", "status": "RESOURCE_EXHAUSTED"}},
            response=resp,
        )
        mapped_hdr = map_api_error(err_hdr, now=anchor)
        self.assertEqual(mapped_hdr.retry_after, 180.0)

        # GeminiAdapter.stream & generate membungkus APIError -> ProviderError
        models = mock.Mock()
        models.generate_content_stream.side_effect = err_retry_info
        models.generate_content.side_effect = err_retry_info
        adapter = GeminiAdapter(lambda: SimpleNamespace(models=models))
        req = TurnRequest(model="gemini-3.5-flash", messages=[msg.message("user", [msg.text_part("hai")])])
        with self.assertRaises(ProviderError) as ctx_s:
            list(adapter.stream(req))
        self.assertEqual((ctx_s.exception.kind, ctx_s.exception.retry_after), ("quota", 42.0))
        with self.assertRaises(ProviderError) as ctx_g:
            adapter.generate(req)
        self.assertEqual((ctx_g.exception.kind, ctx_g.exception.retry_after), ("quota", 42.0))


class KeyPoolPersistenceAndSingleKeyTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        model_health.reset_memory()
        self.addCleanup(key_pool.reset_memory)
        self.addCleanup(model_health.reset_memory)
        self.prev_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, self.prev_backend)

        self.clock = [datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc).timestamp()]
        p1 = mock.patch.object(key_pool, "_now", lambda: self.clock[0])
        p2 = mock.patch.object(model_health, "_now", lambda: self.clock[0])
        p1.start()
        p2.start()
        self.addCleanup(p1.stop)
        self.addCleanup(p2.stop)

        self.calls: list[tuple[str, str]] = []
        self.script: list[httpx.Response] = []

        def handler(request: httpx.Request) -> httpx.Response:
            key = request.headers.get("authorization", "").removeprefix("Bearer ")
            body = json.loads(request.content)
            self.calls.append((key, body["model"]))
            if self.script:
                return self.script.pop(0)
            return httpx.Response(200, json=OK_REPLY)

        p3 = mock.patch(
            "providers.openai_compat.build_client",
            lambda client, timeout: httpx.Client(transport=httpx.MockTransport(handler)),
        )
        p3.start()
        self.addCleanup(p3.stop)

        self.raw_secret = "sk-solo-SUPER-SECRET-987654321"
        secret_store.put("solo_key", self.raw_secret)
        provider_router.upsert_provider("solo", "openai_compat", "Solo", base_url="https://solo.test/v1", api_key_ref="secret:solo_key")
        provider_router.upsert_model("solo-a", "solo")
        provider_router.upsert_model("solo-b", "solo")
        provider_router.upsert_model("solo-c", "solo")

    def _call(self, model: str):
        adapter = provider_router.adapter_for_model(model)
        return adapter.generate(TurnRequest(model=model, messages=[msg.message("user", [msg.text_part("hai")])]))

    def test_single_key_429_persists_across_restart_blocks_same_model_allows_other_model_and_escalates(self) -> None:
        # 1. 429 pada solo-a (Retry-After: 6m0s = 360s) dicatat ke provider_key_state dengan cooldown_model='solo-a'
        self.script = [httpx.Response(429, headers={"Retry-After": "6m0s"}, json={"error": {"message": "rate limited"}})]
        with self.assertRaises(ProviderError) as ctx:
            self._call("solo-a")
        self.assertEqual((ctx.exception.status_code, ctx.exception.kind, ctx.exception.retry_after), (429, "quota", 360.0))

        row = db.row("SELECT * FROM provider_key_state WHERE provider_id = 'solo' AND ref = 'secret:solo_key'")
        self.assertIsNotNone(row)
        self.assertIsNone(row["disabled_reason"])
        self.assertIsNotNone(row["cooldown_until"])
        self.assertEqual(row["cooldown_model"], "solo-a")
        self.assertEqual(row["last_error_code"], 429)

        # 2. Simulasi restart: cache memori dikosongkan, SQLite tetap mempertahankan cooldown
        key_pool.reset_memory()
        self.clock[0] += 60.0  # sisa 300s
        self.assertAlmostEqual(key_pool.cooldown_remaining("solo", "secret:solo_key"), 300.0, delta=1.0)

        # public_keys tetap melaporkan state cooldown setelah restart
        prov_row = db.row("SELECT * FROM providers WHERE id = 'solo'")
        pub = key_pool.public_keys(prov_row, provider_router.resolve_secret)
        self.assertEqual(pub[0]["state"], "cooldown")
        self.assertEqual(pub[0]["cooldown_seconds"], 300)

        # 3. Panggilan ulang ke model SAMA (solo-a) pasca-restart diblokir tanpa HTTP
        self.calls.clear()
        with self.assertRaises(ProviderError) as blocked:
            self._call("solo-a")
        self.assertEqual((blocked.exception.status_code, blocked.exception.kind), (429, "quota"))
        self.assertEqual(self.calls, [])

        # 4. Fallback ke model BERBEDA (solo-b) pada 1 kunci LOLOS
        self.assertEqual(self._call("solo-b").text, "ok")
        self.assertEqual(self.calls, [(self.raw_secret, "solo-b")])

        # 5. 429 pada model kedua (solo-b) dengan Retry-After 10m (600s > sisa 300s) menaikkan ke cooldown tingkat provider (cooldown_model = NULL)
        self.calls.clear()
        self.script = [httpx.Response(429, headers={"Retry-After": "10m0s"}, json={"error": {"message": "limit 2"}})]
        with self.assertRaises(ProviderError):
            self._call("solo-b")
        row2 = db.row("SELECT * FROM provider_key_state WHERE provider_id = 'solo' AND ref = 'secret:solo_key'")
        self.assertIsNone(row2["cooldown_model"])
        self.assertAlmostEqual(key_pool.cooldown_remaining("solo", "secret:solo_key"), 600.0, delta=1.0)

        # 6. Pasca-restart lagi, semua model (termasuk solo-c yang belum pernah gagal) diblokir tanpa HTTP
        key_pool.reset_memory()
        self.calls.clear()
        for mid in ("solo-a", "solo-b", "solo-c"):
            with self.assertRaises(ProviderError):
                self._call(mid)
        self.assertEqual(self.calls, [])

        # 7. Setelah waktu cooldown habis, kunci kembali aktif dan baris cooldown bersih
        self.clock[0] += 601.0
        self.assertEqual(self._call("solo-a").text, "ok")
        self.assertIsNone(db.row("SELECT * FROM provider_key_state WHERE provider_id = 'solo'"))

    def test_single_key_auth_errors_disable_key_for_all_models_and_reset_clears_both(self) -> None:
        for status_code, body, expected_reason in (
            (401, {"error": {"message": f"invalid key {self.raw_secret}"}}, "http_401"),
            (402, {"error": {"message": "no credit"}}, "http_402"),
            (403, {"error": {"message": "API key blocked", "details": [{"reason": "API_KEY_SERVICE_BLOCKED"}]}}, "http_403"),
        ):
            key_pool.reset("solo")
            self.calls.clear()
            self.script = [httpx.Response(status_code, json=body)]
            with self.assertRaises(ProviderError) as ctx:
                self._call("solo-a")
            self.assertEqual(ctx.exception.kind, "auth", status_code)
            self.assertEqual(key_pool.states("solo")["secret:solo_key"]["reason"], expected_reason)

            # Model BERBEDA pun tetap diblokir saat kunci disabled (auth tanpa pengecualian)
            self.calls.clear()
            with self.assertRaises(ProviderError) as blocked:
                self._call("solo-b")
            self.assertEqual(blocked.exception.kind, "auth")
            self.assertEqual(self.calls, [])

        # reset() membersihkan nonaktif sekaligus cooldown
        key_pool.cooldown("solo", "secret:solo_key", 120.0)
        key_pool.reset("solo")
        self.assertEqual(key_pool.states("solo"), {})
        self.assertEqual(key_pool.cooldown_remaining("solo", "secret:solo_key"), 0.0)

        # on_secret_changed() membersihkan cooldown sekaligus disabled
        key_pool.cooldown("solo", "secret:solo_key", 120.0)
        secret_store.put("solo_key", "sk-solo-NEW-FIXED-KEY-0000")
        self.assertEqual(key_pool.cooldown_remaining("solo", "secret:solo_key"), 0.0)
        self.assertIsNone(db.row("SELECT * FROM provider_key_state WHERE provider_id = 'solo'"))

    def test_local_provider_without_api_key_ref_bypasses_key_pool(self) -> None:
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://localhost:11434/v1", api_key_ref=None)
        provider_router.upsert_model("llama3", "ollama")
        adapter = provider_router.adapter_for_model("llama3")
        self.assertIsInstance(adapter.inner, OpenAICompatAdapter)

    def test_security_raw_api_key_never_stored_in_db_or_audit_and_check_rejects_invalid_ref(self) -> None:
        # Pemicu 401 dan 429 yang memantulkan nilai kunci di pesan upstream
        self.script = [httpx.Response(401, json={"error": {"message": f"Rejected bearer {self.raw_secret}"}})]
        with self.assertRaises(ProviderError):
            self._call("solo-a")
        key_pool.reset("solo")
        self.script = [httpx.Response(429, headers={"Retry-After": "90"}, json={"error": {"message": f"Limit for {self.raw_secret}"}})]
        with self.assertRaises(ProviderError):
            self._call("solo-a")
        model_health.record_failure("solo-a", ProviderError(f"503 {self.raw_secret}", status=503))

        # Invarian rahasia: tidak ada jejak nilai kunci mentah di provider_key_state, model_health, atau audit_log
        dump = json.dumps({
            "key_state": db.rows("SELECT * FROM provider_key_state"),
            "model_health": db.rows("SELECT * FROM model_health"),
            "audit_log": db.rows("SELECT * FROM audit_log"),
        })
        self.assertNotIn(self.raw_secret, dump)
        self.assertNotIn("SUPER-SECRET", dump)

        # CHECK SQLite menolak ref selain env:* dan secret:* (fail-closed, tidak masuk cache memori)
        for bad_ref in (self.raw_secret, "AIza1234567890", "plain_key", "raw:solo", ""):
            with self.assertRaises(sqlite3.IntegrityError, msg=bad_ref):
                db.execute(
                    "INSERT INTO provider_key_state (provider_id, ref, cooldown_until) VALUES ('solo', ?, '2099-01-01T00:00:00+00:00')",
                    (bad_ref,),
                )
            with self.assertRaises(sqlite3.IntegrityError, msg=bad_ref):
                key_pool.cooldown("solo", bad_ref, 60.0)
            self.assertEqual(key_pool.cooldown_remaining("solo", bad_ref), 0.0)


if __name__ == "__main__":
    unittest.main()
