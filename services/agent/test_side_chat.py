"""Tes Side Chat /btw (Phase 303). Tanpa jaringan.

Jalankan: python -m unittest test_side_chat (dari Backend/ai)
"""

import asyncio
import json
import os
import unittest
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient

import main
import side_chat
from auth import get_current_user
from chat_pipeline import stream_response
from test_support_patching import patch_main


class NeedsMainChatTests(unittest.TestCase):
    def test_detects_generated_file_and_artifact_questions(self):
        for text in (
            "Tolong unduh file yang kamu buat tadi",
            "download pdf nya dong",
            "buatkan file docx ringkasan",
            "bikin diagram alur",
            "isi artifact tadi apa?",
            "ubah grafik yang kamu buat jadi biru",
        ):
            self.assertTrue(side_chat.needs_main_chat(text), text)

    def test_plain_text_questions_stay_in_side_chat(self):
        for text in (
            "kenapa rumus itu pakai kuadrat?",
            "apa arti kata ergodik?",
            "jelaskan lagi paragraf kedua",
            "",
            None,
        ):
            self.assertFalse(side_chat.needs_main_chat(text), text)


class HistoryTests(unittest.TestCase):
    def test_parse_side_history_maps_roles_and_caps(self):
        raw = json.dumps(
            [{"role": "user", "text": "a"}, {"role": "assistant", "text": "b"}, {"role": "system", "text": "x"}, {"role": "user", "text": "  "}, "x"]
            + [{"role": "user", "text": f"t{i}"} for i in range(30)]
        )
        turns = side_chat.parse_side_history(raw)
        self.assertEqual(len(turns), side_chat.MAX_SIDE_TURNS)
        self.assertTrue(all(t["role"] in ("user", "model") for t in turns))
        small = side_chat.parse_side_history(json.dumps([{"role": "assistant", "text": " b "}]))
        self.assertEqual(small, [{"role": "model", "text": "b"}])

    def test_parse_side_history_garbage(self):
        for raw in (None, "", "bukan json", '{"a":1}'):
            self.assertEqual(side_chat.parse_side_history(raw), [])

    def test_cut_at_anchor_is_inclusive_and_noop_when_missing(self):
        rows = [{"id": "1"}, {"id": "2"}, {"id": "3"}]
        self.assertEqual(side_chat.cut_at_anchor(rows, "2"), rows[:2])
        self.assertEqual(side_chat.cut_at_anchor(rows, "zzz"), rows)
        self.assertEqual(side_chat.cut_at_anchor(rows, None), rows)


class PinValidationTests(unittest.TestCase):
    def test_valid_and_invalid(self):
        ok = side_chat.validate_pin_messages([{"role": "user", "content": "hai", "created_at": "2026-10-15T00:00:00Z"}])
        self.assertEqual(ok[0]["role"], "user")
        for bad in (
            "bukan list",
            [1],
            [{"role": "system", "content": "x"}],
            [{"role": "user", "content": ""}],
            [{"role": "user", "content": "x" * (side_chat.MAX_TURN_CHARS + 1)}],
            [{"role": "user", "content": "x"}] * (side_chat.MAX_PIN_MESSAGES + 1),
        ):
            with self.assertRaises(ValueError):
                side_chat.validate_pin_messages(bad)


class StreamModeTests(unittest.TestCase):
    def _run(self, message, raw="Jawaban sampingan."):
        calls = {}

        def fake_stream(**kwargs):
            calls.update(kwargs)
            yield raw

        patches = [
            patch_main("generate_agentic_stream", fake_stream),
            patch_main("get_recent_messages", lambda **kw: []),
            patch_main("list_conversation_files", lambda *a, **k: []),
            patch_main("preferences_block_for", lambda *a, **k: ""),
            patch_main("check_and_increment", lambda *a, **k: None),
            patch_main("set_ai_status", mock.Mock(return_value=True)),
            patch_main("insert_message", mock.Mock(side_effect=AssertionError("side chat tidak boleh menulis"))),
            patch_main("touch_conversation", mock.Mock(side_effect=AssertionError("tidak boleh menulis"))),
            mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
        ]

        async def collect():
            frames = []
            async for raw_frame in stream_response._stream_chat_response(
                message=message,
                conversation={"id": None, "running_summary": None},
                user_name="Uji",
                file_refs=[],
                file_context=None,
                current_user={"user_id": "u1"},
                temporary_file_paths=[],
                incognito=True,
                client_history=[{"role": "user", "text": "pertanyaan utama"}, {"role": "assistant", "text": "jawaban utama"}],
                protocol_version=1,
                side_chat_mode=True,
            ):
                line = raw_frame.strip()
                if line.startswith("data:"):
                    frames.append(json.loads(line[5:]))
            return frames

        for p in patches:
            p.start()
        try:
            return asyncio.run(collect()), calls
        finally:
            for p in reversed(patches):
                p.stop()

    def test_text_question_uses_limited_tools_and_side_instruction(self):
        frames, calls = self._run("kenapa begitu?")
        self.assertEqual(frames[-1]["type"], "done")
        self.assertNotIn("side_chat_redirect", [f["type"] for f in frames])
        tool_names = {getattr(t, "name", None) or (t.get("name") if isinstance(t, dict) else None) for t in calls["tools"]}
        self.assertEqual(len(calls["tools"]), 2, tool_names)
        self.assertIn("MODE SIDE CHAT", calls["system_instruction"])

    def test_generated_file_question_redirects_without_calling_model(self):
        frames, calls = self._run("tolong unduh file yang kamu buat tadi")
        self.assertEqual(calls, {})
        redirect = [f for f in frames if f["type"] == "side_chat_redirect"]
        self.assertEqual(len(redirect), 1)
        self.assertEqual(redirect[0]["question"], "tolong unduh file yang kamu buat tadi")
        self.assertEqual(frames[-1]["type"], "done")
        self.assertIn("main chat", frames[-1]["message"])


