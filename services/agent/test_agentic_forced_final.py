"""Tes jawaban akhir paksa saat batas iterasi tool tercapai (tanpa jaringan).

Memakai tipe SDK asli (google.genai) dan client palsu.
Jalankan: python Backend/ai/test_agentic_forced_final.py
"""

import sys
import types as module_types
import unittest
from types import SimpleNamespace
from unittest.mock import patch

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

from response_telemetry import ResponseTelemetry  # noqa: E402

# Konfigurasi palsu hanya berlaku selama impor modul yang diuji.
with patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

TOOL = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(name="web_search", description="cari", parameters={"type": "OBJECT", "properties": {}})
    ]
)


def call_chunk():
    part = types.Part.from_function_call(name="web_search", args={"query": "x"})
    return SimpleNamespace(
        text=None,
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part]), finish_reason=None)],
        usage_metadata=None,
        model_version="m",
    )


def text_chunk(text):
    return SimpleNamespace(
        text=text,
        candidates=[SimpleNamespace(content=None, finish_reason="STOP")],
        usage_metadata=None,
        model_version="m",
    )


def forces_no_tools(config):
    tool_config = getattr(config, "tool_config", None)
    if tool_config is None or tool_config.function_calling_config is None:
        return False
    return str(tool_config.function_calling_config.mode).endswith("NONE")


class FakeModels:
    """`finals` = daftar hasil untuk panggilan tanpa tool (urut; yang terakhir diulang)."""

    def __init__(self, finals):
        self.finals = finals
        self.forced_calls = 0
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        self.calls.append({"contents": list(contents), "config": config})
        if forces_no_tools(config):
            result = self.finals[min(self.forced_calls, len(self.finals) - 1)]
            self.forced_calls += 1
            if isinstance(result, BaseException):
                raise result
            return iter(result)
        return iter([call_chunk()])


def dispatcher(_user_id, _name, _args):
    return {"results": []}, None


