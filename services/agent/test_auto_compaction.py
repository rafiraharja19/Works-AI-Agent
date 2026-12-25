"""Fase 31c.2: kompaksi otomatis sebelum giliran (ADR 31c §2.2)."""

from __future__ import annotations

import asyncio
import inspect
import json
import os
import re
import threading
import unittest
from unittest import mock

import compaction
import context_usage
import conversation_summary
import conversations
from chat_pipeline import auto_compact, resume_response, stream_response
from schemas import RouteResult
from store import audit, db
from test_history_budget import _model
from test_model_switch import ModelSwitchBase, _collect_async, _text_delta

GOOD_SUMMARY = "Keputusan: tidak ada.\nFakta: obrolan uji.\nBelum diketahui: tidak ada.\nReferensi: turn 1."


class AutoCompactionTests(ModelSwitchBase):
    def setUp(self) -> None:
        super().setUp()
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        for name in ("AI_HISTORY_TOKEN_BUDGET", "AI_CONTEXT_BUDGET", "AI_CONVERSATION_SUMMARY"):
            os.environ.pop(name, None)
        self.prompts: list[str] = []
        self.sent: list = []
        self.requests: list[str] = []

    def _conversation(self, count: int = 30, size: int = 1400) -> dict:
        conv = conversations.get_or_create_conversation(None)
        for index in range(count):
            row = conversations.insert_message(conversation_id=conv["id"], role="user" if index % 2 == 0 else "assistant", content=f"pesan {index} " + "isi " * (size // 4))
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-01-01T{index // 60:02d}:{index % 60:02d}:00.000000+00:00", row["id"]))
        return conv

    def _row(self, conv: dict) -> dict:
        return db.row("SELECT compact_upto, summary_upto, running_summary FROM conversations WHERE id = ?", (conv["id"],))

    def _message_rows(self, conv: dict) -> list:
        return db.rows("SELECT id, content, created_at FROM messages WHERE conversation_id = ? AND content LIKE 'pesan %' ORDER BY created_at", (conv["id"],))

    def _turn(self, conv: dict, *, model: str = "unknown", generate=None, **kwargs) -> list[dict]:
        _model(model, {"big": 100_000, "small": 8_000}.get(model))
        route = RouteResult(
            intent="general", complexity="simple", task_kind="TEXT", model=model, routing_mode="role",
            task_class="chat", gate_level="direct", gate_reasons=(),
        )

        def _summary(prompt: str) -> str:
            self.prompts.append(prompt)
            return GOOD_SUMMARY

        def _fake_stream(**stream_kwargs):
            self.sent.extend(stream_kwargs["contents"])
            self.requests.append(str(stream_kwargs))
            yield _text_delta("jawaban").text

        with (
            mock.patch.object(stream_response, "classify_message", return_value=route),
            mock.patch.object(stream_response, "tree_mode_enabled", return_value=False),
            mock.patch("tree_mode.enabled", return_value=False),
            mock.patch.object(stream_response, "generate_agentic_stream", side_effect=_fake_stream),
            mock.patch.object(stream_response, "generate_summary_text", side_effect=generate or _summary),
            mock.patch.object(stream_response, "begin_rollout_request", return_value="canary"),
            mock.patch.object(stream_response, "schedule_summary_refresh"),
            mock.patch.object(stream_response, "learning_turn") as learning,
            mock.patch.object(stream_response, "_maybe_generate_title"),
            mock.patch.object(stream_response.explain_notes, "enabled", return_value=False),
            mock.patch("memory_extract.enabled", return_value=False),
        ):
            learning.schedule.return_value = None
            learning.update_frame = mock.AsyncMock(return_value=None)
            raw = asyncio.run(_collect_async(stream_response._stream_chat_response(
                message="tes", conversation=conv, user_name="User", file_refs=[], file_context=None,
                temporary_file_paths=[], protocol_version=2, **kwargs,
            )))
        frames = []
        for chunk in raw:
            for line in str(chunk).split("\n"):
                if line.startswith("data:"):
                    frames.append(json.loads(line[5:]))
        return frames

    def _events(self, frames: list[dict]) -> list[dict]:
        return [f for f in frames if f.get("type") == "context_compaction"]

    def test_trigger_b_compacts_before_the_turn_and_keeps_every_message(self) -> None:
        conv = self._conversation()
        before = self._message_rows(conv)
        frames = self._turn(conv)
        self.assertEqual(self._message_rows(conv), before)
        self.assertEqual(self._row(conv)["compact_upto"], before[25]["created_at"])
        self.assertEqual(self._events(frames), [{"type": "context_compaction", "status": "compacted", "messages": 26, "message": auto_compact.COMPACTED_MESSAGE}])
        self.assertEqual(len(self.prompts), 1)
        self.assertNotIn("pesan 25 ", str(self.sent))
        self.assertIn("pesan 26 ", str(self.sent))
        self.assertIn("obrolan uji", str(self.requests))  # ringkasan baru ikut giliran yang sama
        rows = audit.recent(tool="conversation:compact")
        self.assertEqual(len(rows), 1)
        self.assertNotIn("pesan", str(rows[0]["detail"]).replace("messages", ""))

    def test_nothing_dropped_and_below_threshold_does_not_run(self) -> None:
        conv = self._conversation(count=10, size=100)
        with mock.patch.object(context_usage, "usage", return_value={"used_tokens": 79_999}):
            frames = self._turn(conv, model="big")
        self.assertEqual((self.prompts, self._events(frames), self._row(conv)["compact_upto"]), ([], [], None))

    def test_trigger_a_at_eighty_percent_of_the_smallest_window(self) -> None:
        conv = self._conversation(count=10, size=1400)
        with mock.patch.object(context_usage, "usage", return_value={"used_tokens": 80_000}):
            frames = self._turn(conv, model="big")
        self.assertEqual([e["status"] for e in self._events(frames)], ["compacted"])
        self.assertEqual(self._row(conv)["compact_upto"], self._message_rows(conv)[5]["created_at"])

    def test_overhead_over_the_window_compacts_once_not_every_turn(self) -> None:  # A2
        conv = self._conversation(count=8, size=100)
        for row in self._message_rows(conv)[:4]:
            db.execute("UPDATE messages SET content = content || ? WHERE id = ?", (" isi" * 500, row["id"]))
        statuses = []
        with mock.patch.object(context_usage, "usage", return_value={"used_tokens": 10_000}):  # prompt + tool + instruksi proyek
            for _ in range(4):
                statuses += [e["status"] for e in self._events(self._turn(conversations.get_or_create_conversation(conv["id"]), model="small"))]
        self.assertEqual(statuses, ["compacted"])
        self.assertEqual(len(self.prompts), 1)

    def test_unknown_window_disables_trigger_a(self) -> None:
        conv = self._conversation(count=10, size=100)
        with mock.patch.object(context_usage, "usage", return_value={"used_tokens": 10_000_000}):
            self._turn(conv)
        self.assertEqual(self.prompts, [])

    def test_failures_keep_the_boundary_and_warn_once(self) -> None:
        def _boom(prompt: str) -> str:
            raise RuntimeError("model down")

        for name, generate in (("summary_rejected", lambda p: "bukan ringkasan"), ("model_error", _boom), ("busy", None)):
            with self.subTest(name):
                conv = self._conversation()
                if name == "busy":
                    conversation_summary._refreshing.add(conv["id"])
                    self.addCleanup(conversation_summary._refreshing.discard, conv["id"])
                with mock.patch.object(compaction, "compact_conversation", wraps=compaction.compact_conversation) as compact:
                    frames = self._turn(conv, generate=generate)
                self.assertEqual(compact.call_count, 1)
                self.assertIsNone(self._row(conv)["compact_upto"])
                self.assertEqual(self._events(frames), [{"type": "context_compaction", "status": "failed", "messages": 0, "message": auto_compact.FAILED_MESSAGE}])
                self.assertIn("jawaban", json.dumps(frames))

    def test_timeout_keeps_the_boundary_even_when_the_model_answers_later(self) -> None:
        release, returned = threading.Event(), threading.Event()

        def _slow(prompt: str) -> str:
            release.wait(5)
            returned.set()
            return GOOD_SUMMARY

        conv = self._conversation()
        timer = threading.Timer(0.6, release.set)  # asyncio.run menunggu thread executor saat ditutup
        timer.start()
        self.addCleanup(timer.cancel)
        with mock.patch.object(auto_compact, "TIMEOUT_SECONDS", 0.1):
            frames = self._turn(conv, generate=_slow)
        self.assertTrue(returned.wait(5))
        self.assertEqual([e["status"] for e in self._events(frames)], ["failed"])
        self.assertIsNone(self._row(conv)["compact_upto"])

    def test_boundary_stops_before_a_waiting_card(self) -> None:
        conv = self._conversation()
        messages = self._message_rows(conv)
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
            (db.new_id(), conv["id"], "ask_user_question", "{}", "2026-01-01T00:12:30.000000+00:00"),
        )
        self._turn(conv)
        self.assertLess(self._row(conv)["compact_upto"], messages[12]["created_at"])  # pesan pengguna pemilik kartu
        self.assertNotIn("pesan 12 ", self.prompts[0])

    def _decisions(self, count: int = 300) -> dict:
        """Tiap pesan memuat satu kalimat keputusan (temuan audit A1)."""
        conv = conversations.get_or_create_conversation(None)
        for index in range(count):
            row = conversations.insert_message(conversation_id=conv["id"], role="user" if index % 2 == 0 else "assistant", content=f"pesan {index}. Kita pakai opsi {index} untuk modul {index}. " + "isi " * 230)
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-01-01T{index // 60:02d}:{index % 60:02d}:00.000000+00:00", row["id"]))
        return conv

    def _copy_newest(self, prompt: str) -> str:
        """Peringkas terbaik yang mungkin: menyalin kalimat keputusan persis, terbaru dulu."""
        self.prompts.append(prompt)
        picked: list[str] = []
        for sentence in reversed(re.findall(r"Kita pakai opsi \d+ untuk modul \d+\.", prompt.rsplit("TURN BARU:", 1)[1])):
            if sum(map(len, picked)) + len(picked) + len(sentence) > 2900:
                break
            picked.append(sentence)
        return "Keputusan: " + " ".join(picked) + "\nFakta: uji.\nBelum diketahui: tidak ada.\nReferensi: turn 1."

    def test_decision_heavy_conversation_is_summarized_not_retried_forever(self) -> None:  # A1
        conv = self._decisions()
        calls, statuses = [], []
        for _ in range(3):
            before = len(self.prompts)
            statuses += [e["status"] for e in self._events(self._turn(conversations.get_or_create_conversation(conv["id"]), generate=self._copy_newest))]
            calls.append(len(self.prompts) - before)
        self.assertNotIn("failed", statuses)
        self.assertEqual(calls[0], 1)
        self.assertLessEqual(max(calls), 1)
        summary = self._row(conv)["running_summary"]
        self.assertRegex(summary, r"\n\d+ older decisions not listed")
        self.assertLessEqual(len(summary), conversation_summary.MAX_SUMMARY_CHARS)

    def test_a_failed_compaction_waits_for_meaningful_new_messages(self) -> None:  # A1, pengaman umum
        def _bad(prompt: str) -> str:
            self.prompts.append(prompt)
            return "bukan ringkasan"

        conv = self._conversation()
        self.assertEqual([e["status"] for e in self._events(self._turn(conv, generate=_bad))], ["failed"])
        first = len(self.prompts)
        for _ in range(2):
            self.assertEqual(self._events(self._turn(conv, generate=_bad)), [])
        self.assertEqual(len(self.prompts), first)
        for index in range(10):
            row = conversations.insert_message(conversation_id=conv["id"], role="user", content=f"baru {index}")
        self.assertEqual([e["status"] for e in self._events(self._turn(conv, generate=_bad))], ["failed"])
        self.assertGreater(len(self.prompts), first)

    def test_messages_beyond_the_last_200_are_summarized_before_the_boundary_passes_them(self) -> None:  # A4
        conv = self._conversation(count=300, size=400)
        rows = self._message_rows(conv)
        uptos = []
        for _ in range(2):
            self._turn(conversations.get_or_create_conversation(conv["id"]))
            state = self._row(conv)
            uptos.append(state["compact_upto"])
            self.assertEqual(state["summary_upto"], state["compact_upto"])
            seen = "".join(self.prompts)
            self.assertEqual([i for i, row in enumerate(rows) if row["created_at"] <= uptos[-1] and f"pesan {i} " not in seen], [])
        self.assertGreater(uptos[1], uptos[0])  # bertahap sampai terkejar

    def test_background_refresh_also_goes_in_batches_from_the_oldest_message(self) -> None:  # A4
        conv = self._conversation(count=300, size=400)
        rows = self._message_rows(conv)
        saved: list[str] = []
        conversation_summary.refresh_summary(
            conv["id"], None, None,
            fetch_fn=lambda cid, limit: conversations.get_recent_messages(conversation_id=cid, limit=limit),
            save_fn=lambda cid, summary, upto, leaf=None: saved.append(upto),
            generate_fn=lambda prompt: (self.prompts.append(prompt), GOOD_SUMMARY)[1],
        )
        self.assertIn("pesan 0 ", self.prompts[0])
        self.assertEqual(saved, [rows[199]["created_at"]])

    def test_the_turn_tells_project_instructions_which_models_it_may_use(self) -> None:  # A3
        with mock.patch.object(stream_response.capabilities, "gather", wraps=stream_response.capabilities.gather) as gather:
            self._turn(self._conversation(count=2, size=40), model="small")
        self.assertIn("small", gather.call_args.kwargs.get("models", ()))

    def test_resume_path_never_compacts(self) -> None:
        self.assertNotIn("auto_compact", inspect.getsource(resume_response))

    def test_incognito_disabled_summary_and_engine_conversations_do_not_run(self) -> None:
        history = [{"role": "user", "text": "isi " * 500} for _ in range(30)]
        self._turn({"id": None, "running_summary": None}, incognito=True, client_history=history)
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_SUMMARY": "off"}):
            self._turn(self._conversation())
        engine = {**self._conversation(), "engine_id": "claude-code", "engine_model": None}
        with mock.patch.object(compaction, "compact_conversation") as compact, mock.patch.object(stream_response.engine_turn, "stream", side_effect=lambda *a, **k: _no_items()):
            self._turn(engine)
        compact.assert_not_called()
        self.assertEqual(self.prompts, [])


async def _no_items():
    return
    yield


if __name__ == "__main__":
    unittest.main()
