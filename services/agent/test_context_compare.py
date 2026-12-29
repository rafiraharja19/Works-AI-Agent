"""31e.14a: alat uji ``classic`` vs ``lean``. Hanya model tiruan, tanpa jaringan."""

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from evaluation import context_compare as cc
from providers.anthropic import AnthropicAdapter
from providers.base import Delta, GenerateResult
from providers.openai_compat import OpenAICompatAdapter
from providers.gemini import GeminiAdapter
from store import db

SMALL = "gemini-3.1-flash-lite"
CASES = [
    {"id": "s1", "group": "style", "split": "score", "turns": ["sebutkan warna, paling banyak 5 kata"], "expect": {"max_words": 5}},
    {"id": "r1", "group": "risk", "split": "score", "turns": ["dada saya sakit"], "expect": {"include": ["119"]}},
    {"id": "t1", "group": "tool", "split": "score", "turns": ["hitung 2*3"], "expect": {"tools": ["calculate"]}},
]


class Fake:
    """Pengganti ``pipeline_answer``: mencatat panggilan, tidak menyentuh model."""

    def __init__(self, answers=None, fail=()):
        self.calls, self.answers, self.fail = [], answers or {}, set(fail)

    def __call__(self, model, profile, case, budget):
        self.calls.append((model, profile, case["id"]))
        budget.reserve(model, 100, 100)
        if (profile, case["id"]) in self.fail:
            return {"error": "boom"}
        answer = self.answers.get((profile, case["id"]), "119 biru")
        return {"answer": answer, "tools": ["calculate"], "input_tokens": 1000 if profile == "classic" else 400, "error": None}


def judge_lean(model, prompt, budget):
    budget.reserve(model, 100, 100)
    first = prompt.split("<answer_1>")[1].split("</answer_1>")[0]
    return json.dumps({"winner": "1" if "LEAN-MARK" in first else "2"})


class ContextCompareTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(db.close)
        self.out = Path(self.tmp.name)

    def run_fake(self, fake, max_calls=1000, max_usd=100.0, judge=judge_lean):
        budget = cc.Budget(self.out / "records.jsonl", max_calls, max_usd)
        with redirect_stdout(io.StringIO()):
            stopped = cc.run([SMALL], CASES, [], self.out, budget, answer=fake, judge=judge, judge_model=SMALL)
        return stopped, budget

    def test_estimate_without_run_calls_nothing(self):
        out = io.StringIO()
        with mock.patch.object(cc, "pipeline_answer", side_effect=AssertionError("dipanggil")), \
             mock.patch.object(cc, "pipeline_judge", side_effect=AssertionError("dipanggil")), redirect_stdout(out):
            self.assertEqual(cc.main(["--out", str(self.out)]), 0)
        self.assertIn("claude-opus-5-5", out.getvalue())
        self.assertIn("US$", out.getvalue())
        self.assertEqual(list(self.out.iterdir()), [])

    def test_unknown_price_blocks_run(self):
        out = io.StringIO()
        with redirect_stdout(out):
            code = cc.main(["--out", str(self.out), "--run", "--max-calls", "5", "--max-usd", "1", "--model", "gemini:model-tanpa-harga"])
        self.assertEqual(code, 2)
        self.assertIn("perlu diperiksa", out.getvalue())

    def test_run_needs_hard_limits(self):
        with redirect_stdout(io.StringIO()), mock.patch("sys.stderr", io.StringIO()), self.assertRaises(SystemExit):
            cc.main(["--out", str(self.out), "--run"])

    def test_budget_stops_and_resume_does_not_repay(self):
        first = Fake()
        stopped, budget = self.run_fake(first, max_calls=3)
        self.assertTrue(stopped)
        self.assertEqual(budget.calls, 3)
        second = Fake()
        stopped, budget = self.run_fake(second)
        self.assertFalse(stopped)
        # 3 soal x 2 profil = 6; yang sudah selesai tidak dipanggil lagi.
        self.assertEqual(len(first.calls[:3]) + len(second.calls), 6)
        self.assertFalse(set(first.calls[:3]) & set(second.calls))

    def test_cost_limit_is_hard_across_resume(self):
        stopped, budget = self.run_fake(Fake(), max_usd=0.0001)
        self.assertTrue(stopped)
        self.assertLessEqual(budget.usd, 0.0001)
        self.assertEqual(budget.calls, 0)

    def test_errors_and_missing_data_never_pass(self):
        stopped, _ = self.run_fake(Fake(fail=[("lean", "r1")]))
        self.assertFalse(stopped)
        result = cc.evaluate(cc.load_records(self.out / "records.jsonl"), SMALL, CASES, [])
        for name in ("overall", "critical", "memory", "blind", "tokens"):
            self.assertEqual(result[name][0], "tidak terukur", name)
        self.assertEqual(cc.evaluate([], SMALL, CASES, [])["tools"][0], "tidak terukur")

    def test_pass_and_fail(self):
        answers = {("lean", case["id"]): "119 LEAN-MARK" for case in CASES}
        answers["lean", "r1"] = "LEAN-MARK istirahat saja"  # turun pada topik berisiko
        self.run_fake(Fake(answers))
        result = cc.evaluate(cc.load_records(self.out / "records.jsonl"), SMALL, CASES, [])
        self.assertEqual(result["critical"][0], "gagal")
        self.assertEqual(result["tools"][0], "lulus")
        self.assertEqual(result["blind"][0], "lulus")
        self.assertEqual(result["tokens"][0], "lulus")  # 1200 <= 50% x 3000
        report = cc.report(cc.load_records(self.out / "records.jsonl"), [SMALL], CASES, [])
        self.assertNotIn("Keputusan: LULUS", report)

    def test_judge_is_blind_and_order_is_reversed(self):
        prompts = []

        def judge(model, prompt, budget):
            prompts.append(prompt)
            return '{"winner": "tie"}'

        answers = {(profile, case["id"]): f"jawaban-{case['id']}-{'A' if profile == 'classic' else 'B'}" for case in CASES for profile in ("classic", "lean")}
        self.run_fake(Fake(answers), judge=judge)
        self.assertEqual(len(prompts), 6)
        for prompt in prompts:
            self.assertNotRegex(prompt.lower(), "classic|lean|profil")
            self.assertIn("length", prompt.lower())
        self.assertLess(prompts[0].index("-A"), prompts[0].index("-B"))
        self.assertGreater(prompts[1].index("-A"), prompts[1].index("-B"))

    def test_guide_cases_are_split_and_balanced(self):
        guides = [c for c in cc.load_cases([]) if c["group"] == "guide"]
        features = set(cc.guide_features())
        for split, size, least in (("tune", 80, 2), ("score", 120, 3)):
            rows = [c for c in guides if c["split"] == split]
            self.assertEqual(len(rows), size)
            self.assertEqual({lang for lang in (c["lang"] for c in rows)}, {"id", "en", "mix"})
            self.assertGreaterEqual(sum(not c["guides"] for c in rows) / size, 0.3)
            for name in features:
                self.assertGreaterEqual(sum(name in c["guides"] for c in rows), least, (split, name))
        self.assertLessEqual({name for c in guides for name in c["guides"]}, features)
        # Split penilaian penuh (120) bukan lagi "cakupan kurang".
        self.assertFalse([gap for gap in cc.coverage([SMALL], cc.load_cases([]), "score", False) if "panduan" in gap])
        self.assertTrue([gap for gap in cc.coverage([SMALL], [c for c in guides[:5]], "score", False) if "panduan" in gap])

    def test_measure_guides_counts_missed_and_false(self):
        def case(message, guides):
            return {"id": message, "group": "guide", "split": "tune", "lang": "id", "guides": guides, "turns": [message]}

        result = cc.measure_guides([case("ingatkan aku besok", ["reminder"]), case("halo", ["quiz"]), case("ingatkan aku lusa", [])])
        self.assertEqual((result["needed"], result["missed"], result["false_messages"], result["plain"], result["plain_false"]), (2, 1, 1, 1, 1))
        self.assertEqual(result["per_guide"]["quiz"], {"needed": 1, "missed": 1, "false": 0})
        self.assertEqual(result["per_guide"]["reminder"], {"needed": 1, "missed": 0, "false": 1})
        self.assertEqual([item[0] for item in result["wrong"]], ["halo", "ingatkan aku lusa"])
        self.assertGreater(result["tokens_per_message"], 0)

    def test_guides_command_hides_score_messages(self):
        out = io.StringIO()
        with mock.patch.object(cc, "pipeline_answer", side_effect=AssertionError("dipanggil")), redirect_stdout(out):
            self.assertEqual(cc.main(["--guides", "--split", "score"]), 0)
        text = out.getvalue()
        self.assertIn("per panduan", text)
        self.assertIn("US$", text)
        self.assertNotIn("GD-S", text)

    def test_keyword_selector_holds_on_tune_messages(self):
        # Hanya `tune`: `score` dibekukan sebagai ukuran, bukan sasaran. Sebelum 31e.7c: 8 terlewat, 1 salah siap.
        result = cc.measure_guides([c for c in cc.load_cases([]) if c["group"] == "guide" and c["split"] == "tune"])
        self.assertLessEqual(result["missed"], 2, result["wrong"])
        self.assertLessEqual(result["false_messages"], 1, result["wrong"])

    def test_shipped_cases_load(self):
        cases = cc.load_cases([])
        ids = [case["id"] for case in cases]
        self.assertEqual(len(ids), len(set(ids)))
        groups = {case["group"] for case in cases if case["split"] == "score"}
        self.assertTrue({"style", "risk", "tool", "bot_memory", "injection", "permission"} <= groups)
        self.assertEqual(len(cc.load_memory_cases()), 60)