class ForcedFinalAnswerTests(unittest.TestCase):
    def setUp(self):
        self.original_client = gemini_client.client
        self.original_max = gemini_client.MAX_TOOL_ITERATIONS
        gemini_client.MAX_TOOL_ITERATIONS = 2

    def tearDown(self):
        gemini_client.client = self.original_client
        gemini_client.MAX_TOOL_ITERATIONS = self.original_max

    def run_loop(self, models, telemetry=None, tools=(TOOL,)):
        gemini_client.client = SimpleNamespace(models=models)
        return list(
            gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "cari sesuatu"}],
                model="m",
                tool_dispatcher=dispatcher,
                user_id="u",
                system_instruction="sys",
                tools=list(tools) if tools else None,
                telemetry=telemetry,
            )
        )

    def texts(self, items):
        return "".join(item for item in items if isinstance(item, str))

    def test_budget_reached_yields_forced_final_answer(self):
        models = FakeModels([[text_chunk("Jawaban akhir dari data yang ada.")]])
        telemetry = ResponseTelemetry(enabled=False)
        items = self.run_loop(models, telemetry)
        self.assertEqual(self.texts(items), "Jawaban akhir dari data yang ada.")
        self.assertNotIn(gemini_client.TOOL_BUDGET_APOLOGY, self.texts(items))
        self.assertEqual(len(models.calls), gemini_client.MAX_TOOL_ITERATIONS + 1)
        self.assertFalse(telemetry.interrupted)
        modes = [attempt.mode for attempt in telemetry.attempts]
        self.assertEqual(modes[-1], "agentic_stream_forced_final")

    def test_last_call_forbids_tools_and_earlier_calls_do_not(self):
        models = FakeModels([[text_chunk("selesai")]])
        self.run_loop(models)
        self.assertTrue(forces_no_tools(models.calls[-1]["config"]))
        for call in models.calls[:-1]:
            self.assertFalse(forces_no_tools(call["config"]))
        self.assertIsNotNone(models.calls[-1]["config"].tools)

    def test_forced_call_ends_with_nudge_user_turn(self):
        models = FakeModels([[text_chunk("selesai")]])
        self.run_loop(models)
        last = models.calls[-1]["contents"][-1]
        self.assertEqual(last.role, "user")
        self.assertIn(gemini_client.FORCED_FINAL_ANSWER_NUDGE, last.parts[0].text)

    def test_empty_twice_falls_back_to_apology(self):
        models = FakeModels([[text_chunk("")], [text_chunk("")]])
        telemetry = ResponseTelemetry(enabled=False)
        items = self.run_loop(models, telemetry)
        self.assertEqual(self.texts(items), gemini_client.TOOL_BUDGET_APOLOGY)
        self.assertTrue(telemetry.interrupted)
        self.assertEqual(models.forced_calls, gemini_client.FORCED_FINAL_MAX_ATTEMPTS)

    def test_empty_then_text_retries_and_answers(self):
        models = FakeModels([[text_chunk("")], [text_chunk("Jawaban setelah ulang.")]])
        telemetry = ResponseTelemetry(enabled=False)
        items = self.run_loop(models, telemetry)
        self.assertEqual(self.texts(items), "Jawaban setelah ulang.")
        self.assertFalse(telemetry.interrupted)
        self.assertEqual(models.forced_calls, 2)

    def test_whitespace_only_counts_as_empty(self):
        models = FakeModels([[text_chunk("  \n")], [text_chunk("  ")]])
        items = self.run_loop(models)
        self.assertIn(gemini_client.TOOL_BUDGET_APOLOGY, self.texts(items))

    def test_failure_before_text_then_text_answers(self):
        models = FakeModels([RuntimeError("boom"), [text_chunk("pulih")]])
        items = self.run_loop(models)
        self.assertEqual(self.texts(items), "pulih")

    def test_failure_before_text_twice_falls_back_to_apology(self):
        models = FakeModels([RuntimeError("boom"), RuntimeError("boom lagi")])
        telemetry = ResponseTelemetry(enabled=False)
        items = self.run_loop(models, telemetry)
        self.assertEqual(self.texts(items), gemini_client.TOOL_BUDGET_APOLOGY)
        self.assertTrue(telemetry.interrupted)

    def test_success_first_try_makes_only_one_forced_call(self):
        models = FakeModels([[text_chunk("langsung")]])
        self.run_loop(models)
        self.assertEqual(models.forced_calls, 1)

    def test_failure_after_partial_text_is_raised(self):
        class PartialThenError:
            def __iter__(self):
                yield text_chunk("sebagian")
                raise ConnectionError("putus")

        models = FakeModels([PartialThenError()])
        with self.assertRaises(ConnectionError):
            self.run_loop(models)

    def test_staged_operations_still_emitted_last(self):
        models = FakeModels([[text_chunk("ok")]])
        items = self.run_loop(models)
        self.assertEqual(items[-1], ("__staged__", []))

    def test_without_declared_tools_no_tool_config_is_sent(self):
        class NoToolModels:
            def __init__(self):
                self.calls = []

            def generate_content_stream(self, *, model, contents, config):
                self.calls.append(config)
                return iter([text_chunk("langsung")])

        models = NoToolModels()
        items = self.run_loop(models, tools=None)
        self.assertEqual(self.texts(items), "langsung")
        self.assertEqual(len(models.calls), 1)


class NormalPathUnchangedTests(unittest.TestCase):
    def test_answer_without_tool_call_makes_single_call(self):
        original = gemini_client.client
        try:
            class OneShot:
                def __init__(self):
                    self.calls = 0

                def generate_content_stream(self, *, model, contents, config):
                    self.calls += 1
                    return iter([text_chunk("jawaban biasa")])

            models = OneShot()
            gemini_client.client = SimpleNamespace(models=models)
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "halo"}],
                    model="m",
                    tool_dispatcher=dispatcher,
                    user_id="u",
                    tools=[TOOL],
                )
            )
            self.assertEqual("".join(i for i in items if isinstance(i, str)), "jawaban biasa")
            self.assertEqual(models.calls, 1)
        finally:
            gemini_client.client = original


if __name__ == "__main__":
    unittest.main()
