"""Suite tes lengkap Fase 34.1 🔒: Tool Penuh di Side Chat (Backend, KS-1 & KS-4).

Menguji migrasi 0083, isolasi Run & pending_tool_calls (D-1), kepemilikan & busy 409,
penjaga folder sibuk KS-4 satu arah (D-5), mode Plan per-Run (D-3/O-1),
session grants (D-4), hapus tab saat izin menunggu (D-8),
audit/checkpoint/belajar+untrusted_source+0 baris messages (D-9), dan penolakan remote (D-11).
"""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient

import account_memory
import agent_memory
import approval_policy
import channels
import gemini_client
import learning
import learning_turn
import main
import memory_extract
import pending_expiry
import pending_tool_calls
import permissions
import plan_mode
import remote_access
import rollback
import run_context
import run_manager
import side_chat
import steer_inbox
import tools_local
import work_mode
from chat_pipeline import resume_response, stream_response
from routers import chat_resume, chat_stream
from store import audit, chat_data, db, migrate
from test_migration_upgrade import build_v1_database
from test_support_patching import patch_main


def _collect_sse(gen):
    async def _run():
        frames = []
        async for raw in gen:
            text = raw.strip()
            if text.startswith("data:"):
                frames.append(json.loads(text[5:]))
        return frames

    return asyncio.run(_run())


class Migration0083Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(db.close)
        self.db_path = Path(self.tmp.name) / "works.db"

    def test_v1_pending_rows_survive_and_partial_unique_indexes_work(self):
        build_v1_database(self.db_path)
        raw = sqlite3.connect(str(self.db_path))
        raw.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, status) VALUES ('p-main-old', 'conv-0', 'ask_user_question', '{}', 'pending')"
        )
        raw.execute(
            "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, response) "
            "VALUES ('p-old', 'a-1', 'conv-0', 'conv-0-msg-1', '{}')"
        )
        raw.execute(
            "INSERT INTO side_chats (id, conversation_id, anchor_message_id, messages) VALUES ('sc-1', 'conv-0', 'conv-0-msg-1', '[]')"
        )
        raw.commit()
        raw.close()

        db.reset(str(self.db_path))
        db.execute(
            "INSERT INTO side_chats (id, conversation_id, anchor_message_id, messages, position) VALUES ('sc-2', 'conv-0', 'conv-0-msg-1', '[]', 1)"
        )
        main_row = db.row("SELECT id, side_chat_id FROM pending_tool_calls WHERE id = 'p-main-old'")
        self.assertEqual(main_row["side_chat_id"], None)
        receipt = db.row("SELECT pending_id, message_id, side_chat_id FROM pending_tool_call_receipts WHERE pending_id = 'p-old'")
        self.assertEqual(receipt["message_id"], "conv-0-msg-1")
        self.assertIsNone(receipt["side_chat_id"])

        # Main + banyak tab side chat dapat punya pending card bersamaan untuk conversation_id yang sama.
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, side_chat_id, tool_name, state, status) VALUES ('p-sc1', 'conv-0', 'sc-1', 'ask_user_question', '{}', 'pending')"
        )
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, side_chat_id, tool_name, state, status) VALUES ('p-sc2', 'conv-0', 'sc-2', 'ask_user_question', '{}', 'pending')"
        )
        # Main ganda untuk conversation_id sama ditolak.
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO pending_tool_calls (id, conversation_id, side_chat_id, tool_name, state, status) VALUES ('p-main-2', 'conv-0', NULL, 'ask_user_question', '{}', 'pending')"
            )
        # Side ganda untuk side_chat_id sama ditolak.
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO pending_tool_calls (id, conversation_id, side_chat_id, tool_name, state, status) VALUES ('p-sc1-dup', 'conv-0', 'sc-1', 'ask_user_question', '{}', 'pending')"
            )
        # Receipt check constraint: side chat tidak boleh pakai message_id, dan tidak boleh dua-duanya NULL.
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, side_chat_id, response) "
                "VALUES ('r-bad', 'a1', 'conv-0', NULL, NULL, '{}')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, side_chat_id, response) "
                "VALUES ('r-bad2', 'a1', 'conv-0', 'conv-0-msg-1', 'sc-1', '{}')"
            )
        db.execute(
            "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, side_chat_id, response) "
            "VALUES ('r-sc1', 'a1', 'conv-0', NULL, 'sc-1', '{}')"
        )


class SideChatFullToolsAndIsolationTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        run_manager.manager.runs.clear()
        self.addCleanup(run_manager.manager.runs.clear)
        permissions._session_grants.clear()
        approval_policy._session.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        audit.add_folder(self.tmp.name, access="readwrite")
        self.client = TestClient(main.app)
        self.cid = db.insert("conversations", {"title": "Project Alpha"})["id"]
        self.other_cid = db.insert("conversations", {"title": "Project Beta"})["id"]
        self.user_msg = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "hi"})["id"]
        self.assistant_msg = db.insert(
            "messages", {"conversation_id": self.cid, "role": "assistant", "content": "hello", "parent_id": self.user_msg}
        )["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.assistant_msg, self.cid))
        self.tab = side_chat.create_tab(self.cid, self.assistant_msg, [{"role": "user", "content": "prev"}], title="Refactor notes")
        self.tab2 = side_chat.create_tab(self.cid, self.assistant_msg, [{"role": "user", "content": "other"}], title="Tab 2")

    def test_idor_rejects_cross_conversation_side_chat_id_404(self):
        resp = self.client.post(
            "/api/chat/stream",
            data={"message": "cek", "conversation_id": self.other_cid, "side_chat_id": self.tab["id"]},
        )
        self.assertEqual(resp.status_code, 404)
        self.assertEqual(resp.json()["detail"]["code"], "side_chat_not_found")

        resp2 = self.client.post(
            "/api/chat/stream",
            data={"message": "cek", "side_chat_of": self.other_cid, "side_chat_id": self.tab["id"]},
        )
        self.assertEqual(resp2.status_code, 404)

        with mock.patch.object(chat_resume, "tree_mode_enabled", return_value=True):
            resp3 = self.client.get(f"/api/conversations/{self.other_cid}/pending-question", params={"side_chat_id": self.tab["id"]})
        self.assertEqual(resp3.status_code, 404)

    def test_409_side_chat_busy_and_does_not_block_main_chat(self):
        fake_run = run_manager.Run(id="run-side-1", kind="chat", conversation_id=self.cid, persistent=False, side_chat_id=self.tab["id"], is_side_chat=True)
        run_manager.manager.runs[fake_run.id] = fake_run

        # Main chat tetap tidak diblokir oleh Run side chat!
        self.assertFalse(run_manager.manager.active_for(self.cid))
        self.assertTrue(run_manager.manager.active_for_side_chat(self.tab["id"]))
        self.assertFalse(run_manager.manager.active_for_side_chat(self.tab2["id"]))

        resp = self.client.post(
            "/api/chat/stream",
            data={"message": "kedua", "side_chat_of": self.cid, "side_chat_id": self.tab["id"]},
        )
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(resp.json()["detail"]["code"], "side_chat_busy")

        # PATCH messages pada tab yang sedang jalan juga ditolak 409 side_chat_busy; rename judul tetap boleh.
        patch_msgs = self.client.patch(
            f"/api/conversations/{self.cid}/side-chats/{self.tab['id']}",
            json={"messages": [{"role": "user", "content": "timpa"}]},
        )
        self.assertEqual(patch_msgs.status_code, 409)
        self.assertEqual(patch_msgs.json()["detail"]["code"], "side_chat_busy")
        patch_title = self.client.patch(
            f"/api/conversations/{self.cid}/side-chats/{self.tab['id']}",
            json={"title": "Renamed"},
        )
        self.assertEqual(patch_title.status_code, 200)

    def test_non_incognito_side_chat_gets_full_tools_and_single_writer_persistence(self):
        before_msg_count = db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,))
        main_calls = {}
        side_calls = {}

        def make_stream(store_dict):
            def _fake(**kwargs):
                store_dict.update(kwargs)
                yield ("__tool_call__", "read_file", {"path": "foo.txt"}, "tc-1")
                yield ("__tool_result__", "read_file", {"content": "ok"}, "tc-1", None)
                yield "Ringkasan dari side chat."

            return _fake

        # Jalankan main chat non-incognito & side chat non-incognito untuk bandingkan daftar tool penuh (KS-1).
        main_prep = stream_response._prepare_chat_stream(
            message="cek tool", conversation_id=self.cid, incognito="false", history="[]",
            files=[], file_url=None, file_references=None, user_name="Uji", repair_hint=None, x_response_protocol="2",
        )
        with (
            patch_main("generate_agentic_stream", make_stream(main_calls)),
            mock.patch.object(learning_turn, "schedule", return_value=None),
            mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
        ):
            _collect_sse(stream_response._stream_chat_response(**main_prep))

        steer_inbox.add(self.cid, "arahan main")
        side_prep = stream_response._prepare_chat_stream(
            message="cek tool side", conversation_id=self.cid, incognito="false", history="[]",
            files=[], file_url=None, file_references=None, user_name="Uji", repair_hint=None, x_response_protocol="2",
            side_chat_of=self.cid, side_chat_id=self.tab["id"],
        )
        self.assertTrue(side_prep["side_chat_mode"])
        self.assertFalse(side_prep["incognito"])

        # Set context side chat seperti RunManager._drive
        token = run_context.set_current(run_context.RunContext(conversation_id=self.cid, side_chat_id=self.tab["id"], is_side_chat=True))
        try:
            with (
                patch_main("generate_agentic_stream", make_stream(side_calls)),
                mock.patch.object(learning_turn, "schedule", return_value=None) as learn_mock,
                mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
            ):
                side_frames = _collect_sse(stream_response._stream_chat_response(**side_prep))
        finally:
            run_context._current.reset(token)

        def _tool_names(tool_objs):
            names = set()
            for tool in tool_objs or ():
                for decl in getattr(tool, "function_declarations", ()) or ():
                    names.add(getattr(decl, "name", None))
                if getattr(tool, "name", None):
                    names.add(tool.name)
            return names - {None}

        main_names = _tool_names(main_calls["tools"])
        side_names = _tool_names(side_calls["tools"])
        self.assertEqual(side_names - {"send_to_main"}, main_names)  # 34.2: tab side chat menambah satu tool (usulan saja)
        self.assertIn("send_to_main", side_names)
        self.assertNotIn("send_to_main", main_names)
        self.assertEqual(len(side_calls["tools"]), len(main_calls["tools"]) + 1)
        self.assertTrue({"read_file", "write_file", "edit", "run_shell", "ask_user_question"}.issubset(side_names))
        self.assertIn("MODE SIDE CHAT", side_calls["system_instruction"])

        # Steer milik main chat TIDAK pernah terhapus oleh side chat!
        self.assertEqual(len(steer_inbox.drain(self.cid)), 1)
        # Parent messages bertambah 2 HANYA dari main_prep (user+assistant), 0 dari side_prep!
        after_msg_count = db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,))
        self.assertEqual(after_msg_count, before_msg_count + 2)
        # Server single-writer menyimpan user + assistant + tool_activity di side_chats.messages.
        stored_tab = side_chat.get_tab(self.cid, self.tab["id"])
        roles = [m["role"] for m in stored_tab["messages"]]
        self.assertEqual(roles, ["user", "user", "assistant"])
        self.assertEqual(stored_tab["messages"][1]["content"], "cek tool side")
        self.assertEqual(stored_tab["messages"][2]["content"], "Ringkasan dari side chat.")
        self.assertEqual(stored_tab["messages"][2]["tool_activity"][0]["name"], "read_file")
        # Terminal frame menyertakan side_chat_id.
        self.assertEqual(side_frames[-1]["side_chat_id"], self.tab["id"])
        # Belajar latar dijadwalkan untuk side chat non-incognito dengan message_id=None.
        learn_mock.assert_called_once()
        self.assertFalse(learn_mock.call_args.kwargs["incognito"])
        self.assertTrue(learn_mock.call_args.kwargs["side_chat"])
        self.assertIsNone(learn_mock.call_args.kwargs["message_id"])

    def test_side_chats_messages_enforces_524288_char_limit(self):
        big_tab = side_chat.create_tab(self.cid, self.assistant_msg, [], title="Big")
        # Tulis banyak pesan panjang berulang kali hingga melewati 524288; harus tetap sukses tanpa melanggar CHECK SQLite.
        chunk = "x" * 7900
        activity = [{"id": f"c{j}", "tool": "run_shell", "summary": "s" * 290, "status": "done"} for j in range(40)]
        for i in range(45):
            side_chat.append_message(self.cid, big_tab["id"], {"role": "assistant" if i % 2 else "user", "content": chunk, "tool_activity": activity})
        raw_len = db.scalar("SELECT length(messages) FROM side_chats WHERE id = ?", (big_tab["id"],))
        self.assertLessEqual(raw_len, side_chat.MAX_MESSAGES_JSON_CHARS)

    def test_incognito_side_chat_writes_nothing(self):
        before_tab = side_chat.get_tab(self.cid, self.tab["id"])["messages"]
        before_msgs = db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,))
        inc_prep = stream_response._prepare_chat_stream(
            message="rahasia", conversation_id=self.cid, incognito="true", history="[]",
            files=[], file_url=None, file_references=None, user_name="Uji", repair_hint=None, x_response_protocol="2",
            side_chat_of=self.cid, side_chat_id=self.tab["id"], side_history=json.dumps([{"role": "user", "text": "btw"}]),
        )
        self.assertTrue(inc_prep["incognito"])
        self.assertIsNone(inc_prep["side_chat_id"])
        with patch_main("generate_agentic_stream", lambda **k: iter(["Rahasia aman."])), mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
            _collect_sse(stream_response._stream_chat_response(**inc_prep))
        self.assertEqual(side_chat.get_tab(self.cid, self.tab["id"])["messages"], before_tab)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,)), before_msgs)


