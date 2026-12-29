"""31e.11c2: satu jawaban memakai satu profil, walau pilihan di Settings diganti saat berjalan atau saat kartu menunggu."""

import os
import unittest
from typing import Any, Iterator
from unittest import mock

import httpx

import run_context
import subagents
from agent_context import assembler
from response_telemetry import ResponseTelemetry
from store import db
from test_stream_offload import _CHAT_BODY, _MODEL, _RESUME_BODY, _frames, _pending, _stream_patches


class _Saved(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.choice = "classic"
        for patcher in (mock.patch.dict(os.environ), mock.patch.object(assembler, "saved_profile", lambda: self.choice)):
            patcher.start()
            self.addCleanup(patcher.stop)
        os.environ.pop("AI_CONTEXT_PROFILE", None)

    def turn(self, task_id: str = "task-1") -> run_context.RunContext:
        context = run_context.RunContext(task_id=task_id, outcome={})
        token = run_context.set_current(context)
        self.addCleanup(run_context._current.reset, token)
        return context


class TurnTests(_Saved):
    def test_change_mid_turn_does_not_apply_until_the_next_turn(self):
        self.turn()
        self.assertEqual(assembler.context_profile(), "classic")
        self.choice = "lean"
        self.assertEqual(assembler.context_profile(), "classic")
        telemetry = ResponseTelemetry(enabled=True)
        telemetry.record_prompt("Instruksi.", [])
        self.assertEqual(telemetry.context_log["profile"], "classic")
        self.turn("task-2")
        self.assertEqual(assembler.context_profile(), "lean")

    def test_work_without_a_turn_reads_the_current_choice(self):
        self.assertEqual(assembler.context_profile(), "classic")
        self.choice = "lean"
        self.assertEqual(assembler.context_profile(), "lean")
        self.assertNotIn(assembler.PROFILE_KEY, run_context.current().outcome)

    def test_subagent_follows_the_parent_turn(self):
        parent = self.turn()
        assembler.context_profile()
        self.choice = "lean"
        seen: list[str] = []

        def stream(**_kwargs: Any) -> Iterator[Any]:
            seen.append(assembler.context_profile())
            yield "ok"

        db.reset(":memory:")
        self.addCleanup(db.close)
        profile = subagents.resolve_profile(None)
        subagents.run_subagent(profile, "cek", parent, runner=stream)
        self.assertEqual(seen, ["classic"])


class PausedTurnTests(_Saved):
    async def _post(self, path: str, overrides: dict[str, Any], **body: Any) -> list[dict[str, Any]]:
        with _stream_patches(overrides):
            import main
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post(path, headers={"X-Response-Protocol": "2"}, **body)
        self.assertEqual(response.status_code, 200)
        return _frames(response)

    async def test_resume_keeps_the_profile_saved_with_the_card(self):
        self.choice = "lean"
        seen: list[str] = []
        saved: list[dict[str, Any]] = []
        pending = _pending()
        pending["state"]["context_profile"] = "classic"

        def stream(**_kwargs: Any) -> Iterator[Any]:
            seen.append(assembler.context_profile())
            yield "Halo."

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": "assistant-1"}

        await self._post("/api/chat/ask-user-response", {
            "load_pending_tool_call": mock.Mock(return_value=pending),
            "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
            "resume_agentic_stream": stream, "insert_message": insert,
        }, json=_RESUME_BODY)
        self.assertEqual(seen, ["classic"])
        self.assertEqual(saved[-1]["context_log"]["profile"], "classic")


class CardStateTests(_Saved):
    def test_card_saved_during_a_turn_records_the_profile(self):
        import pending_tool_calls

        self.turn()
        assembler.context_profile()
        self.choice = "lean"
        state: dict[str, Any] = {"model": _MODEL, "contents": [{"role": "user"}]}
        with mock.patch.object(pending_tool_calls, "rpc") as rpc:
            rpc.call.return_value = "pending-2"
            try:
                pending_tool_calls.save_pending_tool_call("conversation-1", "ask_user_question", state)
            except Exception:
                pass
        self.assertEqual(state[assembler.PROFILE_KEY], "classic")


if __name__ == "__main__":
    unittest.main()
