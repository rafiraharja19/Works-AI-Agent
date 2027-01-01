"""31e.14a: alat uji ``classic`` vs ``lean``. Hanya model tiruan, tanpa jaringan."""

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from agent_context import loader
from evaluation import context_compare as cc
from providers.anthropic import AnthropicAdapter
from providers.base import Delta, GenerateResult
from providers.openai_compat import OpenAICompatAdapter
from providers.gemini import GeminiAdapter
from providers.messages import tool_call_part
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
        for split, size, least in (("tune", 80, 2), ("score", 120, 3), ("score2", 120, 3)):
            rows = [c for c in guides if c["split"] == split]
            self.assertEqual(len(rows), size)
            self.assertEqual({lang for lang in (c["lang"] for c in rows)}, {"id", "en", "mix"})
            self.assertGreaterEqual(sum(not c["guides"] for c in rows) / size, 0.3)
            for name in features:
                self.assertGreaterEqual(sum(name in c["guides"] for c in rows), least, (split, name))
        self.assertLessEqual({name for c in guides for name in c["guides"]}, features)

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

    def test_guide_messages_stay_out_of_the_comparison(self):
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(cc.main(["--out", str(self.out)]), 0)
        self.assertNotIn("guide", out.getvalue())
        self.assertNotIn("guide", cc.GROUPS)
        self.assertFalse([gap for gap in cc.coverage([SMALL], cc.comparison_cases([]), "score", False) if "guide" in gap])

    def test_guide_estimate_is_one_lean_call_per_message_and_calls_nothing(self):
        out = io.StringIO()
        with mock.patch.object(cc, "pipeline_guide", side_effect=AssertionError("dipanggil")), redirect_stdout(out):
            self.assertEqual(cc.main(["--guides", "--out", str(self.out), "--model", SMALL]), 0)
        self.assertIn("~120 panggilan", out.getvalue())
        self.assertIn(f"US${cc.cost(SMALL, 120 * cc.EST_IN['lean'], 120 * cc.EST_OUT):.2f}", out.getvalue())
        self.assertEqual(list(self.out.iterdir()), [])
        with redirect_stdout(io.StringIO()), mock.patch("sys.stderr", io.StringIO()), self.assertRaises(SystemExit):
            cc.main(["--guides", "--out", str(self.out), "--run"])

    def test_guide_run_has_hard_limits_and_is_required_to_pass(self):
        cases = [{"id": f"g{i}", "group": "guide", "split": "score", "lang": "id", "guides": needed, "turns": ["x"]}
                 for i, needed in enumerate((["reminder", "quiz"], [], ["vault"]))]
        found = {"g0": (["reminder"], ["quiz"]), "g1": (["chart"], ["kpi"]), "g2": ([], [])}
        calls = []

        def answer(model, case, budget):
            calls.append(case["id"])
            budget.reserve(model, 100, 100)
            prepared, opened = found[case["id"]]
            return {"prepared": prepared, "opened": opened, "offered": ["reminder", "quiz", "chart", "kpi"], "tokens": 30, "error": None}

        def run(max_calls):
            budget = cc.Budget(self.out / "records.jsonl", max_calls, 5.0)
            with redirect_stdout(io.StringIO()):
                return cc.run_guides([SMALL], cases, self.out, budget, answer=answer)

        def gaps():
            text = cc.report(cc.load_records(self.out / "records.jsonl"), [SMALL], CASES, [], guide_cases=cases)
            self.assertNotIn("Keputusan: LULUS", text)
            return text

        with mock.patch.object(cc, "GUIDE_SCORE_CASES", 3):
            self.assertTrue(run(2))
            self.assertIn("panduan 31e.7 baru 2 dari 3 (tidak terukur)", gaps())
            self.assertFalse(run(10))
            self.assertEqual(calls, ["g0", "g1", "g2", "g2"])  # g2 pertama ditolak batas; yang selesai tidak diulang
            text = gaps()
        self.assertNotIn("panduan 31e.7 baru", text)
        summary = cc.guide_summary(cc.load_records(self.out / "records.jsonl"), SMALL, cases)
        # vault tidak ditawarkan di giliran itu: tidak dihitung sebagai terlewat.
        self.assertEqual(summary, {"measured": 3, "needed": 2, "loaded": 2, "prepared": 1, "opened": 1, "not_offered": 1,
                                   "handled": 2, "handled_refused": 0, "false_prepared": 1, "false_opened": 1, "plain": 1, "plain_false_opened": 1, "tokens_per_message": 30.0})
        self.assertIn("2 dari 2", text)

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

    def test_guide_mode_counts_open_via_use_tool_and_its_schemas(self):
        def stream(self, request):
            yield Delta(parts=[tool_call_part("use_tool", {"name": "open", "arguments": {"name": "reminder"}}, "c1")])

        case = {"id": "g2", "group": "guide", "split": "score", "lang": "id", "guides": ["reminder"], "turns": ["halo"]}
        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"GEMINI_API_KEY": "kunci-tiruan"}), \
             mock.patch.object(GeminiAdapter, "stream", stream):
            budget = cc.Budget(Path(tmp) / "records.jsonl", 20, 5.0)
            with cc.pipeline(budget):
                record = cc.pipeline_guide(SMALL, case, budget)
        self.assertIsNone(record["error"], record)
        self.assertEqual((record["prepared"], record["opened"]), ([], ["reminder"]))
        # Balasan `open` memuat skema tool (31e.8c2): jauh lebih besar daripada teks panduannya saja.
        self.assertGreater(record["tokens"] * 4, len(loader.text("guides/reminder")) + 1000)

    def test_guide_mode_records_features_handled_without_open(self):
        def stream(self, request):
            yield Delta(parts=[
                tool_call_part("progress", {"title": "x"}, "c1"),  # nama fitur = `open` (31e.7d)
                tool_call_part("list_personal_reminders", {}, "c2"),  # tool fitur, argumen sah, tidak dideklarasikan
                tool_call_part("use_tool", {"name": "session_search", "arguments": {"query": "kebun"}}, "c3"),
                tool_call_part("use_tool", {"name": "text_to_speech", "arguments": {}}, "c4"),  # argumen tidak sah
            ])

        needed = ["progress", "reminder", "session_search", "text_to_speech"]
        case = {"id": "g3", "group": "guide", "split": "score", "lang": "id", "guides": needed, "turns": ["halo"]}
        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"GEMINI_API_KEY": "kunci-tiruan"}), \
             mock.patch.object(GeminiAdapter, "stream", stream):
            budget = cc.Budget(Path(tmp) / "records.jsonl", 20, 5.0)
            with cc.pipeline(budget):
                record = cc.pipeline_guide(SMALL, case, budget)
        self.assertIsNone(record["error"], record)
        self.assertEqual(record["opened"], ["progress"])
        self.assertEqual(record["called"], {"reminder": False, "session_search": True})  # False = ditolak loop dulu
        stored = [{"kind": "guide", "model": SMALL, "case": case["id"], "hash": cc._digest(case), **record}]
        row = cc.guide_summary(stored, SMALL, [case])
        self.assertEqual((row["loaded"], row["handled"], row["handled_refused"]), (1, 3, 1))
        self.assertIn("| 3 dari 4 (1 ditolak dulu) |", "\n".join(cc.guide_report(stored, [SMALL], [case])))

    def test_guide_mode_makes_one_call_and_records_open(self):
        requests = []

        def stream(self, request):
            requests.append(request)
            yield Delta(parts=[tool_call_part("open", {"name": "quiz"}, "c1")])

        case = {"id": "g1", "group": "guide", "split": "score", "lang": "id", "guides": ["reminder", "quiz"], "turns": ["ingatkan aku besok jam 9"]}
        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"GEMINI_API_KEY": "kunci-tiruan"}), \
             mock.patch.object(GeminiAdapter, "stream", stream), mock.patch.object(GeminiAdapter, "generate", side_effect=AssertionError("panggilan kedua")), \
             mock.patch.object(GeminiAdapter, "embed", side_effect=AssertionError("panggilan kedua")), mock.patch.object(GeminiAdapter, "decide", side_effect=AssertionError("panggilan kedua")):
            budget = cc.Budget(Path(tmp) / "records.jsonl", 20, 5.0)
            with cc.pipeline(budget):
                record = cc.pipeline_guide(SMALL, case, budget)
                self.assertIsNone(record["error"], record)
                self.assertEqual((record["prepared"], record["opened"]), (["reminder"], ["quiz"]))
                self.assertLessEqual({"reminder", "quiz"}, set(record["offered"]))
                self.assertGreater(record["tokens"], 0)
                self.assertEqual((len(requests), budget.calls), (1, 1))
                from chat_pipeline import helpers

                opened, _ = helpers._dispatch_any_tool_call("open", {"name": "quiz"})
                self.assertNotEqual(opened.get("error"), "unavailable")  # `open` hanya-baca: lean harus bisa memuat panduan
                with mock.patch.object(GeminiAdapter, "stream", side_effect=RuntimeError("penyedia mati")):
                    self.assertTrue(cc.pipeline_guide(SMALL, case, budget)["error"])  # galat tidak boleh tercatat sebagai jawaban

    def test_guide_cli_run_writes_report_and_needs_keys(self):
        def stream(self, request):
            yield Delta(text="ok", parts=[{"type": "text", "text": "ok"}])

        self.addCleanup(db.close)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(GeminiAdapter, "stream", stream):
            argv = ["--guides", "--out", tmp, "--run", "--max-calls", "5", "--max-usd", "1", "--model", SMALL, "--limit", "2"]
            out = io.StringIO()
            with mock.patch.dict(os.environ, {"GEMINI_API_KEY": ""}), redirect_stdout(out):
                self.assertEqual(cc.main(argv), 2)
                self.assertEqual(cc.main(["--out", tmp, "--run", "--max-calls", "5", "--max-usd", "1", "--model", SMALL]), 2)
            self.assertIn("belum diisi: GEMINI_API_KEY, TAVILY_API_KEY", out.getvalue())
            with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "kunci-tiruan"}), redirect_stdout(io.StringIO()):
                self.assertEqual(cc.main(argv), 0)
            self.assertIn("| 2/2 |", (Path(tmp) / "guides.md").read_text(encoding="utf-8"))
            self.assertEqual(sum(r["kind"] == "call" for r in cc.load_records(Path(tmp) / "records.jsonl")), 2)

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
