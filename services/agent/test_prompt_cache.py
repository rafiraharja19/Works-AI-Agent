"""Prompt caching (15.3-b): penanda batas awalan stabil, `cache_control` Anthropic, dan telemetri cache hit di tabel pemakaian."""

import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import httpx

import provider_router
from prompt_builder import build_prompt
from providers.anthropic import AnthropicAdapter
from providers.base import TurnRequest
from providers.common import CACHE_BOUNDARY, split_cache_boundary, strip_cache_boundary, telemetry_chunk
from providers.gemini import GeminiAdapter
from providers.messages import message, text_part
from providers.openai_compat import OpenAICompatAdapter
from schemas import ContextResult, RouteResult
from store import db

STABLE = "BASIS " * 50
REST = "RESPONSE INSTRUCTIONS khusus giliran ini"
SYSTEM = f"{STABLE}{CACHE_BOUNDARY}{REST}"


def request(system=SYSTEM, messages=None, model="claude-test", tools=None):
    return TurnRequest(model=model, messages=messages or [message("user", [text_part("halo")])], system_instruction=system, tools=tools)


class BoundaryTests(unittest.TestCase):
    def test_helpers_split_and_strip(self):  # C13-04
        self.assertEqual(split_cache_boundary(SYSTEM), (STABLE, REST))
        self.assertEqual(split_cache_boundary("tanpa penanda"), (None, "tanpa penanda"))
        self.assertEqual(split_cache_boundary(None), (None, ""))
        self.assertEqual(strip_cache_boundary(SYSTEM), STABLE + REST)
        self.assertNotIn(CACHE_BOUNDARY, strip_cache_boundary(SYSTEM))
        self.assertEqual(split_cache_boundary(f"{CACHE_BOUNDARY}x"), (None, "x"))  # awalan kosong tidak dicache

    def test_build_prompt_marks_the_end_of_the_stable_prefix_exactly_once(self):  # C13-04
        route = RouteResult(intent="general", complexity="standard", model="m")
        result = build_prompt(message="Halo", route=route, context=ContextResult(recent_history=[], summary="Ringkasan"), user_name="Rafi")
        stable, rest = split_cache_boundary(result.system_instruction)
        self.assertEqual(result.system_instruction.count(CACHE_BOUNDARY), 1)
        self.assertEqual(len(stable), result.stable_prefix_chars)
        self.assertIn("Rafi", stable)
        self.assertIn("RESPONSE INSTRUCTIONS", rest)


class CodingRulesCacheTests(unittest.TestCase):  # 22.3-b
    def test_the_rules_block_sits_before_the_boundary(self):
        import coding_rules

        context = ContextResult(recent_history=[], current_intent="general", summary=None)
        route = RouteResult(intent="general", complexity="standard", model="m")
        block = coding_rules.block("full")
        text = build_prompt(message="halo", route=route, context=context, coding_rules_text=block).system_instruction
        stable, rest = split_cache_boundary(text)
        self.assertIn(block, stable)
        self.assertNotIn("CODING RULES", rest)


class AnthropicCacheTests(unittest.TestCase):
    def adapter(self, handler=None):
        client = httpx.Client(transport=httpx.MockTransport(handler)) if handler else None
        return AnthropicAdapter(lambda: "k", client=client)

    def test_system_becomes_two_blocks_with_a_breakpoint_on_the_stable_one(self):  # C13-04
        body = self.adapter()._body(request(), stream=False)
        self.assertEqual(body["system"], [
            {"type": "text", "text": STABLE, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": REST},
        ])
        self.assertNotIn(CACHE_BOUNDARY, json.dumps(body))

    def test_a_second_breakpoint_sits_on_the_last_message_block(self):  # C13-04
        messages = [message("user", [text_part("satu")]), message("assistant", [text_part("dua")]), message("user", [text_part("tiga")])]
        body = self.adapter()._body(request(messages=messages), stream=False)
        marked = [(i, b) for i, m in enumerate(body["messages"]) for b in m["content"] if b.get("cache_control")]
        self.assertEqual([(i, b["text"]) for i, b in marked], [(2, "tiga")])
        total = sum(1 for m in body["messages"] for b in m["content"] if b.get("cache_control")) + sum(1 for b in body["system"] if b.get("cache_control"))
        self.assertLessEqual(total, 4)

    def test_without_a_boundary_system_stays_a_plain_string(self):  # C13-04
        body = self.adapter()._body(request(system="tanpa penanda"), stream=False)
        self.assertEqual(body["system"], "tanpa penanda")

    def test_cache_can_be_turned_off(self):  # C13-04
        with mock.patch.dict(os.environ, {"AI_PROMPT_CACHE": "off"}):
            body = self.adapter()._body(request(), stream=False)
        self.assertEqual(body["system"], STABLE + REST)
        self.assertNotIn("cache_control", json.dumps(body))

    def test_generate_reports_cache_read_and_write_tokens(self):  # C13-04
        payload = {"model": "claude-test", "content": [{"type": "text", "text": "ok"}], "stop_reason": "end_turn",
                   "usage": {"input_tokens": 12, "cache_read_input_tokens": 3000, "cache_creation_input_tokens": 200, "output_tokens": 40}}
        adapter = self.adapter(lambda r: httpx.Response(200, json=payload))
        usage = adapter.generate(request()).raw.usage_metadata
        self.assertEqual(usage.prompt_token_count, 12 + 3000 + 200)  # total masukan, seperti Gemini
        self.assertEqual((usage.cached_content_token_count, usage.cache_write_token_count, usage.candidates_token_count), (3000, 200, 40))

    def test_stream_reports_cache_tokens_from_message_start(self):  # C13-04
        events = [
            ("message_start", {"type": "message_start", "message": {"model": "claude-test", "usage": {"input_tokens": 5, "cache_read_input_tokens": 1500, "cache_creation_input_tokens": 0}}}),
            ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text"}}),
            ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "hai"}}),
            ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 7}}),
        ]
        sse = "".join(f"event: {name}\ndata: {json.dumps(data)}\n\n" for name, data in events)
        adapter = self.adapter(lambda r: httpx.Response(200, content=sse.encode(), headers={"content-type": "text/event-stream"}))
        last = list(adapter.stream(request()))[-1]
        usage = last.raw.usage_metadata
        self.assertEqual((usage.prompt_token_count, usage.cached_content_token_count, usage.candidates_token_count), (1505, 1500, 7))