class PinRouterTests(unittest.TestCase):
    def setUp(self):
        main.app.dependency_overrides[get_current_user] = lambda: {"user_id": "u1"}
        self.client = TestClient(main.app)
        self.addCleanup(main.app.dependency_overrides.clear)

    def test_put_rejects_invalid_messages_before_touching_db(self):
        with mock.patch("routers.side_chat.get_owned_message", side_effect=AssertionError("tidak boleh dipanggil")):
            response = self.client.put(
                "/api/conversations/c1/side-chat",
                json={"anchor_message_id": "m1", "messages": [{"role": "system", "content": "x"}]},
            )
        self.assertEqual(response.status_code, 422)

    def test_put_requires_assistant_anchor(self):
        with mock.patch("routers.side_chat.get_owned_message", return_value={"id": "m1", "role": "user"}):
            response = self.client.put(
                "/api/conversations/c1/side-chat",
                json={"anchor_message_id": "m1", "messages": [{"role": "user", "content": "hai"}]},
            )
        self.assertEqual(response.status_code, 422)

    def test_put_foreign_conversation_is_404(self):
        with mock.patch(
            "routers.side_chat.get_owned_message", side_effect=HTTPException(status_code=404, detail="Percakapan atau pesan tidak ditemukan.")
        ):
            response = self.client.put(
                "/api/conversations/other/side-chat",
                json={"anchor_message_id": "m1", "messages": []},
            )
        self.assertEqual(response.status_code, 404)

    def test_put_saves_pin_for_owner(self):
        saved = {}

        def fake_put(db, user_id, conversation_id, anchor, messages):
            saved.update(user_id=user_id, conversation_id=conversation_id, anchor=anchor, messages=messages)
            return {"conversation_id": conversation_id, "anchor_message_id": anchor, "messages": messages}

        with mock.patch("routers.side_chat.get_owned_message", return_value={"id": "m1", "role": "assistant"}), mock.patch(
            "routers.side_chat.side_chat.put_pin", side_effect=fake_put
        ):
            response = self.client.put(
                "/api/conversations/c1/side-chat",
                json={"anchor_message_id": "m1", "messages": [{"role": "user", "content": "hai"}]},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(saved["user_id"], "u1")
        self.assertEqual(saved["conversation_id"], "c1")
        self.assertEqual(response.json()["side_chat"]["anchor_message_id"], "m1")

    def test_get_and_delete_check_ownership(self):
        with mock.patch("routers.side_chat._owned_conversation", side_effect=HTTPException(status_code=404, detail="x")):
            self.assertEqual(self.client.get("/api/conversations/other/side-chat").status_code, 404)
            self.assertEqual(self.client.delete("/api/conversations/other/side-chat").status_code, 404)
        with mock.patch("routers.side_chat._owned_conversation"), mock.patch(
            "routers.side_chat.side_chat.get_pin", return_value=None
        ), mock.patch("routers.side_chat.side_chat.delete_pin") as deleter:
            self.assertEqual(self.client.get("/api/conversations/c1/side-chat").json(), {"side_chat": None})
            self.assertEqual(self.client.delete("/api/conversations/c1/side-chat").json(), {"deleted": True})
            deleter.assert_called_once()


class PrepareTests(unittest.TestCase):
    def _prepare(self, **overrides):
        kwargs = dict(
            message="kenapa begitu?",
            conversation_id=None,
            incognito="false",
            history="[]",
            files=[],
            file_url=None,
            file_references=None,
            user_name="Uji",
            repair_hint=None,
            x_response_protocol=None,
            current_user={"user_id": "u1"},
            side_chat_of="c1",
            side_anchor="m2",
            side_history=json.dumps([{"role": "user", "text": "btw1"}]),
        )
        kwargs.update(overrides)
        return stream_response._prepare_chat_stream(**kwargs)

    def test_builds_history_from_parent_up_to_anchor_plus_side_turns(self):
        rows = [
            {"id": "m1", "role": "user", "text": "q"},
            {"id": "m2", "role": "assistant", "text": "a"},
            {"id": "m3", "role": "user", "text": "lanjut main"},
        ]
        with patch_main("check_burst_guard", lambda *a, **k: True), patch_main(
            "check_and_increment", lambda *a, **k: True
        ), patch_main("get_or_create_conversation", lambda **k: {"id": "c1"}), patch_main(
            "get_recent_messages", lambda **k: rows
        ), patch_main("tree_mode_enabled", lambda *a, **k: False):
            # Mode pohon dipatch eksplisit (bukan lewat env) agar tes tidak bergantung pada .env lokal dan tak menyentuh jaringan.
            prepared = self._prepare()
        self.assertTrue(prepared["side_chat_mode"])
        self.assertTrue(prepared["incognito"])
        self.assertIsNone(prepared["conversation"]["id"])
        self.assertEqual([t["text"] for t in prepared["client_history"]], ["q", "a", "btw1"])

    def test_rejects_branch_operations(self):
        with self.assertRaises(HTTPException) as ctx:
            self._prepare(regenerate_of="m1")
        self.assertEqual(ctx.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
