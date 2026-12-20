"""Pool kunci (15.3-e): beberapa kunci per provider, rotasi, cooldown 429, dan nonaktif untuk 401/402."""

import json
import os
import unittest
from datetime import datetime, timezone
from unittest import mock

import httpx
import httpx2
from fastapi.testclient import TestClient

import key_pool
import main
import provider_admin
import provider_router
import remote_access
import secret_store
from providers import messages as msg
from providers.base import TurnRequest
from providers.errors import ProviderError
from store import audit, db

REPLY = {"model": "m", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}], "usage": {"prompt_tokens": 3, "completion_tokens": 1}}
KEYS = {"KEY_A": "aaa-secret-value", "KEY_B": "bbb-secret-value", "KEY_C": "ccc-secret-value"}


class PoolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        self.clock = [1000.0]
        patcher = mock.patch.object(key_pool, "_now", lambda: self.clock[0])
        patcher.start()
        self.addCleanup(patcher.stop)
        env = mock.patch.dict(os.environ, KEYS)
        env.start()
        self.addCleanup(env.stop)
        self.calls: list[str] = []  # nilai kunci pada tiap permintaan HTTP, berurutan
        self.script: dict[str, list] = {}  # kunci -> antrean respons (httpx.Response) sebelum sukses

        def handler(request: httpx.Request) -> httpx.Response:
            key = request.headers.get("authorization", "").removeprefix("Bearer ")
            self.calls.append(key)
            queue = self.script.get(key) or []
            if queue:
                return queue.pop(0)
            return httpx.Response(200, json=REPLY)

        transport = mock.patch("providers.openai_compat.build_client", lambda client, timeout: httpx.Client(transport=httpx.MockTransport(handler)))
        transport.start()
        self.addCleanup(transport.stop)
        provider_router.upsert_provider("pool", "openai_compat", "Pool", base_url="https://pool.test/v1", api_key_ref="env:KEY_A")
        provider_router.set_extra_keys("pool", ["env:KEY_B"])
        provider_router.upsert_model("pool-model", "pool")

    def adapter(self):
        return provider_router.adapter_for_model("pool-model")

    def call(self):
        return self.adapter().generate(TurnRequest(model="pool-model", messages=[msg.message("user", [msg.text_part("hai")])]))

    def name_of(self, value):
        return {v: k for k, v in KEYS.items()}.get(value, value)


class RotationTests(PoolCase):
    def test_requests_alternate_between_available_keys(self):  # C13-07
        for _ in range(4):
            self.call()
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A", "KEY_B", "KEY_A", "KEY_B"])

    def test_a_single_key_provider_uses_key_pool_adapter_and_persists_cooldown(self):  # C13-07, 31b.1
        provider_router.set_extra_keys("pool", [])
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={"error": {"message": "slow down"}})]
        with self.assertRaises(ProviderError):
            self.call()
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(key_pool.states("pool"), {})  # 429 = cooldown, bukan nonaktif permanen
        self.assertGreater(key_pool.cooldown_remaining("pool", "env:KEY_A"), 0)
        self.assertEqual(type(self.adapter().inner).__name__, "KeyPoolAdapter")


class PriorityStrategyTests(PoolCase):
    """15.10-d: ``priority`` = kunci utama dulu; yang lain hanya selagi yang lebih awal cooldown atau nonaktif."""

    def setUp(self):
        super().setUp()
        provider_router.set_key_strategy("pool", "priority")

    def test_the_default_is_round_robin_and_stays_so_for_existing_behaviour(self):  # C13-11
        provider_router.upsert_provider("other", "openai_compat", "Other", base_url="https://o.test/v1", api_key_ref="env:KEY_A")
        self.assertEqual(db.row("SELECT key_strategy FROM providers WHERE id = 'other'")["key_strategy"], "round_robin")
        self.assertEqual(key_pool.strategy_of({"key_strategy": "weird"}), "round_robin")

    def test_every_call_uses_the_primary_key_while_it_is_ready(self):  # C13-11
        for _ in range(4):
            self.call()
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A"] * 4)

    def test_a_rate_limited_primary_falls_back_then_returns_after_the_cooldown(self):  # C13-11
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, headers={"Retry-After": "30"}, json={"error": {"message": "slow"}})]
        self.call()
        self.call()
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A", "KEY_B", "KEY_B"])
        self.clock[0] += 31
        self.call()
        self.assertEqual(self.name_of(self.calls[-1]), "KEY_A")

    def test_a_disabled_primary_is_skipped_until_it_is_fixed(self):  # C13-11
        self.script[KEYS["KEY_A"]] = [httpx.Response(401, json={"error": {"message": "bad key"}})]
        self.call()
        self.call()
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A", "KEY_B", "KEY_B"])
        key_pool.reset("pool")
        self.call()
        self.assertEqual(self.name_of(self.calls[-1]), "KEY_A")

    def test_changing_the_strategy_takes_effect_without_a_restart(self):  # C13-11
        self.call()
        provider_router.set_key_strategy("pool", "round_robin")
        self.call()
        self.call()
        self.assertEqual({self.name_of(k) for k in self.calls[1:]}, {"KEY_A", "KEY_B"})
        with self.assertRaises(ValueError):
            provider_router.set_key_strategy("pool", "random")

    def test_the_candidate_order_follows_the_pool_order_and_does_not_rotate(self):  # C13-11
        refs = ["env:KEY_A", "env:KEY_B", "env:KEY_C"]
        first = key_pool.candidates("pool", refs, "priority")[0]
        second = key_pool.candidates("pool", refs, "priority")[0]
        self.assertEqual((first, second), (refs, refs))
        key_pool.cooldown("pool", "env:KEY_A", 30)
        self.assertEqual(key_pool.candidates("pool", refs, "priority")[0], ["env:KEY_B", "env:KEY_C"])