class OtherAdapterTests(unittest.TestCase):
    def test_openai_compatible_strips_the_boundary_and_reads_cached_tokens(self):  # C13-04
        seen = {}

        def handler(r):
            seen["body"] = json.loads(r.content)
            return httpx.Response(200, json={"model": "m", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}],
                                             "usage": {"prompt_tokens": 2000, "completion_tokens": 5, "prompt_tokens_details": {"cached_tokens": 1536}}})

        adapter = OpenAICompatAdapter("https://api.test/v1", lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)))
        usage = adapter.generate(request(model="gpt-test")).raw.usage_metadata
        self.assertEqual(seen["body"]["messages"][0], {"role": "system", "content": STABLE + REST})
        self.assertEqual((usage.prompt_token_count, usage.cached_content_token_count), (2000, 1536))

    def test_openrouter_cache_write_tokens_are_reported(self):  # C13-04 (T16-15)
        def handler(r):
            return httpx.Response(200, json={"model": "m", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}],
                                             "usage": {"prompt_tokens": 13540, "completion_tokens": 5, "prompt_tokens_details": {"cached_tokens": 0, "cache_write_tokens": 13531}}})

        adapter = OpenAICompatAdapter("https://openrouter.ai/api/v1", lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)))
        usage = adapter.generate(request(model="anthropic/claude-haiku-5.5")).raw.usage_metadata
        self.assertEqual((usage.cached_content_token_count, usage.cache_write_token_count), (0, 13531))

    def test_openrouter_anthropic_models_get_a_cache_breakpoint(self):  # C13-04
        seen = {}

        def handler(r):
            seen["body"] = json.loads(r.content)
            return httpx.Response(200, json={"model": "m", "choices": [{"finish_reason": "stop", "message": {"content": "ok"}}], "usage": {}})

        adapter = OpenAICompatAdapter("https://openrouter.ai/api/v1", lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)))
        adapter.generate(request(model="anthropic/claude-test"))
        self.assertEqual(seen["body"]["messages"][0]["content"], [
            {"type": "text", "text": STABLE, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": REST},
        ])

    def test_gemini_never_sees_the_boundary(self):  # C13-04
        adapter = GeminiAdapter(lambda: None)
        self.assertEqual(adapter._config(request()).system_instruction, STABLE + REST)


class UsageTableTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def usage(self, **fields):
        return SimpleNamespace(usage_metadata=SimpleNamespace(prompt_token_count=1000, candidates_token_count=50, **fields))

    def test_cache_tokens_accumulate_per_provider_and_day(self):  # C13-04
        provider_router._reserve_request("gemini", None)
        provider_router._record_tokens("gemini", self.usage(cached_content_token_count=700))
        provider_router._record_tokens("gemini", self.usage(cached_content_token_count=300, cache_write_token_count=100))
        provider_router._record_tokens("gemini", self.usage())  # tanpa info cache tetap dihitung
        self.assertEqual(provider_router.cache_usage_today("gemini"), {"cached_tokens": 1000, "cache_write_tokens": 100})
        self.assertEqual(provider_router.usage_today("gemini"), {"requests": 1, "input_tokens": 3000, "output_tokens": 150})

    def test_telemetry_chunk_carries_cache_fields(self):  # C13-04
        chunk = telemetry_chunk("m", 100, 5, "stop", cached_tokens=60, cache_write_tokens=10)
        self.assertEqual((chunk.usage_metadata.cached_content_token_count, chunk.usage_metadata.cache_write_token_count), (60, 10))
        plain = telemetry_chunk("m", 100, 5)
        self.assertIsNone(plain.usage_metadata.cached_content_token_count)


if __name__ == "__main__":
    unittest.main()
