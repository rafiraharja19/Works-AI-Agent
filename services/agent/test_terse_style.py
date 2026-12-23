"""22.3-c: level Terse. Level lain harus menghasilkan prompt byte-identik; terse hanya menambah satu blok, tidak untuk giliran berisiko tinggi."""

from __future__ import annotations

import importlib.util
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import account_memory
import prompt_builder
import response_habit
import terse_style
from prompt_builder import build_prompt
from schemas import ContextResult, RouteResult

ROUTE = RouteResult(intent="general", complexity="standard", model="m")
HIGH_RISK = "Saya demam tinggi dan sesak napas, obat apa dan dosis berapa yang harus saya minum?"
NORMAL = "Jelaskan perbedaan proses dan thread."
SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "manual" / "terse_measure.py"


def _prompt(**kwargs) -> str:
    context = ContextResult(recent_history=[], current_intent="general", summary="")
    with mock.patch.object(prompt_builder, "datetime") as fake:
        fake.now.return_value = datetime(2026, 11, 20, 9, 0, tzinfo=timezone(timedelta(hours=7)))
        return build_prompt(message=NORMAL, route=ROUTE, context=context, **kwargs).system_instruction


def _load_script():
    spec = importlib.util.spec_from_file_location("terse_measure", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FakeMemory:
    def __init__(self, value):
        self._value = value

    def active_values(self):
        return {"response_length": self._value} if self._value else {}


class TerseBlockTests(unittest.TestCase):
    def test_block_has_source_text_without_host_parts(self) -> None:
        text = terse_style.block(NORMAL)
        self.assertIn("Respond terse like smart caveman", text)
        self.assertIn("chat prose of your reply only", text)
        for host_only in ("/caveman", "## Persistence", "Tool runs", "Harness", "---\nname:"):
            self.assertNotIn(host_only, text)

    def test_high_risk_turn_gets_no_block(self) -> None:
        self.assertEqual(terse_style.block(HIGH_RISK), "")

    def test_attribution_metadata(self) -> None:
        data = terse_style._data()
        self.assertEqual((data["sha"], data["license"]), ("9b243662ff98", "Apache-2.0"))

    def test_block_for_turn_only_when_terse(self) -> None:
        self.assertTrue(terse_style.block_for_turn(NORMAL, FakeMemory("terse")))
        for other in ("brief", "standard", "detailed", None):
            self.assertEqual(terse_style.block_for_turn(NORMAL, FakeMemory(other)), "")
        self.assertEqual(terse_style.block_for_turn(HIGH_RISK, FakeMemory("terse")), "")

    def test_unreadable_memory_is_silent(self) -> None:
        broken = mock.Mock()
        broken.active_values.side_effect = RuntimeError("db")
        self.assertEqual(terse_style.block_for_turn(NORMAL, broken), "")


class TersePreferenceTests(unittest.TestCase):
    def test_value_is_allowed_and_rendered(self) -> None:
        self.assertEqual(account_memory.ALLOWED_KEYS["response_length"].values[0], "terse")
        self.assertIn("terse answers", account_memory.render_preferences_block({"response_length": "terse"}))

    def test_terse_implies_brief_habit(self) -> None:
        self.assertTrue(response_habit._compute(FakeMemory("terse"), None))


class PromptTests(unittest.TestCase):
    def test_other_levels_byte_identical(self) -> None:
        for level in ("brief", "standard", "detailed"):
            prefs = account_memory.render_preferences_block({"response_length": level})
            self.assertEqual(_prompt(account_preferences_text=prefs), _prompt(account_preferences_text=prefs, terse_text=""))

    def test_terse_adds_exactly_one_block_after_cache_boundary(self) -> None:
        block = terse_style.block(NORMAL)
        base, terse = _prompt(), _prompt(terse_text=block)
        self.assertEqual(terse.count("TERSE STYLE"), 1)
        self.assertEqual(terse.replace("\n\n" + block, "", 1), base)
        self.assertGreater(terse.index("TERSE STYLE"), terse.index(prompt_builder.CACHE_BOUNDARY))


class MeasureScriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.script = _load_script()

    def test_fixed_prompts_enough_and_not_high_risk(self) -> None:
        prompts = self.script.load_prompts()
        self.assertGreaterEqual(len(prompts), 20)
        self.assertEqual(len(prompts), len(set(prompts)))
        for text in prompts:
            with self.subTest(prompt=text):
                self.assertTrue(terse_style.block(text))

    def test_measure_with_fake_transport(self) -> None:
        def send(system: str, user: str) -> int:
            return 40 if "TERSE STYLE" in system else 100

        result = self.script.measure(self.script.load_prompts()[:3], send)
        self.assertAlmostEqual(result["saving_terse_vs_brief"], 0.6)
        self.assertTrue(result["passes_gate"])

    def test_gate_fails_below_ten_percent(self) -> None:
        def send(system: str, user: str) -> int:
            return 95 if "TERSE STYLE" in system else 100

        self.assertFalse(self.script.measure(self.script.load_prompts()[:2], send)["passes_gate"])

    def test_main_without_key_stops(self) -> None:
        with mock.patch.dict("os.environ", {}, clear=False) as env:
            env.pop("OPENROUTER_API_KEY", None)
            self.assertEqual(self.script.main(["--model", "x"]), 1)


if __name__ == "__main__":
    unittest.main()
