"""R01 hook drawing_diagram: loop SDK/provider adapter fake, pipeline ASGI asli.

Acceptance producer lokal; provider/network nyata tidak dipanggil.
"""

import asyncio
import json
import os
import unittest
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import httpx
from google.genai import types
from test_stream_offload import _MODEL, _RESUME_BODY, _USER, _frames, _pending, _stream_patches
from chat_pipeline import stream_response, resume_response
from chat_pipeline.finalize import ResponseFinalizer
import response_segments
import artifact_tools
import gemini_client
from prompt_builder import build_prompt
from schemas import ContextResult, RouteResult

_GENERATE = gemini_client.generate_agentic_stream
_RESUME = gemini_client.resume_agentic_stream
_MESSAGE = "Jelaskan diagram Mermaid alur cache dengan langkah rinci."
_ROUTE = replace(RouteResult("GENERAL_CHAT", "LOW", False, _MODEL), routing_mode="adaptive")
_ENV = {"AI_ARTIFACT_TOOLS": "on", "AI_RESPONSE_OUTLINE": "false", "AI_DEPTH_POLICY": "rich", "AI_CAPABILITY_REPAIR": "false"}
_DIAGRAM = {"title": "Alur cache", "mermaid": "flowchart TD\n A[Permintaan] --> B{Cache valid?}\n B -->|Ya| C[Hasil tersimpan]\n B -->|Tidak| D[Ambil sumber]"}
_PROSE = "Diagram berikut memperlihatkan alur cache — periksa masa berlaku sebelum menggunakan hasil tersimpan. " * 7


def _chunk(*parts):
    return SimpleNamespace(
        text="".join(part.text for part in parts if part.text) or None,
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=list(parts)), finish_reason="STOP")],
    )


def _call(name, args, text=_PROSE):
    chunks = [_chunk(types.Part(text=text))] if text else []
    chunks.append(_chunk(types.Part(function_call=types.FunctionCall(name=name, args=args))))
    return chunks


class _Provider:
    """Adapter SDK fake saja; semua validasi, tool gating dan finalizer tetap asli."""
    def __init__(self, streams):
        self.streams = list(streams)
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        if not self.streams:
            raise AssertionError("Panggilan model tambahan tidak dipalsukan.")
        self.calls.append({
            "model": model,
            "offered": [declaration.name for tool in config.tools or [] for declaration in tool.function_declarations or []],
            "responses": [part.function_response.response for content in contents for part in content.parts or [] if part.function_response],
        })
        stream = self.streams.pop(0)
        return iter(stream() if callable(stream) else stream)


