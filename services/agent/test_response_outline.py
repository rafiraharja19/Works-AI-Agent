"""Phase 281C-BE: katalog aman + kontrak nyata endpoint SSE offline."""

import asyncio
import copy
import hashlib
import json
import os
import unittest
from dataclasses import replace
from pathlib import Path
from unittest import mock

import httpx
from test_stream_offload import _MODEL, _RESUME_BODY, _frames, _pending, _stream_patches
from chat_pipeline import stream_response, resume_response
from prompt_builder import build_prompt, compute_prompt_target_hash
from response_outline import _CATALOG, build_outline, enabled, render_heading_hint, validate_outline
from response_planner import build_response_plan
from schemas import ContextResult, PromptResult, RouteResult

MESSAGE = "Jelaskan bagaimana cache bekerja dengan contoh penerapan."
ROUTE = replace(RouteResult("GENERAL_CHAT", "LOW", _MODEL), routing_mode="adaptive")
ENV = {"AI_RESPONSE_OUTLINE": "true", "AI_RESPONSE_PLANNER_ENABLED": "true", "AI_DEPTH_POLICY": "rich", "AI_CAPABILITY_REPAIR": "false"}


def _plan():
    return build_response_plan(MESSAGE, ROUTE)


class OutlineCatalogTests(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, ENV)
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_catalogue_contains_no_input_or_private_context(self):
        outline = build_outline(_plan(), MESSAGE + " rahasia_password_123", routing_mode="adaptive")
        self.assertIsNotNone(outline)
        self.assertNotIn("rahasia_password_123", json.dumps(outline))
        self.assertEqual(validate_outline(outline), outline)

    def test_default_flag_is_off(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(enabled())

    def test_off_legacy_planner_none_and_short_are_skipped(self):
        for field, value in [("depth_policy", "legacy"), ("use_headings", False), ("length_profile", "brief"),
                             ("length_profile", "compact"), ("explicit_limits", {"max_words": 30}),
                             ("clarify_policy", "ask_first"), ("output_mode", "document")]:
            with self.subTest(field=field, value=value):
                self.assertIsNone(build_outline(replace(_plan(), **{field: value}), MESSAGE, routing_mode="adaptive"))
        self.assertIsNone(build_outline(_plan(), MESSAGE, routing_mode="legacy"))
        self.assertIsNone(build_outline(None, MESSAGE, routing_mode="adaptive"))
        with mock.patch.dict(os.environ, {"AI_RESPONSE_OUTLINE": "false"}):
            self.assertIsNone(build_outline(_plan(), MESSAGE, routing_mode="adaptive"))

    def test_language_and_unsupported_are_conservative(self):
        english = build_outline(_plan(), "Explain cache in English", routing_mode="adaptive")
        self.assertEqual(english["sections"][0]["title"], "Definition")
        for text in ["Jelaskan cache dalam bahasa Jepang", "Jelaskan cache dalam bahasa Italia", "Explain cache in Portuguese with examples", "Jelaskan dalam bahasa Inggris dan bahasa Indonesia", "Explain in English and Indonesian", "キャッシュの仕組み", "cache"]:
            self.assertIsNone(build_outline(_plan(), text, routing_mode="adaptive"))

    def test_dedup_unknown_empty_and_more_than_twelve(self):
        outline = build_outline(replace(_plan(), optional_sections=("definition", "definition", "private_unknown")), MESSAGE, routing_mode="adaptive")
        self.assertEqual(len(outline["sections"]), 1)
        self.assertIsNone(build_outline(replace(_plan(), optional_sections=("unknown",)), MESSAGE, routing_mode="adaptive"))
        self.assertIsNone(build_outline(replace(_plan(), optional_sections=tuple(_CATALOG)[:13]), MESSAGE, routing_mode="adaptive"))

    def test_saved_checkpoint_rejects_tampering_all_or_nothing(self):
        valid = build_outline(_plan(), MESSAGE, routing_mode="adaptive")
        invalid = [None, {}, {**valid, "version": True}, {**valid, "sections": []}, {**valid, "sections": valid["sections"] * 3}]
        for field, value in [("id", "private"), ("id", "bad id"), ("title", "Private user data"), ("title", "x" * 201),
                             ("level", True), ("level", 3), ("kind", "unknown")]:
            bad = copy.deepcopy(valid)
            bad["sections"][0][field] = value
            invalid.append(bad)
        bad = copy.deepcopy(valid)
        bad["sections"][1]["title"] = _CATALOG[bad["sections"][1]["id"]][1]
        invalid.append(bad)
        for raw in invalid:
            self.assertIsNone(validate_outline(raw))
        extra = copy.deepcopy(valid)
        extra["secret"] = "discard"
        extra["sections"][0]["private"] = "discard"
        self.assertEqual(validate_outline(extra), valid)

    def test_hint_is_optional_and_hash_covers_actual_instruction(self):
        prompt = build_prompt(MESSAGE, ROUTE, ContextResult(recent_history=[]))
        self.assertIsNotNone(prompt.response_outline)
        self.assertIn(render_heading_hint(prompt.response_outline), prompt.system_instruction)
        self.assertIn("Do not add irrelevant sections", prompt.system_instruction)
        self.assertEqual(prompt.prompt_hash, hashlib.sha256(prompt.system_instruction.encode()).hexdigest())

    def test_flag_off_and_legacy_hash_parity(self):
        with mock.patch.dict(os.environ, {"AI_RESPONSE_OUTLINE": "false"}):
            off = build_prompt(MESSAGE, ROUTE, ContextResult(recent_history=[]))
        for values in [{"AI_RESPONSE_OUTLINE": "true", "AI_RESPONSE_PLANNER_ENABLED": "false"},
                       {"AI_RESPONSE_OUTLINE": "true", "AI_DEPTH_POLICY": "legacy"}]:
            with mock.patch.dict(os.environ, values):
                self.assertIsNone(build_prompt(MESSAGE, ROUTE, ContextResult(recent_history=[])).response_outline)
        self.assertIsNone(off.response_outline)
        self.assertEqual(off.prompt_hash, compute_prompt_target_hash(depth_policy="rich"))
        self.assertNotIn("PUBLIC SECTION TITLE HINTS", off.system_instruction)

    def test_account_preferences_skip_instead_of_guessing_heading_language(self):
        prompt = build_prompt(MESSAGE, ROUTE, ContextResult(recent_history=[]), account_preferences_text="- response language: English")
        self.assertIsNone(prompt.response_outline)


class OutlinePipelineTests(unittest.IsolatedAsyncioTestCase):
    async def _post(self, *, resume=False, protocol=1, stream=None, outline="valid", overrides=None, flag="true", gate=None):
        with mock.patch.dict(os.environ, ENV):
            public = build_outline(_plan(), MESSAGE, routing_mode="adaptive")
        pending = _pending()
        if outline == "valid":
            pending["state"]["response_outline"] = public
        elif outline == "malformed":
            pending["state"]["response_outline"] = {**public, "sections": [{"id": "x", "title": "private", "level": 2, "kind": "other"}]}
        calls, saved = [], []

        def answer(**kwargs):
            calls.append(kwargs)
            if stream:
                yield from stream()
            else:
                yield "## Pengertian\n\nCache menyimpan hasil sementara — tetap valid.\n\n"
                yield "## Cara kerja\n\nAmbil hasil tersimpan bila masih berlaku."

        def insert(**kwargs):
            saved.append(kwargs)
            return {"id": "message-user" if kwargs["role"] == "user" else "message-assistant", "created_at": "2026-10-10T00:00:00Z"}

        patches = {
            "classify_message": mock.Mock(return_value=ROUTE),
            "build_prompt": build_prompt,
            "generate_agentic_stream": answer, "resume_agentic_stream": answer,
            "load_pending_tool_call": mock.Mock(return_value=pending),
            "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "attempt-1"}),
            "insert_message": insert,
        }
        if gate:
            patches["gated_agentic_stream"] = gate
        patches.update(overrides or {})
        with _stream_patches(patches), mock.patch.dict(os.environ, {**ENV, "AI_RESPONSE_OUTLINE": flag}):
            import main
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post(
                    "/api/chat/ask-user-response" if resume else "/api/chat/stream",
                    **({"json": _RESUME_BODY} if resume else {"data": {"message": MESSAGE, "conversation_id": "conversation-1"}}),
                    headers={"X-Response-Protocol": str(protocol)},
                )
        self.assertEqual(response.status_code, 200)
        return _frames(response), calls, saved, response.text

    def _assert_order(self, frames):
        types = [frame["type"] for frame in frames]
        self.assertEqual(types.count("response_outline"), 1)
        index = types.index("response_outline")
        self.assertEqual(frames[index - 1], {"type": "status", "stage": "outlining"})
        self.assertLess(index, min(i for i, kind in enumerate(types) if kind in {"token", "segment_start", "segment_delta"}))

    async def test_normal_and_resume_actual_asgi_v1_v2_order_and_no_extra_provider(self):
        for resume in [False, True]:
            for protocol in [1, 2]:
                frames, calls, saved, _ = await self._post(resume=resume, protocol=protocol)
                self._assert_order(frames)
                self.assertEqual(len(calls), 1)
                self.assertEqual(frames[-1]["type"], "response_done" if protocol == 2 else "done")
                self.assertTrue(saved)
                self.assertTrue(all("response_outline" not in row for row in saved))

    async def test_missing_malformed_and_disabled_resume_checkpoint_skip(self):
        for values in [{"outline": "missing"}, {"outline": "malformed"}, {"flag": "false"}]:
            frames, calls, _, _ = await self._post(resume=True, **values)
            self.assertNotIn("response_outline", [frame["type"] for frame in frames])
            self.assertEqual(len(calls), 1)

    async def test_flagoff_normal_preserves_wire_content_and_skips_metadata(self):
        frames, calls, _, _ = await self._post(flag="false")
        self.assertNotIn("response_outline", [frame["type"] for frame in frames])
        self.assertEqual(len(calls), 1)
        self.assertFalse(any(frame.get("stage") == "outlining" for frame in frames))
        on, on_calls, on_saved, _ = await self._post()
        stripped = [frame for frame in on if frame["type"] != "response_outline" and frame.get("stage") != "outlining"]
        self.assertEqual(stripped, frames)
        self.assertEqual(len(on_calls), len(calls))

    async def test_legacy_cohort_and_file_clarification_skip(self):
        from types import SimpleNamespace
        for replacements in [{"begin_rollout_request": lambda *_: "legacy"},
                             {"prepare_file_turn": lambda *_: SimpleNamespace(status="ambiguous", question="Pilih berkas?", needs_clarification=True)}]:
            frames, _, _, _ = await self._post(overrides=replacements)
            self.assertNotIn("response_outline", [frame["type"] for frame in frames])

    async def test_retry_repair_signal_does_not_repeat_outline(self):
        def gate(start, repair, **kwargs):
            yield ("__retry_wait__", 0, 1)
            # Buffered first pass is discarded by quality gate before repair.
            list(start())
            yield ("__repair_start__",)
            yield from repair("Repair missing coverage")
        frames, calls, _, _ = await self._post(gate=gate)
        self._assert_order(frames)
        self.assertEqual(len(calls), 2)
        self.assertIn("Repair missing coverage", calls[1]["system_instruction"])
        self.assertTrue(any(frame.get("stage") == "retrying" for frame in frames))

    async def test_pause_and_repause_copy_only_valid_outline(self):
        def paused():
            yield ("__paused__", "ask_user_question", {"questions": []}, {"model": _MODEL})
        for resume in [False, True]:
            states = []
            frames, calls, _, _ = await self._post(resume=resume, stream=paused, overrides={"save_pending_tool_call": lambda **kw: states.append(kw["state"]) or "pending-next"})
            self.assertEqual(frames[-1]["type"], "ask_user_question")
            self.assertEqual(sum(frame["type"] == "response_outline" for frame in frames), 1)
            self.assertEqual(len(calls), 1)
            self.assertEqual(states[0]["response_outline"], next(frame for frame in frames if frame["type"] == "response_outline"))

    async def test_repause_keeps_the_tree_binding_so_the_second_card_is_recoverable(self):  # T16-21
        import sys

        original = _pending

        def with_tree():
            pending = original()
            pending["state"]["tree_parent_id"] = "user-1"
            pending["state"]["tree_expected_leaf_id"] = "user-1"
            return pending

        def paused():
            yield ("__paused__", "ask_user_question", {"questions": []}, {"model": _MODEL})

        states = []
        overrides = {
            "save_pending_tool_call": lambda **kw: states.append(kw["state"]) or "pending-next",
            "pending_question_matches_path": lambda *args, **kwargs: True,  # validasi pohon diuji di test_resume_guard; di sini hanya state yang disimpan
            "get_active_path": lambda conversation_id: [],
        }
        with mock.patch.object(sys.modules[__name__], "_pending", with_tree), mock.patch("tree_mode.enabled", return_value=True):
            await self._post(resume=True, stream=paused, overrides=overrides)
        self.assertEqual((states[0]["tree_parent_id"], states[0]["tree_expected_leaf_id"]), ("user-1", "user-1"))

    async def test_error_after_metadata_never_repeats_or_adds_call(self):
        def fail():
            raise RuntimeError("offline failure")
            yield
        for resume in [False, True]:
            frames, calls, _, _ = await self._post(resume=resume, stream=fail)
            self.assertEqual(sum(frame["type"] == "response_outline" for frame in frames), 1)
            self.assertIn(frames[-1]["type"], {"error", "response_error"})
            self.assertEqual(len(calls), 1)

    async def test_cancel_before_content_closes_without_provider_call(self):
        with mock.patch.dict(os.environ, ENV):
            outline = build_outline(_plan(), MESSAGE, routing_mode="adaptive")
        call = mock.Mock(return_value=iter(["Text"]))
        with _stream_patches({"build_prompt": lambda **_: PromptResult("test", [], response_outline=outline), "generate_agentic_stream": call, "resume_agentic_stream": call}), mock.patch.dict(os.environ, ENV):
            pending = _pending()
            pending["state"]["response_outline"] = outline
            for generator in [stream_response._stream_chat_response(
                message=MESSAGE, conversation={"id": "conversation-1", "title": "test"}, user_name="Test",
                file_refs=[], file_context=None, temporary_file_paths=[],
            ), resume_response._stream_ask_user_response(pending, _RESUME_BODY["answers"])]:
                while True:
                    raw = await anext(generator)
                    if '"type": "response_outline"' in raw:
                        break
                await generator.aclose()
        call.assert_not_called()


async def export_fixtures(destination: Path):
    """Opt-in helper: exports actual ASGI bytes; regular tests never write fixtures."""
    destination.mkdir(parents=True, exist_ok=True)
    case = OutlinePipelineTests()
    for resume in [False, True]:
        for protocol in [1, 2]:
            frames, _, _, raw = await case._post(resume=resume, protocol=protocol)
            case._assert_order(frames)
            path = destination / f"response-outline-{'resume' if resume else 'normal'}-v{protocol}.sse"
            path.write_bytes(raw.encode("utf-8"))
            case.assertEqual(path.read_bytes(), raw.encode("utf-8"))
    def partial_failure():
        yield "## Pengertian\n\nCache sementara — belum lengkap."
        raise RuntimeError("offline failure")
    for resume in [False, True]:
        frames, calls, _, raw = await case._post(resume=resume, protocol=2, stream=partial_failure)
        case._assert_order(frames)
        case.assertEqual(len(calls), 1)
        case.assertIn(frames[-1]["type"], {"response_error", "error"})
        path = destination / f"response-outline-{'resume' if resume else 'normal'}-v2-error.sse"
        path.write_bytes(raw.encode("utf-8"))
        case.assertEqual(path.read_bytes(), raw.encode("utf-8"))


if __name__ == "__main__":
    unittest.main()