class SideChatPendingCardInboxAndSessionGrantsTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        run_manager.manager.runs.clear()
        self.addCleanup(run_manager.manager.runs.clear)
        permissions._session_grants.clear()
        approval_policy._session.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        audit.add_folder(self.tmp.name, access="readwrite")
        self.client = TestClient(main.app)
        self.cid = db.insert("conversations", {"title": "Sprint Review"})["id"]
        self.u1 = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "start"})["id"]
        self.a1 = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "ready", "parent_id": self.u1})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.a1, self.cid))
        self.tab = side_chat.create_tab(self.cid, self.a1, [], title="Fix Typo")

    def _pause_approval(self, *, side_chat_id=None, tool="write_file", args=None):
        tool_args = args or {"path": "note.txt", "content": "hi", "overwrite": True}
        approval = {
            "tool": tool,
            "args": tool_args,
            "args_sha": tools_local._args_sha(tool, tool_args),
            "results": [None],
            "slot": 0,
            "call_id": "call-1",
            "question": {
                "questions": [{
                    "question": f"Allow {tool}?",
                    "header": "Permission",
                    "kind": "approval",
                    "tool": tool,
                    "target": "note.txt",
                    "options": [
                        {"id": "approve", "label": "Allow", "tone": "primary"},
                        {"id": "approve_session", "label": "Allow for this session", "tone": "neutral"},
                        {"id": "deny", "label": "Deny", "tone": "danger"},
                    ],
                }]
            },
        }
        state = {
            "tool_name": "ask_user_question",
            "contents": [{"role": "user", "parts": [{"text": "tolong tulis"}]}],
            "model": "gemini-3.1-flash-lite",
            "system_instruction": "sys",
            "approval": approval,
            "tool_activity": [{"id": "call-1", "name": tool, "kind": "file", "summary": f"Write {tool}", "status": "waiting_approval"}],
            "side_chat_mode": bool(side_chat_id),
            **({"side_chat_id": side_chat_id, "side_user_message": "tolong tulis"} if side_chat_id else {}),
        }
        return pending_tool_calls.save_pending_tool_call(
            self.cid,
            "ask_user_question",
            state,
            questions=approval["question"]["questions"],
            side_chat_id=side_chat_id,
        )

    def test_pending_card_isolation_main_remote_channels_and_inbox(self):
        side_pid = self._pause_approval(side_chat_id=self.tab["id"])
        # Main chat leaf bergerak maju setelah side chat pause: tidak boleh membatalkan kartu side chat!
        m_next = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "main continues", "parent_id": self.a1})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (m_next, self.cid))

        with mock.patch.object(chat_resume, "tree_mode_enabled", return_value=True):
            # Main chat & remote/Telegram tidak melihat kartu side chat.
            self.assertIsNone(chat_data.pending_tool_call(self.cid))
            self.assertEqual(self.client.get(f"/api/conversations/{self.cid}/pending-question").json()["pending_question"], None)
            self.assertIsNone(asyncio.run(channels.layer.pending_approval(self.cid)))

            # Side chat recovery melihat kartu meski main active_leaf sudah maju.
            rec = self.client.get(f"/api/conversations/{self.cid}/pending-question", params={"side_chat_id": self.tab["id"]}).json()["pending_question"]
        self.assertIsNotNone(rec)
        self.assertEqual(rec["id"], side_pid)
        self.assertEqual(rec["side_chat_id"], self.tab["id"])

        # Inbox menampilkan "<judul percakapan> · side: <judul tab>" + side_chat_id.
        inbox = self.client.get("/api/inbox").json()["items"]
        side_items = [it for it in inbox if it["kind"] == "question" and it.get("id") == f"question:{side_pid}"]
        self.assertEqual(len(side_items), 1)
        self.assertEqual(side_items[0]["title"], "Sprint Review · side: Fix Typo")
        self.assertEqual(side_items[0]["side_chat_id"], self.tab["id"])
        self.assertEqual(side_items[0]["link"]["side_chat_id"], self.tab["id"])
        self.assertEqual(side_items[0]["decision"]["side_chat_id"], self.tab["id"])

        # Menjawab Allow for this session lewat Inbox / ask-user-response mengeksekusi tool dan finalisasi ke side_chats.messages!
        before_msgs = db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,))
        def _fake_resume(**kwargs):
            approval = kwargs["resumable_state"]["approval"]
            choice = tools_local.approval_choice((kwargs.get("function_response") or {}).get("answers"))
            result = tools_local.run_approval(approval, choice != "deny", remember_for_session=(choice == "session"))
            yield ("__tool_result__", approval["tool"], result, approval["call_id"], None)
            yield "Saved note.txt."

        with mock.patch("tools_local._execute_approved", return_value={"ok": True, "path": "note.txt"}) as exec_mock, \
             mock.patch.object(resume_response, "resume_agentic_stream", _fake_resume), \
             mock.patch.object(learning_turn, "schedule", return_value=None):
            res = self.client.post(
                "/api/chat/ask-user-response",
                headers={"X-Response-Protocol": "2"},
                json={"pending_id": side_pid, "answers": [{"question": "Allow write_file?", "selected": ["approve_session"]}]},
            )
            self.assertEqual(res.status_code, 200)
        exec_mock.assert_called_once()
        # 0 baris baru di messages induk; ai_status tetap idle!
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,)), before_msgs)
        self.assertEqual(db.scalar("SELECT ai_status FROM conversations WHERE id = ?", (self.cid,)), "idle")
        # Receipt memakai side_chat_id dan message_id NULL; inbox done tetap format side title.
        rec_row = db.row("SELECT message_id, side_chat_id FROM pending_tool_call_receipts WHERE pending_id = ?", (side_pid,))
        self.assertIsNone(rec_row["message_id"])
        self.assertEqual(rec_row["side_chat_id"], self.tab["id"])
        inbox_after = self.client.get("/api/inbox").json()["items"]
        done_item = next(it for it in inbox_after if it.get("id") == f"question:{side_pid}")
        self.assertTrue(done_item["done"])
        self.assertEqual(done_item["title"], "Sprint Review · side: Fix Typo")

        # D-4: grant sesi ("approve_session") berbagi antar side chat & main chat untuk conversation_id induk yang sama.
        sample_args = {"path": "note.txt", "content": "hi", "overwrite": True}
        self.assertTrue(approval_policy._session_allows("write_file", sample_args, self.cid))
        approval_policy._session.clear()
        tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid, side_chat_id=self.tab["id"], is_side_chat=True))
        try:
            approval_policy.remember_session("write_file", sample_args, self.cid)
        finally:
            run_context._current.reset(tok)
        self.assertTrue(approval_policy._session_allows("write_file", sample_args, self.cid))

    def test_expiry_of_side_chat_card_writes_only_to_side_chat_and_never_remote_channels(self):
        side_pid = self._pause_approval(side_chat_id=self.tab["id"])
        db.execute("UPDATE conversations SET origin_channel = 'telegram' WHERE id = ?", (self.cid,))
        before_msgs = db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,))
        row = db.row("SELECT id, conversation_id, side_chat_id, state, status FROM pending_tool_calls WHERE id = ?", (side_pid,))
        with mock.patch("tools_local._approval_expired", return_value=True), mock.patch("tools_local.run_approval"), \
             mock.patch("pending_expiry._notify") as notify_mock, mock.patch("pending_expiry._send_whatsapp") as wa_mock:
            out = pending_expiry.expire_pending(row)
        self.assertIsNotNone(out)
        notify_mock.assert_not_called()
        wa_mock.assert_not_called()
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (self.cid,)), before_msgs)
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(side_pid))
        tab_msgs = side_chat.get_tab(self.cid, self.tab["id"])["messages"]
        self.assertIn("Expired.", tab_msgs[-1]["content"])