class DrawingDiagramHookTests(unittest.IsolatedAsyncioTestCase):
    async def _post(self, streams, *, resume=False, protocol=2, flag="on", hints=("diagram",), validation_error=False):
        with mock.patch.dict(os.environ, _ENV):
            prompt = build_prompt(_MESSAGE, _ROUTE, ContextResult(recent_history=[]))
            prompt = replace(prompt, response_plan=replace(prompt.response_plan, artifact_hint=hints, clarify_policy="never"))
        pending = _pending()
        pending["state"]["plan_summary"] = {"artifact_hint": list(hints), "visual_aid": "none", "code_example": "none", "response_intent": "explanation", "length_profile": "standard", "clarify_policy": "never"}
        # Real pause function-call payload, no raw private production checkpoint.
        question = {"question": "Pilih waktu?", "header": "Waktu", "options": [{"label": "Pagi"}, {"label": "Malam"}]}
        pending["state"]["contents"].append(types.Content(role="model", parts=[types.Part(function_call=types.FunctionCall(name="ask_user_question", args={"questions": [question]}))]).model_dump(mode="json"))
        provider, saved = _Provider(streams), []

        def insert(**kwargs):
            saved.append(kwargs)
            return {"id": "message-user" if kwargs["role"] == "user" else "message-assistant", "created_at": "2026-10-10T00:00:00Z"}

        patches = {
            "generate_agentic_stream": _GENERATE, "resume_agentic_stream": _RESUME,
            "build_prompt": lambda **kwargs: prompt, "classify_message": mock.Mock(return_value=_ROUTE),
            "insert_message": insert,
            "load_pending_tool_call": mock.Mock(return_value=pending),
            "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "attempt-qa"}),
            "save_pending_tool_call": mock.Mock(return_value="pending-next"),
        }
        with _stream_patches(patches), mock.patch.dict(os.environ, {**_ENV, "AI_ARTIFACT_TOOLS": flag}), mock.patch.object(gemini_client, "client", SimpleNamespace(models=provider)), mock.patch.object(gemini_client, "validate_render_call", wraps=artifact_tools.validate_call, side_effect=RuntimeError("offline validator failure") if validation_error else None) as validation:
            import main
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post(
                    "/api/chat/ask-user-response" if resume else "/api/chat/stream",
                    **({"json": _RESUME_BODY} if resume else {"data": {"message": _MESSAGE, "conversation_id": "conversation-1"}}),
                    headers={"X-Response-Protocol": str(protocol)},
                )
        self.assertEqual(response.status_code, 200)
        frames = _frames(response)
        terminal = frames[-1]
        self.assertIn(terminal["type"], {"done", "response_done", "error", "response_error", "ask_user_question"})
        artifacts = terminal.get("artifacts") or next((frame["artifacts"] for frame in frames if frame["type"] == "artifacts"), [])
        summary = {
            "path": "resume" if resume else "normal", "protocol": protocol, "artifact_tools_flag": flag,
            "stages": [frame["stage"] for frame in frames if frame["type"] == "status"],
            "frame_types": [frame["type"] for frame in frames],
            "artifact_types": [artifact["type"] for artifact in artifacts],
            "sdk_callback_count": len(provider.calls), "validation_count": validation.call_count,
            "offered_render_diagram": any("render_diagram" in call["offered"] for call in provider.calls),
            "persisted_artifact_types": [artifact["type"] for row in saved if row["role"] == "assistant" for artifact in row.get("artifacts") or []],
            "persisted_stages": [stage for row in saved if row["role"] == "assistant" for stage in row.get("stages") or []],
            "persisted_contents": [row["content"] for row in saved if row["role"] == "assistant"],
            "drawing_diagram_acceptance": "IMPLEMENTED_LOCAL",
            "provider_adapter": "fake", "live_provider_tested": False, "svg_render_tested": False,
        }
        if "drawing_diagram" in summary["stages"]:
            self.assertEqual(summary["stages"][-2:], ["generating", "saving"] if terminal["type"] in {"done", "response_done"} else ["drawing_diagram", "generating"])
        return frames, summary, provider, response.content

    async def test_actual_sdk_render_diagram_survives_normal_resume_v1_v2_with_stage(self):
        for resume in [False, True]:
            for protocol in [1, 2]:
                with self.subTest(resume=resume, protocol=protocol):
                    frames, summary, _, _ = await self._post([_call("render_diagram", _DIAGRAM)], resume=resume, protocol=protocol)
                    self.assertEqual(summary["artifact_types"], ["diagram"])
                    self.assertEqual(summary["persisted_artifact_types"], ["diagram"])
                    self.assertEqual(summary["sdk_callback_count"], 1)
                    self.assertEqual(summary["validation_count"], 1)
                    self.assertTrue(summary["offered_render_diagram"])
                    self.assertEqual(summary["stages"].count("drawing_diagram"), 1)
                    self.assertEqual(summary["persisted_stages"].count("drawing_diagram"), 1)
                    if protocol == 2:
                        self.assertTrue(any(frame["type"] == "segment_complete" and frame.get("segment", {}).get("type") == "diagram" and frame["segment"].get("payload", {}).get("type") == "diagram" for frame in frames))
                    else:
                        self.assertTrue(any(frame["type"] == "artifacts" for frame in frames))

    async def test_invalid_diagram_is_rejected_and_valid_repair_reaches_finalizer(self):
        for resume in [False, True]:
            _, summary, provider, _ = await self._post([
                _call("render_diagram", {"title": "Ditolak", "mermaid": "bukan kode Mermaid"}),
                _call("render_diagram", _DIAGRAM),
            ], resume=resume)
            self.assertEqual(summary["artifact_types"], ["diagram"])
            self.assertEqual(summary["validation_count"], 2)
            self.assertEqual(summary["sdk_callback_count"], 2)
            self.assertEqual(summary["stages"].count("drawing_diagram"), 2)
            self.assertTrue(any(response.get("error") == "invalid_arguments" for response in provider.calls[1]["responses"]))

    async def test_twice_invalid_diagram_falls_back_to_prose_with_attempt_stages_no_artifact(self):
        _, summary, provider, _ = await self._post([
            _call("render_diagram", {"mermaid": ""}), _call("render_diagram", {"mermaid": "invalid"}),
            [_chunk(types.Part(text="Gunakan hasil tersimpan hanya jika masih berlaku."))],
        ])
        self.assertEqual(summary["artifact_types"], [])
        self.assertEqual(summary["persisted_artifact_types"], [])
        self.assertEqual(summary["validation_count"], 2)
        self.assertEqual(summary["sdk_callback_count"], 3)
        self.assertEqual(summary["stages"].count("drawing_diagram"), 2)
        self.assertIn("Jangan panggil lagi", provider.calls[2]["responses"][-1]["message"])

    async def test_plan_only_has_tool_available_but_never_fakes_progress(self):
        _, summary, _, _ = await self._post([[_chunk(types.Part(text="Cache menyimpan hasil sementara."))]])
        self.assertTrue(summary["offered_render_diagram"])
        self.assertEqual(summary["validation_count"], 0)
        self.assertEqual(summary["artifact_types"], [])
        self.assertEqual(summary["sdk_callback_count"], 1)
        self.assertNotIn("drawing_diagram", summary["stages"])

    async def test_flagoff_rejects_undeclared_render_diagram_without_validation(self):
        for resume in [False, True]:
            _, summary, provider, _ = await self._post([
                _call("render_diagram", _DIAGRAM), [_chunk(types.Part(text="Jawaban teks biasa."))],
            ], resume=resume, flag="off")
            self.assertFalse(summary["offered_render_diagram"])
            self.assertEqual(summary["validation_count"], 0)
            self.assertEqual(summary["artifact_types"], [])
            self.assertEqual(summary["sdk_callback_count"], 2)
            self.assertNotIn("drawing_diagram", summary["stages"])
            self.assertTrue(any(response.get("error") == "tool_unavailable" for response in provider.calls[1]["responses"]))

    async def test_nondiagram_render_table_never_mislabels_stage(self):
        _, summary, _, _ = await self._post([_call("render_table", {"title": "Data", "columns": ["A", "B", "C"], "rows": [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]]})], hints=("table",))
        self.assertEqual(summary["artifact_types"], ["table"])
        self.assertEqual(summary["validation_count"], 1)
        self.assertEqual(summary["sdk_callback_count"], 1)
        self.assertNotIn("drawing_diagram", summary["stages"])

    async def test_tag_diagram_path_works_with_toolflagoff_and_actual_stage(self):
        text = 'Diagram cache — sederhana.\n<artifact type="diagram" title="Cache">flowchart TD\n A --> B</artifact>'
        for resume in [False, True]:
            for protocol in [1, 2]:
                _, summary, _, _ = await self._post([[_chunk(types.Part(text=text))]], flag="off", protocol=protocol, resume=resume)
                self.assertEqual(summary["artifact_types"], ["diagram"])
                self.assertEqual(summary["persisted_artifact_types"], ["diagram"])
                self.assertEqual(summary["validation_count"], 0)
                self.assertEqual(summary["sdk_callback_count"], 1)
                self.assertEqual(summary["stages"].count("drawing_diagram"), 1)

    async def test_mermaid_prefix_acceptance_does_not_prove_svg_grammar(self):
        _, summary, _, _ = await self._post([_call("render_diagram", {"title": "Batas parser", "mermaid": "flowchart TD\n A -->"})])
        self.assertEqual(summary["artifact_types"], ["diagram"])
        self.assertFalse(summary["svg_render_tested"])

    async def test_overlapping_tag_and_sdk_work_does_not_close_stage_early(self):
        frames, summary, _, _ = await self._post([
            _call("render_diagram", _DIAGRAM, text='<artifact type="diagram">flowchart TD\n A --> B'),
            [_chunk(types.Part(text='</artifact> Akhir.'))],
        ])
        self.assertEqual(summary["artifact_types"], ["diagram", "diagram"])
        self.assertEqual(summary["sdk_callback_count"], 2)
        self.assertEqual(summary["stages"].count("drawing_diagram"), 1)
        diagram_indices = [i for i, frame in enumerate(frames) if frame["type"] == "segment_complete" and frame.get("segment", {}).get("type") == "diagram"]
        end = max(i for i, frame in enumerate(frames) if frame.get("stage") == "generating")
        self.assertGreater(end, max(diagram_indices))

    def test_tag_one_chunk_yields_stage_before_actual_validation_and_preserves_content(self):
        raw = '<artifact type="diagram" title="Cache">flowchart TD\n A --> B</artifact>'
        finalizer = ResponseFinalizer(protocol_version=2, telemetry=mock.Mock())
        with mock.patch.object(response_segments, "validate_artifact_tag", wraps=response_segments.validate_artifact_tag) as validate:
            events = finalizer.iter_accept_item(raw)
            self.assertEqual(next(events), {"type": "status", "stage": "drawing_diagram"})
            validate.assert_not_called()
            rest = list(events)
            validate.assert_called_once()
        self.assertEqual(rest[-1], {"type": "status", "stage": "generating"})
        _, result = finalizer.finalize()
        self.assertEqual(result.artifacts[0].content, "flowchart TD\n A --> B")

    def test_sdk_yield_suspends_before_validation(self):
        provider = _Provider([_call("render_diagram", _DIAGRAM, text="")])
        with mock.patch.object(gemini_client, "client", SimpleNamespace(models=provider)), mock.patch.object(gemini_client, "validate_render_call", wraps=artifact_tools.validate_call) as validate:
            iterator = gemini_client._run_agentic_loop(
                sdk_contents=[types.Content(role="user", parts=[types.Part(text="Diagram")])],
                model=_MODEL, tools=[artifact_tools.tool_for(["diagram"])], tool_dispatcher=lambda *a, **kw: ({}, None),
                user_id="u-test", system_instruction="Test", temperature=0.7, staged_operations=[],
            )
            self.assertEqual(next(iterator), ("__diagram_progress__", True))
            validate.assert_not_called()
            self.assertEqual(next(iterator)[0], "__artifact__")
            validate.assert_called_once()
            self.assertEqual(next(iterator), ("__diagram_progress__", False))
            iterator.close()

    def test_all_tag_header_splits_multitag_truncation_and_parser_compatibility(self):
        raw = 'Awal. <artifact type="diagram" title="Cache">flowchart TD\n A --> B</artifact> Akhir.'
        header_end = raw.index(">") + 1
        for protocol in [1, 2]:
            for split in range(header_end + 1):
                finalizer = ResponseFinalizer(protocol_version=protocol, telemetry=mock.Mock())
                frames = finalizer.accept_item(raw[:split]) + finalizer.accept_item(raw[split:])
                done, result = finalizer.finalize()
                frames += done
                self.assertEqual(sum(frame.get("stage") == "drawing_diagram" for frame in frames), 1)
                self.assertEqual(sum(frame.get("stage") == "generating" for frame in frames), 1)
                self.assertEqual(len(result.artifacts), 1)
                self.assertIn("Awal.", result.content)
                self.assertIn("Akhir.", result.content)
                self.assertNotIn("<artifact", result.content)
            finalizer = ResponseFinalizer(protocol_version=protocol, telemetry=mock.Mock())
            frames = finalizer.accept_item(raw + raw)
            _, result = finalizer.finalize()
            self.assertEqual(sum(frame.get("stage") == "drawing_diagram" for frame in frames), 2)
            self.assertEqual(len(result.artifacts), 2)
            finalizer = ResponseFinalizer(protocol_version=protocol, telemetry=mock.Mock())
            frames = finalizer.accept_item('<artifact type="diagram">flowchart TD\n A -->')
            done, result = finalizer.finalize()
            self.assertEqual([frame["stage"] for frame in frames + done if frame["type"] == "status"][-1], "generating")
            self.assertEqual(result.artifacts, [])
            self.assertNotIn("<artifact", result.content)
            self.assertTrue(all("<artifact" not in frame.get("text", "") for frame in frames + done))

    async def test_error_closes_active_sdk_and_partial_tag_stage(self):
        for resume in [False, True]:
            frames, summary, _, _ = await self._post([_call("render_diagram", _DIAGRAM)], resume=resume, validation_error=True)
            self.assertIn(frames[-1]["type"], {"error", "response_error"})
            self.assertEqual(summary["sdk_callback_count"], 1)
            def fail_partial():
                yield _chunk(types.Part(text='<artifact type="diagram">flowchart TD\n'))
                raise RuntimeError("offline partial failure")
            frames, summary, _, _ = await self._post([fail_partial], resume=resume, flag="off")
            self.assertIn(frames[-1]["type"], {"error", "response_error"})
            self.assertEqual(summary["stages"][-1], "generating")

    async def test_actual_asgi_truncated_body_and_header_are_safe_v1_v2_normal_resume(self):
        for resume in [False, True]:
            for protocol in [1, 2]:
                for raw in ['Awal. <artifact type="diagram">flowchart TD\n A -->', 'Awal. <artifact type="diagram" title="Cache"']:
                    frames, summary, _, _ = await self._post([[_chunk(types.Part(text=raw))]], resume=resume, protocol=protocol, flag="off")
                    self.assertEqual(summary["artifact_types"], [])
                    self.assertNotIn("<artifact", frames[-1]["message"])
                    self.assertIn("Visual tidak lengkap", frames[-1]["message"])
                    self.assertTrue(all("<artifact" not in content for content in summary["persisted_contents"]))
                    self.assertTrue(all("<artifact" not in frame.get("text", "") for frame in frames))
                    self.assertEqual(summary["sdk_callback_count"], 1)

    async def test_pause_repause_closes_partial_tag_before_question(self):
        question = {"question": "Pilih waktu?", "header": "Waktu", "options": [{"label": "Pagi"}, {"label": "Malam"}]}
        for resume in [False, True]:
            frames, summary, _, _ = await self._post([_call("ask_user_question", {"questions": [question]}, text='<artifact type="diagram">flowchart TD\n')], resume=resume)
            self.assertEqual(frames[-1]["type"], "ask_user_question")
            self.assertEqual(summary["stages"][-1], "generating")

    async def test_pipeline_cancel_after_actual_stage_prevents_sdk_validation(self):
        for resume in [False, True]:
            for cancelled in [False, True]:
                with mock.patch.dict(os.environ, _ENV):
                    prompt = build_prompt(_MESSAGE, _ROUTE, ContextResult(recent_history=[]))
                    prompt = replace(prompt, response_plan=replace(prompt.response_plan, artifact_hint=("diagram",)))
                pending = _pending()
                pending["state"]["plan_summary"] = {"artifact_hint": ["diagram"]}
                provider = _Provider([_call("render_diagram", _DIAGRAM)])
                with _stream_patches({"generate_agentic_stream": _GENERATE, "resume_agentic_stream": _RESUME, "build_prompt": lambda **_: prompt, "classify_message": lambda **_: _ROUTE}), mock.patch.dict(os.environ, _ENV), mock.patch.object(gemini_client, "client", SimpleNamespace(models=provider)), mock.patch.object(gemini_client, "validate_render_call", wraps=artifact_tools.validate_call) as validate:
                    generator = resume_response._stream_ask_user_response(pending, _RESUME_BODY["answers"], _USER) if resume else stream_response._stream_chat_response(message=_MESSAGE, conversation={"id": "conversation-1", "title": "Test"}, user_name="Test", file_refs=[], file_context=None, current_user=_USER, temporary_file_paths=[])
                    while True:
                        frame = json.loads((await anext(generator))[5:])
                        if frame.get("stage") == "drawing_diagram":
                            break
                    validate.assert_not_called()
                    if cancelled:
                        with self.assertRaises(asyncio.CancelledError):
                            await generator.athrow(asyncio.CancelledError())
                    else:
                        await generator.aclose()
                validate.assert_not_called()
                self.assertEqual(len(provider.calls), 1)


