"""Fase 2: provider sebagai data, kuota harian, urutan model per peran, dan fallback lintas provider."""

import json
import unittest
from types import SimpleNamespace
from unittest import mock

import httpx

import gemini_client
import provider_router
from providers import messages as msg
from providers.base import TurnRequest
from providers.errors import ProviderError
from providers.openai_compat import OpenAICompatAdapter
from store import db


def chunk(text):
    return SimpleNamespace(
        text=text,
        candidates=[SimpleNamespace(content=None, finish_reason="STOP")],
        usage_metadata=SimpleNamespace(prompt_token_count=3, candidates_token_count=2, total_token_count=5),
        model_version="m",
    )


class FakeGeminiModels:
    def __init__(self):
        self.models_called = []

    def generate_content_stream(self, *, model, contents, config):
        self.models_called.append(model)
        return iter([chunk("jawaban gemini")])

    def generate_content(self, *, model, contents, config):
        self.models_called.append(model)
        return SimpleNamespace(text="halo", candidates=[], usage_metadata=None)


def groq_transport(seen):
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen.append(body["model"])
        return httpx.Response(200, json={"model": body["model"], "usage": {"prompt_tokens": 10, "completion_tokens": 4},
                                         "choices": [{"finish_reason": "stop", "message": {"content": "dari groq"}}]})

    return httpx.Client(transport=httpx.MockTransport(handler))


class RouterTestCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.addCleanup(provider_router.invalidate_role_cache)
        self.fake = FakeGeminiModels()
        original = gemini_client.client
        gemini_client.client = SimpleNamespace(models=self.fake)
        self.addCleanup(setattr, gemini_client, "client", original)

    def request(self, model):
        return TurnRequest(model=model, messages=[msg.message("user", [msg.text_part("hai")])])


class AdapterSelectionTests(RouterTestCase):
    def test_default_gemini_provider_is_seeded_and_unknown_models_fall_back_to_it(self):
        self.assertEqual(db.row("SELECT kind, api_key_ref FROM providers WHERE id = 'gemini'"), {"kind": "gemini", "api_key_ref": "env:GEMINI_API_KEY"})
        adapter = provider_router.adapter_for_model("gemini-warisan", lambda: gemini_client.client)
        self.assertEqual(adapter.generate(self.request("gemini-warisan")).text, "halo")
        self.assertEqual(self.fake.models_called, ["gemini-warisan"])

    def test_registered_model_uses_its_provider_and_remote_name(self):
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.test/v1", api_key_ref="env:GROQ_KEY")
        provider_router.upsert_model("groq-gpt", "groq", remote_name="openai/gpt-oss-120b")
        seen = []
        with mock.patch("providers.openai_compat.build_client", lambda client, timeout: groq_transport(seen)), mock.patch.dict("os.environ", {"GROQ_KEY": "k"}):
            adapter = provider_router.adapter_for_model("groq-gpt", lambda: gemini_client.client)
            self.assertIsInstance(adapter.inner, provider_router.KeyPoolAdapter)
            self.assertIsInstance(adapter.inner._adapter("env:GROQ_KEY"), OpenAICompatAdapter)
            self.assertEqual(adapter.generate(self.request("groq-gpt")).text, "dari groq")
        self.assertEqual(seen, ["openai/gpt-oss-120b"])
        self.assertEqual(provider_router.usage_today("groq"), {"requests": 1, "input_tokens": 10, "output_tokens": 4})

    def test_disabled_provider_is_refused_and_unknown_provider_errors(self):
        provider_router.upsert_provider("off", "openai_compat", "Mati", base_url="https://x", enabled=False)
        provider_router.upsert_model("off-model", "off")
        with self.assertRaises(ProviderError):
            provider_router.adapter_for_model("off-model")

    def test_secret_resolution(self):
        with mock.patch.dict("os.environ", {"ABC": "rahasia"}):
            self.assertEqual(provider_router.resolve_secret("env:ABC"), "rahasia")
        self.assertIsNone(provider_router.resolve_secret("env:TIDAK_ADA_XYZ"))
        self.assertIsNone(provider_router.resolve_secret("safestorage:x"))
        self.assertIsNone(provider_router.resolve_secret(None))


class QuotaTests(RouterTestCase):
    def test_daily_limit_blocks_with_quota_error_and_resets_next_day(self):
        provider_router.upsert_provider("gemini", "gemini", "Gemini", api_key_ref="env:GEMINI_API_KEY", daily_request_limit=2)
        adapter = provider_router.adapter_for_model("m", lambda: gemini_client.client)
        adapter.generate(self.request("m"))
        adapter.generate(self.request("m"))
        with self.assertRaises(ProviderError) as ctx:
            adapter.generate(self.request("m"))
        self.assertEqual(ctx.exception.kind, "quota")
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 2)
        with mock.patch.object(provider_router, "today", return_value="2099-01-01"):
            adapter.generate(self.request("m"))
            self.assertEqual(provider_router.usage_today("gemini")["requests"], 1)

    def test_token_usage_is_recorded_from_stream(self):
        adapter = provider_router.adapter_for_model("m", lambda: gemini_client.client)
        list(adapter.stream(self.request("m")))
        usage = provider_router.usage_today("gemini")
        self.assertEqual((usage["requests"], usage["input_tokens"], usage["output_tokens"]), (1, 3, 2))


