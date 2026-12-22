"""Fase 31c.1: anggaran riwayat mengikuti jendela model dan perpindahan model saat percakapan terlalu panjang."""

from __future__ import annotations

import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import context_manager
import conversation_summary
import conversations
import gemini_client
import provider_router
from chat_pipeline import stream_response
from providers.base import Delta
from providers.errors import ProviderError, context_overflow, user_reason
from providers.tools import FunctionDeclaration, Tool
from schemas import RouteResult
from store import db
from test_model_switch import ModelSwitchBase, ScriptedAdapter, _collect_async, _text_delta


def _model(model_id: str, window: int | None) -> str:
    provider_router.upsert_model(model_id, "p_gem", model_id, {"input_token_limit": window} if window else {})
    return model_id


def _call(name: str, args: dict) -> Delta:
    return Delta(text="", parts=[{"type": "tool_call", "id": name, "name": name, "args": args}], raw=SimpleNamespace(usage_metadata=None, model_version="m"))


def _overflow() -> ProviderError:
    return ProviderError("HTTP 400: This model's maximum context length is 8192 tokens.", status=400, error_code="context_length_exceeded")


class HistoryBudgetTests(ModelSwitchBase):
    def setUp(self) -> None:
        super().setUp()
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("AI_HISTORY_TOKEN_BUDGET", None)

    def test_budget_table_with_floor_cap_and_guard(self) -> None:
        cases = {8_000: 3_200, 32_000: 6_000, 128_000: 12_800, 200_000: 20_000, 1_000_000: 48_000, None: 6_000}
        for window, expected in cases.items():
            with self.subTest(window=window):
                self.assertEqual(context_manager.history_token_budget([_model(f"m{window}", window)]), expected)

    def test_smaller_fallback_limits_budget_and_unknown_fallback_is_ignored(self) -> None:
        big, small, unknown = _model("big", 1_000_000), _model("small", 8_000), _model("unknown", None)
        self.assertEqual(context_manager.history_token_budget([big, small]), 3_200)
        self.assertEqual(context_manager.history_token_budget([big, unknown]), 48_000)
        self.assertEqual(context_manager.history_token_budget([unknown, big]), 6_000)

    def test_env_overrides_and_is_clamped(self) -> None:
        small = _model("small", 8_000)
        for raw, expected in {"40000": 40_000, "999999": 48_000, "1": 1_000, "abc": 3_200}.items():
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"AI_HISTORY_TOKEN_BUDGET": raw}):
                self.assertEqual(context_manager.history_token_budget([small]), expected)

    def test_summary_window_uses_same_budget(self) -> None:
        messages = [{"id": str(i), "text": "x" * 3500, "created_at": f"{i:04d}"} for i in range(60)]
        kept = context_manager.build_context("hai", messages, models=[_model("big", 1_000_000)])
        self.assertEqual((kept.history_budget, len(kept.recent_history)), (48_000, 48))
        with mock.patch.object(conversation_summary, "update_summary") as update:
            update.return_value = conversation_summary.SummaryOutcome(updated=False, summary=None, reason="summary_rejected")
            conversation_summary.refresh_summary(
                "c1", None, None, fetch_fn=lambda cid, limit: messages, save_fn=mock.Mock(), generate_fn=mock.Mock(), history_budget=kept.history_budget,
            )
        self.assertEqual([m["id"] for m in update.call_args.args[1]], [str(i) for i in range(12)])

    def test_stream_sends_more_than_forty_messages_and_shares_budget_with_summary(self) -> None:
        _model("big", 1_000_000)
        conv = conversations.get_or_create_conversation(None)
        for index in range(50):
            conversations.insert_message(conversation_id=conv["id"], role="user" if index % 2 == 0 else "assistant", content=f"pesan {index}")
        route = RouteResult(
            intent="general", complexity="simple", task_kind="TEXT", model="big", routing_mode="role",
            task_class="chat", gate_level="direct", gate_reasons=(),
        )
        seen: list = []

        def _fake_stream(**kwargs):
            seen.extend(kwargs["contents"])
            yield _text_delta("ok").text

        with (
            mock.patch.object(stream_response, "classify_message", return_value=route),
            mock.patch.object(stream_response, "tree_mode_enabled", return_value=False),
            mock.patch("tree_mode.enabled", return_value=False),
            mock.patch.object(stream_response, "generate_agentic_stream", side_effect=_fake_stream),
            mock.patch.object(stream_response, "begin_rollout_request", return_value="canary"),
            mock.patch.object(stream_response, "schedule_summary_refresh") as summary,
            mock.patch.object(stream_response, "learning_turn") as learning,
            mock.patch.object(stream_response, "_maybe_generate_title"),
            mock.patch.object(stream_response.explain_notes, "enabled", return_value=False),
        ):
            learning.schedule.return_value = None
            learning.update_frame = mock.AsyncMock(return_value=None)
            asyncio.run(_collect_async(stream_response._stream_chat_response(
                message="tes", conversation=conv, user_name="User", file_refs=[], file_context=None,
                temporary_file_paths=[], protocol_version=2,
            )))

        self.assertIn("pesan 0", str(seen))
        self.assertEqual(summary.call_args.kwargs["history_budget"], 48_000)


