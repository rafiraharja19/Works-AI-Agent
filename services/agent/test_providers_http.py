"""Fase 2: adapter OpenAI-compatible dan Anthropic dengan transport httpx palsu (tanpa jaringan)."""

import json
import unittest

import httpx

from providers import messages as msg
from providers.anthropic import STRUCTURED_TOOL, AnthropicAdapter, to_anthropic_messages
from providers.base import TOOL_MODE_ANY, TOOL_MODE_NONE, TurnRequest
from providers.errors import ProviderError, classify_error
from providers.openai_compat import OpenAICompatAdapter, to_openai_messages
from providers.tools import FunctionDeclaration, Tool

WEATHER = Tool([FunctionDeclaration(name="weather", description="cuaca", parameters={"type": "OBJECT", "properties": {"kota": {"type": "STRING"}}})])
HISTORY = [
    msg.message("user", [msg.text_part("cuaca Bandung?")]),
    msg.message("assistant", [msg.text_part("Saya cek."), msg.tool_call_part("weather", {"kota": "Bandung"})]),
    msg.message("user", [msg.tool_result_part("weather", {"suhu": 20})]),
]


def sse(*events: tuple[str | None, dict | str]) -> bytes:
    lines = []
    for name, data in events:
        if name:
            lines.append(f"event: {name}")
        lines.append("data: " + (data if isinstance(data, str) else json.dumps(data)))
        lines.append("")
    return ("\n".join(lines) + "\n").encode()


