"""G4c: jawaban izin disimpan pada tool call yang memintanya, dikirim lewat stream, dan ikut riwayat; perintah sama di giliran lain tidak membawanya."""

from __future__ import annotations

import unittest
from typing import Any, Iterator

import httpx

from test_stream_offload import _frames, _pending, _stream_patches
from tool_activity import ActivityTracker

WAITING = {"id": "c1", "name": "run_shell", "kind": "shell", "summary": "Run command git push", "target": "git push", "status": "waiting_approval", "text_offset": 0}


def _pending_approval() -> dict[str, Any]:
    pending = _pending()
    pending["state"]["approval"] = {"tool": "run_shell", "args": {"command": "git push"}, "slot": 0, "results": [None], "call_id": "c1"}
    pending["state"]["tool_activity"] = [dict(WAITING)]
    return pending


async def _post(selected: str, saved: list[dict[str, Any]], pending: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    def stream(**kwargs: Any) -> Iterator[Any]:
        yield ("__tool_result__", "run_shell", {"exit_code": 0, "summary": "ok"}, "c1", None)
        yield "Selesai."

    def insert(**kwargs: Any) -> dict[str, str]:
        saved.append(kwargs)
        return {"id": "assistant-1"}

    source = pending or _pending_approval()
    import main
    from unittest import mock
    with _stream_patches({
        "resume_agentic_stream": stream, "insert_message": insert,
        "claim_pending_tool_call": mock.Mock(side_effect=lambda *a, **k: {**source, "attempt_id": "a1"}),
        "load_pending_tool_call": mock.Mock(side_effect=lambda *a: source),
    }):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
            response = await client.post("/api/chat/ask-user-response", json={"pending_id": "pending-1", "answers": [{"question": "q", "selected": [selected]}]})
    return _frames(response)


class ApprovalAnswerTests(unittest.IsolatedAsyncioTestCase):
    def test_tracker_records_decision_on_the_call(self):
        tracker = ActivityTracker()
        frame = tracker.adopt_answered(dict(WAITING), "allow_chat", 1000)
        self.assertEqual((frame["status"], frame["approval"]), ("running", {"decision": "allow_chat", "answered_at": 1000}))
        done = tracker.result("c1", {"exit_code": 0}, None)
        self.assertEqual((done["status"], done["approval"]["decision"]), ("ok", "allow_chat"))

    async def test_answer_is_streamed_and_persisted_per_call(self):
        for selected, decision in (("approve", "allow_once"), ("approve_session", "allow_chat"), ("deny", "deny")):
            saved: list[dict[str, Any]] = []
            frames = await _post(selected, saved)
            streamed = [f for f in frames if f["type"] == "tool_activity"]
            self.assertEqual(streamed[0]["approval"]["decision"], decision)
            self.assertEqual(streamed[-1]["status"], "error" if decision == "deny" else "ok")  # 11.2zb: Deny selesai lokal dengan hasil denied_by_user
            stored = saved[0]["tool_activity"]
            self.assertEqual([(i["id"], i["approval"]["decision"]) for i in stored], [("c1", decision)])
            self.assertIsInstance(stored[0]["approval"]["answered_at"], int)

    async def test_same_command_in_another_turn_carries_no_answer(self):
        other = _pending()  # giliran lain: tanpa jeda izin, mis. aktivitas otomatis dengan perintah sama
        other["state"]["tool_activity"] = [{**WAITING, "id": "c9", "status": "ok"}]
        saved: list[dict[str, Any]] = []
        frames = await _post("Pagi", saved, other)
        self.assertEqual([f for f in frames if f["type"] == "tool_activity"], [])
        self.assertNotIn("approval", saved[0]["tool_activity"][0])


if __name__ == "__main__":
    unittest.main()
