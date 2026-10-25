"""Pool kunci (15.3-e): beberapa kunci per provider, rotasi, cooldown 429, dan nonaktif untuk 401/402."""

import json
import os
import unittest
from unittest import mock

import httpx
from fastapi.testclient import TestClient

import key_pool
import main
import provider_router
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

    def test_a_single_key_provider_is_unchanged(self):  # C13-07
        provider_router.set_extra_keys("pool", [])
        self.script[KEYS["KEY_A"]] = [httpx.Response(429, json={"error": {"message": "slow down"}})]
        with self.assertRaises(ProviderError):
            self.call()
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(key_pool.states("pool"), {})  # tanpa pool tidak ada status yang disimpan
        self.assertEqual(type(self.adapter().inner).__name__, "OpenAICompatAdapter")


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

    def test_all_keys_disabled_gives_a_clear_permanent_error_without_http_calls(self):  # C13-07
        key_pool.disable("pool", "env:KEY_A", "http_401")
        key_pool.disable("pool", "env:KEY_B", "http_402")
        with self.assertRaises(ProviderError) as caught:
            self.call()
        self.assertEqual(caught.exception.kind, "permanent")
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
        for bad in (["bukan-ref"], ["env:KEY_A"], ["env:KEY_B", "env:KEY_B"], [f"env:K{i}" for i in range(8)]):
            self.assertEqual(self.client.put("/api/providers/pool", json={**body, "extra_key_refs": bad}).status_code, 400, bad)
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


if __name__ == "__main__":
    unittest.main()
