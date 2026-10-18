"""Phase 287: artifact sebagai function calling -- skema dari Pydantic, validasi, loop agentik tanpa panggilan berlebih."""

import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import artifact_tools
import gemini_client
import prompt_modules
from gemini_client import _run_agentic_loop
from schemas import QuizArtifact

VALID_QUIZ = {
    "title": "Kuis fotosintesis",
    "questions": [{
        "id": "q1", "prompt": "Di mana fotosintesis terjadi?",
        "options": [{"id": "a", "text": "Mitokondria", "rationale": "Itu respirasi."},
                    {"id": "b", "text": "Kloroplas", "rationale": "Klorofil menangkap cahaya."}],
        "correct_option_id": "b", "explanation": "Klorofil ada di kloroplas.",
    }],
}


def _chunk(*parts):
    content = types.Content(role="model", parts=list(parts))
    return SimpleNamespace(
        text="".join(p.text for p in parts if getattr(p, "text", None)) or None,
        candidates=[SimpleNamespace(content=content, finish_reason="STOP")],
    )


def _text_then_call(text: str, name: str, args: dict) -> list:
    chunks = [_chunk(types.Part(text=text))] if text else []
    return chunks + [_chunk(types.Part(function_call=types.FunctionCall(name=name, args=args)))]


class _FakeModels:
    def __init__(self, streams):
        self.streams = list(streams)
        self.calls = 0

    def generate_content_stream(self, *, model, contents, config):
        self.calls += 1
        return iter(self.streams.pop(0))


def _run(streams):
    fake = _FakeModels(streams)
    with mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake)):
        items = list(_run_agentic_loop(
            sdk_contents=[types.Content(role="user", parts=[types.Part(text="Apa itu fotosintesis?")])],
            model="m", tools=[artifact_tools.tool_for(["quiz"])],
            tool_dispatcher=lambda *a, **k: ({}, None), user_id="u", system_instruction=None,
            temperature=0.7, staged_operations=[],
        ))
    return items, fake.calls


class SchemaTests(unittest.TestCase):
    def test_schemas_are_gemini_safe_and_keep_title_property(self) -> None:
        for kind in artifact_tools.TOOL_BY_TYPE:
            with self.subTest(kind=kind):
                schema = artifact_tools.parameters_schema(kind)
                text = json.dumps(schema)
                self.assertNotIn("$ref", text)
                self.assertNotIn("anyOf", text)
                self.assertNotIn("schema_version", schema["properties"])
                self.assertNotIn("type", schema["properties"])
                self.assertIn("title", schema["properties"])
                artifact_tools.declaration(kind)

    def test_quiz_option_rationale_is_in_schema(self) -> None:
        option = artifact_tools.parameters_schema("quiz")["properties"]["questions"]["items"]["properties"]["options"]["items"]
        self.assertIn("rationale", option["properties"])

    def test_tool_for_only_supported_kinds(self) -> None:
        tool = artifact_tools.tool_for(["quiz", "recipe", "table", "quiz"])
        self.assertEqual([d.name for d in tool.function_declarations], ["render_quiz", "render_table"])
        self.assertIsNone(artifact_tools.tool_for(["recipe"]))

    def test_validate_call(self) -> None:
        payload, error = artifact_tools.validate_call("render_quiz", VALID_QUIZ)
        self.assertIsInstance(payload, QuizArtifact)
        self.assertIsNone(error)
        payload, error = artifact_tools.validate_call("render_quiz", {"title": "x", "questions": []})
        self.assertIsNone(payload)
        self.assertIn("questions", error)
        payload, error = artifact_tools.validate_call("render_diagram", {"title": "Alur", "mermaid": "flowchart TD\n A --> B"})
        self.assertIsNotNone(payload)


class LoopTests(unittest.TestCase):
    def test_render_after_full_answer_needs_no_extra_call(self) -> None:
        items, calls = _run([_text_then_call("x" * 500, "render_quiz", VALID_QUIZ)])
        self.assertEqual(calls, 1)
        self.assertEqual([i[0] for i in items if isinstance(i, tuple)], ["__artifact__", "__staged__"])

    def test_render_before_text_continues_once(self) -> None:
        items, calls = _run([
            _text_then_call("Pendahuluan.", "render_quiz", VALID_QUIZ),
            [_chunk(types.Part(text="Lanjutan jawaban."))],
        ])
        self.assertEqual(calls, 2)
        self.assertIn("Lanjutan jawaban.", [i for i in items if isinstance(i, str)])

    def test_invalid_args_get_one_retry_then_artifact(self) -> None:
        items, calls = _run([
            _text_then_call("x" * 500, "render_quiz", {"title": "x", "questions": []}),
            _text_then_call("", "render_quiz", VALID_QUIZ),
            [_chunk(types.Part(text="Selesai."))],
        ])
        self.assertEqual(calls, 3)
        self.assertEqual(sum(1 for i in items if isinstance(i, tuple) and i[0] == "__artifact__"), 1)


class PromptIntegrationTests(unittest.TestCase):
    def test_flag_replaces_tag_spec_with_tool_note(self) -> None:
        plan = SimpleNamespace(artifact_hint=("quiz",), visual_aid="none", length_profile="standard", code_example="none",
                               clarify_policy="never", response_intent="explanation")
        from prompt_builder import RICH_DYNAMIC_SYSTEM_INSTRUCTION
        with mock.patch.dict(os.environ, {"AI_ARTIFACT_TOOLS": "on"}):
            text = prompt_modules.assemble(RICH_DYNAMIC_SYSTEM_INSTRUCTION, plan, "Apa itu fotosintesis?").text
        self.assertIn("render_quiz", text)
        # Contoh JSON spesifikasi tag quiz tidak lagi dikirim; skema ada di deklarasi tool.
        self.assertNotIn('"correct_option_id": "b"', text)
        self.assertIn("memanggil tool `render_quiz`", text)
        with mock.patch.dict(os.environ, {"AI_ARTIFACT_TOOLS": "off"}):
            text = prompt_modules.assemble(RICH_DYNAMIC_SYSTEM_INSTRUCTION, plan, "Apa itu fotosintesis?").text
        self.assertNotIn("render_quiz", text)

    def test_flag_default_is_off(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AI_ARTIFACT_TOOLS", None)
            self.assertFalse(artifact_tools.enabled())


if __name__ == "__main__":
    unittest.main()
