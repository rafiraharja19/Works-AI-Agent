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


class _FakeResponse:
    def __init__(self, status=200, body=b"", chunks=None, fail_after=None):
        self.status_code, self.closed = status, False
        self._chunks = chunks if chunks is not None else [body]
        self._fail = fail_after

    def iter_content(self, _size):
        for chunk in self._chunks:
            yield chunk
        if self._fail:
            raise OSError("reset")

    def close(self):
        self.closed = True


class ProbeTests(unittest.TestCase):
    """22.2-b: uji sambungan dan daftar model, tanpa jaringan (web_extract._request diganti)."""

    def setUp(self) -> None:
        from unittest import mock

        import web_extract

        self.web_extract, self.calls, self.reply = web_extract, [], _FakeResponse()
        self.addCleanup(mock.patch.stopall)

        def fake_request(ip, port, scheme, host, target, headers, timeout):
            self.calls.append({"ip": ip, "port": port, "scheme": scheme, "host": host, "target": target, "headers": headers, "timeout": timeout})
            if isinstance(self.reply, Exception):
                raise self.reply
            return self.reply

        mock.patch.object(web_extract, "_request", fake_request).start()
        mock.patch.object(web_extract, "_getaddrinfo", lambda host, port, *a, **k: [(2, 1, 6, "", ("93.184.216.34", port))]).start()

    def probe(self, **kw):
        import provider_admin

        kw.setdefault("kind", "openai_compat")
        kw.setdefault("base_url", "https://api.example.com/v1")
        return provider_admin.probe(kw.pop("kind"), kw.pop("base_url"), **kw)

    def test_ok_lists_models_and_never_echoes_the_key(self) -> None:
        self.reply = _FakeResponse(200, json.dumps({"data": [{"id": "m-1"}, {"id": "m-2"}, {"id": "bad id"}]}).encode())
        result = self.probe(api_key="sk-secret")
        self.assertEqual((result["status"], result["models"], result["ok"]), ("ok", ["m-1", "m-2"], True))
        self.assertNotIn("sk-secret", json.dumps(result))
        self.assertEqual(self.calls[0]["headers"]["authorization"], "Bearer sk-secret")
        self.assertEqual((self.calls[0]["ip"], self.calls[0]["target"], self.calls[0]["timeout"][1] <= 15.0), ("93.184.216.34", "/v1/models", True))
        self.assertTrue(self.reply.closed)

    def test_gemini_and_anthropic_shapes(self) -> None:
        self.reply = _FakeResponse(200, json.dumps({"models": [{"name": "models/gemini-x"}]}).encode())
        self.assertEqual(self.probe(kind="gemini", base_url=None, api_key="k")["models"], ["gemini-x"])
        self.assertEqual(self.calls[0]["headers"]["x-goog-api-key"], "k")
        self.reply = _FakeResponse(200, json.dumps({"data": [{"id": "claude-x"}]}).encode())
        self.assertEqual(self.probe(kind="anthropic", base_url=None, api_key="k")["models"], ["claude-x"])
        self.assertEqual(self.calls[1]["headers"]["x-api-key"], "k")

    def test_401_is_key_rejected(self) -> None:
        self.reply = _FakeResponse(401, b"{}")
        self.assertEqual(self.probe(api_key="bad")["status"], "key_rejected")

    def test_404_or_empty_list_is_no_model_list_and_flow_continues(self) -> None:
        self.reply = _FakeResponse(404, b"")
        result = self.probe()
        self.assertEqual((result["status"], result["ok"]), ("no_model_list", True))
        self.reply = _FakeResponse(200, b"not json")
        self.assertEqual(self.probe()["status"], "no_model_list")

    def test_timeout_and_broken_body_are_not_reachable(self) -> None:
        self.reply = self.web_extract.WebExtractError("fetch_failed", "x")
        self.assertEqual(self.probe()["status"], "not_reachable")
        self.reply = _FakeResponse(200, chunks=[b"{"], fail_after=True)
        self.assertEqual(self.probe()["status"], "not_reachable")

    def test_huge_body_is_cut(self) -> None:
        import provider_admin

        self.reply = _FakeResponse(200, chunks=[b"x" * 65536] * (provider_admin.PROBE_MAX_BYTES // 65536 + 2))
        self.assertEqual(self.probe()["status"], "bad_response")
        self.assertTrue(self.reply.closed)

    def test_redirect_is_not_followed(self) -> None:
        self.reply = _FakeResponse(302, b"")
        self.assertEqual(self.probe()["status"], "bad_response")
        self.assertEqual(len(self.calls), 1)

    def test_private_non_local_addresses_are_refused_before_any_request(self) -> None:
        import provider_admin

        for url in ("https://192.168.1.5/v1", "https://10.0.0.1/v1", "https://169.254.169.254/v1", "https://[fd00::1]/v1", "https://user:p@api.example.com/v1", "https://api.example.com:8443/v1"):
            with self.assertRaises(provider_admin.AdminError, msg=url):
                self.probe(base_url=url)
        self.web_extract._getaddrinfo = lambda host, port, *a, **k: [(2, 1, 6, "", ("10.1.2.3", port))]
        with self.assertRaises(provider_admin.AdminError):
            self.probe(base_url="https://rebind.example.com/v1")
        self.assertEqual(self.calls, [])

    def test_local_hosts_are_allowed_on_any_port_without_key(self) -> None:
        self.reply = _FakeResponse(200, json.dumps({"data": [{"id": "llama3"}]}).encode())
        self.assertEqual(self.probe(base_url="http://localhost:11434/v1")["models"], ["llama3"])
        self.assertEqual((self.calls[0]["ip"], self.calls[0]["port"], "authorization" in self.calls[0]["headers"]), ("127.0.0.1", 11434, False))
        self.probe(base_url="http://[::1]:1234/v1")
        self.assertEqual(self.calls[1]["ip"], "::1")

    def test_local_provider_that_does_not_answer(self) -> None:
        self.reply = self.web_extract.WebExtractError("fetch_failed", "x")
        self.assertEqual(self.probe(base_url="http://localhost:11434/v1")["status"], "not_reachable")
        self.assertEqual([c["ip"] for c in self.calls], ["127.0.0.1", "::1"])

    def test_bad_key_characters_are_refused(self) -> None:
        import provider_admin

        for key in ("a\r\nX: y", "has space", "x" * 5000):
            with self.assertRaises(provider_admin.AdminError):
                self.probe(api_key=key)

    def test_check_key_uses_probe(self) -> None:
        from unittest import mock

        from routers import secrets

        with mock.patch("secret_store.resolve_env", return_value="k"):
            self.reply = _FakeResponse(403, b"")
            self.assertEqual(secrets.check_key("groq_api_key"), {"ok": False, "detail": "The provider rejected the key."})
            self.reply = _FakeResponse(200, json.dumps({"data": [{"id": "m"}]}).encode())
            self.assertTrue(secrets.check_key("groq_api_key")["ok"])
            self.assertEqual(self.calls[-1]["host"], "api.groq.com")
