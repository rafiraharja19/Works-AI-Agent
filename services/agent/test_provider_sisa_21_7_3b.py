"""Fase 21.7-3b (AB-04-05): kuota dihitung setelah panggilan berhasil, satu klien httpx bersama per timeout, urutan model cadangan dari registry."""

import unittest
from types import SimpleNamespace
from unittest import mock

import gemini_client
import model_registry
import provider_router
from providers import common
from providers.base import TurnRequest
from providers.errors import ProviderError
from store import db
from test_provider_router import RouterTestCase


class QuotaAfterSuccessTests(RouterTestCase):
    def request(self, model):
        return TurnRequest(model=model, messages=[])

    def adapter(self, limit=None):
        provider_router.upsert_provider("gemini", "gemini", "Gemini", api_key_ref="env:GEMINI_API_KEY", daily_request_limit=limit)
        return provider_router.adapter_for_model("m", lambda: gemini_client.client)

    def test_a_failed_generate_does_not_use_up_quota(self):
        adapter = self.adapter(limit=2)
        with mock.patch.object(adapter.inner, "generate", side_effect=ProviderError("boom", status=500, kind="server")):
            for _ in range(5):  # retry sabar: tidak ada yang berhasil
                with self.assertRaises(ProviderError):
                    adapter.generate(self.request("m"))
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 0)
        adapter.generate(self.request("m"))  # kuota masih utuh
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 1)

    def test_a_stream_that_fails_before_any_output_is_not_counted(self):
        adapter = self.adapter(limit=1)

        def broken(_request):
            raise ProviderError("down", status=503, kind="server")
            yield  # pragma: no cover

        with mock.patch.object(adapter.inner, "stream", broken):
            with self.assertRaises(ProviderError):
                list(adapter.stream(self.request("m")))
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 0)

    def test_a_successful_stream_counts_exactly_once(self):
        adapter = self.adapter(limit=5)
        list(adapter.stream(self.request("m")))
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 1)

    def test_the_limit_still_blocks_once_reached(self):
        adapter = self.adapter(limit=1)
        adapter.generate(self.request("m"))
        with self.assertRaises(ProviderError) as ctx:
            adapter.generate(self.request("m"))
        self.assertEqual(ctx.exception.kind, "quota")
        self.assertEqual(provider_router.usage_today("gemini")["requests"], 1)

    def test_model_usage_requests_follow_the_same_rule(self):
        adapter = self.adapter()
        with mock.patch.object(adapter.inner, "generate", side_effect=ProviderError("boom", status=500, kind="server")):
            with self.assertRaises(ProviderError):
                adapter.generate(self.request("m"))
        self.assertIsNone(db.row("SELECT requests FROM model_usage WHERE model_id = 'm'"))
        adapter.generate(self.request("m"))
        self.assertEqual(db.row("SELECT requests FROM model_usage WHERE model_id = 'm'")["requests"], 1)


class SharedClientTests(unittest.TestCase):
    def tearDown(self):
        common._shared_clients.clear()

    def test_the_same_timeout_reuses_one_client(self):
        first = common.build_client(None, 12.5)
        self.assertIs(first, common.build_client(None, 12.5))
        self.assertIsNot(first, common.build_client(None, 30.0))

    def test_an_injected_client_wins_and_a_closed_shared_client_is_replaced(self):
        injected = object()
        self.assertIs(common.build_client(injected, 5), injected)
        shared = common.build_client(None, 7.0)
        shared.close()
        self.assertIsNot(shared, common.build_client(None, 7.0))


class FallbackChainTests(unittest.TestCase):
    def test_the_fallback_order_comes_from_the_registry(self):
        self.assertEqual(gemini_client.FALLBACK_MODELS, list(model_registry.FALLBACK_CHAIN))
        self.assertEqual(model_registry.FALLBACK_CHAIN[-1], model_registry.MODEL_35)


class FileRoutesTests(unittest.TestCase):
    def test_file_endpoints_do_not_block_the_event_loop(self):  # AB-02-03
        import inspect

        from routers import files

        self.assertFalse(inspect.iscoroutinefunction(files.get_file))
        self.assertFalse(inspect.iscoroutinefunction(files.get_chat_file_content))


if __name__ == "__main__":
    unittest.main()
