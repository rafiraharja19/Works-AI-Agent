"""Tes model kalkulasi rumus interaktif (Phase 304). Tanpa jaringan.

Jalankan: python -m unittest test_calc_model (dari Backend/ai)
"""

import copy
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import calc_model as cm

GOOD = {
    "variables": [
        {"id": "m", "symbol": "m", "label": "Massa", "value": 2, "unit": "kg", "units": [{"symbol": "g", "factor": 0.001}]},
        {"id": "v", "symbol": "v", "label": "Kecepatan", "value": 3, "unit": "m/s"},
        {"id": "ek", "symbol": "E_k", "label": "Energi kinetik", "value": 9, "unit": "J"},
        {"id": "p", "symbol": "p", "label": "Momentum", "value": None, "unit": "kg m/s"},
    ],
    "equations": [
        {"id": "e1", "target": "ek", "expr": "0.5*m*v^2", "latex": "@{ek} = \\frac{1}{2}\\,@{m}\\,@{v}^{2}"},
        {"id": "e2", "target": "p", "expr": "m*v + sqrt(ek)*0", "latex": "@{p} = @{m}@{v}"},
    ],
}


def model(**changes):
    data = copy.deepcopy(GOOD)
    data.update(changes)
    return data


def fenced(data):
    return "Penjelasan.\n\n[[calc:e1]]\n\nEnergi [[val:ek]].\n\n```calc\n" + json.dumps(data) + "\n```"


class ValidateTests(unittest.TestCase):
    def test_valid_model_is_normalized_and_targets_lose_initial_value(self):
        result, error = cm.validate_model(GOOD)
        self.assertIsNone(error)
        by_id = {v["id"]: v for v in result["variables"]}
        self.assertIsNone(by_id["ek"]["value"])  # target dihitung klien
        self.assertEqual(by_id["m"]["value"], 2.0)
        self.assertEqual(by_id["m"]["units"], [{"symbol": "g", "factor": 0.001, "offset": 0.0}])
        self.assertEqual([e["id"] for e in result["equations"]], ["e1", "e2"])

    def test_rejects_bad_structure(self):
        bad_models = [
            None,
            {},
            model(variables=[]),
            model(equations=[]),
            model(variables=GOOD["variables"] + [dict(GOOD["variables"][0])]),  # id ganda
            model(variables=[{"id": "sin", "symbol": "s", "value": 1}, GOOD["variables"][2]]),  # nama fungsi
            model(variables=[{"id": "M", "symbol": "M", "value": 1}] + GOOD["variables"][1:]),  # huruf besar
            model(variables=[{**GOOD["variables"][0], "value": "dua"}] + GOOD["variables"][1:]),
            model(variables=[{**GOOD["variables"][0], "value": True}] + GOOD["variables"][1:]),
            model(variables=[{**GOOD["variables"][0], "units": [{"symbol": "g", "factor": 0}]}] + GOOD["variables"][1:]),
        ]
        for bad in bad_models:
            result, error = cm.validate_model(bad)
            self.assertIsNone(result, bad)
            self.assertTrue(error)

    def test_rejects_unsafe_or_wrong_equations(self):
        variants = {
            "identifier asing": {"expr": "__import__('os')"},
            "karakter terlarang": {"expr": "m; v"},
            "fungsi di luar whitelist": {"expr": "evaluate(m)"},
            "target tidak valid": {"target": "ZZZ"},
            "target memakai dirinya": {"expr": "ek*2"},
            "latex memuat href": {"latex": "\\href{javascript:alert(1)}{@{ek}}"},
            "latex memuat htmlData": {"latex": "\\htmlData{var=ek}{x}"},
            "latex rujukan asing": {"latex": "@{nope}"},
            "latex kosong": {"latex": " "},
            "expr bukan teks": {"expr": 5},
        }
        for name, patch in variants.items():
            data = model()
            data["equations"][0] = {**data["equations"][0], **patch}
            result, error = cm.validate_model(data)
            self.assertIsNone(result, name)
            self.assertTrue(error, name)

    def test_rejects_duplicate_target_and_cycles(self):
        data = model()
        data["equations"][1] = {**data["equations"][1], "target": "ek"}
        self.assertIsNone(cm.validate_model(data)[0])
        cycle = {
            "variables": [{"id": "a", "symbol": "a", "value": None}, {"id": "b", "symbol": "b", "value": None}],
            "equations": [
                {"id": "e1", "target": "a", "expr": "b+1", "latex": "@{a}=@{b}+1"},
                {"id": "e2", "target": "b", "expr": "a+1", "latex": "@{b}=@{a}+1"},
            ],
        }
        result, error = cm.validate_model(cycle)
        self.assertIsNone(result)
        self.assertIn("melingkar", error)

    def test_limits(self):
        many = {
            "variables": [{"id": f"v{i}", "symbol": f"v{i}", "value": 1} for i in range(cm.MAX_VARIABLES + 1)],
            "equations": [{"id": "e1", "target": "v0", "expr": "v1", "latex": "@{v0}"}],
        }
        self.assertIsNone(cm.validate_model(many)[0])
        long_latex = model()
        long_latex["equations"][0] = {**long_latex["equations"][0], "latex": "x" * (cm.MAX_LATEX_CHARS + 1)}
        self.assertIsNone(cm.validate_model(long_latex)[0])


