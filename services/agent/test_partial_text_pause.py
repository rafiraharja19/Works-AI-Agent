"""14b.B4e / N14b-20: teks yang ditulis model sebelum `ask_user_question` tidak hilang.

Jalur: giliran pertama menyimpan `partial_text` di state checkpoint -> `GET …/pending-question` mengembalikannya -> resume menggabungkannya
ke pesan akhir (v1 dan v2). Pola harness sama dengan `test_resume_parity` dan `test_response_outline`.
"""

from __future__ import annotations

import unittest
from copy import deepcopy
from typing import Any, Iterator
from unittest import mock

import httpx

import pending_tool_calls
from test_pending_question import CONVERSATION, PATH, checkpoint
from test_stream_offload import _CHAT_BODY, _MODEL, _RESUME_BODY, _frames, _pending, _stream_patches

EARLIER = "Saya cek dulu…"
QUESTIONS = {"questions": [{"question": "Pilih waktu?", "header": "Waktu", "options": [{"label": "Pagi"}, {"label": "Malam"}]}]}


class FirstTurnTests(unittest.IsolatedAsyncioTestCase):
    async def _pause_after(self, text: str) -> dict[str, Any]:
        states: list[dict[str, Any]] = []

        def stream(**kwargs: Any) -> Iterator[Any]:
            yield text
            yield ("__paused__", "ask_user_question", QUESTIONS, {"model": _MODEL})

        overrides = {"generate_agentic_stream": stream, "save_pending_tool_call": lambda **kw: states.append(kw["state"]) or "pending-2"}
        with _stream_patches(overrides):
            import main

            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post("/api/chat/stream", data=_CHAT_BODY)
        self.assertEqual(_frames(response)[-1]["type"], "ask_user_question")
        self.assertEqual(len(states), 1)
        return states[0]

    async def test_the_text_before_the_question_is_kept_in_the_checkpoint_state(self) -> None:
        state = await self._pause_after(EARLIER)
        self.assertEqual(state["partial_text"], EARLIER)

    async def test_text_longer_than_the_limit_is_cut_exactly_at_20000_characters(self) -> None:
        state = await self._pause_after("x" * 25_000)
        self.assertEqual(len(state["partial_text"]), 20_000)


class PublicMetadataTests(unittest.TestCase):
    def public(self, state_update: dict[str, Any]) -> dict[str, Any]:
        row = checkpoint()
        row["state"].update(state_update)
        return pending_tool_calls.public_pending_question(row, CONVERSATION, PATH)

    def test_public_returns_the_same_text(self) -> None:
        self.assertEqual(self.public({"partial_text": EARLIER})["partial_text"], EARLIER)

    def test_public_returns_an_empty_string_when_absent_or_not_text(self) -> None:
        row = checkpoint()
        row["state"].pop("partial_text", None)
        self.assertEqual(pending_tool_calls.public_pending_question(row, CONVERSATION, PATH)["partial_text"], "")
        self.assertEqual(self.public({"partial_text": None})["partial_text"], "")
        self.assertEqual(self.public({"partial_text": 42})["partial_text"], "")


class ResumeMergeTests(unittest.IsolatedAsyncioTestCase):
    async def _resume(self, partial: Any, protocol: str | None) -> tuple[dict[str, Any], dict[str, Any]]:
        saved: list[dict[str, Any]] = []

        def stream(**kwargs: Any) -> Iterator[Any]:
            yield "Jawaban akhir"

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": "assistant-1", "created_at": "2026-11-04T00:00:00Z"}

        pending = deepcopy(_pending())
        if partial is not None:
            pending["state"]["partial_text"] = partial
        overrides = {
            "load_pending_tool_call": mock.Mock(return_value=pending),
            "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
            "resume_agentic_stream": stream,
            "insert_message": insert,
        }
        with _stream_patches(overrides):
            import main

            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post("/api/chat/ask-user-response", json=_RESUME_BODY, headers={"X-Response-Protocol": protocol} if protocol else {})
        self.assertEqual(response.status_code, 200)
        return saved[0], _frames(response)[-1]

    async def test_v1_final_message_is_the_earlier_text_then_a_blank_line_then_the_answer(self) -> None:
        saved, last = await self._resume(EARLIER, None)
        self.assertEqual(saved["content"], f"{EARLIER}\n\nJawaban akhir")
        self.assertEqual(last["message"], saved["content"])  # frame terminal sama dengan yang disimpan

    async def test_v2_saves_the_earlier_text_as_the_first_segment(self) -> None:
        saved, _ = await self._resume(EARLIER, "2")
        self.assertEqual(saved["content"], f"{EARLIER}\n\nJawaban akhir")
        self.assertEqual([segment["text"] for segment in saved["segments"]], [EARLIER, "Jawaban akhir"])

    async def test_empty_blank_or_non_text_partial_adds_no_separator(self) -> None:
        for partial in (None, "", "   \n ", 42):
            for protocol in (None, "2"):
                saved, _ = await self._resume(partial, protocol)
                self.assertEqual(saved["content"], "Jawaban akhir", (partial, protocol))
                if protocol:
                    self.assertEqual([segment["text"] for segment in saved["segments"]], ["Jawaban akhir"], (partial, protocol))

    async def test_surrounding_whitespace_of_the_earlier_text_is_trimmed(self) -> None:
        saved, _ = await self._resume(f"  {EARLIER}\n", None)
        self.assertEqual(saved["content"], f"{EARLIER}\n\nJawaban akhir")


if __name__ == "__main__":
    unittest.main()