class RateLimitTests(PoolCase):
    def test_429_moves_to_the_next_key_within_the_same_call(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, headers={"Retry-After": "5"}, json={"error": {"message": "limit"}})]
        self.assertEqual(self.call().text, "ok")
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A", "KEY_B"])

    def test_cooldown_uses_retry_after_and_expires(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, headers={"Retry-After": "5"}, json={})]
        self.call()
        self.calls.clear()
        self.clock[0] += 3
        for _ in range(3):
            self.call()
        self.assertEqual({self.name_of(k) for k in self.calls}, {"KEY_B"})  # KEY_A masih dingin
        self.clock[0] += 3  # total 6 dtk > 5
        self.calls.clear()
        for _ in range(2):
            self.call()
        self.assertEqual({self.name_of(k) for k in self.calls}, {"KEY_A", "KEY_B"})

    def test_cooldown_defaults_to_60_seconds_and_retry_after_is_capped(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={})]
        self.call()
        self.assertEqual(key_pool.cooldown_remaining("pool", "env:KEY_A"), 60)
        self.script[KEYS["KEY_B"]] = [httpx.Response(429, headers={"Retry-After": "999999"}, json={})]
        key_pool.reset("pool")
        key_pool.reset_memory()
        self.calls.clear()
        self.script[KEYS["KEY_A"]] = [httpx.Response(200, json=REPLY)]
        self.call(); self.call()
        self.assertLessEqual(key_pool.cooldown_remaining("pool", "env:KEY_B"), key_pool.COOLDOWN_MAX_SECONDS)

    def test_when_every_key_is_cooling_down_the_error_is_a_quota_error_with_retry_after(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, headers={"Retry-After": "30"}, json={})]
        self.script[KEYS["KEY_B"]] = [httpx.Response(429, headers={"Retry-After": "10"}, json={})]
        with self.assertRaises(ProviderError) as caught:
            self.call()
        self.assertEqual((caught.exception.status_code, caught.exception.kind), (429, "quota"))
        self.calls.clear()
        with self.assertRaises(ProviderError) as again:  # tanpa permintaan HTTP baru
            self.call()
        self.assertEqual(self.calls, [])
        self.assertEqual(again.exception.retry_after, 10)


class DisableTests(PoolCase):
    def test_401_disables_the_key_persistently_and_the_call_still_succeeds(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(401, json={"error": {"message": "invalid api key"}})]
        self.assertEqual(self.call().text, "ok")
        self.assertEqual(key_pool.states("pool")["env:KEY_A"]["reason"], "http_401")
        self.calls.clear()
        for _ in range(3):
            self.call()
        self.assertEqual({self.name_of(k) for k in self.calls}, {"KEY_B"})
        key_pool.reset_memory()  # menyimulasikan restart: nonaktif tetap (DB)
        self.assertIn("env:KEY_A", key_pool.states("pool"))

    def test_402_disables_too_and_other_errors_do_not(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(402, json={"error": {"message": "payment required"}})]
        self.call()
        self.assertEqual(key_pool.states("pool")["env:KEY_A"]["reason"], "http_402")
        provider_router.set_extra_keys("pool", ["env:KEY_B"])
        key_pool.reset("pool")
        self.script[KEYS["KEY_B"]] = [httpx.Response(500, json={"error": {"message": "boom"}})]
        self.calls.clear()
        with self.assertRaises(ProviderError):
            for _ in range(2):
                self.call()
        self.assertEqual(key_pool.states("pool"), {})  # 500 tidak mematikan atau mendinginkan kunci

    def test_a_400_that_says_the_api_key_is_invalid_disables_it_like_a_401(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(400, json={"error": {"message": "API key not valid. Please pass a valid API key."}})]
        self.assertEqual(self.call().text, "ok")
        self.assertEqual(key_pool.states("pool")["env:KEY_A"]["reason"], "http_401")
        key_pool.reset("pool")
        self.script[KEYS["KEY_B"]] = [httpx.Response(400, json={"error": {"message": "max_tokens is too large"}})]
        self.calls.clear()
        with self.assertRaises(ProviderError):
            for _ in range(2):
                self.call()
        self.assertEqual(key_pool.states("pool"), {})  # 400 biasa bukan masalah kunci

    def test_all_keys_disabled_gives_a_clear_auth_error_without_http_calls(self):  # C13-07, 31b.1
        key_pool.disable("pool", "env:KEY_A", "http_401")
        key_pool.disable("pool", "env:KEY_B", "http_402")
        with self.assertRaises(ProviderError) as caught:
            self.call()
        self.assertEqual(caught.exception.kind, "auth")
        self.assertIn("disabled", str(caught.exception))
        self.assertEqual(self.calls, [])

    def test_reset_and_secret_changes_re_enable_keys(self):  # C13-07
        key_pool.disable("pool", "env:KEY_A", "http_401")
        key_pool.reset("pool")
        self.assertEqual(key_pool.states("pool"), {})
        provider_router.set_extra_keys("pool", ["secret:mijn_key"])
        key_pool.disable("pool", "secret:mijn_key", "http_401")
        key_pool.on_secret_changed("mijn_key")
        self.assertEqual(key_pool.states("pool"), {})
        key_pool.disable("pool", "env:KEY_A", "http_401")
        key_pool.on_secret_changed("lain")  # rahasia lain tidak mengaktifkan ulang
        self.assertIn("env:KEY_A", key_pool.states("pool"))