async def export_diagram_hook_evidence(destination: Path):
    """Opt-in export byte SSE actual ASGI; regular tests tidak menulis workspace."""
    destination.mkdir(parents=True, exist_ok=True)
    case, results = DrawingDiagramHookTests(), []
    scenarios = []
    for resume in [False, True]:
        for protocol in [1, 2]:
            scenarios.append((f"{'resume' if resume else 'normal'}-v{protocol}-valid", [_call("render_diagram", _DIAGRAM)], {"resume": resume, "protocol": protocol}))
    scenarios += [
        ("normal-v2-repair", [_call("render_diagram", {"mermaid": "invalid"}), _call("render_diagram", _DIAGRAM)], {}),
        ("normal-v2-plan-only", [[_chunk(types.Part(text="Cache sementara — tanpa diagram."))]], {}),
        ("normal-v2-flagoff", [_call("render_diagram", _DIAGRAM), [_chunk(types.Part(text="Jawaban teks."))]], {"flag": "off"}),
        ("normal-v2-tag", [[_chunk(types.Part(text='<artifact type="diagram" title="Cache">flowchart TD\n A --> B</artifact>'))]], {"flag": "off"}),
        ("resume-v2-repair", [_call("render_diagram", {"mermaid": "invalid"}), _call("render_diagram", _DIAGRAM)], {"resume": True}),
        ("normal-v2-invalid-twice", [_call("render_diagram", {"mermaid": ""}), _call("render_diagram", {"mermaid": "invalid"}), [_chunk(types.Part(text="Jawaban teks biasa."))]], {}),
        ("normal-v2-table", [_call("render_table", {"title": "Data", "columns": ["A", "B", "C"], "rows": [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]]})], {"hints": ("table",)}),
        ("normal-v2-prefix-only", [_call("render_diagram", {"title": "Batas parser", "mermaid": "flowchart TD\n A -->"})], {}),
    ]
    for resume in [False, True]:
        for protocol in [1, 2]:
            scenarios.append((f"{'resume' if resume else 'normal'}-v{protocol}-truncated", [[_chunk(types.Part(text='Awal. <artifact type="diagram">flowchart TD\n A -->'))]], {"resume": resume, "protocol": protocol, "flag": "off"}))
        scenarios.append((f"{'resume' if resume else 'normal'}-v2-header-truncated", [[_chunk(types.Part(text='Awal. <artifact type="diagram" title="Cache"'))]], {"resume": resume, "flag": "off"}))
        def partial_error():
            yield _chunk(types.Part(text='Awal. <artifact type="diagram">flowchart TD\n'))
            raise RuntimeError("offline partial failure")
        scenarios.append((f"{'resume' if resume else 'normal'}-v2-error", [partial_error], {"resume": resume, "flag": "off"}))
        question = {"question": "Pilih waktu?", "header": "Waktu", "options": [{"label": "Pagi"}, {"label": "Malam"}]}
        scenarios.append((f"{'resume' if resume else 'normal'}-v2-pause", [_call("ask_user_question", {"questions": [question]}, text='<artifact type="diagram">flowchart TD\n')], {"resume": resume}))
    for name, streams, kwargs in scenarios:
        _, summary, _, raw = await case._post(streams, **kwargs)
        path = destination / f"r01-diagram-{name}.sse"
        path.write_bytes(raw)
        case.assertEqual(path.read_bytes(), raw)
        results.append({"scenario": name, **summary})
    (destination / "r01-diagram-summary.json").write_bytes((json.dumps({"acceptance": "IMPLEMENTED_LOCAL", "runtime_changed": True, "results": results}, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))


if __name__ == "__main__":
    unittest.main()
