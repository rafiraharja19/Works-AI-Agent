"""Fase 21.3 (AB-03-10, AB-03-11): sinyal waktu berbatas kata; rencana giliran tidak menyuruh tool yang tidak ada."""

import types
import unittest

import prompt_builder
import prompt_modules


class TemporalSignalTests(unittest.TestCase):
    def test_table(self):
        cases = [
            ("Berapa harga emas hari ini?", True),
            ("What is the latest version?", True),
            ("Kondisi terkini di Jakarta", True),
            ("Is it up-to-date?", True),
            ("Tell me what I know about snow", False),  # 'now' di dalam kata lain
            ("Knowledge base", False),
            ("Bukan soal waktu sama sekali", False),
            ("Kata terbarukan energi", False),  # 'terbaru' di dalam 'terbarukan'
            ("NOW please", True),
            ("", False),
        ]
        for message, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(prompt_builder._has_temporal_signal(message), expected)


class TurnPlanBlockTests(unittest.TestCase):
    def plan(self, **kw):
        base = dict(clarify_policy="never", visual_aid="none", code_example="none", artifact_hint=())
        base.update(kw)
        return types.SimpleNamespace(**base)

    def test_ask_first_uses_tool_when_available(self):
        text = prompt_modules.turn_plan_block(self.plan(clarify_policy="ask_first"))
        self.assertIn("ask_user_question", text)
        self.assertNotIn("TIDAK tersedia", text)

    def test_ask_first_falls_back_to_text_when_tool_missing(self):
        text = prompt_modules.turn_plan_block(self.plan(clarify_policy="ask_first"), ask_user_available=False)
        self.assertIn("TIDAK tersedia", text)
        self.assertIn("teks", text)

    def test_diagram_hint_without_visual_aid_still_gets_an_instruction(self):
        text = prompt_modules.turn_plan_block(self.plan(artifact_hint=("diagram",)))
        self.assertIn("diagram", text.lower())

    def test_assemble_passes_availability(self):
        plan = self.plan(clarify_policy="ask_first")
        out = prompt_modules.assemble(prompt_builder.RICH_DYNAMIC_SYSTEM_INSTRUCTION, plan, "halo", ask_user_available=False)
        self.assertIn("TIDAK tersedia", out.text)


if __name__ == "__main__":
    unittest.main()
