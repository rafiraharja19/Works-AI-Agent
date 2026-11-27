"""Paritas SSE resume ask_user dengan finalizer normal (Phase 289)."""

from __future__ import annotations

import unittest
from typing import Any, Iterator
from unittest import mock

import httpx
from test_support_patching import patch_main

from test_stream_offload import (
    _MODEL,
    _RESUME_BODY,
    _frames,
    _pending,
    _stream_patches,
)
from chat_pipeline import resume_response
from schemas import FileArtifact, TableArtifact
import resume_guard

# `_stream_patches` dari baseline menggunakan `patch_main`; impor eksplisit ini menjaga
# aturan patching suite terlihat pada test Phase 289 dan menghindari patch modul langsung.
_PATCH_MAIN = patch_main


def _text_stream(**kwargs: Any) -> Iterator[Any]:
    yield "Halo "
    yield "dunia."


class ResumeParityTests(unittest.IsolatedAsyncioTestCase):
    async def _post(self, overrides: dict[str, Any], protocol: str | None = None) -> list[dict[str, Any]]:
        headers = {"X-Response-Protocol": protocol} if protocol else {}
        with _stream_patches(overrides):
            import main
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response = await client.post("/api/chat/ask-user-response", json=_RESUME_BODY, headers=headers)
        self.assertEqual(response.status_code, 200)
        return _frames(response)

    async def test_resume_v2_emits_segments_response_done_and_persists_segments(self) -> None:
        saved: list[dict[str, Any]] = []

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": "assistant-1", "created_at": "2026-10-09T00:00:00Z"}

        frames = await self._post({"resume_agentic_stream": _text_stream, "insert_message": insert}, "2")
        self.assertEqual([frame["type"] for frame in frames], [
            "status", "segment_start", "segment_delta", "segment_delta", "segment_complete", "status", "response_done",
        ])
        self.assertEqual(frames[-1]["segments"][0]["text"], "Halo dunia.")
        self.assertEqual(saved[0]["response_protocol_version"], 2)
        self.assertEqual(saved[0]["segments"], frames[-1]["segments"])

    async def test_resume_v2_finalize_failure_emits_error_and_releases_attempt(self) -> None:
        released = mock.Mock()

        def fail_insert(**kwargs: Any) -> dict[str, str]:
            raise RuntimeError("simpan gagal")

        frames = await self._post({"resume_agentic_stream": _text_stream, "insert_message": fail_insert,
                                   "release_pending_tool_call": released}, "2")
        self.assertEqual(frames[-1]["type"], "response_error")  # 14b.B4e: v2 memakai response_error
        released.assert_called_once()

    async def test_resume_tool_artifact_is_in_v2_segments_and_persistence(self) -> None:
        saved: list[dict[str, Any]] = []

        def stream(**kwargs: Any) -> Iterator[Any]:
            yield "Berikut tabel."
            yield ("__artifact__", TableArtifact(title="Ringkas", columns=["A"], rows=[["1"]]))

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": "assistant-1"}

        frames = await self._post({"resume_agentic_stream": stream, "insert_message": insert}, "2")
        self.assertEqual(frames[-1]["type"], "response_done")
        self.assertEqual(frames[-1]["artifacts"][0]["type"], "table")
        self.assertEqual(saved[0]["segments"], frames[-1]["segments"])

    async def test_second_pause_carries_plan_summary_and_completes_old_checkpoint(self) -> None:
        saved_states: list[dict[str, Any]] = []
        pending = _pending()
        pending["state"]["plan_summary"] = {
            "response_intent": "comparison", "visual_aid": "none", "code_example": "none",
            "artifact_hint": (), "length_profile": "standard", "clarify_policy": "never",
        }

        def stream(**kwargs: Any) -> Iterator[Any]:
            yield ("__paused__", "ask_user_question", {"questions": []}, {"model": _MODEL})

        def save_pending(**kwargs: Any) -> str:
            saved_states.append(kwargs["state"])
            return "pending-2"

        frames = await self._post({"load_pending_tool_call": mock.Mock(return_value=pending),
                                   "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
                                   "resume_agentic_stream": stream, "save_pending_tool_call": save_pending}, "2")
        self.assertEqual(frames[-1]["type"], "ask_user_question")
        self.assertEqual(saved_states[0]["plan_summary"], pending["state"]["plan_summary"])

    async def test_conformance_is_skipped_without_summary_and_checked_with_summary(self) -> None:
        with mock.patch.object(resume_response.ResponseFinalizer, "conformance_gaps", return_value=[]) as check:
            await self._post({"resume_agentic_stream": _text_stream}, "2")
        check.assert_not_called()

        pending = _pending()
        pending["state"]["plan_summary"] = {
            "response_intent": "comparison", "visual_aid": "required", "code_example": "none",
            "artifact_hint": (), "length_profile": "standard", "clarify_policy": "never",
        }
        with mock.patch.object(resume_response.ResponseFinalizer, "conformance_gaps", return_value=[]) as check:
            await self._post({"load_pending_tool_call": mock.Mock(return_value=pending),
                              "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
                              "resume_agentic_stream": _text_stream}, "2")
        check.assert_called_once()

    async def test_resume_local_result_emits_file_artifacts_and_strips_internal_key(self) -> None:
        saved: list[dict[str, Any]] = []
        pending = _pending()
        pending["state"]["approval"] = {
            "tool": "run_shell",
            "call_id": "call-shell-1",
            "args": {"command": "python make.py"},
            "results": [None],
            "slot": 0,
        }
        pending["state"]["tool_activity"] = [
            {
                "id": "call-shell-1",
                "name": "run_shell",
                "kind": "shell",
                "summary": "Ran command",
                "status": "waiting_approval",
            },
        ]
        card_pdf = {
            "type": "file",
            "name": "laporan.pdf",
            "size": 12,
            "mime_type": "application/pdf",
            "storage_path": "ai-generated/conversation-1/0a0b0c0d-0000-4000-8000-000000000000.pdf",
        }
        card_txt = {
            "type": "file",
            "name": "ringkas.txt",
            "size": 5,
            "mime_type": "text/plain",
            "storage_path": "ai-generated/conversation-1/1a1b1c1d-0000-4000-8000-000000000001.txt",
        }
        raw_local_result: dict[str, Any] = {
            "exit_code": 0,
            "stdout": "ok",
            "__artifact__": [card_pdf, {"type": "file"}, card_txt],
        }

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": "assistant-1", "created_at": "2026-10-09T00:00:00Z"}

        def fail_stream(**kwargs: Any) -> Iterator[Any]:
            raise AssertionError("jalur local_source tidak boleh memanggil resume_agentic_stream")

        with mock.patch.object(resume_response, "_local_approval_result", return_value=raw_local_result):
            frames = await self._post(
                {
                    "load_pending_tool_call": mock.Mock(return_value=pending),
                    "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
                    "resume_agentic_stream": fail_stream,
                    "insert_message": insert,
                },
                "2",
            )

        self.assertEqual(frames[-1]["type"], "response_done")
        self.assertEqual(
            [(a["type"], a["name"]) for a in frames[-1]["artifacts"]],
            [("file", "laporan.pdf"), ("file", "ringkas.txt")],
        )
        self.assertEqual(
            [(a["type"], a["name"]) for a in saved[0]["artifacts"]],
            [("file", "laporan.pdf"), ("file", "ringkas.txt")],
        )
        self.assertEqual(saved[0]["segments"], frames[-1]["segments"])
        self.assertIn("__artifact__", raw_local_result)
        self.assertNotIn("__artifact__", str(saved[0].get("tool_activity") or ""))
        self.assertNotIn("__artifact__", str([f for f in frames if f.get("type") == "tool_result"]))

    async def test_multi_pause_preserves_file_artifacts_from_stream_to_finalize_v2(self) -> None:
        pdf_a = FileArtifact(
            name="pertama.pdf",
            size=100,
            mime_type="application/pdf",
            storage_path="ai-generated/conversation-1/0a0b0c0d-0000-4000-8000-000000000001.pdf",
        )
        pdf_b = FileArtifact(
            name="kedua.pdf",
            size=200,
            mime_type="application/pdf",
            storage_path="ai-generated/conversation-1/0a0b0c0d-0000-4000-8000-000000000002.pdf",
        )
        table_c = TableArtifact(title="Ringkas", columns=["A"], rows=[["1"]])
        saved_states: list[dict[str, Any]] = []

        def save_pending(**kwargs: Any) -> str:
            saved_states.append(kwargs["state"])
            return f"pending-{len(saved_states)}"

        # 1. Stream awal menghasilkan pdf_a lalu jeda pertama (__paused__).
        def first_stream(**kwargs: Any) -> Iterator[Any]:
            yield ("__artifact__", pdf_a)
            yield (
                "__paused__",
                "ask_user_question",
                {"questions": []},
                {
                    "tool_name": "ask_user_question",
                    "model": _MODEL,
                    "fallback_model": None,
                    "system_instruction": "Lanjutkan.",
                    "contents": [{"role": "user", "parts": [{"text": "Buat PDF."}]}],
                    "max_output_tokens": 1024,
                },
            )

        with _stream_patches({"generate_agentic_stream": first_stream, "save_pending_tool_call": save_pending, "tree_mode_enabled": mock.Mock(return_value=False)}):
            import main

            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                resp1 = await client.post(
                    "/api/chat/stream",
                    data={"message": "Buat PDF", "conversation_id": "conversation-1"},
                    headers={"X-Response-Protocol": "2"},
                )
        self.assertEqual(resp1.status_code, 200)
        self.assertEqual(_frames(resp1)[-1]["type"], "ask_user_question")
        self.assertEqual([a["name"] for a in saved_states[0]["earlier_artifacts"]], ["pertama.pdf"])

        # 2. Resume 1 menghasilkan pdf_b lalu jeda kedua (__paused__).
        pending1 = {
            "id": "pending-1",
            "conversation_id": "conversation-1",
            "tool_name": "ask_user_question",
            "state": saved_states[0],
        }

        def resume_pause_again(**kwargs: Any) -> Iterator[Any]:
            yield ("__artifact__", pdf_b)
            yield (
                "__paused__",
                "ask_user_question",
                {"questions": []},
                {
                    "tool_name": "ask_user_question",
                    "model": _MODEL,
                    "fallback_model": None,
                    "system_instruction": "Lanjutkan lagi.",
                    "contents": [{"role": "user", "parts": [{"text": "Buat PDF."}]}],
                    "max_output_tokens": 1024,
                },
            )

        frames2 = await self._post(
            {
                "load_pending_tool_call": mock.Mock(return_value=pending1),
                "claim_pending_tool_call": mock.Mock(return_value={**pending1, "attempt_id": "a1"}),
                "resume_agentic_stream": resume_pause_again,
                "save_pending_tool_call": save_pending,
            },
            "2",
        )
        self.assertEqual(frames2[-1]["type"], "ask_user_question")
        self.assertEqual([a["name"] for a in saved_states[1]["earlier_artifacts"]], ["pertama.pdf", "kedua.pdf"])

        # 3. Resume 2 selesai dengan teks + table_c: ketiga artifact harus tergabung & indeks segmen cocok.
        pending2 = {
            "id": "pending-2",
            "conversation_id": "conversation-1",
            "tool_name": "ask_user_question",
            "state": saved_states[1],
        }
        persisted: list[dict[str, Any]] = []

        def insert(**kwargs: Any) -> dict[str, str]:
            persisted.append(kwargs)
            return {"id": "assistant-final", "created_at": "2026-10-09T00:00:00Z"}

        def final_resume(**kwargs: Any) -> Iterator[Any]:
            yield "Semua berkas siap."
            yield ("__artifact__", table_c)

        frames3 = await self._post(
            {
                "load_pending_tool_call": mock.Mock(return_value=pending2),
                "claim_pending_tool_call": mock.Mock(return_value={**pending2, "attempt_id": "a2"}),
                "resume_agentic_stream": final_resume,
                "insert_message": insert,
            },
            "2",
        )
        done = frames3[-1]
        self.assertEqual(done["type"], "response_done")
        self.assertEqual([(a["type"], a.get("name") or a.get("title")) for a in done["artifacts"]], [
            ("file", "pertama.pdf"),
            ("file", "kedua.pdf"),
            ("table", "Ringkas"),
        ])
        self.assertEqual([(a["type"], a.get("name") or a.get("title")) for a in persisted[0]["artifacts"]], [
            ("file", "pertama.pdf"),
            ("file", "kedua.pdf"),
            ("table", "Ringkas"),
        ])
        self.assertEqual(persisted[0]["segments"], done["segments"])
        indexed = [(seg["type"], seg["artifact_index"]) for seg in done["segments"] if "artifact_index" in seg]
        self.assertEqual(indexed, [("artifact_ref", 0), ("artifact_ref", 1), ("table", 2)])

    async def test_resume_v1_merges_earlier_artifacts_and_guard_rejects_invalid_shape(self) -> None:
        pdf = FileArtifact(
            name="v1.pdf",
            size=42,
            mime_type="application/pdf",
            storage_path="ai-generated/conversation-1/0a0b0c0d-0000-4000-8000-000000000009.pdf",
        )
        pending = _pending()
        pending["state"]["earlier_artifacts"] = [pdf.model_dump(mode="json")]
        persisted: list[dict[str, Any]] = []

        def insert(**kwargs: Any) -> dict[str, str]:
            persisted.append(kwargs)
            return {"id": "assistant-v1", "created_at": "2026-10-09T00:00:00Z"}

        frames = await self._post(
            {
                "load_pending_tool_call": mock.Mock(return_value=pending),
                "claim_pending_tool_call": mock.Mock(return_value={**pending, "attempt_id": "a1"}),
                "resume_agentic_stream": _text_stream,
                "insert_message": insert,
            },
            protocol=None,
        )
        art_frames = [f for f in frames if f.get("type") == "artifacts"]
        self.assertEqual(len(art_frames), 1)
        self.assertEqual([a["name"] for a in art_frames[0]["artifacts"]], ["v1.pdf"])
        self.assertEqual([a["name"] for a in persisted[0]["artifacts"]], ["v1.pdf"])

        bad_state = {**_pending()["state"], "earlier_artifacts": "bukan-list"}
        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state(bad_state)
