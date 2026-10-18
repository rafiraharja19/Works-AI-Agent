import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import gemini_client
from evaluation.r07_acceptance import BudgetExceeded, ProviderLedger, research_delivery_status


class R07AcceptanceBudgetTests(unittest.TestCase):
    def test_research_delivery_requires_explicit_partial_label(self):
        partial = {"partial_reasons": ["quality:x"], "quality": {"passed": False}}
        self.assertEqual(
            research_delivery_status(partial, "# Laporan riset parsial\n\n**Status: parsial.** x"),
            ("partial", True),
        )
        self.assertEqual(research_delivery_status(partial, "# Laporan"), ("partial", False))
        self.assertEqual(research_delivery_status({"quality": {"passed": True}}, "# Laporan"), ("final", True))

    def test_gemini_call_cap_is_checked_before_extra_call(self):
        ledger = ProviderLedger(max_gemini_calls=1, max_paid_equivalent_usd=1)
        ledger.reserve_gemini("gemini-3.1-flash-lite", "stream", 2048)
        with self.assertRaisesRegex(BudgetExceeded, "gemini_call_cap"):
            ledger.reserve_gemini("gemini-3.1-flash-lite", "stream", 2048)

    def test_stream_usage_keeps_cumulative_max_and_prices_by_model(self):
        ledger = ProviderLedger(max_paid_equivalent_usd=1)
        call = ledger.reserve_gemini("gemini-3.5-flash-lite", "stream", 2048)
        ledger.observe(call, SimpleNamespace(usage_metadata=SimpleNamespace(prompt_token_count=1000, candidates_token_count=20)))
        ledger.observe(call, SimpleNamespace(usage_metadata=SimpleNamespace(prompt_token_count=1000, candidates_token_count=80)))
        self.assertEqual((call.input_tokens, call.output_tokens), (1000, 80))
        self.assertAlmostEqual(ledger.paid_equivalent_usd, 0.0005)

    def test_tavily_cap_and_conservative_credit_cost(self):
        ledger = ProviderLedger(max_tavily_requests=1, max_paid_equivalent_usd=1)
        ledger.reserve_tavily("advanced_search", 2)
        self.assertEqual(ledger.tavily_credits, 2)
        self.assertAlmostEqual(ledger.paid_equivalent_usd, 0.016)
        with self.assertRaisesRegex(BudgetExceeded, "tavily_request_cap"):
            ledger.reserve_tavily("extract", 1)

    def test_unknown_model_is_rejected_before_network(self):
        ledger = ProviderLedger(max_paid_equivalent_usd=1)
        with self.assertRaisesRegex(BudgetExceeded, "model_not_in_frozen_price_table"):
            ledger.reserve_gemini("gemini-unknown", "stream")

    def test_forced_render_call_disables_sdk_automatic_function_calling(self):
        response = SimpleNamespace(
            candidates=[SimpleNamespace(content=SimpleNamespace(parts=[SimpleNamespace(function_call=SimpleNamespace(name="render_diagram", args={"title": "x", "mermaid": "flowchart TD\nA-->B"}))]))]
        )
        provider = mock.Mock(return_value=response)
        tool = types.Tool(function_declarations=[types.FunctionDeclaration(name="render_diagram", description="x")])
        with mock.patch.object(gemini_client.client.models, "generate_content", provider, create=True):
            calls = gemini_client.generate_forced_tool_calls([], "gemini-3.1-flash-lite", tool, ["render_diagram"])
        self.assertEqual(calls[0][0], "render_diagram")
        config = provider.call_args.kwargs["config"]
        self.assertTrue(config.automatic_function_calling.disable)


if __name__ == "__main__":
    unittest.main()
