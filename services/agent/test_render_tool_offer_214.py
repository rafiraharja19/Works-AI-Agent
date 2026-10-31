"""Fase 21.4 (AB-03-08): tool render ditawarkan berdasarkan maksud model, bukan gerbang regex pada pesan."""

import types
import unittest

import artifact_tools
import prompt_modules


def plan(**kw):
    base = dict(artifact_hint=(), length_profile="standard", response_intent="explain")
    base.update(kw)
    return types.SimpleNamespace(**base)


class RenderKindsTests(unittest.TestCase):
    def test_all_supported_kinds_are_offered_even_without_trigger_words(self):
        kinds = prompt_modules.render_tool_kinds(plan(), "bandingkan dua laptop ini dan beri saya gambaran")
        self.assertEqual(set(kinds), set(artifact_tools.TOOL_BY_TYPE))

    def test_hinted_kinds_come_first_in_stable_order(self):
        kinds = prompt_modules.render_tool_kinds(plan(artifact_hint=("chart", "table")), "halo dunia")
        self.assertEqual(kinds[:2], ["chart", "table"])
        self.assertEqual(kinds, prompt_modules.render_tool_kinds(plan(artifact_hint=("chart", "table")), "halo dunia"))

    def test_brief_or_casual_turns_get_no_render_tool(self):
        self.assertEqual(prompt_modules.render_tool_kinds(plan(length_profile="brief"), "jelaskan singkat"), [])
        self.assertEqual(prompt_modules.render_tool_kinds(plan(response_intent="casual"), "halo"), [])

    def test_prompt_hint_function_is_unchanged(self):
        # tool_artifact_kinds tetap ada sebagai petunjuk prompt (bukan lagi gerbang penawaran tool).
        self.assertEqual(prompt_modules.tool_artifact_kinds(plan(), "buatkan tabel"), ["table"])

    def test_tool_declares_every_offered_kind(self):
        tool = artifact_tools.tool_for(prompt_modules.render_tool_kinds(plan(), "apa saja"))
        self.assertEqual(len(tool.function_declarations), len(artifact_tools.TOOL_BY_TYPE))


if __name__ == "__main__":
    unittest.main()