class ContextOverflowTests(ModelSwitchBase):
    def _run(self, scripts: dict[str, list], dispatcher=lambda *a: ({}, None)) -> tuple[list, list]:
        calls: list[tuple[str, str]] = []
        adapters = {model: ScriptedAdapter("p_gem", {model: script}, calls) for model, script in scripts.items()}
        first, *rest = scripts
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}], model=first, fallback_models=rest, tool_dispatcher=dispatcher,
            ))
        return items, [model for _, model in calls]

    def test_detection_covers_provider_wordings_and_ignores_other_errors(self) -> None:
        for message in (
            "prompt is too long: 210000 tokens > 200000 maximum",
            "The input token count (9000) exceeds the maximum number of tokens allowed (8192).",
            "the request exceeds the available context size",
        ):
            self.assertTrue(context_overflow(ProviderError(message, status=400)), message)
        self.assertFalse(context_overflow(ProviderError("bad parameter", status=400)))
        self.assertFalse(context_overflow(ProviderError("prompt is too long", status=429)))
        self.assertIn("too long", user_reason(_overflow()))

    def test_overflow_on_first_model_moves_to_fallback(self) -> None:
        items, calls = self._run({"old-404": [_overflow()], "fb-ant": [[_text_delta("final")]]})
        self.assertEqual(calls, ["old-404", "fb-ant"])
        switches = [i[1]["reason"] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual(switches, ["payload_too_large"])

    def test_overflow_on_every_model_tries_each_once_then_raises(self) -> None:
        calls: list[tuple[str, str]] = []
        adapters = {m: ScriptedAdapter("p_gem", {m: [_overflow()]}, calls) for m in ("old-404", "fb-oai", "fb-ant")}
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]), self.assertRaises(Exception):
            list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}], model="old-404", fallback_models=["fb-oai", "fb-ant"],
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual([m for _, m in calls], ["old-404", "fb-oai", "fb-ant"])

    def test_overflow_after_tool_keeps_result_does_not_rerun_and_pause_card_is_whole(self) -> None:
        tool = Tool(function_declarations=[FunctionDeclaration(name=n, description="x", parameters={"type": "OBJECT", "properties": {}}) for n in ("ping", "ask_user_question")])
        ask = {"questions": [{"question": "Which one?", "header": "Pick", "multiSelect": False,
                              "options": [{"label": "A", "description": "a"}, {"label": "B", "description": "b"}]}]}
        requests: list = []
        dispatched: list[str] = []
        calls: list[tuple[str, str]] = []
        first = ScriptedAdapter("p_gem", {"old-404": [[_call("ping", {})], _overflow()]}, calls)
        second = ScriptedAdapter("p_oai", {"fb-oai": [[_call("ask_user_question", ask)]]}, calls)
        original = second.stream
        second.stream = lambda request: (requests.append(request), original(request))[1]
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: {"old-404": first, "fb-oai": second}[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai " * 4000}], model="old-404", fallback_models=["fb-oai"], tools=[tool],
                tool_dispatcher=lambda name, _args: (dispatched.append(name) or {"ok": "tool-result-marker"}, None),
            ))
        self.assertEqual(dispatched, ["ping"])
        self.assertIn("tool-result-marker", str(requests[0].messages))
        state = next(i for i in items if isinstance(i, tuple) and i[0] == "__paused__")[3]
        self.assertIn("tool-result-marker", str(state["contents"]))
        self.assertIn("Which one?", str(state["contents"]))
        self.assertIn("hai " * 4000, str(state["contents"]))


if __name__ == "__main__":
    unittest.main()