class StreamTests(PoolCase):
    def sse(self):
        body = "data: " + json.dumps({"model": "m", "choices": [{"delta": {"content": "hai"}, "finish_reason": None}]}) + "\n\ndata: [DONE]\n\n"
        return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})

    def test_stream_fails_over_when_the_first_key_is_rejected_before_any_output(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={})]
        self.script[KEYS["KEY_B"]] = [self.sse()]
        request = TurnRequest(model="pool-model", messages=[msg.message("user", [msg.text_part("hai")])])
        deltas = list(self.adapter().stream(request))
        self.assertTrue(any(d.text == "hai" for d in deltas))
        self.assertEqual([self.name_of(k) for k in self.calls], ["KEY_A", "KEY_B"])

    def test_usage_counts_one_request_per_call_not_per_key_attempt(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={})]
        self.call()
        self.assertEqual(provider_router.usage_today("pool")["requests"], 1)


class AdminApiTests(PoolCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def provider(self):
        return next(p for p in self.client.get("/api/providers").json()["providers"] if p["id"] == "pool")

    def test_provider_view_lists_keys_with_state_but_never_values(self):  # C13-07
        key_pool.disable("pool", "env:KEY_A", "http_401")
        self.script[KEYS["KEY_B"]] = []
        provider = self.provider()
        self.assertEqual(provider["extra_key_refs"], ["env:KEY_B"])
        states = {key["ref"]: key["state"] for key in provider["keys"]}
        self.assertEqual(states, {"env:KEY_A": "disabled", "env:KEY_B": "active"})
        self.assertNotIn("secret-value", json.dumps(provider))

    def test_put_provider_sets_and_validates_extra_keys(self):  # C13-07
        body = {"kind": "openai_compat", "name": "Pool", "base_url": "https://pool.test/v1", "api_key_ref": "env:KEY_A", "enabled": True}
        ok = self.client.put("/api/providers/pool", json={**body, "extra_key_refs": ["env:KEY_B", "env:KEY_C"]})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(self.provider()["extra_key_refs"], ["env:KEY_B", "env:KEY_C"])
        kept = self.client.put("/api/providers/pool", json=body)  # tanpa field = tidak berubah
        self.assertEqual(kept.status_code, 200)
        self.assertEqual(self.provider()["extra_key_refs"], ["env:KEY_B", "env:KEY_C"])
        for bad in (["bukan-ref"], ["env:KEY_A"], ["env:KEY_B", "env:KEY_B"], [f"env:K{i}" for i in range(50)]):
            self.assertEqual(self.client.put("/api/providers/pool", json={**body, "extra_key_refs": bad}).status_code, 400, bad)
        forty_nine = [f"env:K{i}" for i in range(49)]
        self.assertEqual(self.client.put("/api/providers/pool", json={**body, "extra_key_refs": forty_nine}).status_code, 200)
        self.assertEqual(len(self.provider()["extra_key_refs"]), 49)
        self.assertEqual(len(self.provider()["keys"]), 50)
        self.assertEqual(self.client.put("/api/providers/pool", json={**body, "extra_key_refs": []}).status_code, 200)
        self.assertEqual(self.provider()["extra_key_refs"], [])

    def test_put_provider_sets_the_key_strategy_and_an_old_put_does_not_reset_it(self):  # C13-11
        body = {"kind": "openai_compat", "name": "Pool", "base_url": "https://pool.test/v1", "api_key_ref": "env:KEY_A", "enabled": True}
        self.assertEqual(self.provider()["key_strategy"], "round_robin")
        self.assertEqual(self.client.put("/api/providers/pool", json={**body, "key_strategy": "priority"}).status_code, 200)
        self.assertEqual(self.provider()["key_strategy"], "priority")
        self.assertEqual(self.client.put("/api/providers/pool", json=body).status_code, 200)  # PUT lama tanpa field
        self.assertEqual(self.provider()["key_strategy"], "priority")
        self.assertEqual(self.client.put("/api/providers/pool", json={**body, "key_strategy": "random"}).status_code, 422)
        self.assertEqual(self.provider()["key_strategy"], "priority")
        self.assertEqual(self.client.put("/api/providers/pool", json={**body, "key_strategy": "round_robin"}).status_code, 200)
        self.assertEqual(self.provider()["key_strategy"], "round_robin")

    def test_reset_endpoint_re_enables_keys_and_is_audited(self):  # C13-07
        key_pool.disable("pool", "env:KEY_A", "http_401")
        response = self.client.post("/api/providers/pool/keys/reset")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([k["state"] for k in response.json()["provider"]["keys"]], ["active", "active"])
        self.assertEqual(audit.recent(1, "providers")[0]["decision"], "approved")
        self.assertEqual(self.client.post("/api/providers/nope/keys/reset").status_code, 404)

    def test_disabling_is_audited_without_key_values(self):  # C13-07
        self.script[KEYS["KEY_A"]] = [httpx.Response(401, json={"error": {"message": "bad key aaa-secret-value"}})]
        self.call()
        entry = audit.recent(1, "providers")[0]
        self.assertIn("env:KEY_A", str(entry))
        self.assertNotIn("secret-value", str(entry))


def _gemini_key(tag: str) -> str:
    return "AIza" + (tag.ljust(35, "x"))[:35]


def _anthropic_key(tag: str) -> str:
    return "sk-ant-" + (tag.ljust(24, "a"))[:24]


class ImportKeysTests(PoolCase):
    """25.6 (D1, KB-1): impor massal per baris, pola per kind, duplikat, batas 50 atomik, dan keamanan anti-bocor."""

    def setUp(self):
        super().setUp()
        previous_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, previous_backend)
        self.client = TestClient(main.app)

    def _provider(self, provider_id: str) -> dict:
        return next(p for p in self.client.get("/api/providers").json()["providers"] if p["id"] == provider_id)

    def test_import_gemini_counts_duplicates_invalid_blank_bom_and_stores_secret_refs(self):
        existing = _gemini_key("EXIST00001")
        fresh_one = _gemini_key("NEW0000001")
        fresh_two = _gemini_key("NEW0000002")
        secret_store.put("gemini_api_key", existing)
        provider_router.upsert_provider("gem-team", "gemini", "Gem Team", api_key_ref="secret:gemini_api_key")
        payload = "\ufeff" + "\n".join([
            f"  {fresh_one}  ",
            "",
            f"\t{existing}",
            fresh_one,
            "not a key at all",
            "AIzaTooShort123",
            f"  {fresh_two}",
            "   ",
        ])
        with self.assertNoLogs("provider_admin", level="INFO"):
            response = self.client.post("/api/providers/gem-team/keys/import", json={"text": payload})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual((body["found"], body["duplicates"], body["invalid"], body["total"]), (2, 2, 2, 3))
        refs = body["provider"]["extra_key_refs"]
        self.assertEqual(len(refs), 2)
        for ref in refs:
            self.assertRegex(ref, r"^secret:gem_team_k_[0-9a-f]{8}$")
        stored_values = {secret_store.get(ref.removeprefix("secret:")) for ref in refs}
        self.assertEqual(stored_values, {fresh_one, fresh_two})
        # Nilai kunci tidak boleh pernah muncul di respons maupun audit_log; hanya hint …abcd.
        raw_response = json.dumps(body)
        for secret_val in (existing, fresh_one, fresh_two):
            self.assertNotIn(secret_val, raw_response)
        hints = {k["hint"] for k in body["provider"]["keys"]}
        self.assertEqual(hints, {f"…{existing[-4:]}", f"…{fresh_one[-4:]}", f"…{fresh_two[-4:]}"})
        entry = audit.recent(1, "providers")[0]
        self.assertEqual(entry["decision"], "approved")
        self.assertEqual(json.loads(entry["detail"]), {"provider": "gem-team", "found": 2, "duplicates": 2, "invalid": 2, "total": 3})
        for secret_val in (existing, fresh_one, fresh_two):
            self.assertNotIn(secret_val, json.dumps(entry))

    def test_import_gemini_accepts_aiza_and_aq_and_rejects_other_patterns(self):
        provider_router.upsert_provider("gem-aq", "gemini", "Gem AQ", api_key_ref=None)
        aiza_key = _gemini_key("AIZA000001")
        aq_key = "AQ.Ab8RN6Kq3sVxH2mPz0LwYc9TfEeJu4Gi7DnB1oQx2"
        aq_min = "AQ." + ("a" * 20)
        payload = "\n".join([
            aiza_key,
            aq_key,
            aq_min,
            "AQ." + ("b" * 19),  # terlalu pendek (< 20 setelah AQ.)
            "AQ.invalid!char_1234567890123",
            "GEMINI_API_KEY=" + aq_key,  # bukan fullmatch
            "AIzaTooShort123",
            "sk-ant-12345678901234567890",
        ])
        response = self.client.post("/api/providers/gem-aq/keys/import", json={"text": payload})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual((body["found"], body["duplicates"], body["invalid"], body["total"]), (3, 0, 5, 3))
        raw_response = json.dumps(body)
        for secret_val in (aiza_key, aq_key, aq_min):
            self.assertNotIn(secret_val, raw_response)
        all_refs = [body["provider"]["api_key_ref"], *body["provider"]["extra_key_refs"]]
        stored = {secret_store.get(ref.removeprefix("secret:")) for ref in all_refs}
        self.assertEqual(stored, {aiza_key, aq_key, aq_min})

    def test_import_validates_patterns_per_kind_anthropic_and_openai_compat(self):
        provider_router.upsert_provider("claude", "anthropic", "Anthropic", api_key_ref=None)
        good_anth = _anthropic_key("good1")
        too_long_anth = "sk-ant-" + ("a" * 4090)  # > 4096 karakter harus dihitung invalid, bukan SecretError
        response = self.client.post(
            "/api/providers/claude/keys/import",
            json={"text": "\n".join([good_anth, "sk-ant-short", "sk-openai-12345678901234567890", too_long_anth])},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual((data["found"], data["duplicates"], data["invalid"], data["total"]), (1, 0, 3, 1))
        # Kunci pertama mengisi api_key_ref bila sebelumnya kosong, extra_key_refs tetap kosong.
        self.assertRegex(data["provider"]["api_key_ref"], r"^secret:claude_k_[0-9a-f]{8}$")
        self.assertEqual(data["provider"]["extra_key_refs"], [])

        # openai_compat: ASCII tercetak 8-4096 tanpa spasi (sama dengan _PROBE_KEY).
        provider_router.upsert_provider("compat", "openai_compat", "Compat", base_url="https://compat.test/v1", api_key_ref=None)
        response = self.client.post(
            "/api/providers/compat/keys/import",
            json={"text": "\n".join(["sk-or-v1-abcdef123456", "gsk_12345678", "short7!", "has space inside", "nonascii-éééééééé", "x" * 4097])},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual((data["found"], data["duplicates"], data["invalid"], data["total"]), (2, 0, 4, 2))
        self.assertIsNotNone(data["provider"]["api_key_ref"])
        self.assertEqual(len(data["provider"]["extra_key_refs"]), 1)

    def test_import_limit_50_exact_succeeds_and_over_50_is_atomic_409_key_limit(self):
        # Provider pool sudah punya 2 kunci (env:KEY_A, env:KEY_B). Tambah 48 -> tepat 50 = berhasil.
        keys_49 = [f"sk-bulk-{i:04d}-secret-value" for i in range(49)]
        before_secrets = db.rows("SELECT name FROM secrets")
        over = self.client.post("/api/providers/pool/keys/import", json={"text": "\n".join(keys_49)})
        self.assertEqual(over.status_code, 409)
        detail = over.json()["detail"]
        self.assertEqual(detail["code"], "key_limit")
        self.assertEqual((detail["found"], detail["duplicates"], detail["invalid"], detail["total"]), (49, 0, 0, 51))
        for secret_val in keys_49:
            self.assertNotIn(secret_val, over.text)
        # Atomik: tidak ada rahasia atau extra_key_refs yang tersisa.
        self.assertEqual(db.rows("SELECT name FROM secrets"), before_secrets)
        self.assertEqual(self._provider("pool")["extra_key_refs"], ["env:KEY_B"])

        # Tepat 48 kunci baru -> total 50 -> berhasil dan bisa dipakai KeyPoolAdapter.
        exact = self.client.post("/api/providers/pool/keys/import", json={"text": "\n".join(keys_49[:48])})
        self.assertEqual(exact.status_code, 200)
        self.assertEqual(exact.json()["total"], 50)
        self.assertEqual(len(exact.json()["provider"]["keys"]), 50)

        # Provider kosong: tepat 50 kunci baru -> 1 api_key_ref + 49 extra_key_refs.
        provider_router.upsert_provider("fresh50", "openai_compat", "Fresh50", base_url="https://f50.test/v1", api_key_ref=None)
        keys_50 = [f"sk-fresh-{i:04d}-abcdefgh" for i in range(50)]
        ok50 = self.client.post("/api/providers/fresh50/keys/import", json={"text": "\n".join(keys_50)})
        self.assertEqual(ok50.status_code, 200)
        self.assertEqual((ok50.json()["found"], ok50.json()["total"]), (50, 50))
        self.assertEqual(len(ok50.json()["provider"]["extra_key_refs"]), 49)
        self.assertEqual(len(ok50.json()["provider"]["keys"]), 50)

    def test_import_mid_failure_rolls_back_secrets_and_cache_atomically(self):
        real_put = secret_store.put
        seen_puts: list[str] = []

        def flaky_put(name: str, value: str):
            seen_puts.append(name)
            if len(seen_puts) == 2:
                raise secret_store.SecretError("Credential Manager unavailable")
            return real_put(name, value)

        with mock.patch.object(secret_store, "put", side_effect=flaky_put):
            response = self.client.post(
                "/api/providers/pool/keys/import",
                json={"text": "sk-atomic-0001-aaaa\nsk-atomic-0002-bbbb"},
            )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(db.rows("SELECT name FROM secrets"), [])
        self.assertIsNone(secret_store.get(seen_puts[0]))
        self.assertEqual(self._provider("pool")["extra_key_refs"], ["env:KEY_B"])

    def test_imported_keys_are_immediately_usable_by_key_pool_adapter(self):
        imported = "sk-live-imported-9999"
        provider_router.set_extra_keys("pool", [])
        res = self.client.post("/api/providers/pool/keys/import", json={"text": imported})
        self.assertEqual(res.status_code, 200)
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={})]
        self.assertEqual(self.call().text, "ok")
        self.assertEqual(self.calls, [KEYS["KEY_A"], imported])

    def test_import_security_guards_404_413_400_422_no_secret_echo_and_remote_blocked(self):
        secret_sample = _gemini_key("LEAKTEST99")
        # Provider tidak ditemukan -> 404 tanpa memantulkan kunci.
        r404 = self.client.post("/api/providers/missing/keys/import", json={"text": secret_sample})
        self.assertEqual(r404.status_code, 404)
        self.assertNotIn(secret_sample, r404.text)

        # 422 validasi (tipe salah, field ekstra, JSON rusak): nilai kunci TIDAK boleh terpantul.
        for raw_body in (
            json.dumps({"text": 12345, "extra": secret_sample}).encode(),
            json.dumps({"text": [secret_sample]}).encode(),
            f'{{"text": "{secret_sample}"'.encode(),  # JSON rusak
        ):
            r422 = self.client.post("/api/providers/pool/keys/import", content=raw_body, headers={"content-type": "application/json"})
            self.assertEqual(r422.status_code, 422)
            self.assertNotIn(secret_sample, r422.text)

        # Teks terlalu panjang (> MAX_IMPORT_CHARS) -> 400 tanpa memantulkan isi.
        too_many_chars = secret_sample + ("\n" + "a" * 100) * ((provider_admin.MAX_IMPORT_CHARS // 100) + 5)
        r400 = self.client.post("/api/providers/pool/keys/import", json={"text": too_many_chars})
        self.assertEqual(r400.status_code, 400)
        self.assertNotIn(secret_sample, r400.text)

        # Badan HTTP terlalu besar (> limit) -> 413 body_too_large.
        limit = provider_admin.MAX_IMPORT_CHARS * 4 + 1024
        r413_header = self.client.post(
            "/api/providers/pool/keys/import",
            content=b'{"text": ""}',
            headers={"content-type": "application/json", "content-length": str(limit + 1)},
        )
        self.assertEqual(r413_header.status_code, 413)
        self.assertEqual(r413_header.json()["detail"]["code"], "body_too_large")

        oversized = b'{"text":"' + (b"x" * (limit + 50)) + b'"}'
        r413_body = self.client.post("/api/providers/pool/keys/import", content=oversized, headers={"content-type": "application/json"})
        self.assertEqual(r413_body.status_code, 413)
        self.assertEqual(r413_body.json()["detail"]["code"], "body_too_large")

        # Tidak ada di daftar putih remote.
        self.assertFalse(remote_access.is_allowed("POST", "/api/providers/pool/keys/import"))
        self.assertFalse(remote_access.is_allowed("POST", "/api/providers/gemini/keys/import"))


class KeyMetricsAndPublicKeysTests(PoolCase):
    """25.6: metrik per kunci di memori proses (calls, tokens, last_error_code, cooldown_until, hint) lewat public_keys()."""

    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def _keys(self, provider_id: str = "pool") -> dict[str, dict]:
        provider = next(p for p in self.client.get("/api/providers").json()["providers"] if p["id"] == provider_id)
        return {k["ref"]: k for k in provider["keys"]}

    def test_public_keys_hint_and_bool_resolver_safety_without_leaking_values(self):
        with mock.patch.dict(os.environ, {"SHORT_KEY": "short11char", "LONG_KEY": "long-secret-value-9876"}):
            row = {"id": "p", "api_key_ref": "env:LONG_KEY", "extra_key_refs": json.dumps(["env:SHORT_KEY", "env:MISSING_KEY"])}
            items = {k["ref"]: k for k in key_pool.public_keys(row, provider_router.resolve_secret)}
            self.assertEqual(items["env:LONG_KEY"]["hint"], "…9876")
            self.assertIsNone(items["env:SHORT_KEY"]["hint"])
            self.assertTrue(items["env:SHORT_KEY"]["has_key"])
            self.assertIsNone(items["env:MISSING_KEY"]["hint"])
            self.assertFalse(items["env:MISSING_KEY"]["has_key"])
            self.assertNotIn("long-secret-value", json.dumps(items))
            # Pemanggil yang mengoper resolver boolean tetap aman.
            bool_items = key_pool.public_keys(row, lambda ref: ref == "env:LONG_KEY")
            self.assertEqual(bool_items[0]["has_key"], True)
            self.assertIsNone(bool_items[0]["hint"])

    def test_metrics_increment_on_generate_stream_and_429_cooldown_visibility(self):
        # Panggilan pertama: KEY_A kena 429 (Retry-After: 45), pindah ke KEY_B yang berhasil (3+1 = 4 token).
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, headers={"Retry-After": "45"}, json={"error": {"message": "rate limit"}})]
        self.assertEqual(self.call().text, "ok")

        keys = self._keys()
        ka, kb = keys["env:KEY_A"], keys["env:KEY_B"]
        self.assertEqual((ka["calls"], ka["tokens"], ka["last_error_code"], ka["state"]), (1, 0, 429, "cooldown"))
        self.assertEqual(ka["cooldown_seconds"], 45)
        self.assertIsNotNone(ka["cooldown_until"])
        parsed_until = datetime.fromisoformat(ka["cooldown_until"])
        self.assertEqual(parsed_until.tzinfo, timezone.utc)
        self.assertEqual(ka["hint"], f"…{KEYS['KEY_A'][-4:]}")

        self.assertEqual((kb["calls"], kb["tokens"], kb["last_error_code"], kb["state"]), (1, 4, None, "active"))
        self.assertEqual(kb["cooldown_seconds"], 0)
        self.assertIsNone(kb["cooldown_until"])

        # Stream dengan usage: panggilan dan token naik pada KEY_B (KEY_A masih cooldown).
        sse_body = (
            "data: " + json.dumps({"model": "m", "choices": [{"delta": {"content": "halo"}, "finish_reason": None}]}) + "\n\n"
            + "data: " + json.dumps({"model": "m", "choices": [], "usage": {"prompt_tokens": 10, "completion_tokens": 5}}) + "\n\n"
            + "data: [DONE]\n\n"
        )
        self.script[KEYS["KEY_B"]] = [httpx.Response(200, content=sse_body.encode(), headers={"content-type": "text/event-stream"})]
        deltas = list(self.adapter().stream(TurnRequest(model="pool-model", messages=[msg.message("user", [msg.text_part("hai")])])))
        self.assertTrue(any(d.text == "halo" for d in deltas))
        kb = self._keys()["env:KEY_B"]
        self.assertEqual((kb["calls"], kb["tokens"]), (2, 19))

        # Sisa cooldown < 1 detik tetap dilaporkan minimal 1 detik (tidak 0s saat state masih cooldown).
        self.clock[0] += 44.8
        ka_almost = self._keys()["env:KEY_A"]
        self.assertEqual(ka_almost["state"], "cooldown")
        self.assertEqual(ka_almost["cooldown_seconds"], 1)

        # Setelah cooldown habis, state kembali active dan cooldown_until None.
        self.clock[0] += 1.0
        ka_ready = self._keys()["env:KEY_A"]
        self.assertEqual((ka_ready["state"], ka_ready["cooldown_seconds"], ka_ready["cooldown_until"]), ("active", 0, None))

        # Simulasi restart: metrik kembali nol.
        key_pool.reset_memory()
        ka_restarted = self._keys()["env:KEY_A"]
        self.assertEqual((ka_restarted["calls"], ka_restarted["tokens"], ka_restarted["last_error_code"]), (0, 0, None))

    def test_401_records_last_error_code_and_single_key_provider_records_metrics_without_pool(self):
        self.script[KEYS["KEY_A"]] = [httpx.Response(401, json={"error": {"message": "bad"}})]
        self.call()
        ka = self._keys()["env:KEY_A"]
        self.assertEqual((ka["state"], ka["last_error_code"], ka["cooldown_until"]), ("disabled", 401, None))

        # Kunci dihapus dari extra_key_refs -> metrik kunci yang dihapus ikut dibersihkan.
        provider_router.set_extra_keys("pool", [])
        key_pool.reset("pool")
        key_pool.reset_memory()
        self.call()
        solo = self._keys()["env:KEY_A"]
        self.assertEqual((solo["calls"], solo["tokens"], solo["state"]), (1, 4, "active"))