class BusyFolderGuardKS4Tests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        run_manager.manager.runs.clear()
        self.addCleanup(run_manager.manager.runs.clear)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir_a = str(Path(self.tmp.name) / "folder_a")
        self.dir_b = str(Path(self.tmp.name) / "folder_b")
        os.makedirs(self.dir_a, exist_ok=True)
        os.makedirs(self.dir_b, exist_ok=True)
        with open(os.path.join(self.dir_a, "read.txt"), "w", encoding="utf-8") as handle:
            handle.write("hello")
        audit.add_folder(self.dir_a, access="readwrite")
        audit.add_folder(self.dir_b, access="readwrite")
        self.cid_a = db.insert("conversations", {"title": "A", "work_folder": self.dir_a})["id"]
        self.cid_b = db.insert("conversations", {"title": "B", "work_folder": self.dir_b})["id"]

    def test_ks4_blocks_side_write_and_shell_direct_and_on_resume_while_allows_read_and_other_folder(self):
        # Main chat hidup (bahkan saat stop_requested=True selama belum finished) di folder A.
        main_run = run_manager.Run(id="run-main-a", kind="chat", conversation_id=self.cid_a, persistent=True, stop_requested=True)
        run_manager.manager.runs[main_run.id] = main_run

        self.assertTrue(run_manager.manager.main_busy_in_folder(self.dir_a))
        self.assertFalse(run_manager.manager.main_busy_in_folder(self.dir_b))

        tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid_a, side_chat_id="sc-a", is_side_chat=True))
        try:
            # Tool tulis & shell langsung ditolak main_chat_busy_folder.
            res_write, _ = tools_local.dispatch_local_tool_call("write_file", {"path": os.path.join(self.dir_a, "out.txt"), "content": "x"})
            self.assertEqual(res_write["error"], "main_chat_busy_folder")
            res_shell, _ = tools_local.dispatch_local_tool_call("run_shell", {"command": "echo hi", "cwd": self.dir_a})
            self.assertEqual(res_shell["error"], "main_chat_busy_folder")
            # Resume pasca-izin (_execute_approved) juga menolak main_chat_busy_folder.
            res_approved = tools_local._execute_approved("write_file", {"path": os.path.join(self.dir_a, "out.txt"), "content": "x", "overwrite": True})
            self.assertEqual(res_approved["error"], "main_chat_busy_folder")
            # Tool baca tetap berjalan walau main chat sibuk di folder A.
            res_read, _ = tools_local.dispatch_local_tool_call("read_file", {"path": os.path.join(self.dir_a, "read.txt")})
            self.assertIn("hello", res_read.get("content", ""))
        finally:
            run_context._current.reset(tok)

        # Side chat di folder berbeda (B) saat main chat sibuk di folder A tetap diizinkan tulis!
        tok_b = run_context.set_current(run_context.RunContext(conversation_id=self.cid_b, side_chat_id="sc-b", is_side_chat=True))
        try:
            res_other, _ = tools_local.dispatch_local_tool_call("write_file", {"path": os.path.join(self.dir_b, "ok.txt"), "content": "ok"})
            self.assertNotEqual(res_other.get("error"), "main_chat_busy_folder")
        finally:
            run_context._current.reset(tok_b)

    def test_d5_one_way_main_chat_not_blocked_by_side_chat(self):
        side_run = run_manager.Run(id="run-side-a", kind="chat", conversation_id=self.cid_a, persistent=False, side_chat_id="sc-a", is_side_chat=True)
        run_manager.manager.runs[side_run.id] = side_run
        self.assertFalse(run_manager.manager.main_busy_in_folder(self.dir_a))
        tok_main = run_context.set_current(run_context.RunContext(conversation_id=self.cid_a, is_side_chat=False))
        try:
            res_main, _ = tools_local.dispatch_local_tool_call("write_file", {"path": os.path.join(self.dir_a, "main.txt"), "content": "ok"})
            self.assertNotEqual(res_main.get("error"), "main_chat_busy_folder")
        finally:
            run_context._current.reset(tok_main)

    def test_o_a_second_main_chat_rejected_in_same_folder_only_while_first_busy(self):
        # 34.17e O-A: main chat kedua (mulai belakangan) ditolak menulis di folder yang sama; yang pertama tidak.
        cid_a2 = db.insert("conversations", {"title": "A2", "work_folder": self.dir_a})["id"]
        first = run_manager.Run(id="run-first", kind="chat", conversation_id=self.cid_a, persistent=True)
        second = run_manager.Run(id="run-second", kind="chat", conversation_id=cid_a2, persistent=True)
        run_manager.manager.runs[first.id] = first
        run_manager.manager.runs[second.id] = second
        target = {"path": os.path.join(self.dir_a, "x.txt"), "content": "x"}
        tok = run_context.set_current(run_context.RunContext(conversation_id=cid_a2, is_side_chat=False))
        try:
            res, _ = tools_local.dispatch_local_tool_call("write_file", target)
            self.assertEqual(res["error"], "main_chat_busy_folder")
            res_read, _ = tools_local.dispatch_local_tool_call("read_file", {"path": os.path.join(self.dir_a, "read.txt")})
            self.assertIn("hello", res_read.get("content", ""))
        finally:
            run_context._current.reset(tok)
        tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid_a, is_side_chat=False))
        try:
            res, _ = tools_local.dispatch_local_tool_call("write_file", target)
            self.assertNotEqual(res.get("error"), "main_chat_busy_folder")
        finally:
            run_context._current.reset(tok)
        first.status = "done"  # selesai -> main chat kedua bebas menulis
        self.assertFalse(run_manager.manager.main_busy_in_folder(self.dir_a, earlier_than=cid_a2))