def client_for(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


class OpenAICompatTests(unittest.TestCase):
    def adapter(self, handler, key="sk-test"):
        return OpenAICompatAdapter("https://api.example.com/v1/", lambda: key, client=client_for(handler))

    def test_message_conversion_pairs_tool_ids_and_orders_tool_message(self) -> None:
        converted = to_openai_messages(HISTORY, "sistem")
        self.assertEqual([m["role"] for m in converted], ["system", "user", "assistant", "tool"])
        call_id = converted[2]["tool_calls"][0]["id"]
        self.assertEqual(converted[3]["tool_call_id"], call_id)
        self.assertEqual(json.loads(converted[2]["tool_calls"][0]["function"]["arguments"]), {"kota": "Bandung"})
        self.assertEqual(json.loads(converted[3]["content"]), {"suhu": 20})

    def test_generate_builds_request_and_parses_tool_calls_and_usage(self) -> None:
        seen = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen["url"], seen["auth"], seen["body"] = str(request.url), request.headers["authorization"], json.loads(request.content)
            return httpx.Response(200, json={
                "model": "gpt-x", "usage": {"prompt_tokens": 11, "completion_tokens": 5},
                "choices": [{"finish_reason": "tool_calls", "message": {"content": None, "tool_calls": [
                    {"id": "c1", "type": "function", "function": {"name": "weather", "arguments": "{\"kota\": \"Jakarta\"}"}}]}}],
            })

        result = self.adapter(handler).generate(TurnRequest(model="gpt-x", messages=HISTORY[:1], tools=[WEATHER], tool_mode=TOOL_MODE_ANY, allowed_tools=["weather"], temperature=0.2, max_output_tokens=99))
        self.assertEqual(seen["url"], "https://api.example.com/v1/chat/completions")
        self.assertEqual(seen["auth"], "Bearer sk-test")
        self.assertEqual(seen["body"]["tool_choice"], {"type": "function", "function": {"name": "weather"}})
        self.assertEqual(seen["body"]["tools"][0]["function"]["parameters"]["type"], "object")
        self.assertEqual((seen["body"]["max_tokens"], seen["body"]["temperature"]), (99, 0.2))
        self.assertEqual(result.tool_calls[0]["args"], {"kota": "Jakarta"})
        self.assertEqual(result.raw.usage_metadata.prompt_token_count, 11)
        self.assertEqual(result.raw.candidates[0].finish_reason, "STOP")

    def test_tool_mode_none_and_structured_output(self) -> None:
        captured = []

        def handler(request: httpx.Request) -> httpx.Response:
            captured.append(json.loads(request.content))
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": "{\"a\": 1}"}}]})

        adapter = self.adapter(handler)
        adapter.generate(TurnRequest(model="m", messages=HISTORY[:1], tools=[WEATHER], tool_mode=TOOL_MODE_NONE))
        self.assertEqual(captured[0]["tool_choice"], "none")
        result = adapter.generate(TurnRequest(model="m", messages=HISTORY[:1], response_schema={"type": "object"}))
        self.assertEqual(result.parsed, {"a": 1})
        self.assertEqual(captured[1]["response_format"]["type"], "json_schema")

    def test_stream_yields_text_then_final_parts_with_accumulated_tool_args(self) -> None:
        body = sse(
            (None, {"model": "gpt-x", "choices": [{"delta": {"content": "Saya "}}]}),
            (None, {"choices": [{"delta": {"content": "cek."}}]}),
            (None, {"choices": [{"delta": {"tool_calls": [{"index": 0, "id": "c9", "function": {"name": "weather", "arguments": "{\"kota\""}}]}}]}),
            (None, {"choices": [{"delta": {"tool_calls": [{"index": 0, "function": {"arguments": ": \"Solo\"}"}}]}, "finish_reason": "tool_calls"}]}),
            (None, {"choices": [], "usage": {"prompt_tokens": 7, "completion_tokens": 3}}),
            (None, "[DONE]"),
        )
        adapter = self.adapter(lambda request: httpx.Response(200, content=body, headers={"content-type": "text/event-stream"}))
        deltas = list(adapter.stream(TurnRequest(model="gpt-x", messages=HISTORY[:1], tools=[WEATHER])))
        self.assertEqual("".join(d.text for d in deltas if d.text), "Saya cek.")
        final = deltas[-1]
        self.assertEqual([p["type"] for p in final.parts], ["text", "tool_call"])
        self.assertEqual((final.parts[1]["id"], final.parts[1]["args"]), ("c9", {"kota": "Solo"}))
        self.assertEqual(final.raw.usage_metadata.candidates_token_count, 3)

    def test_errors_are_classified(self) -> None:
        quota = self.adapter(lambda request: httpx.Response(429, json={"error": {"message": "rate limited"}}))
        with self.assertRaises(ProviderError) as ctx:
            quota.generate(TurnRequest(model="m", messages=HISTORY[:1]))
        self.assertEqual(classify_error(ctx.exception), "quota")

        def boom(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectTimeout("lambat")

        with self.assertRaises(ProviderError) as ctx:
            self.adapter(boom).generate(TurnRequest(model="m", messages=HISTORY[:1]))
        self.assertEqual(ctx.exception.kind, "transient")

    def test_non_image_inline_is_rejected_and_file_refs_become_a_note(self) -> None:
        with self.assertRaises(ValueError):
            to_openai_messages([msg.message("user", [msg.inline_part("application/pdf", "AA==")])], None)
        # AB-04-01: rujukan Gemini Files tidak menggagalkan giliran; diganti catatan teks.
        out = to_openai_messages([msg.message("user", [msg.file_part("files/x")])], None)
        self.assertNotIn("files/x", str(out))


class AnthropicTests(unittest.TestCase):
    def adapter(self, handler):
        return AnthropicAdapter(lambda: "ak-test", client=client_for(handler))

    def test_message_conversion_merges_roles_and_puts_tool_result_first(self) -> None:
        history = HISTORY + [msg.message("user", [msg.text_part("lanjut")])]
        converted = to_anthropic_messages(history)
        self.assertEqual([m["role"] for m in converted], ["user", "assistant", "user"])
        self.assertEqual([b["type"] for b in converted[1]["content"]], ["text", "tool_use"])
        self.assertEqual([b["type"] for b in converted[2]["content"]], ["tool_result", "text"])
        self.assertEqual(converted[2]["content"][0]["tool_use_id"], converted[1]["content"][1]["id"])

    def test_generate_request_headers_tool_choice_and_parse(self) -> None:
        seen = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen["headers"], seen["body"], seen["url"] = request.headers, json.loads(request.content), str(request.url)
            return httpx.Response(200, json={"model": "claude-x", "stop_reason": "tool_use", "usage": {"input_tokens": 4, "output_tokens": 2},
                                             "content": [{"type": "text", "text": "ok"}, {"type": "tool_use", "id": "t1", "name": "weather", "input": {"kota": "X"}}]})

        result = self.adapter(handler).generate(TurnRequest(model="claude-x", messages=HISTORY[:1], system_instruction="sis", tools=[WEATHER], tool_mode=TOOL_MODE_ANY, allowed_tools=["weather"]))
        self.assertEqual(seen["url"], "https://api.anthropic.com/v1/messages")
        self.assertEqual((seen["headers"]["x-api-key"], seen["headers"]["anthropic-version"]), ("ak-test", "2023-06-01"))
        self.assertEqual(seen["body"]["tool_choice"], {"type": "tool", "name": "weather"})
        self.assertEqual((seen["body"]["system"], seen["body"]["max_tokens"]), ("sis", 4096))
        self.assertEqual(seen["body"]["tools"][0]["input_schema"]["type"], "object")
        self.assertEqual((result.text, result.tool_calls[0]["name"], result.tool_calls[0]["id"]), ("ok", "weather", "t1"))
        self.assertEqual(result.raw.usage_metadata.prompt_token_count, 4)

    def test_structured_output_uses_forced_tool(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            assert body["tool_choice"] == {"type": "tool", "name": STRUCTURED_TOOL}
            return httpx.Response(200, json={"content": [{"type": "tool_use", "id": "t", "name": STRUCTURED_TOOL, "input": {"a": 2}}]})

        result = self.adapter(handler).generate(TurnRequest(model="m", messages=HISTORY[:1], response_schema={"type": "object"}))
        self.assertEqual(result.parsed, {"a": 2})
        self.assertEqual(result.tool_calls, [])

    def test_stream_events(self) -> None:
        body = sse(
            ("message_start", {"type": "message_start", "message": {"model": "claude-x", "usage": {"input_tokens": 9}}}),
            ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
            ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Halo"}}),
            ("content_block_start", {"type": "content_block_start", "index": 1, "content_block": {"type": "tool_use", "id": "t7", "name": "weather"}}),
            ("content_block_delta", {"type": "content_block_delta", "index": 1, "delta": {"type": "input_json_delta", "partial_json": "{\"kota\":"}}),
            ("content_block_delta", {"type": "content_block_delta", "index": 1, "delta": {"type": "input_json_delta", "partial_json": " \"Y\"}"}}),
            ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "tool_use"}, "usage": {"output_tokens": 6}}),
            ("message_stop", {"type": "message_stop"}),
        )
        adapter = self.adapter(lambda request: httpx.Response(200, content=body, headers={"content-type": "text/event-stream"}))
        deltas = list(adapter.stream(TurnRequest(model="claude-x", messages=HISTORY[:1], tools=[WEATHER])))
        self.assertEqual(deltas[0].text, "Halo")
        final = deltas[-1]
        self.assertEqual([p["type"] for p in final.parts], ["text", "tool_call"])
        self.assertEqual(final.parts[1]["args"], {"kota": "Y"})
        self.assertEqual((final.raw.usage_metadata.prompt_token_count, final.raw.usage_metadata.candidates_token_count), (9, 6))

    def test_overloaded_error_event_is_transient(self) -> None:
        body = sse(("error", {"type": "error", "error": {"type": "overloaded_error", "message": "sibuk"}}))
        adapter = self.adapter(lambda request: httpx.Response(200, content=body, headers={"content-type": "text/event-stream"}))
        with self.assertRaises(ProviderError) as ctx:
            list(adapter.stream(TurnRequest(model="m", messages=HISTORY[:1])))
        self.assertEqual(classify_error(ctx.exception), "transient")

    def test_http_error_status_maps_to_quota(self) -> None:
        adapter = self.adapter(lambda request: httpx.Response(429, json={"error": {"type": "rate_limit_error", "message": "x"}}))
        with self.assertRaises(ProviderError) as ctx:
            adapter.generate(TurnRequest(model="m", messages=HISTORY[:1]))
        self.assertEqual(ctx.exception.kind, "quota")


if __name__ == "__main__":
    unittest.main()