class GeminiPoolClientTests(unittest.TestCase):
    """Regresi bug google-genai (``Client.__del__``): ``_gemini_client_for`` tidak boleh membiarkan ``Client.__del__`` menutup httpx."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        self.addCleanup(key_pool.reset_memory)
        if hasattr(provider_router, "clear_gemini_client_cache"):
            provider_router.clear_gemini_client_cache()
            self.addCleanup(provider_router.clear_gemini_client_cache)
        previous_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, previous_backend)

    @staticmethod
    def _is_closed(client) -> bool:
        return bool(client._api_client._httpx_client.is_closed)

    @staticmethod
    def _gemini_transport(seen_keys: list[str]):
        def handle_request(self_transport, request: httpx2.Request) -> httpx2.Response:
            seen_keys.append(request.headers.get("x-goog-api-key", ""))
            path = request.url.path
            assert path.startswith("/v1beta/"), path  # SDK 3.x bawaannya v1
            if "streamGenerateContent" in path:
                payload = {"candidates": [{"content": {"role": "model", "parts": [{"text": "halo pool"}]}, "finishReason": "STOP"}]}
                body = f"data: {json.dumps(payload)}\n\n".encode("utf-8")
                return httpx2.Response(200, content=body, headers={"content-type": "text/event-stream"}, request=request)
            if "mbedContent" in path or "atchEmbed" in path:
                payload = {"embeddings": [{"values": [0.25, 0.75]}]}
                return httpx2.Response(200, json=payload, request=request)
            payload = {"candidates": [{"content": {"role": "model", "parts": [{"text": "ok pool"}]}, "finishReason": "STOP"}]}
            return httpx2.Response(200, json=payload, request=request)

        return handle_request

    def test_pool_client_stays_open_after_gc_and_reuses_same_client(self):
        import gc

        secret_store.put("gem_pool_1", _gemini_key("POOL000001"))
        models = provider_router._gemini_client_for("secret:gem_pool_1").models
        gc.collect()
        self.assertFalse(models._api_client._httpx_client.is_closed)
        first = provider_router._gemini_client_for("secret:gem_pool_1")
        second = provider_router._gemini_client_for("secret:gem_pool_1")
        self.assertIs(first, second)
        self.assertFalse(self._is_closed(first))

    def test_gemini_pool_stream_generate_and_embed_succeed_without_closed_client(self):
        key_extra = _gemini_key("EXTRA00001")
        secret_store.put("gem_extra_1", key_extra)
        provider_router.set_extra_keys("gemini", ["secret:gem_extra_1"])
        # Nonaktifkan kunci utama agar semua panggilan memakai kunci tambahan di pool (_gemini_client_for).
        key_pool.disable("gemini", "env:GEMINI_API_KEY", "test_skip_primary")
        seen_keys: list[str] = []
        req = TurnRequest(model="gemini-3.5-flash-lite", messages=[msg.message("user", [msg.text_part("hai")])])

        with mock.patch.object(httpx2.HTTPTransport, "handle_request", self._gemini_transport(seen_keys)):
            adapter = provider_router.adapter_for_model("gemini-3.5-flash-lite", lambda: None)
            deltas = list(adapter.stream(req))
            self.assertTrue(any(d.text == "halo pool" for d in deltas))
            gen = adapter.generate(req)
            self.assertEqual(gen.text, "ok pool")
            vectors = adapter.embed("gemini-embedding-001", ["teks"], 2)
            self.assertEqual(vectors, [[0.25, 0.75]])

        self.assertEqual(seen_keys, [key_extra, key_extra, key_extra])

    def test_additional_gemini_provider_stays_open_on_generate(self):
        key_second = _gemini_key("SECOND0001")
        secret_store.put("gem_second", key_second)
        provider_router.upsert_provider("gemini-kedua", "gemini", "Gemini Kedua", api_key_ref="secret:gem_second")
        provider_router.upsert_model("gemini-kedua-flash", "gemini-kedua", remote_name="gemini-3.5-flash-lite")
        seen_keys: list[str] = []
        req = TurnRequest(model="gemini-kedua-flash", messages=[msg.message("user", [msg.text_part("hai")])])

        with mock.patch.object(httpx2.HTTPTransport, "handle_request", self._gemini_transport(seen_keys)):
            adapter = provider_router.adapter_for_model("gemini-kedua-flash", lambda: None)
            self.assertEqual(adapter.generate(req).text, "ok pool")
        self.assertEqual(seen_keys, [key_second])

    def test_replacing_or_removing_key_closes_old_client_and_never_stores_key_value_in_cache_key(self):
        key_v1 = _gemini_key("ROTATE0001")
        key_v2 = _gemini_key("ROTATE0002")
        secret_store.put("gem_rot", key_v1)
        provider_router.set_extra_keys("gemini", ["secret:gem_rot"])

        client_v1 = provider_router._gemini_client_for("secret:gem_rot")
        self.assertFalse(self._is_closed(client_v1))
        # Nilai kunci plaintext tidak boleh tersimpan sebagai kunci/metadata cache.
        for cache_ref, entry in provider_router._gemini_clients.items():
            self.assertNotIn(key_v1, str(cache_ref))
            self.assertNotIn(key_v1, str(entry[0]))

        # Ganti kunci di secret_store -> lookup berikut membuat klien baru dan menutup yang lama secara eksplisit.
        secret_store.put("gem_rot", key_v2)
        client_v2 = provider_router._gemini_client_for("secret:gem_rot")
        self.assertTrue(self._is_closed(client_v1))
        self.assertIsNot(client_v1, client_v2)
        self.assertFalse(self._is_closed(client_v2))

        # Hapus kunci dari pool (set_extra_keys) -> klien lama ditutup eksplisit.
        provider_router.set_extra_keys("gemini", [])
        self.assertTrue(self._is_closed(client_v2))

        # Perubahan nilai env tanpa secret_store.put juga membuat klien baru & menutup lama.
        with mock.patch.dict(os.environ, {"POOL_ENV_ROT": key_v1}):
            env_c1 = provider_router._gemini_client_for("env:POOL_ENV_ROT")
            self.assertFalse(self._is_closed(env_c1))
        with mock.patch.dict(os.environ, {"POOL_ENV_ROT": key_v2}):
            env_c2 = provider_router._gemini_client_for("env:POOL_ENV_ROT")
            self.assertIsNot(env_c1, env_c2)
            self.assertTrue(self._is_closed(env_c1))
            self.assertFalse(self._is_closed(env_c2))

        # Ref yang tidak ada di provider mana pun ditutup oleh prune_gemini_clients.
        secret_store.put("gem_del", key_v1)
        del_client = provider_router._gemini_client_for("secret:gem_del")
        self.assertFalse(self._is_closed(del_client))
        secret_store.delete("gem_del")
        provider_router.prune_gemini_clients()
        self.assertTrue(self._is_closed(del_client))

        # Menghapus provider Gemini tambahan juga menutup klien yang tidak lagi dipakai.
        secret_store.put("gem_prov_del", key_v1)
        provider_router.upsert_provider("gem-temp", "gemini", "Gem Temp", api_key_ref="secret:gem_prov_del")
        prov_client = provider_router._gemini_client_for("secret:gem_prov_del")
        self.assertFalse(self._is_closed(prov_client))
        provider_admin.delete_provider("gem-temp")
        self.assertTrue(self._is_closed(prov_client))

    def test_concurrent_lookups_share_one_open_client(self):
        import concurrent.futures

        secret_store.put("gem_conc", _gemini_key("CONCUR0001"))
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            clients = list(pool.map(lambda _: provider_router._gemini_client_for("secret:gem_conc"), range(16)))
        self.assertEqual(len({id(c) for c in clients}), 1)
        self.assertFalse(self._is_closed(clients[0]))


if __name__ == "__main__":
    unittest.main()