class PlanModePerRunAndD8D9D11Tests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        run_manager.manager.runs.clear()
        self.addCleanup(run_manager.manager.runs.clear)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = str(Path(self.tmp.name) / "ws")
        os.makedirs(self.folder, exist_ok=True)
        audit.add_folder(self.folder, access="readwrite")
        self.client = TestClient(main.app)
        self.cid = db.insert("conversations", {"title": "Plan Parent", "work_mode": "plan", "work_folder": self.folder})["id"]
        self.u1 = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "u"})["id"]
        self.a1 = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "a", "parent_id": self.u1})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.a1, self.cid))
        self.tab = side_chat.create_tab(self.cid, self.a1, [], title="Plan Side")

    def test_d3_o1_side_chat_plan_mode_scoped_to_one_run_and_resume_without_mutating_parent(self):
        captured_tools = []
        repaused_pid = []

        def fake_resume(**kwargs):
            captured_tools.append([getattr(d, "name", None) for t in kwargs["tools"] for d in (getattr(t, "function_declarations", ()) or ())])
            # Simulasikan jeda berantai kedua di dalam Run rencana yang disetujui (mis. izin write_file) untuk memastikan work_mode ikut terbawa.
            yield ("__paused__", "ask_user_question", {"questions": [{"question": "Write?", "header": "Perm"}]}, {"contents": kwargs["resumable_state"]["contents"], "model": "m", "system_instruction": "s"})

        state = {
            "tool_name": "ask_user_question",
            "contents": [{"role": "user", "parts": [{"text": "plan please"}]}],
            "model": "gemini-3.1-flash-lite",
            "system_instruction": "sys",
            "approval": {"tool": "propose_plan", "call_id": "plan-1", "args": {"goal": "g", "steps": [{"text": "step 1"}]}},
            "side_chat_mode": True,
            "side_chat_id": self.tab["id"],
            "side_user_message": "plan please",
            "work_mode": "plan",
        }
        pid = pending_tool_calls.save_pending_tool_call(
            self.cid, "ask_user_question", state, questions=[{"question": "Proceed?", "header": "Plan", "kind": "plan", "options": [{"id": "run_manual", "label": "Run in Manual"}]}], side_chat_id=self.tab["id"]
        )
        pending = pending_tool_calls.claim_pending_tool_call(pid, conversation_id=self.cid, side_chat_id=self.tab["id"])
        pending["state"] = json.loads(pending["state"]) if isinstance(pending["state"], str) else pending["state"]

        tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid, side_chat_id=self.tab["id"], is_side_chat=True, work_mode="plan"))
        try:
            with patch_main("resume_agentic_stream", fake_resume):
                # Patch directly in resume_response module
                with mock.patch.object(resume_response, "resume_agentic_stream", fake_resume), \
                     mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
                    frames = _collect_sse(
                        resume_response._stream_ask_user_response(pending, [{"question": "Proceed?", "selected": ["run_manual"]}], 2)
                    )
        finally:
            run_context._current.reset(tok)

        # Parent conversation mode TETAP "plan"!
        self.assertEqual(db.scalar("SELECT work_mode FROM conversations WHERE id = ?", (self.cid,)), "plan")
        # Saat resume setelah approve plan, tool write_file/run_shell tersedia (tidak di-strip oleh plan_mode)!
        self.assertIn("write_file", captured_tools[0])
        self.assertIn("run_shell", captured_tools[0])
        # Jeda berantai menyimpan work_mode="manual" ke resumable_state baru sehingga resume selanjutnya tetap scoped ke rencana tersebut.
        ask_ev = next(f for f in frames if f["type"] == "ask_user_question")
        repaused_pid.append(ask_ev["pending_id"])
        reloaded = pending_tool_calls.load_pending_tool_call(repaused_pid[0])
        reloaded_state = json.loads(reloaded["state"]) if isinstance(reloaded["state"], str) else reloaded["state"]
        self.assertEqual(reloaded_state["work_mode"], "manual")

        # Giliran side chat BARU sesudahnya kembali membaca mode parent ("plan")!
        self.assertEqual(work_mode.get(self.cid), "plan")

    def test_d8_delete_tab_stops_run_audits_pending_and_preserves_checkpoints_with_side_label(self):
        target_file = Path(self.folder) / "side_edit.txt"
        target_file.write_text("before", encoding="utf-8")
        tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid, task_id="task-sc-d8", side_chat_id=self.tab["id"], is_side_chat=True))
        try:
            self.assertIsNone(tools_local._checkpoint("write_file", [target_file]))
        finally:
            run_context._current.reset(tok)

        target_file.write_text("after-side", encoding="utf-8")
        pid = pending_tool_calls.save_pending_tool_call(
            self.cid, "ask_user_question", {"contents": []}, questions=[{"question": "Q?", "header": "H"}], side_chat_id=self.tab["id"]
        )
        live_run = run_manager.Run(id="run-del", kind="chat", conversation_id=self.cid, persistent=False, side_chat_id=self.tab["id"], is_side_chat=True)
        live_run.task = mock.Mock()
        run_manager.manager.runs[live_run.id] = live_run

        res = self.client.delete(f"/api/conversations/{self.cid}/side-chats/{self.tab['id']}")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(live_run.stop_requested)
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(pid))
        # Audit deny dicatat.
        deny_audit = db.row("SELECT decision, summary FROM audit_log WHERE conversation_id = ? AND decision = 'denied' ORDER BY id DESC LIMIT 1", (self.cid,))
        self.assertIsNotNone(deny_audit)
        # Checkpoint TIDAK ikut terhapus saat tab dihapus, berlabel "side chat", dan bisa di-rollback!
        turns = rollback.list_turns(self.cid)
        side_turn = next(t for t in turns if t["id"] == "task-sc-d8")
        self.assertEqual(side_turn["label"], "side chat")
        self.assertEqual(side_turn["side_chat_id"], self.tab["id"])
        restored = rollback.restore([f["id"] for f in side_turn["files"]])
        self.assertEqual(len(restored["restored"]), 1)
        self.assertEqual(target_file.read_text(encoding="utf-8"), "before")

    def test_d9_learning_untrusted_source_across_pause_and_no_messages_rows(self):
        with mock.patch.object(agent_memory, "_embed_and_store"), \
             mock.patch.dict(os.environ, {"AGENT_LEARNING_REVIEW": "on", "AGENT_MEMORY_EXTRACT": "off"}):
            # Resume pasca-pause membawa pre-pause web_search / tainted_by -> memory proposal ditahan (untrusted_source), bukan auto-approved!
            parsed_review = learning.Review(
                memories=[learning.MemoryIdea(content="User prefers terse markdown tables when reviewing logs.", kind="preference", importance=3)],
                skill=None,
            )
            fake_gen = mock.Mock(return_value=type("R", (), {"parsed": parsed_review})())
            tok = run_context.set_current(run_context.RunContext(conversation_id=self.cid, side_chat_id=self.tab["id"], is_side_chat=True))
            try:
                with mock.patch.object(learning, "_default_generate", fake_gen), mock.patch.object(learning, "detect_trigger", return_value="multi_step"):
                    learning_turn.run(
                        "cek web",
                        "hasil",
                        [("web_search", True)],
                        [],
                        self.cid,
                        message_id=None,
                        tainted_by="web_search",
                    )
                    learning_turn.flush(idle_seconds=0)  # 31e.9b: tinjauan per sesi
            finally:
                run_context._current.reset(tok)
        prop = db.row("SELECT status, payload, message_id FROM learning_proposals WHERE conversation_id = ? ORDER BY id DESC LIMIT 1", (self.cid,))
        self.assertEqual(prop["status"], "pending")
        self.assertIsNone(prop["message_id"])
        self.assertEqual(json.loads(prop["payload"])["reason"], "untrusted_source")

    def test_d11_remote_access_blocks_side_chat_routes_and_params(self):
        self.assertFalse(remote_access.is_allowed("GET", f"/api/conversations/{self.cid}/side-chats"))
        self.assertFalse(remote_access.is_allowed("POST", f"/api/conversations/{self.cid}/side-chats"))
        self.assertFalse(remote_access.is_allowed("PATCH", f"/api/conversations/{self.cid}/side-chats/{self.tab['id']}"))
        self.assertFalse(remote_access.is_allowed("DELETE", f"/api/conversations/{self.cid}/side-chats/{self.tab['id']}"))

        # web-remote tidak boleh memicu stream side chat atau menjawab kartu side chat via pending_id.
        remote_req = mock.Mock()
        remote_req.scope = {"works_channel": "web-remote", "works_device": "dev-1"}
        with self.assertRaises(HTTPException) as ctx1:
            asyncio.run(
                chat_stream.chat_stream(
                    remote_req,
                    message="hi",
                    conversation_id=self.cid,
                    side_chat_of=self.cid,
                    side_chat_id=self.tab["id"],
                )
            )
        self.assertEqual(ctx1.exception.status_code, 403)
        self.assertEqual(ctx1.exception.detail["code"], "not_available_remotely")

        side_pid = pending_tool_calls.save_pending_tool_call(
            self.cid,
            "ask_user_question",
            {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": "q"}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "s", "side_chat_mode": True},
            questions=[{"question": "Q?", "header": "H"}],
            side_chat_id=self.tab["id"],
        )
        with self.assertRaises(HTTPException) as ctx2:
            asyncio.run(
                chat_resume.chat_ask_user_response(
                    remote_req,
                    resume_response.AskUserQuestionResponseRequest(pending_id=side_pid, answers=[{"question": "Q?", "selected": ["Yes"]}]),
                )
            )
        self.assertEqual(ctx2.exception.status_code, 403)
        self.assertEqual(ctx2.exception.detail["code"], "not_available_remotely")


if __name__ == "__main__":
    unittest.main()
