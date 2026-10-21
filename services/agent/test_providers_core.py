"""Fase 2: tipe netral, normalisasi skema, klasifikasi galat, dan adapter Gemini dengan klien palsu."""

import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

from providers import messages as msg
from providers.base import TOOL_MODE_ANY, TOOL_MODE_NONE, TurnRequest
from providers.errors import ProviderError, classify_error
from providers.gemini import GeminiAdapter, is_empty_text_part, legacy_contents_to_neutral, to_sdk_contents
from providers.schema import to_json_schema
from providers.tools import FunctionDeclaration, Tool, declaration_names

WEATHER = FunctionDeclaration(
    name="weather",
    description="cuaca",
    parameters={"type": "OBJECT", "properties": {"kota": {"type": "STRING"}, "hari": {"type": "ARRAY", "items": {"type": "INTEGER"}}}, "required": ["kota"]},
)


class SchemaAndErrorTests(unittest.TestCase):
    def test_json_schema_lowercases_types_recursively_without_touching_property_names(self) -> None:
        schema = WEATHER.json_schema
        self.assertEqual(schema["type"], "object")
        self.assertEqual(schema["properties"]["hari"]["items"]["type"], "integer")
        self.assertIn("kota", schema["properties"])
        self.assertEqual(to_json_schema({"properties": {"type": {"type": "STRING"}}}), {"properties": {"type": {"type": "string"}}})
        self.assertEqual(FunctionDeclaration(name="x").json_schema, {"type": "object", "properties": {}})

    def test_classify_error(self) -> None:
        self.assertEqual(classify_error(ProviderError("x", status=429)), "quota")
        self.assertEqual(classify_error(RuntimeError("RESOURCE_EXHAUSTED")), "quota")
        self.assertEqual(classify_error(ProviderError("x", status=503)), "transient")
        self.assertEqual(classify_error(TimeoutError()), "transient")
        self.assertEqual(classify_error(ValueError("bad request")), "permanent")
        self.assertEqual(ProviderError("x", status=429).kind, "quota")

    def test_declaration_names(self) -> None:
        self.assertEqual(declaration_names([Tool([WEATHER])]), {"weather"})
        self.assertEqual(declaration_names(None), set())


class MessageTests(unittest.TestCase):
    def test_from_turns_maps_roles_and_prepends_files(self) -> None:
        ref = SimpleNamespace(uri="files/abc", mime_type="application/pdf")
        messages = msg.from_turns([{"role": "model", "text": "hai"}, {"role": "user", "text": "tanya"}], file_refs=[ref])
        self.assertEqual(messages[0]["role"], "assistant")
        self.assertEqual([p["type"] for p in messages[1]["parts"]], ["file", "text"])


