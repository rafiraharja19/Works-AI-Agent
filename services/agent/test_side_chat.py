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

    def test_cut_at_anchor_is_inclusive_and_keeps_only_the_tail_when_the_anchor_is_gone(self):
        rows = [{"id": str(n)} for n in range(1, 11)]
        self.assertEqual(side_chat.cut_at_anchor(rows, "2"), rows[:2])
        self.assertEqual(side_chat.cut_at_anchor(rows, "zzz"), rows[-side_chat.MISSING_ANCHOR_ROWS:])  # 21.7-10, AB-02-05
        self.assertEqual(side_chat.cut_at_anchor(rows[:3], "zzz"), rows[:3])  # riwayat pendek utuh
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


class TabRouterTests(unittest.TestCase):
    """Router tab side chat memakai SQLite :memory: sungguhan (percakapan + pesan asisten/pengguna sungguhan)."""

    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.db = db
        self.cid = db.insert("conversations", {})["id"]
        self.assistant = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "jawab"})["id"]
        self.user = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "tanya"})["id"]
        self.client = TestClient(main.app)

    def create(self, conversation_id=None, anchor=None, messages=None):
        return self.client.post(
            f"/api/conversations/{conversation_id or self.cid}/side-chats",
            json={"anchor_message_id": anchor or self.assistant, "messages": messages if messages is not None else [{"role": "user", "content": "hai"}]},
        )

    def test_create_rejects_invalid_messages(self):
        self.assertEqual(self.create(messages=[{"role": "system", "content": "x"}]).status_code, 422)
        self.assertEqual(self.db.scalar("SELECT count(*) FROM side_chats"), 0)

    def test_create_requires_assistant_anchor(self):
        self.assertEqual(self.create(anchor=self.user).status_code, 422)
        self.assertEqual(self.db.scalar("SELECT count(*) FROM side_chats"), 0)

    def test_create_unknown_conversation_or_anchor_is_404(self):
        self.assertEqual(self.create(conversation_id="tidak-ada").status_code, 404)
        self.assertEqual(self.create(anchor="tidak-ada").status_code, 404)

    def test_tabs_are_independent_and_patch_replaces_messages(self):
        first = self.create()
        second = self.create(messages=[{"role": "user", "content": "lain"}])
        self.assertEqual((first.status_code, second.status_code), (201, 201))
        self.assertEqual(self.db.scalar("SELECT count(*) FROM side_chats"), 2)  # banyak tab per percakapan
        pin = first.json()["side_chat"]
        self.assertEqual((pin["conversation_id"], pin["anchor_message_id"]), (self.cid, self.assistant))
        self.assertEqual(pin["messages"], [{"role": "user", "content": "hai"}])
        patched = self.client.patch(
            f"/api/conversations/{self.cid}/side-chats/{pin['id']}",
            json={"messages": [{"role": "user", "content": "ganti"}, {"role": "assistant", "content": "ok"}]},
        )
        self.assertEqual(patched.json()["side_chat"]["messages"][0]["content"], "ganti")
        tabs = self.client.get(f"/api/conversations/{self.cid}/side-chats").json()["side_chats"]
        self.assertEqual([tab["messages"][0]["content"] for tab in tabs], ["ganti", "lain"])

    def test_list_and_delete(self):
        self.assertEqual(self.client.get(f"/api/conversations/{self.cid}/side-chats").json(), {"side_chats": []})
        tab_id = self.create().json()["side_chat"]["id"]
        self.assertEqual(self.client.delete(f"/api/conversations/{self.cid}/side-chats/{tab_id}").json(), {"deleted": True})
        self.assertEqual(self.client.get(f"/api/conversations/{self.cid}/side-chats").json(), {"side_chats": []})

    def test_list_and_delete_unknown_conversation_are_404(self):
        self.assertEqual(self.client.get("/api/conversations/other/side-chats").status_code, 404)
        self.assertEqual(self.client.delete("/api/conversations/other/side-chats/x").status_code, 404)

    def test_old_single_pin_endpoints_are_gone(self):
        for method in ("get", "put", "delete"):
            self.assertIn(getattr(self.client, method)(f"/api/conversations/{self.cid}/side-chat").status_code, (404, 405))

    def test_tab_is_removed_with_its_anchor_message(self):
        self.create()
        self.db.execute("DELETE FROM messages WHERE id = ?", (self.assistant,))
        self.assertEqual(self.db.scalar("SELECT count(*) FROM side_chats"), 0)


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
        with patch_main("get_or_create_conversation", lambda **k: {"id": "c1"}), patch_main(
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