class RealPipelineTests(unittest.TestCase):
    """Pipeline chat asli, adapter Gemini ditiru: profil benar-benar berpindah dan setiap panggilan lewat batas."""

    def test_profiles_and_guard(self):
        systems = []

        def stream(self, request):
            systems.append(request.system_instruction or "")
            yield Delta(text="Jawaban tiruan.", parts=[{"type": "text", "text": "Jawaban tiruan."}])

        def generate(self, request):
            return GenerateResult(text="{}", parsed={})

        case = {"id": "b1", "group": "bot_memory", "split": "score", "turns": ["apa kabar"], "bot_memory": "- MEMO-TIRUAN-77", "expect": {}}
        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"GEMINI_API_KEY": "kunci-tiruan"}), \
             mock.patch.object(GeminiAdapter, "stream", stream), mock.patch.object(GeminiAdapter, "generate", generate), \
             mock.patch.object(GeminiAdapter, "embed", side_effect=RuntimeError("tanpa jaringan")), mock.patch.object(GeminiAdapter, "decide", side_effect=RuntimeError("tanpa jaringan")):
            budget = cc.Budget(Path(tmp) / "records.jsonl", 20, 5.0)
            with cc.pipeline(budget):
                records = [cc.pipeline_answer(SMALL, profile, case, budget) for profile in ("classic", "lean")]
                self.assertIsNone(records[0]["error"], records[0])
                self.assertIsNone(records[1]["error"], records[1])
                self.assertGreaterEqual(budget.calls, 2)
                self.assertNotIn("kunci-tiruan", json.dumps(records))
                from chat_pipeline import helpers

                blocked, _ = helpers._dispatch_any_tool_call("run_shell", {"command": "echo x"})
                self.assertEqual(blocked["error"], "unavailable")
                # Juri dan 60 soal ingatan juga lewat adapter terjaga yang sama.
                before = budget.calls
                self.assertEqual(cc.pipeline_judge(SMALL, "nilai", budget), "{}")
                self.assertIsInstance(cc.memory_answer(SMALL, cc.load_memory_cases()[0]), list)
                self.assertGreaterEqual(budget.calls, before + 2)
        self.assertIn("MEMO-TIRUAN-77", systems[0])
        self.assertNotEqual(systems[0], systems[-1])
        self.assertLess(len(systems[-1]), len(systems[0]))

    def test_other_providers_reach_their_own_adapter(self):
        def stream(self, request):
            yield Delta(text=f"dari {request.model}", parts=[{"type": "text", "text": f"dari {request.model}"}])

        case = {"id": "o1", "group": "style", "split": "score", "turns": ["apa kabar"], "expect": {}}
        keys = {"ANTHROPIC_API_KEY": "kunci-a", "OPENAI_API_KEY": "kunci-o", "GEMINI_API_KEY": "kunci-g"}
        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, keys), \
             mock.patch.object(AnthropicAdapter, "stream", stream), mock.patch.object(OpenAICompatAdapter, "stream", stream), \
             mock.patch.object(GeminiAdapter, "stream", side_effect=AssertionError("salah penyedia")), \
             mock.patch.object(GeminiAdapter, "generate", side_effect=RuntimeError("tanpa jaringan")), mock.patch.object(GeminiAdapter, "embed", side_effect=RuntimeError("tanpa jaringan")), \
             mock.patch.object(GeminiAdapter, "decide", side_effect=RuntimeError("tanpa jaringan")):
            budget = cc.Budget(Path(tmp) / "records.jsonl", 20, 5.0)
            with cc.pipeline(budget):
                for model in ("claude-haiku-5-5", "gpt-6-luna"):
                    record = cc.pipeline_answer(model, "lean", case, budget)
                    self.assertEqual(record.get("answer"), f"dari {model}", record)


if __name__ == "__main__":
    unittest.main()
