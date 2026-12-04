"""26b.1: adapter Gemini Decision. SDK asli, HTTP palsu (``httpx2.MockTransport``), DB di memori."""

from __future__ import annotations

import json
import os
import unittest
from unittest import mock

import httpx2
from google import genai

import gemini_client
import key_pool
import provider_router
from providers.errors import DecisionBlocked, ProviderError
from store import db

KEYS = {"GEMINI_API_KEY": "decide-key-a", "KEY_B": "decide-key-b"}
QUESTIONS = {"safe": {"type": "noul", "instructions": "Is this safe?"}}
OK = {"answers": {"safe": {"type": "noul", "noul": 0.9, "confidence": 0.9}}, "usage": {"total_input_tokens": 1200}}


class DecideTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        provider_router.clear_gemini_client_cache()
        self.addCleanup(provider_router.clear_gemini_client_cache)
        env = mock.patch.dict(os.environ, {**KEYS, "GEMINI_BASE_URL": ""})
        env.start()
        self.addCleanup(env.stop)
        self.requests: list[httpx2.Request] = []
        self.script: dict[str, list[httpx2.Response]] = {}  # kunci -> respons sebelum sukses

        def handler(request: httpx2.Request) -> httpx2.Response:
            self.requests.append(request)
            queue = self.script.get(request.headers["x-goog-api-key"])
            return queue.pop(0) if queue else httpx2.Response(200, json=OK)

        real = genai.Client

        def client(api_key, http_options):
            return real(api_key=api_key, http_options={**http_options, "httpx_client": httpx2.Client(transport=httpx2.MockTransport(handler))})

        patcher = mock.patch.object(genai, "Client", client)
        patcher.start()
        self.addCleanup(patcher.stop)

    def decide(self):
        adapter = provider_router.adapter_for_model("gemini-decision-1", gemini_client.build_client)
        return adapter.decide("gemini-decision-1", "rm -rf build", QUESTIONS)

    def keys_used(self) -> list[str]:
        return [request.headers["x-goog-api-key"] for request in self.requests]

    def test_success_records_usage_with_zero_output(self):
        result = self.decide()
        self.assertEqual(result.answers["safe"]["noul"], 0.9)
        self.assertTrue(self.requests[0].url.path.endswith("/v1beta/decisions"), self.requests[0].url.path)
        self.assertEqual(json.loads(self.requests[0].content)["model"], "models/gemini-decision-1")
        row = db.row("SELECT * FROM usage_calls")
        self.assertEqual((row["model_id"], row["input_tokens"], row["output_tokens"], row["price_source"]), ("gemini-decision-1", 1200, 0, "models_dev"))
        self.assertAlmostEqual(row["cost_usd"], 1200 * 0.10 / 1_000_000)
        self.assertEqual(provider_router.usage_today("gemini"), {"requests": 1, "input_tokens": 1200, "output_tokens": 0})

    def test_a_safety_400_is_decision_blocked_and_not_retried(self):
        self.script[KEYS["GEMINI_API_KEY"]] = [httpx2.Response(400, json={"error": {"code": "prohibited_content", "message": "blocked"}})]
        with self.assertRaises(DecisionBlocked) as caught:
            self.decide()
        self.assertEqual(caught.exception.reason, "prohibited_content")
        self.assertEqual(len(self.requests), 1)

    def test_a_blocked_prompt_feedback_is_decision_blocked(self):
        self.script[KEYS["GEMINI_API_KEY"]] = [httpx2.Response(200, json={"prompt_feedback": {"block_reason": "safety"}})]
        with self.assertRaises(DecisionBlocked):
            self.decide()

    def test_429_is_sent_once_with_a_single_key(self):  # SDK tidak boleh mengulang sendiri
        self.script[KEYS["GEMINI_API_KEY"]] = [httpx2.Response(429, headers={"retry-after": "30"}, json={"error": {"message": "slow"}})]
        with self.assertRaises(ProviderError) as caught:
            self.decide()
        self.assertEqual((caught.exception.status_code, caught.exception.kind, caught.exception.retry_after), (429, "quota", 30.0))
        self.assertEqual(len(self.requests), 1)

    def test_429_rotates_to_the_next_key_and_cools_the_first(self):
        provider_router.set_extra_keys("gemini", ["env:KEY_B"])
        provider_router.set_key_strategy("gemini", "priority")
        self.script[KEYS["GEMINI_API_KEY"]] = [httpx2.Response(429, headers={"retry-after": "30"}, json={"error": {"message": "slow"}})]
        self.assertIn("safe", self.decide().answers)
        self.decide()
        self.assertEqual(self.keys_used(), [KEYS["GEMINI_API_KEY"], KEYS["KEY_B"], KEYS["KEY_B"]])
        self.assertEqual(db.row("SELECT output_tokens FROM provider_usage WHERE provider_id = 'gemini'")["output_tokens"], 0)

    def test_role_decide_defaults_to_the_decision_model_only_with_a_gemini_key(self):
        self.assertEqual(provider_router.decide_models(), ["gemini-decision-1"])
        provider_router.upsert_model("my-decider", "gemini")
        provider_router.set_role_route("decide", ["my-decider"])
        self.assertEqual(provider_router.decide_models(), ["my-decider"])
        provider_router.set_role_route("decide", [])
        with mock.patch("provider_router.resolve_secret", return_value=None):
            self.assertEqual(provider_router.decide_models(), [])


if __name__ == "__main__":
    unittest.main()
