"""Phase 288: pemeriksa kesesuaian jawaban dengan rencana + satu perbaikan terarah."""

import os
import unittest
from types import SimpleNamespace
from unittest import mock

import httpx

import capability_repair
import main
from capability_repair import RepairResult
from plan_conformance import Gap, check_conformance, has_ascii_diagram
from response_planner import build_response_plan
from schemas import PromptResult, QuizArtifact, RouteResult

import test_stream_offload as harness

ROUTE = RouteResult(intent="GENERAL_KNOWLEDGE", complexity="LOW", needs_works_data=False, model="gemini-3.1-flash-lite")
VALID_QUIZ_ARGS = {
    "title": "Kuis", "questions": [{
        "id": "q1", "prompt": "Apa?", "options": [{"id": "a", "text": "A", "rationale": "salah"}, {"id": "b", "text": "B", "rationale": "benar"}],
        "correct_option_id": "b", "explanation": "B benar.",
    }],
}


def plan(**changes):
    base = dict(length_profile="detailed", clarify_policy="answer_then_offer", visual_aid="none", code_example="none",
                artifact_hint=(), response_intent="explanation")
    base.update(changes)
    return SimpleNamespace(**base)


class ConformanceTests(unittest.TestCase):
    def test_no_plan_or_brief_or_ask_first_has_no_gaps(self) -> None:
        self.assertEqual(check_conformance("teks", [], None), [])
        self.assertEqual(check_conformance("teks", [], plan(length_profile="brief", visual_aid="required")), [])
        self.assertEqual(check_conformance("teks", [], plan(clarify_policy="ask_first", visual_aid="required")), [])

    def test_missing_and_present_ascii_diagram(self) -> None:
        self.assertEqual(check_conformance("Fotosintesis adalah ...", [], plan(visual_aid="required")), [Gap("missing_ascii_diagram")])
        answer = "Alur:\n\n```text\n[Air] --> [Daun] --> [Glukosa]\n```\n"
        self.assertEqual(check_conformance(answer, [], plan(visual_aid="required")), [])
        self.assertEqual(check_conformance("teks", ["diagram"], plan(visual_aid="required")), [])

    def test_inline_code_does_not_count_as_code_block(self) -> None:
        # Kasus nyata pra-280A: rumus VLOOKUP hanya sebagai kode inline.
        answer = "Ketik rumus: `=VLOOKUP(\"Apel\"; A2:B10; 2; FALSE)`"
        self.assertEqual(check_conformance(answer, [], plan(code_example="excel")), [Gap("missing_code_block", "excel")])
        fenced = "```excel\n=VLOOKUP(\"Apel\"; A2:B10; 2; FALSE)\n```"
        self.assertEqual(check_conformance(fenced, [], plan(code_example="excel")), [])

    def test_artifact_hints_and_markdown_equivalents(self) -> None:
        self.assertEqual(check_conformance("teks", [], plan(artifact_hint=("quiz",))), [Gap("missing_artifact", "quiz")])
        self.assertEqual(check_conformance("teks", ["quiz"], plan(artifact_hint=("quiz",))), [])
        table = "| A | B |\n|---|---|\n| 1 | 2 |\n"
        self.assertEqual(check_conformance(table, [], plan(artifact_hint=("table",))), [])
        self.assertEqual(check_conformance("- [ ] Bab 1\n- [x] Bab 2", [], plan(artifact_hint=("progress",))), [])

    def test_comparison_without_table_is_a_gap(self) -> None:
        # Kasus nyata pra-280A: SQL vs NoSQL dijawab dengan bullet.
        gaps = check_conformance("* SQL: relasional\n* NoSQL: fleksibel", [], plan(response_intent="comparison"))
        self.assertEqual(gaps, [Gap("missing_table")])

    def test_real_plan_for_jwt_flags_missing_diagram_and_code(self) -> None:
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"}):
            real = build_response_plan("Bagaimana alur login dengan JWT?", ROUTE)
        codes = {gap.code for gap in check_conformance("JWT adalah token.", [], real)}
        self.assertIn("missing_ascii_diagram", codes)
        self.assertIn("missing_code_block", codes)