class GeminiAdapterTests(unittest.TestCase):
    def make(self, chunks=None, response=None):
        models = mock.Mock()
        models.generate_content_stream.return_value = iter(chunks or [])
        models.generate_content.return_value = response
        client = SimpleNamespace(models=models)
        return GeminiAdapter(lambda: client), models

    @staticmethod
    def chunk(parts, text=None):
        return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=SimpleNamespace(parts=parts))])

    def test_contents_roundtrip_keeps_thought_signature(self) -> None:
        call = types.Part(function_call=types.FunctionCall(name="weather", args={"kota": "Bandung"}), thought_signature=b"\x00sig")
        adapter, models = self.make(chunks=[self.chunk([call])])
        deltas = list(adapter.stream(TurnRequest(model="m", messages=[msg.message("user", [msg.text_part("cuaca?")])])))
        part = deltas[0].parts[0]
        self.assertEqual((part["type"], part["name"], part["args"]), ("tool_call", "weather", {"kota": "Bandung"}))
        sdk = to_sdk_contents([msg.message("assistant", [part]), msg.message("user", [msg.tool_result_part("weather", {"suhu": 20})])])
        self.assertEqual(sdk[0].role, "model")
        self.assertEqual(sdk[0].parts[0].thought_signature, b"\x00sig")
        self.assertEqual(sdk[1].parts[0].function_response.response, {"suhu": 20})

    def test_tool_call_from_another_provider_gets_the_skip_signature(self) -> None:
        """Fallback Groq -> Gemini di tengah loop tool: panggilan tanpa provider_data wajib membawa tanda lewati (B2: Gemini 3 menolak 400)."""
        from providers.gemini import SKIP_THOUGHT_SIGNATURE

        foreign = msg.message("assistant", [{"type": "tool_call", "name": "calculate", "args": {"expression": "2+2"}}])
        sdk = to_sdk_contents([foreign])
        self.assertEqual(sdk[0].parts[0].thought_signature, SKIP_THOUGHT_SIGNATURE)
        self.assertEqual(sdk[0].parts[0].function_call.name, "calculate")

    def test_stream_skips_empty_text_part_and_passes_text_and_raw(self) -> None:
        empty = types.Part.from_text(text="")
        self.assertTrue(is_empty_text_part(empty))
        chunk = self.chunk([types.Part.from_text(text="halo"), empty], text="halo")
        adapter, _ = self.make(chunks=[chunk])
        (delta,) = list(adapter.stream(TurnRequest(model="m", messages=[msg.message("user", [msg.text_part("x")])])))
        self.assertEqual(delta.text, "halo")
        self.assertIs(delta.raw, chunk)
        self.assertEqual([p["text"] for p in delta.parts], ["halo"])

    def test_tool_modes_and_config(self) -> None:
        adapter, models = self.make(chunks=[])
        base = dict(model="m", messages=[msg.message("user", [msg.text_part("x")])], tools=[Tool([WEATHER])], max_output_tokens=50)
        list(adapter.stream(TurnRequest(**base, tool_mode=TOOL_MODE_NONE)))
        config = models.generate_content_stream.call_args.kwargs["config"]
        self.assertEqual(config.tool_config.function_calling_config.mode, "NONE")
        self.assertEqual(config.max_output_tokens, 50)
        self.assertEqual(config.tools[0].function_declarations[0].name, "weather")
        models.generate_content_stream.return_value = iter([])
        list(adapter.stream(TurnRequest(**base, tool_mode=TOOL_MODE_ANY, allowed_tools=["weather"])))
        config = models.generate_content_stream.call_args.kwargs["config"]
        self.assertEqual(config.tool_config.function_calling_config.allowed_function_names, ["weather"])
        self.assertTrue(config.automatic_function_calling.disable)

    def test_response_schema_requests_json_and_returns_parsed(self) -> None:
        response = SimpleNamespace(text='{"a": 1}', parsed={"a": 1}, candidates=[])
        adapter, models = self.make(response=response)
        result = adapter.generate(TurnRequest(model="m", messages=[msg.message("user", [msg.text_part("x")])], response_schema=dict, temperature=0.1))
        config = models.generate_content.call_args.kwargs["config"]
        self.assertEqual(config.response_mime_type, "application/json")
        self.assertEqual(config.temperature, 0.1)
        self.assertEqual(result.parsed, {"a": 1})

    def test_temperature_omitted_when_none(self) -> None:
        adapter, models = self.make(response=SimpleNamespace(text="x", candidates=[]))
        adapter.generate(TurnRequest(model="m", messages=[msg.message("user", [msg.text_part("x")])]))
        self.assertIsNone(models.generate_content.call_args.kwargs["config"].temperature)

    def test_generate_returns_text_and_forced_calls(self) -> None:
        call = types.Part(function_call=types.FunctionCall(name="weather", args={"kota": "X"}))
        response = SimpleNamespace(text=None, candidates=[SimpleNamespace(content=SimpleNamespace(parts=[call]))])
        adapter, _ = self.make(response=response)
        result = adapter.generate(TurnRequest(model="m", messages=[msg.message("user", [msg.text_part("x")])], tools=[Tool([WEATHER])], tool_mode=TOOL_MODE_ANY, allowed_tools=["weather"]))
        self.assertEqual([c["name"] for c in result.tool_calls], ["weather"])
        self.assertEqual(result.text, "")


class LegacyStateTests(unittest.TestCase):
    def test_legacy_gemini_dump_is_converted_and_keeps_signature(self) -> None:
        call = types.Part(function_call=types.FunctionCall(name="ask_user_question", args={"q": 1}), thought_signature=b"sig")
        legacy = [
            types.Content(role="user", parts=[types.Part(text="halo")]).model_dump(mode="json"),
            types.Content(role="model", parts=[call]).model_dump(mode="json"),
        ]
        neutral = legacy_contents_to_neutral(legacy)
        self.assertEqual([m["role"] for m in neutral], ["user", "assistant"])
        self.assertEqual(neutral[1]["parts"][0]["type"], "tool_call")
        self.assertEqual(to_sdk_contents(neutral)[1].parts[0].thought_signature, b"sig")

    def test_neutral_state_passes_through_unchanged(self) -> None:
        state = [msg.message("user", [msg.text_part("x")]), msg.message("assistant", [msg.tool_call_part("f", {"a": 1})])]
        self.assertEqual(legacy_contents_to_neutral(state), state)


if __name__ == "__main__":
    unittest.main()