class RoleRouteTests(RouterTestCase):
    def test_order_is_kept_and_disabled_providers_are_skipped(self):
        provider_router.upsert_provider("a", "openai_compat", "A", base_url="https://a")
        provider_router.upsert_provider("b", "openai_compat", "B", base_url="https://b")
        for model, provider in (("a1", "a"), ("b1", "b"), ("g1", "gemini")):
            provider_router.upsert_model(model, provider)
        provider_router.set_role_route("agent_step", ["a1", "b1", "g1"])
        self.assertEqual(provider_router.models_for_role("agent_step"), ["a1", "b1", "g1"])
        provider_router.upsert_provider("b", "openai_compat", "B", base_url="https://b", enabled=False)
        self.assertEqual(provider_router.models_for_role("agent_step"), ["a1", "g1"])
        provider_router.set_role_route("agent_step", ["g1"])
        self.assertEqual(provider_router.models_for_role("agent_step"), ["g1"])
        self.assertEqual(provider_router.models_for_role("tidak-ada"), [])

    def test_capabilities_roundtrip(self):
        provider_router.upsert_model("cap", "gemini", capabilities={"vision": True, "context_tokens": 1000})
        self.assertEqual(provider_router.model_capabilities("cap"), {"vision": True, "context_tokens": 1000})
        self.assertEqual(provider_router.model_capabilities("tidak-ada"), {})


class RoleOverrideTests(RouterTestCase, unittest.IsolatedAsyncioTestCase):
    def route(self):
        from schemas import RouteResult

        return RouteResult("GENERAL_CHAT", "LOW", "gemini-3.1-flash-lite", max_output_tokens=4000, fallback_model="gemini-3.5-flash-lite", fallback_verified=True)

    def test_no_role_route_keeps_registry_route(self):
        route = self.route()
        self.assertIs(provider_router.apply_role_override(route), route)

    async def test_async_override_uses_a_short_lived_snapshot(self):
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g")
        provider_router.upsert_model("groq-a", "groq")
        route = self.route()
        self.assertIs(await provider_router.apply_role_override_async(route), route)  # belum ada rute peran
        provider_router.set_role_route("agent_step", ["groq-a"])  # menulis = membuang snapshot
        self.assertEqual((await provider_router.apply_role_override_async(route)).model, "groq-a")
        db.execute("DELETE FROM role_routes")  # tanpa invalidasi: snapshot segar dipakai tanpa menyentuh DB
        self.assertEqual((await provider_router.apply_role_override_async(route)).model, "groq-a")
        provider_router.invalidate_role_cache()
        self.assertIs(await provider_router.apply_role_override_async(route), route)

    def test_role_route_replaces_models_and_clamps_output_budget(self):
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g")
        provider_router.upsert_model("groq-a", "groq", capabilities={"max_output_tokens": 1000})
        provider_router.upsert_model("groq-b", "groq")
        provider_router.set_role_route("agent_step", ["groq-a", "groq-b"])
        route = provider_router.apply_role_override(self.route())
        self.assertEqual((route.model, route.fallback_model, route.fallback_verified), ("groq-a", "groq-b", False))
        self.assertEqual(route.max_output_tokens, 1000)
        self.assertIn("[role:agent_step]", route.route_reason)

    def test_resume_guard_accepts_registered_models_only(self):
        from resume_guard import validate_resumable_state

        state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": []}], "model": "groq-a", "system_instruction": "s"}
        with self.assertRaises(ValueError):
            validate_resumable_state(state)
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g")
        provider_router.upsert_model("groq-a", "groq")
        self.assertEqual(validate_resumable_state(state)["model"], "groq-a")


class CrossProviderFallbackTests(RouterTestCase):
    def test_quota_exhausted_primary_provider_falls_back_to_gemini_in_agentic_stream(self):
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.test/v1", daily_request_limit=1)
        provider_router.upsert_model("groq-gpt", "groq")
        provider_router._reserve_request("groq", None)  # kuota harian sudah terpakai
        items = list(
            gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="groq-gpt",
                tool_dispatcher=lambda *a: ({}, None),
                fallback_model="gemini-fallback",
            )
        )
        self.assertIn("jawaban gemini", [i for i in items if isinstance(i, str)])
        self.assertEqual(self.fake.models_called, ["gemini-fallback"])


if __name__ == "__main__":
    unittest.main()
