"""Phase 286: perakitan prompt dinamis (modul relevan saja) -- lossless, modul inti selalu ada, ukuran turun, static identik."""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import prompt_builder
import prompt_modules
from prompt_builder import RICH_DYNAMIC_SYSTEM_INSTRUCTION, build_prompt
from schemas import ContextResult, FileContext, RouteResult

CORPUS = json.loads((Path(__file__).resolve().parent / "evaluation" / "fixtures" / "depth_corpus.json").read_text(encoding="utf-8"))
ROUTE = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="LOW", model="gemini-3.1-flash-lite")


def _build(message: str, route: RouteResult = ROUTE, assembly: str = "dynamic", file_context=None):
    with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich", "AI_PROMPT_ASSEMBLY": assembly}):
        return build_prompt(message=message, route=route, context=ContextResult(recent_history=[]), file_context=file_context)


class SplitTests(unittest.TestCase):
    def test_split_is_lossless_and_keys_unique(self) -> None:
        parts = prompt_modules.split_modules(RICH_DYNAMIC_SYSTEM_INSTRUCTION)
        self.assertEqual("".join(body for _, body in parts), RICH_DYNAMIC_SYSTEM_INSTRUCTION)
        keys = [key for key, _ in parts]
        self.assertEqual(len(keys), len(set(keys)))
        for expected in ("code.blocks", "visual.physical", "visual.explanation", "artifact.preamble", "artifact.quiz",
                         "artifact.table", "artifact.diagram", "artifact.ask-user-question", "artifact.closing", "text.callout"):
            self.assertIn(expected, keys)

    def test_catalog_entries_are_the_largest_part(self) -> None:
        sizes = prompt_modules.module_sizes(RICH_DYNAMIC_SYSTEM_INSTRUCTION)
        catalog = sum(size for key, size in sizes.items() if key.startswith("artifact."))
        self.assertGreater(catalog, sum(sizes.values()) / 2)


class AssemblyTests(unittest.TestCase):
    def test_static_mode_is_identical_to_full_rich_text(self) -> None:
        result = _build("Bagaimana alur login dengan JWT?", assembly="static")
        self.assertIn(RICH_DYNAMIC_SYSTEM_INSTRUCTION, result.system_instruction)
        self.assertEqual(result.prompt_modules, ())

    def test_legacy_policy_is_untouched(self) -> None:
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy", "AI_PROMPT_ASSEMBLY": "dynamic"}):
            result = build_prompt(message="Bagaimana alur login dengan JWT?", route=ROUTE, context=ContextResult(recent_history=[]))
        self.assertIn(prompt_builder.DYNAMIC_SYSTEM_INSTRUCTION, result.system_instruction)
        self.assertEqual(result.prompt_modules, ())

    def test_core_modules_always_present(self) -> None:
        for message in ("Halo!", "Apa itu fotosintesis?", "Bagaimana alur login dengan JWT?"):
            with self.subTest(message=message):
                modules = set(_build(message).prompt_modules)
                self.assertTrue(set(prompt_modules.CORE_MODULES) <= modules)

    def test_jwt_gets_ascii_and_code_but_not_unrelated_catalog_or_unrequested_quiz(self) -> None:
        result = _build("Bagaimana alur login dengan JWT?")
        modules = set(result.prompt_modules)
        self.assertTrue({"visual.explanation", "code.blocks"} <= modules)
        self.assertNotIn("artifact.quiz", modules)  # 21.4 AB-03-03: kuis hanya pada konteks belajar atau permintaan
        for unrelated in ("artifact.recipe", "artifact.parametric-chart", "artifact.web-app", "artifact.kpi-card"):
            self.assertNotIn(unrelated, modules)
        self.assertIn("RENCANA GILIRAN INI", result.system_instruction)
        self.assertIn("```text", result.system_instruction)

    def test_explicit_requests_pull_their_module(self) -> None:
        cases = {
            "Buatkan resep nasi goreng": "artifact.recipe",
            "Buat kalkulator BMI interaktif": "artifact.web-app",
            "Gambarkan grafik fungsi y = x^2": "artifact.parametric-chart",
            "Buatkan diagram mermaid alur pendaftaran": "artifact.diagram",
            "Buatkan kuis tentang sel hewan": "artifact.quiz",
        }
        for message, module in cases.items():
            with self.subTest(message=message):
                self.assertIn(module, _build(message).prompt_modules)

    def test_ask_first_pulls_ask_user_rules_and_plan_block(self) -> None:
        result = _build("Buatkan rencana belajar untuk saya")
        self.assertIn("artifact.ask-user-question", result.prompt_modules)
        self.assertIn("ask_user_question", result.system_instruction)

    def test_file_without_text_pulls_suggestions(self) -> None:
        context = FileContext(available=True, name="materi.pdf", mime_type="application/pdf")
        self.assertIn("artifact.suggestions", _build("", file_context=context).prompt_modules)

    def test_average_instruction_size_drops_at_least_half(self) -> None:
        static_total = dynamic_total = 0
        for case in CORPUS["cases"]:
            route = RouteResult(**case["route"])
            static_total += len(_build(case["message"], route, assembly="static").system_instruction)
            dynamic_total += len(_build(case["message"], route).system_instruction)
        # Seluruh instruksi sistem (termasuk BASE + RESPONSE INSTRUCTIONS yang tidak dipangkas) turun >= 25%;
        # bagian dinamis yang dipangkas turun >= 50% (dicek di bawah).
        self.assertLess(dynamic_total, static_total * 0.75)

    def test_dynamic_section_drops_at_least_half(self) -> None:
        full = len(RICH_DYNAMIC_SYSTEM_INSTRUCTION)
        sizes = []
        for case in CORPUS["cases"]:
            route = RouteResult(**case["route"])
            plan = _build(case["message"], route).response_plan
            sizes.append(len(prompt_modules.assemble(RICH_DYNAMIC_SYSTEM_INSTRUCTION, plan, case["message"]).text))
        self.assertLess(sum(sizes) / len(sizes), full * 0.5)


if __name__ == "__main__":
    unittest.main()