class AnalyzeTests(unittest.TestCase):
    def test_absent(self):
        self.assertEqual(cm.analyze("Jawaban biasa tanpa rumus."), {"status": "absent"})
        self.assertEqual(cm.analyze(""), {"status": "absent"})

    def test_valid_counts_tokens(self):
        report = cm.analyze(fenced(GOOD))
        self.assertEqual(report["status"], "valid")
        self.assertEqual((report["variables"], report["equations"]), (4, 2))
        self.assertEqual((report["calc_tokens"], report["val_tokens"], report["orphan_tokens"]), (1, 1, 0))
        self.assertEqual(report["unused_equations"], 1)  # e2 tidak punya token [[calc:e2]]

    def test_orphan_tokens_are_counted(self):
        text = fenced(GOOD) + "\n\n[[calc:e9]] dan [[val:zz]]"
        self.assertEqual(cm.analyze(text)["orphan_tokens"], 2)

    def test_tokens_without_fence_are_orphans(self):
        self.assertEqual(cm.analyze("Lihat [[calc:e1]]"), {"status": "absent", "orphan_tokens": 1})

    def test_invalid_json_and_model(self):
        self.assertEqual(cm.analyze("```calc\n{bukan json}\n```")["status"], "invalid")
        invalid = model()
        invalid["equations"][0] = {**invalid["equations"][0], "expr": "import(m)"}
        report = cm.analyze(fenced(invalid))
        self.assertEqual(report["status"], "invalid")
        self.assertTrue(report["error"])

    def test_oversized_fence_is_invalid(self):
        text = "```calc\n" + "x" * (cm.MAX_FENCE_CHARS + 10) + "\n```"
        self.assertEqual(cm.analyze(text)["error"], "blok terlalu besar")


class TriggerTests(unittest.TestCase):
    def test_wants_calc(self):
        for message in (
            "Hitung energi kinetik benda 2 kg yang bergerak 3 m/s",
            "berapa cicilan per bulan untuk pinjaman 10 juta",
            "jelaskan rumus gaya gravitasi",
            "kecepatan rata-rata mobil",
        ):
            self.assertTrue(cm.wants_calc(message), message)
        for message in ("ceritakan sejarah Candi Borobudur", "buatkan puisi tentang hujan", "", None):
            self.assertFalse(cm.wants_calc(message), message)

    def test_route_flag_and_kill_switch(self):
        self.assertTrue(cm.wants_calc("apa itu inflasi", SimpleNamespace(needs_calculation=True)))
        with mock.patch.dict(os.environ, {cm.FLAG_ENV: "off"}):
            self.assertFalse(cm.wants_calc("hitung luas lingkaran", SimpleNamespace(needs_calculation=True)))

    def test_prompt_text_example_is_a_valid_model(self):
        start = cm.PROMPT_TEXT.index('{"variables"')
        end = cm.PROMPT_TEXT.index("\n2. variables")
        example = json.loads(cm.PROMPT_TEXT[start:end])
        result, error = cm.validate_model(example)
        self.assertIsNone(error)
        self.assertEqual(result["equations"][0]["id"], "e1")


class PromptIntegrationTests(unittest.TestCase):
    def _build(self, message):
        from prompt_builder import build_prompt
        from schemas import ContextResult, RouteResult

        route = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="LOW", needs_tasKU_data=False, model="gemini-3.1-flash-lite-preview")
        return build_prompt(message=message, route=route, context=ContextResult(recent_history=[]))

    def test_calc_module_only_for_calculation_questions(self):
        with_calc = self._build("Hitung energi kinetik benda 2 kg dengan kecepatan 3 m/s")
        self.assertIn("RUMUS INTERAKTIF (calc)", with_calc.system_instruction)
        self.assertIn("calc.interactive", with_calc.prompt_modules)
        without = self._build("Ceritakan sejarah Candi Borobudur")
        self.assertNotIn("RUMUS INTERAKTIF (calc)", without.system_instruction)
        self.assertNotIn("calc.interactive", without.prompt_modules)

    def test_kill_switch_removes_module(self):
        with mock.patch.dict(os.environ, {cm.FLAG_ENV: "off"}):
            prompt = self._build("Hitung energi kinetik benda 2 kg dengan kecepatan 3 m/s")
        self.assertNotIn("RUMUS INTERAKTIF (calc)", prompt.system_instruction)


if __name__ == "__main__":
    unittest.main()