class RepairTests(unittest.TestCase):
    def run_repair(self, gaps, *, text="", calls=None, raise_text=False, raise_tool=False, existing=0):
        generated, forced = [], []

        def fake_generate(**kwargs):
            generated.append(kwargs)
            if raise_text:
                raise RuntimeError("503")
            return text

        def fake_forced(**kwargs):
            forced.append(kwargs)
            if raise_tool:
                raise RuntimeError("503")
            return calls or []

        result = capability_repair.repair("Apa itu fotosintesis?", "Jawaban.", gaps, model="m", existing_artifacts=existing,
                                          generate_fn=fake_generate, forced_tool_fn=fake_forced)
        return result, generated, forced

    def test_no_gaps_means_zero_calls(self) -> None:
        result, generated, forced = self.run_repair([])
        self.assertEqual((generated, forced, result.filled), ([], [], []))

    def test_missing_artifact_uses_one_forced_tool_call(self) -> None:
        result, generated, forced = self.run_repair([Gap("missing_artifact", "quiz")], calls=[("render_quiz", VALID_QUIZ_ARGS)])
        self.assertEqual(len(forced), 1)
        self.assertEqual(forced[0]["function_names"], ["render_quiz"])
        self.assertEqual(generated, [])
        self.assertIsInstance(result.artifacts[0], QuizArtifact)
        self.assertEqual(result.filled, ["missing_artifact:quiz"])

    def test_diagram_artifact_satisfies_visual_gap_without_second_model_call(self) -> None:
        args = {"title": "Alur", "mermaid": "flowchart TD\nA[Mulai] --> B[Selesai]"}
        result, generated, forced = self.run_repair(
            [Gap("missing_ascii_diagram"), Gap("missing_artifact", "diagram")],
            calls=[("render_diagram", args)],
        )
        self.assertEqual(len(forced), 1)
        self.assertEqual(generated, [])
        self.assertEqual(result.filled, ["missing_artifact:diagram"])
        self.assertEqual(result.artifacts[0].type, "diagram")

    def test_invalid_forced_args_add_nothing(self) -> None:
        result, _, _ = self.run_repair([Gap("missing_artifact", "quiz")], calls=[("render_quiz", {"title": "x", "questions": []})])
        self.assertEqual(result.artifacts, [])

    def test_artifact_slots_respect_two_artifact_limit(self) -> None:
        result, _, forced = self.run_repair([Gap("missing_artifact", "quiz")], existing=2)
        self.assertEqual(forced, [])

    def test_text_gap_kept_only_when_it_fills_the_gap(self) -> None:
        good = "Gambarannya:\n\n```text\n[Klien] --> [Server]\n```"
        result, generated, _ = self.run_repair([Gap("missing_ascii_diagram")], text=good)
        self.assertEqual(len(generated), 1)
        self.assertTrue(has_ascii_diagram(result.text))
        result, _, _ = self.run_repair([Gap("missing_ascii_diagram")], text="Maaf, tidak bisa.")
        self.assertEqual(result.text, "")

    def test_failures_leave_answer_untouched(self) -> None:
        result, _, _ = self.run_repair([Gap("missing_ascii_diagram"), Gap("missing_artifact", "quiz")],
                                       raise_text=True, raise_tool=True)
        self.assertEqual((result.text, result.artifacts, result.filled), ("", [], []))

    def test_flag_default_on_and_off_is_kill_switch(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AI_CAPABILITY_REPAIR", None)
            self.assertTrue(capability_repair.enabled())
        with mock.patch.dict(os.environ, {"AI_CAPABILITY_REPAIR": "off"}):
            self.assertFalse(capability_repair.enabled())


class StreamIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def chat(self, repair_fn, flag: str):
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"}):
            real_plan = build_response_plan("Bagaimana alur login dengan JWT?", ROUTE)
        prompt = PromptResult(system_instruction="Instruksi uji.", contents=[], response_plan=real_plan)
        calls = []

        def recording_repair(*args, **kwargs):
            calls.append((args, kwargs))
            return repair_fn(*args, **kwargs)

        with harness._stream_patches({"build_prompt": mock.Mock(return_value=prompt), "run_capability_repair": recording_repair}):
            with mock.patch.dict(os.environ, {"AI_CAPABILITY_REPAIR": flag}):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                    response = await client.post("/api/chat/stream", data=harness._CHAT_BODY, headers={"X-Response-Protocol": "2"})
        return harness._frames(response), calls

    async def test_flag_on_streams_repair_before_terminal(self) -> None:
        addition = "Alurnya:\n\n```text\n[Klien] --> [Server]\n```"
        frames, calls = await self.chat(lambda *a, **k: RepairResult(text=addition, filled=["missing_ascii_diagram"]), "on")
        self.assertEqual(len(calls), 1)
        types_ = [frame["type"] for frame in frames]
        self.assertIn({"type": "status", "stage": "expanding"}, frames)
        done_index = next(i for i, f in enumerate(frames) if f["type"] in {"response_done", "done"})
        expanding_index = frames.index({"type": "status", "stage": "expanding"})
        self.assertLess(expanding_index, done_index)
        self.assertIn("[Klien] --> [Server]", frames[done_index]["message"])
        self.assertIn("response_done", types_)

    async def test_flag_off_never_calls_repair(self) -> None:
        frames, calls = await self.chat(lambda *a, **k: RepairResult(), "off")
        self.assertEqual(calls, [])
        self.assertNotIn({"type": "status", "stage": "expanding"}, frames)


if __name__ == "__main__":
    unittest.main()
