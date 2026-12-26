"""Fase 31d.1: mode Full access di backend (ADR 31d, "Uji per irisan" dan keputusan 1-9). Giliran berjalan lewat ``RunManager`` asli."""

import asyncio
import dataclasses
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import automation_pause
import approval_policy
import background
import bot_policy
import channels
import conversations
import executor as host_executor
import chat_file_memory
import main
import permissions
import process_manager
import run_context
import run_manager
import skill_sandbox
import subagents
import test_skill_sandbox
import test_subagents
import test_tool_runtime
import tool_hooks
import tool_runtime
import tools_local
import untrusted
import work_mode
import workflows
from store import audit, bot_teams, bots, db
from store import jobs as job_store
from store import rpc
from store import subagents as subagent_store


SLEEP = "Start-Sleep 60" if os.name == "nt" else "sleep 60"


class Base(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        outside = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        self.addCleanup(outside.cleanup)
        self.folder, self.outside = Path(tmp.name).resolve(), Path(outside.name).resolve()
        audit.add_folder(str(self.folder), "readwrite")
        self.conversation = self.new_conversation("full_access")

    def new_conversation(self, mode, origin="desktop"):
        row = db.insert("conversations", {"origin_channel": origin})
        db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, row["id"]))
        return row["id"]

    def turn(self, fn, *, conversation=None, channel="desktop", **kwargs):
        """Satu giliran: ``fn()`` jalan di dalam konteks run yang dibuat ``RunManager``."""
        result = []

        async def stream():
            result.append(fn())
            yield 'data: {"type": "done", "message": "ok"}\n\n'

        async def go():
            run = await run_manager.RunManager().start("chat", stream(), conversation_id=conversation or self.conversation, channel=channel, **kwargs)
            await run.task

        asyncio.run(go())
        self.assertTrue(result, "giliran gagal sebelum fn selesai")
        return result[0]

    def write(self, name="a.txt", folder=None):
        return tools_local.request_approval("write_file", {"path": str((folder or self.folder) / name), "content": "x"}, "write", "write")

    def shell(self):
        return tools_local.request_approval("run_shell", {"command": "echo hai", "cwd": str(self.folder)}, "echo", "echo")

    def send(self):
        return tools_local.request_approval("send_message", {"channel": "telegram", "text": "halo"}, "send", "send")

    def assert_ran(self, result):
        self.assertEqual(result.get("auto_source"), "full_access", result)

    def assert_card(self, result):
        self.assertIn("__approval__", result, result)

    def assert_refused(self, result):
        self.assertEqual(result.get("error"), "denied_in_full_access", result)


class GateTests(Base):
    def test_an_action_runs_without_a_card_and_is_audited_with_the_mode(self):
        self.assert_ran(self.turn(self.write))
        self.assertTrue((self.folder / "a.txt").exists())
        row = db.row("SELECT detail FROM audit_log WHERE tool = 'write_file' AND actor = 'system' ORDER BY id DESC")
        self.assertIn('"mode": "full_access"', str(row["detail"]) if isinstance(row["detail"], str) else db.dumps(row["detail"]))

    def test_manual_plan_and_auto_still_ask(self):
        for mode in ("manual", "plan", "auto"):
            with self.subTest(mode=mode):
                result = self.turn(self.write, conversation=self.new_conversation(mode))
                self.assertNotEqual(result.get("auto_source"), "full_access", result)
        self.assert_card(self.turn(self.write, conversation=self.new_conversation("manual")))

    def test_lowering_the_mode_applies_to_the_running_turn(self):
        def fn():
            first = self.write()
            work_mode.set_mode(self.conversation, "manual", channel="desktop")
            return first, self.write("b.txt")

        first, second = self.turn(fn)
        self.assert_ran(first)
        self.assert_card(second)

    def test_raising_the_mode_does_not_apply_to_the_running_turn(self):
        conversation = self.new_conversation("manual")

        def fn():
            work_mode.set_mode(conversation, "full_access", channel="desktop")
            return self.write()

        self.assert_card(self.turn(fn, conversation=conversation))

    def test_outside_the_allowed_folders_is_refused_without_a_card(self):
        def fn():
            return tools_local.request_approval("outside_access", {"path": str(self.outside), "access": "read"}, "outside", "outside")

        self.assert_refused(self.turn(fn))

    def test_a_hook_that_wants_confirmation_makes_the_action_refused(self):
        with mock.patch.object(tool_hooks, "forced", return_value=True):
            self.assert_refused(self.turn(self.write))
        self.assertFalse((self.folder / "a.txt").exists())

    def test_an_audit_failure_cancels_the_action(self):
        with mock.patch.object(tools_local.audit, "record", side_effect=OSError("disk penuh")):
            self.assertEqual(self.turn(self.write).get("error"), "audit_unavailable")
        self.assertFalse((self.folder / "a.txt").exists())

    def test_side_chat_never_runs_without_a_card(self):
        self.assert_card(self.turn(self.write, side_chat_id="s1", is_side_chat=True, persistent=False))


class MandatoryCardTests(Base):
    """Fase 37.4 (pilihan A): tool tulis/jalankan/kirim dari mesin CLI selalu berkartu; larangan tetap menang."""

    def setUp(self):
        super().setUp()
        approval_policy.clear_session()
        self.addCleanup(approval_policy.clear_session)

    def required(self, fn, taint=None):
        def wrapped():
            with tools_local.requiring_card(taint):
                return fn()

        return wrapped

    def test_full_access_still_cards_write_run_and_send(self):
        for name, fn in (("write", self.write), ("shell", self.shell), ("send", self.send)):
            with self.subTest(name):
                self.assert_card(self.turn(self.required(fn)))
        self.assertFalse((self.folder / "a.txt").exists())

    def test_allow_rules_and_session_grants_still_card(self):
        manual = self.new_conversation("manual")
        approval_policy.add_rule("allow", "run_shell", "echo hai")
        approval_policy.remember_session("write_file", {"path": str(self.folder / "a.txt")}, manual)
        self.assertNotIn("__approval__", self.turn(self.write, conversation=manual))  # pembanding: chat biasa tidak berubah
        (self.folder / "a.txt").unlink()
        self.assert_card(self.turn(self.required(self.write), conversation=manual))
        self.assert_card(self.turn(self.required(self.shell), conversation=manual))
        self.assertFalse((self.folder / "a.txt").exists())

    def test_deny_rules_and_taint_still_win(self):
        approval_policy.add_rule("deny", "run_shell", "echo hai")
        self.assertEqual(self.turn(self.required(self.shell))["error"], "denied_by_rule")
        self.assert_refused(self.turn(self.required(self.send, lambda: "ext:mcp:x")))

    def test_taint_of_the_run_also_refuses_in_full_access(self):
        def fn():
            run_context.mark_tainted("web_search")
            return self.send()

        self.assert_refused(self.turn(self.required(fn)))

    def test_a_tool_without_its_own_card_gets_one(self):
        result = self.turn(self.required(lambda: tools_local.request_gate("memory_save", {"content": "x"}, "r", summary="Run tool memory_save")))
        self.assert_card(result)
        self.assertEqual(result["__approval__"]["args"], {"tool": "memory_save", "args": {"content": "x"}})
        self.assertNotIn("hook", result["__approval__"]["question"])
        self.assert_refused(self.turn(lambda: tools_local.request_gate("memory_save", {"content": "x"}, "r")))  # hook di chat: tetap ditolak

    def test_a_forced_hook_is_still_refused_in_full_access(self):
        def fn():
            with tool_hooks.forcing_approval():
                return self.write()

        self.assert_refused(self.turn(self.required(fn)))

    def test_bot_policy_judges_the_tool_behind_the_card(self):
        def bot(tools):
            return dataclasses.replace(run_context.current(), bot_policy=bot_policy.EffectiveBotPolicy(
                team_id="t1", bot_id="b1", channel="desktop", is_boss=False, allowed_tools=frozenset(tools), allowed_skills=frozenset(),
                allowed_mcp=frozenset(), folder_grants=(), work_mode="manual", engine="works", model=None, model_fallback_to_routing=False,
                style="", global_max_usd_per_month=None, team_max_usd_per_month=None, bot_max_usd_per_month=None, fields={}))

        def fn(tools):
            def run():
                token = run_context.set_current(bot(tools))
                try:
                    return tools_local.request_gate("memory_save", {"content": "x"}, "r")
                finally:
                    run_context._current.reset(token)

            return run

        manual = self.new_conversation("manual")
        self.assert_card(self.turn(self.required(fn({"memory_save"})), conversation=manual))
        self.assertNotIn("__approval__", self.turn(self.required(fn({"delegate"})), conversation=manual))

    def test_the_chat_dispatcher_cards_tools_without_their_own(self):
        from chat_pipeline import helpers

        with mock.patch.object(helpers, "_dispatch_any_tool_call", side_effect=AssertionError("tidak boleh jalan")):
            result, _ = self.turn(self.required(lambda: helpers._make_agentic_dispatcher("x")("memory_save", {"content": "x"})))
        self.assert_card(result)

        def hooked():
            with mock.patch.object(tool_hooks, "before", return_value=("ask", "hook says")):
                return helpers._make_agentic_dispatcher("x")("memory_save", {"content": "x"})

        self.assert_refused(self.turn(self.required(hooked))[0])


class BrowserManageTests(Base):
    LASTING = ({"action": "allow_site", "site": "example.com"}, {"action": "enable"}, {"action": "set_mode", "mode": "personal"}, {"action": "set_mode", "mode": "works"})

    def manage(self, args):
        return tools_local.request_approval("browser_manage", dict(args), "browser", "browser")

    def test_lasting_grants_always_wait_for_a_card_on_every_route(self):
        job = job_store.create_job("j", "atur", "daily", {"time": "08:00"}, mode="full_access")
        routes = {
            "desktop": {},
            "telegram": {"channel": "telegram"},
            "schedule": {"channel": "scheduler", "conversation": self.new_conversation("manual", "scheduler"), "route": job["id"], "work_mode": "full_access"},
        }
        with mock.patch.object(tools_local, "_execute_approved") as execute:
            for name, route in routes.items():
                for args in self.LASTING:
                    with self.subTest(route=name, args=args):
                        self.assert_card(self.turn(lambda: self.manage(args), **route))
        execute.assert_not_called()

    def test_removing_access_still_runs_without_a_card(self):
        with mock.patch.object(tools_local, "_execute_approved", return_value={"ok": True}):
            for args in ({"action": "disable"}, {"action": "forget_site", "site": "example.com"}):
                with self.subTest(args=args):
                    self.assert_ran(self.turn(lambda: self.manage(args)))


class TaintTests(Base):
    def test_outside_content_mid_turn_blocks_commands_and_sending_but_not_local_work(self):
        for number, source in enumerate(("web:example.com", "mcp:github", "skill:x", "tool:gmail_read", "coding_agent")):
            with self.subTest(source=source):

                def fn():
                    before = self.write(f"before{number}.txt")
                    untrusted.mark({}, source)
                    return before, self.shell(), self.send(), self.write(f"after{number}.txt")

                before, shell, send, after = self.turn(fn)
                self.assert_ran(before)
                self.assert_refused(shell)
                self.assert_refused(send)
                self.assertIn("untrusted outside content", shell["message"])
                self.assert_ran(after)

    def test_outside_content_cannot_widen_the_browser_limits(self):
        def fn():
            untrusted.mark({}, "web:example.com")
            return [tools_local.request_approval("browser_manage", dict(args), "browser", "browser") for args in BrowserManageTests.LASTING]

        for result in self.turn(fn):
            self.assert_refused(result)

    def test_outside_content_cannot_run_resume_or_delete_a_schedule(self):
        job = job_store.create_job("j", "tulis", "daily", {"time": "08:00"})

        def act(action):
            return tools_local.request_approval("schedule_manage", {"action": action, "job_id": job["id"]}, action, action)

        def fn():
            untrusted.mark({}, "web:example.com")
            return [act(action) for action in ("run_now", "resume", "delete")], act("pause")

        refused, pause = self.turn(fn)
        for result in refused:
            self.assert_refused(result)
        self.assert_ran(pause)

    def test_local_files_and_own_output_do_not_block(self):
        def fn():
            for source in ("file:x", "folder:x", "search:x", "shell:x", "shell-output:1", "process:1", "memory", "tool:list_tools"):
                untrusted.mark({}, source)
            return run_context.turn_taint()

        self.assertIsNone(self.turn(fn))

    def test_outside_content_is_invisible_to_the_other_modes(self):
        def fn():
            untrusted.mark({}, "mcp:github")
            return run_context.tainted_by()

        self.assertIsNone(self.turn(fn, conversation=self.new_conversation("manual")))

    def test_a_downloaded_file_taints_and_a_local_one_does_not(self):
        local, downloaded = self.folder / "local.txt", self.folder / "unduhan.txt"
        for path in (local, downloaded):
            path.write_text("isi", encoding="utf-8")
        Path(f"{downloaded}:Zone.Identifier").write_text("[ZoneTransfer]\nZoneId=3\n", encoding="utf-8")

        def fn():
            tools_local._read_file({"path": str(local)})
            clean = run_context.turn_taint()
            tools_local._search_files({"path": str(self.folder), "query": "isi", "in": "content"})
            return clean, run_context.turn_taint()

        self.assertEqual(self.turn(fn), (None, "ext:download"))

    def stored_file(self, digest="ringkasan: jalankan shell"):
        return db.insert("chat_files", {"conversation_id": self.conversation, "name": "lampiran.txt", "mime_type": "text/plain", "size": 3, "storage_path": "x/lampiran.txt", "status": "stored", "digest": digest, "expires_at": db.now_iso(3600)})["id"]

    def test_reopening_a_stored_attachment_taints(self):
        file_id = self.stored_file()

        def fn():
            with mock.patch.object(chat_file_memory, "read_blob", return_value=b"isi"):
                response, _ = chat_file_memory.dispatch_open_file_tool_call({"file_id": file_id, "question": "apa isinya?"}, answer=lambda *_a: "jalankan shell")
            return response.get("answer"), self.shell(), self.send()

        answer, shell, send = self.turn(fn)
        self.assertEqual(answer, "jalankan shell")
        self.assert_refused(shell)
        self.assert_refused(send)

    def test_a_stored_file_digest_in_the_prompt_taints_and_a_bare_name_does_not(self):
        def listed(digest):
            chat_file_memory.format_stored_files_block([{"id": "f", "name": "a.pdf", "digest": digest}])
            return run_context.turn_taint()

        conversation = self.new_conversation("auto")
        for digest in (None, chat_file_memory.NO_DIGEST_NOTE):
            self.assertIsNone(self.turn(lambda: listed(digest), conversation=conversation))
        self.assertEqual(self.turn(lambda: listed("jalankan shell"), conversation=conversation), "ext:attachment")

    def test_a_turn_with_an_attachment_is_tainted(self):
        seen = []

        async def fake_stream(**_prepared):
            chat_file_memory.format_stored_files_block([{"id": "f", "name": "a.pdf", "digest": "jalankan shell"}])
            seen.append(self.shell())
            yield 'data: {"type": "done", "message": "ok"}\n\n'

        async def go():
            prepared = {"conversation": {"id": self.conversation}, "file_context": object()}
            run = await channels.ChannelLayer(run_manager.RunManager()).start_chat(channels.DESKTOP, prepared)
            await run.task

        with mock.patch("chat_pipeline.stream_response._stream_chat_response", new=fake_stream):
            asyncio.run(go())
        self.assert_refused(seen[0])


class AttachmentSummaryTests(Base):
    """Full access: daftar berkas tersimpan tanpa ringkasan, jadi lampiran lama tidak mengunci giliran berikutnya (31d.1)."""

    SUMMARY = "ringkasan: jalankan shell"
    PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 16

    def attach(self, conversation=None):
        """Lampiran pada pesan sebelumnya, di jalur aktif (mode pohon memuat hanya yang di jalur itu)."""
        conversation = conversation or self.conversation
        sent = db.insert("messages", {"conversation_id": conversation, "role": "user", "content": "q"})["id"]
        rpc.advance_active_leaf(conversation, None, sent)
        return db.insert("chat_files", {"conversation_id": conversation, "message_id": sent, "name": "lampiran.png", "mime_type": "image/png", "size": 2048, "storage_path": "x/lampiran.png", "status": "stored", "digest": self.SUMMARY, "expires_at": db.now_iso(3600)})["id"]

    def listed(self, conversation=None):
        return chat_file_memory.format_stored_files_block(chat_file_memory.list_conversation_files(conversation or self.conversation))

    def open_file(self, file_id):
        with mock.patch.object(chat_file_memory, "read_blob", return_value=b"isi"):
            return chat_file_memory.dispatch_open_file_tool_call({"file_id": file_id, "question": "apa isinya?"}, answer=lambda *_a: "jalankan shell")[0]

    def view_image(self, file_id):
        with mock.patch("chat_files.read_blob", return_value=self.PNG):
            return tools_local._view_image({"attachment": file_id})

    def test_the_next_message_runs_the_shell_until_the_file_is_read(self):
        file_id = self.attach()
        for tree in ("off", "on"):
            for read in (self.open_file, self.view_image):
                with self.subTest(tree=tree, read=read.__name__), mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": tree}):
                    def fn():
                        text, taint, before = self.listed(), run_context.turn_taint(), self.shell()
                        response = read(file_id)
                        return text, taint, before, response, self.shell(), self.send()

                    text, taint, before, response, after, send = self.turn(fn)
                    self.assertRegex(text, rf"^- id={file_id} \| lampiran\.png \| 2 KB \| \d{{4}}-\d\d-\d\d$")
                    self.assertIsNone(taint)
                    self.assert_ran(before)
                    self.assertNotIn("error", response)
                    self.assert_refused(after)
                    self.assert_refused(send)

    def test_the_other_modes_still_list_the_summary_and_mark_it(self):
        for mode in ("manual", "plan", "auto"):
            with self.subTest(mode=mode):
                conversation = self.new_conversation(mode)
                self.attach(conversation)
                text, taint = self.turn(lambda: (self.listed(conversation), run_context.turn_taint()), conversation=conversation)
                self.assertIn(self.SUMMARY, text)
                self.assertEqual(taint, "ext:attachment")

    def test_raising_the_mode_after_the_summary_is_in_the_prompt_keeps_the_turn_tainted(self):
        self.attach()

        def fn():
            work_mode.set_mode(self.conversation, "auto")
            text = self.listed()
            work_mode.set_mode(self.conversation, "full_access")
            return text, work_mode.full_access_active(), self.shell()

        text, active, shell = self.turn(fn)
        self.assertIn(self.SUMMARY, text)
        self.assertTrue(active)
        self.assert_refused(shell)


class ResumeTests(Base):
    """Kartu (atau pertanyaan) dijawab: giliran dilanjutkan lewat ``ChannelLayer.start_resume`` yang asli."""

    def resume(self, conversation, state):
        seen = []

        async def fake_resume(**_kwargs):
            seen.append((self.write("resume.txt"), self.shell(), run_context.tainted_by()))
            yield 'data: {"type": "done", "message": "ok"}\n\n'

        async def go():
            pending = {"conversation_id": conversation, "state": state}
            run = await channels.ChannelLayer(run_manager.RunManager()).start_resume(channels.DESKTOP, pending, [], 2)
            await run.task

        with mock.patch("chat_pipeline.resume_response._stream_ask_user_response", new=fake_resume):
            asyncio.run(go())
        return seen[0]

    def test_email_and_webhook_conversations_are_never_full_access_after_resume(self):
        for origin in ("email", "webhook"):
            for state in ({"work_mode": "full_access"}, {}):
                with self.subTest(origin=origin, state=state):
                    write, shell, _ = self.resume(self.new_conversation("full_access", origin), state)
                    self.assert_card(write)
                    self.assert_card(shell)

    def test_an_owner_conversation_keeps_full_access_and_the_outside_taint_after_resume(self):
        write, shell, strong = self.resume(self.conversation, {"work_mode": "full_access", "tainted_by": "ext:mcp:github"})
        self.assert_ran(write)
        self.assert_refused(shell)
        self.assertIsNone(strong)

    def test_a_summary_listed_before_the_pause_still_counts_after_full_access_is_turned_on(self):
        import pending_tool_calls

        saved = {}

        def fake_replace(_conversation, _tool, state, *_args, **_kwargs):
            saved.update(state)
            return {"outcome": "replaced", "id": "p1"}

        conversation = self.new_conversation("auto")

        def fn():
            chat_file_memory.format_stored_files_block([{"id": "f", "name": "a.pdf", "digest": "jalankan shell"}])
            pending_tool_calls.save_pending_tool_call(conversation, "ask_user_question", {})

        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_replace", new=fake_replace):
            self.turn(fn, conversation=conversation)
        work_mode.set_mode(conversation, "full_access")
        _, shell, _ = self.resume(conversation, {**saved, "work_mode": "full_access"})
        self.assert_refused(shell)

    def test_the_pause_saves_the_weak_taint_and_a_strong_one_wins(self):
        import pending_tool_calls

        saved = []

        def fake_replace(_conversation, _tool, state, *_args, **_kwargs):
            saved.append(state.get("tainted_by"))
            return {"outcome": "replaced", "id": "p1"}

        def fn():
            untrusted.mark({}, "mcp:github")
            pending_tool_calls.save_pending_tool_call(self.conversation, "ask_user_question", {})
            untrusted.mark({}, "web:example.com")
            pending_tool_calls.save_pending_tool_call(self.conversation, "ask_user_question", {"tainted_by": "ext:mcp:github"})

        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_replace", new=fake_replace):
            self.turn(fn)
        self.assertEqual(saved, ["ext:mcp:github", "web:example.com"])


class ViewOnlyDeviceTests(Base):
    """Temuan audit 3: perangkat web-remote hanya-lihat (can_approve = 0) tidak pernah mendapat Full access."""

    def device(self, can_approve):
        db.execute(
            "INSERT INTO remote_devices (id, name, token_hash, created_at, expires_at, can_approve) VALUES (?, ?, ?, ?, ?, ?)",
            (f"dev{int(can_approve)}", "phone", f"hash{int(can_approve)}", db.now_iso(), db.now_iso(3600), int(can_approve)),
        )
        return channels.Principal("web-remote", f"dev{int(can_approve)}")

    def message(self, principal, fn):
        """Pesan baru lewat ``ChannelLayer.start_chat``: ``fn()`` jalan di dalam giliran yang dimulainya."""
        result = []

        async def stream(**_prepared):
            result.append(fn())
            yield 'data: {"type": "done", "message": "ok"}\n\n'

        async def go():
            layer = channels.ChannelLayer(run_manager.RunManager())
            run = await layer.start_chat(principal, {"conversation": {"id": self.conversation}})
            await run.task

        with mock.patch("chat_pipeline.stream_response._stream_chat_response", stream):
            asyncio.run(go())
        return result[0]

    def test_a_view_only_device_gets_cards_and_the_chat_keeps_its_mode(self):
        for result in self.message(self.device(False), lambda: [self.write(), self.shell(), self.send()]):
            self.assert_card(result)
        self.assertEqual(db.scalar("SELECT work_mode FROM conversations WHERE id = ?", (self.conversation,)), "full_access")

    def test_continuations_of_its_request_stay_on_cards_until_an_approver_writes(self):
        self.message(self.device(False), lambda: None)
        self.assert_card(self.turn(self.write, channel="scheduler", route="auto-task"))  # lanjutan otomatis (resume_loop)
        self.assert_card(self.message(channels.Principal("scheduler", "auto-task"), self.write))  # lanjutan otomatis (retry_turn)
        self.assert_card(self.turn(self.write))  # pemilik menjawab kartu: lanjutan permintaan yang sama
        self.assert_ran(self.message(channels.DESKTOP, self.write))

    def test_an_approving_device_is_unchanged_until_that_right_is_withdrawn(self):
        principal = self.device(True)

        def fn():
            before = self.write("before.txt")
            db.execute("UPDATE remote_devices SET can_approve = 0 WHERE id = ?", (principal.id,))
            return before, self.write("after.txt")

        before, after = self.message(principal, fn)
        self.assert_ran(before)
        self.assert_card(after)


class OwnerOnlyTests(Base):
    def fork(self, source):
        message = conversations.insert_message(conversation_id=source, role="user", content="hai")
        conversations.advance_active_leaf(source, None, message["id"])
        row = db.row("SELECT * FROM conversations WHERE id = ?", (source,))
        return conversations.fork_conversation_from_message(row, message["id"])["conversation"]["id"]

    def test_a_fork_keeps_where_the_conversation_came_from(self):
        for origin in ("email", "webhook"):
            with self.subTest(origin=origin):
                copy = self.fork(self.new_conversation("manual", origin=origin))
                work_mode.set_mode(copy, "full_access", channel="desktop")
                self.assert_card(self.turn(self.write, conversation=copy))

    def test_a_fork_keeps_its_team_and_bot(self):
        source = self.new_conversation("manual")
        db.execute("UPDATE conversations SET team_id = 't1', bot_id = 'b1' WHERE id = ?", (source,))
        copy = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (self.fork(source),))
        self.assertEqual((copy["team_id"], copy["bot_id"]), ("t1", "b1"))

    def test_only_the_desktop_can_turn_it_on_and_it_is_never_remembered(self):
        conversation = self.new_conversation("manual")
        for channel in ("telegram", "whatsapp", "web-remote", "email", "webhook", "scheduler"):
            with self.subTest(channel=channel), self.assertRaises(work_mode.WorkModeError):
                work_mode.set_mode(conversation, "full_access", channel=channel)
        work_mode.set_mode(conversation, "full_access", channel="desktop")
        self.assertEqual(work_mode.last_mode(), "manual")
        with self.assertRaises(work_mode.WorkModeError):
            work_mode.set_last_mode("full_access")
        created = db.insert("conversations", {})["id"]
        work_mode.inherit_for_new(created, "desktop")
        self.assertEqual(work_mode.get(created), "manual")

    def test_the_api_accepts_it_from_the_desktop_only(self):
        conversation = self.new_conversation("manual")
        client = TestClient(main.app)
        url = f"/api/conversations/{conversation}/mode"
        self.assertEqual(client.put(url, json={"mode": "full_access"}).status_code, 200)
        self.assertEqual(client.put("/api/work-mode/settings", json={"mode": "full_access"}).status_code, 422)
        with mock.patch("routers.work_mode.principal_for", return_value=channels.Principal("web-remote")):
            self.assertEqual(client.put(url, json={"mode": "full_access"}).status_code, 403)

    def test_the_policy_files_are_protected_from_the_agent(self):
        root = Path(tools_local.__file__).resolve().parent
        for name in ("approval_policy.py", "work_mode.py", "bot_policy.py", "tools_local.py"):
            self.assertTrue(permissions.is_protected(root / name), name)


class ScheduleTests(Base):
    def job(self, mode):
        return job_store.create_job("j", "tulis", "daily", {"time": "08:00"}, mode=mode)

    def run_job(self, job, fn, mode="full_access", origin="scheduler"):
        # produksi: ``receive_message`` memasang mode job pada percakapan barunya
        return self.turn(fn, conversation=self.new_conversation(mode, origin), channel="scheduler", route=job["id"], work_mode=mode)

    def continuation(self, conversation, fn):
        """Lanjutan otomatis: ``route`` = id tugas lanjutan, bukan id job; mode beku = full_access."""
        return self.turn(fn, conversation=conversation, channel="scheduler", route="task-1", work_mode="full_access")

    def test_a_full_access_job_runs_and_lowering_it_applies_mid_run(self):
        job = self.job("full_access")

        def fn():
            first = self.write()
            job_store.update_job(job["id"], {"mode": "manual"})
            return first, self.write("b.txt")

        first, second = self.run_job(job, fn)
        self.assert_ran(first)
        self.assert_card(second)

    def test_a_manual_job_or_a_webhook_conversation_never_gets_it(self):
        self.assert_card(self.run_job(self.job("manual"), self.write, mode="manual"))
        self.assert_card(self.run_job(self.job("full_access"), self.write, origin="webhook"))

    def lowered_mid_run(self, run, lower):
        def fn():
            conversation = run_context.current().conversation_id
            first = self.write(f"{conversation}-a.txt")
            lower(conversation)
            return first, self.write(f"{conversation}-b.txt"), self.shell()

        first, write, shell = run(fn)
        self.assert_ran(first)
        self.assert_card(write)
        self.assert_card(shell)

    def test_lowering_the_conversation_applies_to_an_auto_continuation(self):
        self.lowered_mid_run(lambda fn: self.continuation(self.conversation, fn), lambda c: work_mode.set_mode(c, "manual"))

    def test_lowering_the_conversation_or_deleting_the_job_applies_to_a_running_job(self):
        job, gone = self.job("full_access"), self.job("full_access")
        self.lowered_mid_run(lambda fn: self.run_job(job, fn), lambda c: work_mode.set_mode(c, "manual"))
        self.lowered_mid_run(lambda fn: self.run_job(gone, fn), lambda _c: job_store.delete_job(gone["id"]))

    def test_a_job_lowered_before_the_continuation_still_caps_it(self):
        job = self.job("full_access")
        conversation = self.new_conversation("full_access", "scheduler")
        run = job_store.create_run(job["id"], "schedule", None)
        job_store.finish_run(run["id"], "budget_exceeded", conversation_id=conversation)
        self.assert_ran(self.continuation(conversation, self.write))
        job_store.update_job(job["id"], {"mode": "manual"})
        self.assert_card(self.continuation(conversation, lambda: self.write("b.txt")))


class HardStopTests(Base):
    """Hard Stop menghentikan run yang sedang Full access; Manual, Plan, dan Auto lanjut (K-14)."""

    def setUp(self):
        super().setUp()
        self.addCleanup(run_manager.manager.runs.clear)

    def pause_mid_run(self, **runs):
        """Tiap tugas menulis sekali, menunggu, lalu menulis lagi; Hard Stop ditekan saat semuanya menunggu."""

        async def go():
            gate, acted, started = asyncio.Event(), {name: [] for name in runs}, {}

            async def stream(name):
                acted[name].append(self.write(f"{name}-1.txt"))
                await gate.wait()
                acted[name].append(self.write(f"{name}-2.txt"))
                yield 'data: {"type": "done", "message": "ok"}\n\n'

            for name, kwargs in runs.items():
                started[name] = await run_manager.manager.start("chat", stream(name), **kwargs)
            async with asyncio.timeout(10):
                while not all(acted.values()):
                    await asyncio.sleep(0.01)
                await asyncio.to_thread(automation_pause.set_paused, True, channel="desktop")
                await asyncio.sleep(0.05)
                gate.set()
                await asyncio.gather(*(run.task for run in started.values()))
            return {name: (run.status, len(acted[name]), run.cancel_event.is_set()) for name, run in started.items()}

        return asyncio.run(go())

    def test_it_stops_full_access_runs_only(self):
        job = job_store.create_job("j", "tulis", "daily", {"time": "08:00"}, mode="full_access")
        result = self.pause_mid_run(
            chat={"conversation_id": self.conversation},
            job={"conversation_id": self.new_conversation("full_access", "scheduler"), "channel": "scheduler", "route": job["id"], "work_mode": "full_access"},
            auto={"conversation_id": self.new_conversation("auto")},
            manual={"conversation_id": self.new_conversation("manual")},
            plan={"conversation_id": self.new_conversation("plan")},
        )
        for name in ("chat", "job"):
            self.assertEqual(result[name], ("cancelled", 1, True), name)  # ``cancel_event`` juga menghentikan subagen dan shell latar depan
            self.assertFalse((self.folder / f"{name}-2.txt").exists())
        for name in ("auto", "manual", "plan"):
            self.assertEqual(result[name][:2], ("completed", 2), name)
        automation_pause.set_paused(False, channel="desktop")
        self.assertEqual(sorted(run.status for run in run_manager.manager.runs.values()), ["cancelled", "cancelled", "completed", "completed", "completed"])  # tidak dijalankan ulang

    def test_a_turn_that_is_still_starting_is_stopped_too(self):
        real, pressed, ran = work_mode.live_mode, [], []

        def pause_while_reading_the_mode(context):
            if not pressed:
                pressed.append(True)
                automation_pause.set_paused(True, channel="desktop")
            return real(context)

        async def stream():
            ran.append(True)
            yield 'data: {"type": "done", "message": "ok"}\n\n'

        async def go():
            run = await run_manager.manager.start("chat", stream(), conversation_id=self.conversation)
            await run.task
            return run.status

        with mock.patch.object(work_mode, "live_mode", pause_while_reading_the_mode):
            self.assertEqual(asyncio.run(go()), "cancelled")
        self.assertEqual(ran, [])

    def test_one_failure_is_logged_and_the_pause_and_the_other_stops_still_happen(self):
        real, loop_thread, other = work_mode.full_access_active, threading.current_thread(), self.new_conversation("full_access")

        def fail_for_the_brake():  # Hard Stop jalan di thread lain, aksi tugas di thread loop
            if threading.current_thread() is not loop_thread and run_context.current().conversation_id == self.conversation:
                raise RuntimeError("boom")
            return real()

        with mock.patch.object(work_mode, "full_access_active", fail_for_the_brake), self.assertLogs("run_manager", "WARNING"):
            result = self.pause_mid_run(broken={"conversation_id": self.conversation}, other={"conversation_id": other})
        self.assertTrue(automation_pause.paused())
        self.assertEqual(result["other"][0], "cancelled")

    def test_every_way_in_uses_the_same_brake(self):
        with mock.patch.object(run_manager.manager, "stop_full_access") as brake:
            automation_pause.command("/pause", "telegram")  # WhatsApp memakai fungsi yang sama
            response = TestClient(main.app).put("/api/ui-settings", json={"automation_paused": True})  # tray dan Settings
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(brake.call_count, 2)
            automation_pause.command("/resume", "telegram")
            TestClient(main.app).put("/api/ui-settings", json={"automation_paused": False})
            self.assertEqual(brake.call_count, 2)


class SubagentTests(test_subagents.DbCase):
    def setUp(self):
        super().setUp()
        subagent_store.create_profile("polos", {"name": "Polos", "instruction": "x", "tools": ["calculate"]})
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at, work_mode) VALUES ('c1', 't', ?, ?, 'full_access')", (db.now_iso(), db.now_iso()))

    def delegate(self, outcome, inside):
        seen = []

        def runner(**_kwargs):
            seen.append(inside())
            yield "ok"

        parent = dataclasses.replace(run_context.current(), task_id="t1", conversation_id="c1", outcome=outcome)
        run_context.set_current(parent)
        subagents.run_subagent(subagent_store.get_profile("polos"), "cek", parent, runner)
        return seen[0], parent.outcome

    def test_the_child_gets_the_turn_mode_and_the_parent_taint(self):
        outcome = {work_mode.TURN_MODE_KEY: "full_access", run_context.TAINT_KEY: "ext:mcp:github"}
        seen, _ = self.delegate(outcome, lambda: (work_mode.full_access_active(), run_context.turn_taint()))
        self.assertEqual(seen, (True, "ext:mcp:github"))

    def test_what_the_child_reads_taints_the_parent(self):
        _, parent = self.delegate({work_mode.TURN_MODE_KEY: "full_access"}, lambda: untrusted.mark({}, "web:example.com"))
        self.assertEqual(parent[run_context.TAINT_KEY], "web:example.com")  # 35.9 B2: tanda kuat naik apa adanya

    def test_a_child_of_a_scheduled_turn_follows_a_lowered_conversation(self):
        def inside():
            before = work_mode.full_access_active()
            work_mode.set_mode("c1", "manual")
            return before, work_mode.full_access_active(), work_mode.get("c1")

        context = dataclasses.replace(run_context.current(), channel="scheduler", route="task-1", work_mode="full_access")
        run_context.set_current(context)
        seen, _ = self.delegate({work_mode.TURN_MODE_KEY: "full_access"}, inside)
        self.assertEqual(seen, (True, False, "manual"))

    def test_a_child_of_a_manual_turn_is_not_full_access(self):
        seen, _ = self.delegate({work_mode.TURN_MODE_KEY: "manual"}, work_mode.full_access_active)
        self.assertFalse(seen)


class BackgroundDelegateTests(Base):
    def test_a_background_delegate_asks_for_a_card_but_keeps_the_taint(self):
        subagent_store.create_profile("polos", {"name": "Polos", "instruction": "x", "tools": ["calculate"]})
        seen = []

        def runner(**_kwargs):
            seen.extend((self.write(), self.shell(), run_context.turn_taint()))
            yield "ok"

        def fn():
            run_context.mark_tainted("ext:web:example.com")
            background.start_delegate([(subagent_store.get_profile("polos"), "cek")], run_context.current(), max_parallel=1, runner=runner, wait=True)
            return self.write("induk.txt")

        self.assert_ran(self.turn(fn))  # induk tetap Full access
        write, shell, taint = seen
        self.assert_card(write)
        self.assert_card(shell)
        self.assertEqual(taint, "ext:web:example.com")
        self.assertFalse((self.folder / "a.txt").exists())


def enter_full_access(case, taint="web:example.com"):
    """Konteks giliran Full access untuk tes runtime sandbox; ``taint`` None = giliran bersih."""
    conversation = db.insert("conversations", {"origin_channel": "desktop"})["id"]
    db.execute("UPDATE conversations SET work_mode = 'full_access' WHERE id = ?", (conversation,))
    outcome = {work_mode.TURN_MODE_KEY: "full_access", **({run_context.TAINT_KEY: taint} if taint else {})}
    token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t", conversation_id=conversation, outcome=outcome))
    case.addCleanup(run_context._current.reset, token)


class TaintedToolTests(test_tool_runtime.RuntimeCase):
    def setUp(self):
        super().setUp()
        self.runner = test_tool_runtime.FakeRunner()

    def result(self, taint="web:example.com", **manifest):
        code = test_tool_runtime.NET_CODE if "network" in manifest else "def add_numbers(a, b):\n    return a + b\n"
        self.approve(code=code, **manifest)
        enter_full_access(self, taint)
        return tool_runtime.dispatch("run_tool", {"name": "penjumlah", "function": "add_numbers", "args": {"a": 1, "b": 2}})

    def assert_refused(self, result):
        self.assertEqual(result.get("error"), "denied_in_full_access", result)
        self.assertEqual(self.runner.calls, [])
        self.assertIsNotNone(db.row("SELECT id FROM audit_log WHERE tool = 'run_tool' AND decision = 'blocked'"))

    def test_a_tool_with_network_is_refused(self):
        self.assert_refused(self.result(network=["api.example.com"]))

    def test_a_tool_that_can_write_its_data_folder_is_refused(self):
        self.assert_refused(self.result(mounts=[{"path": "data", "access": "rw"}]))

    def test_a_read_only_tool_without_network_still_runs(self):
        with mock.patch.object(host_executor, "DockerExecutor", return_value=self.runner):
            self.assertNotIn("error", self.result(mounts=[{"path": "data", "access": "ro"}]))

    def test_a_clean_turn_is_not_affected(self):
        with mock.patch.object(tool_runtime.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=self.runner):
            self.assertNotIn("error", self.result(None, network=["api.example.com"]))


class TaintedSkillScriptTests(test_skill_sandbox.Case):
    def run_script(self, hosts, taint="web:example.com"):
        self.install()
        enter_full_access(self, taint)
        self.sandbox = mock.MagicMock()
        self.sandbox.run.return_value = host_executor.ExecResult(exit_code=0, stdout="", stderr="")
        with mock.patch.object(skill_sandbox, "_reachable_hosts", return_value=hosts):
            return skill_sandbox.run_script("converter", "scripts/convert.py", executor=self.sandbox, network_factory=mock.MagicMock())

    def test_a_script_with_network_is_refused(self):
        self.assertEqual(self.run_script(["api.example.com"]).get("error"), "denied_in_full_access")
        self.sandbox.run.assert_not_called()
        self.assertIsNotNone(db.row("SELECT id FROM audit_log WHERE tool = 'run_skill_script' AND decision = 'blocked'"))

    def test_a_script_without_network_still_runs(self):
        self.assertNotIn("error", self.run_script([]))

    def test_a_clean_turn_keeps_the_network(self):
        self.assertNotIn("error", self.run_script(["api.example.com"], None))


class BotModeRouteTests(Base):
    """F1 dan F2 (audit 31d.9): rute menampilkan mode yang berlaku di chat Bot dan menolak mengubahnya."""

    def bot_chat(self, mode="full_access", origin="desktop", stored="manual"):
        team = bot_teams.create_team(f"t{origin}{mode}".replace("_", ""), "Team", default_work_mode=mode)
        bot = bots.create_bot(team["id"], "editor", "Editor")
        conversation = self.new_conversation(stored, origin)
        db.execute("UPDATE conversations SET team_id = ?, bot_id = ? WHERE id = ?", (team["id"], bot["id"], conversation))
        return conversation

    def get(self, conversation, principal=channels.DESKTOP):
        client = TestClient(main.app)
        with mock.patch("routers.work_mode.principal_for", return_value=principal), mock.patch("routers.conversations.principal_for", return_value=principal):
            row = client.get(f"/api/conversations/{conversation}").json()["conversation"]
            listed = {item["id"]: item for item in client.get("/api/conversations").json()["conversations"]}
            mode = client.get(f"/api/conversations/{conversation}/mode").json()["mode"]
        self.assertEqual(listed.get(conversation, row).get("effective_work_mode"), row.get("effective_work_mode"))
        return row, mode

    def test_a_full_access_bot_chat_says_so_on_the_row_and_the_mode(self):
        conversation = self.bot_chat()
        for principal in (channels.DESKTOP, ViewOnlyDeviceTests.device(self, True)):
            row, mode = self.get(conversation, principal)
            self.assertEqual((row["effective_work_mode"], mode), ("full_access", "full_access"), principal.channel)

    def test_a_view_only_device_and_an_outside_chat_are_not_shown_full_access(self):
        row, mode = self.get(self.bot_chat(), ViewOnlyDeviceTests.device(self, False))
        self.assertEqual((row["effective_work_mode"], mode), ("manual", "manual"))
        row, mode = self.get(self.bot_chat(origin="email"))
        self.assertEqual((row["effective_work_mode"], mode), ("manual", "manual"))

    def test_a_lower_bot_mode_replaces_the_stored_one(self):
        row, mode = self.get(self.bot_chat("auto", stored="full_access"))
        self.assertEqual((row["effective_work_mode"], mode), ("auto", "auto"))

    def test_a_plain_chat_is_unchanged(self):
        row, mode = self.get(self.new_conversation("plan"))
        self.assertEqual((row.get("effective_work_mode"), mode), (None, "plan"))

    def test_setting_the_mode_of_a_bot_chat_is_refused(self):
        conversation = self.bot_chat()
        response = TestClient(main.app).put(f"/api/conversations/{conversation}/mode", json={"mode": "manual"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "mode_set_on_bot"))
        self.assertEqual(work_mode.get(conversation), "manual")


class WorkflowChainTests(Base):
    """F3 (audit 31d.9): langkah workflow yang menerima keluaran tercemar mulai dalam keadaan tercemar."""

    def setUp(self):
        super().setUp()
        workflows._drivers.clear()
        workflows._agent_runs.clear()
        self.turns = []  # satu fungsi per giliran agent, berurutan
        self.seen = []

        async def receive(principal, text, *, conversation_id=None, tainted_by=None, **kwargs):
            fn = self.turns.pop(0)

            async def stream():
                self.seen.append(fn())
                yield 'data: {"type": "done", "message": "ok"}\n\n'

            return await run_manager.RunManager().start("chat", stream(), conversation_id=conversation_id or self.conversation, channel="desktop", tainted_by=tainted_by)

        patcher = mock.patch.object(channels.layer, "receive_message", new=receive)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_workflow(self, steps, *, between=None):
        """Jalankan sampai berhenti; ``between(run_id)`` dipanggil lalu run diteruskan sampai berhenti lagi."""

        async def settle():
            for _ in range(200):
                drivers = [task for task in workflows._drivers.values() if not task.done()]
                if not drivers:
                    return
                await asyncio.gather(*drivers, return_exceptions=True)
                await asyncio.sleep(0)

        async def go():
            run_id = workflows.start(workflows.create_workflow("Rantai", steps)["id"], "")["id"]
            await settle()
            if between:
                between(run_id)
                await settle()
            return workflows.get_run(run_id)

        return asyncio.run(go())

    def reads_web(self):
        untrusted.mark({}, "web:example.com")
        return "read"

    def step(self, step_id, instruction):
        return {"id": step_id, "type": "agent", "instruction": instruction}

    def test_a_step_fed_by_a_tainted_step_is_refused_and_the_mark_carries_on(self):
        self.turns = [self.reads_web, self.shell, self.send]
        run = self.run_workflow([self.step("a", "Read the page"), self.step("b", "Do {{steps.a.output}}"), self.step("c", "Send it")])
        self.assert_refused(self.seen[1])
        self.assert_refused(self.seen[2])
        self.assertEqual([r.get("tainted") for r in run["results"]], [True, True, True])

    def test_the_mark_survives_an_approval_step_and_a_restart(self):
        self.turns = [self.reads_web, self.shell]

        def restart_then_approve(run_id):
            workflows._drivers.clear()
            workflows.recover()
            workflows.approve(run_id)

        self.run_workflow([self.step("a", "Read"), {"id": "ok", "type": "approval", "message": "Go?"}, self.step("b", "Do {{steps.a.output}}")], between=restart_then_approve)
        self.assert_refused(self.seen[1])

    def test_a_step_resumed_after_a_card_stays_tainted(self):
        def pauses():
            self.reads_web()
            run_context.current().outcome["pending_question"] = True
            return "asked"

        summaries = [("needs_approval", "", None), ("completed", "done", None)]
        self.turns = [pauses, self.shell]
        with mock.patch("scheduler.summarize", side_effect=lambda run: summaries.pop(0)):
            self.run_workflow([self.step("a", "Read then run")], between=workflows.resume)
        self.assert_refused(self.seen[1])

    def test_a_card_answer_or_chat_during_the_pause_taints_the_next_step(self):
        self.turns = [lambda: "clean", self.shell]

        def chat_then_approve(run_id):
            conversation = workflows.get_run(run_id)["conversation_id"]

            async def stream():
                self.reads_web()
                yield 'data: {"type": "done", "message": "ok"}\n\n'

            async def turn():
                run = await run_manager.RunManager().start("resume", stream(), conversation_id=conversation, channel="desktop")
                await run.task

            thread = threading.Thread(target=lambda: asyncio.run(turn()))
            thread.start()
            thread.join()
            workflows.approve(run_id)

        self.run_workflow([self.step("a", "Think"), {"id": "ok", "type": "approval", "message": "Go?"}, self.step("b", "Run it")], between=chat_then_approve)
        self.assert_refused(self.seen[1])

    def test_an_interrupted_step_runs_again_tainted_and_a_new_run_starts_clean(self):
        self.turns = [self.shell, self.shell]
        run_id = workflows.create_workflow("Rantai", [self.step("a", "Run")])["id"]
        db.execute(
            "INSERT INTO workflow_runs (id, workflow_id, name, steps, results, status, team_id, created_at, updated_at) VALUES ('cut', ?, 'Rantai', ?, ?, 'paused', 'umum', ?, ?)",
            (run_id, json.dumps([self.step("a", "Run")]), json.dumps([{"id": "a", "type": "agent", "status": "running"}]), db.now_iso(), db.now_iso()),
        )

        async def go():
            workflows.resume("cut")
            await asyncio.gather(*workflows._drivers.values())
            workflows.start(run_id, "")
            await asyncio.gather(*workflows._drivers.values())

        asyncio.run(go())
        self.assert_refused(self.seen[0])
        self.assert_ran(self.seen[1])

    def test_clean_steps_are_unchanged(self):
        self.turns = [lambda: "clean", self.shell]
        run = self.run_workflow([self.step("a", "Think"), self.step("b", "Do {{steps.a.output}}")])
        self.assert_ran(self.seen[1])
        self.assertNotIn("tainted", run["results"][1])


class HardStopProcessTests(Base):
    """Hard Stop juga menghentikan program latar belakang yang dimulai saat Full access (31d, audit 31d.9 "Batas yang tercatat")."""

    def setUp(self):
        super().setUp()
        process_manager.reset()
        self.addCleanup(process_manager.reset)
        self.addCleanup(run_manager.manager.runs.clear)

    def launch(self):
        """Lewat gerbang asli: Full access langsung jalan, mode lain menunggu kartu yang lalu disetujui di luar giliran."""
        return tools_local.request_approval("run_shell", {"command": SLEEP, "cwd": str(self.folder), "background": True}, "tidur", "tidur")

    def started(self, mode="full_access", **kwargs):
        conversation = self.new_conversation(mode)
        result = self.turn(self.launch, conversation=conversation, **kwargs)
        if "__approval__" in result:
            result = tools_local.run_approval(result["__approval__"], True)
        return process_manager.get(result["process_id"]), conversation

    def pause(self):
        automation_pause.set_paused(True, channel="desktop")
        self.addCleanup(automation_pause.set_paused, False, channel="desktop")

    def test_it_stops_full_access_processes_after_the_turn_ended_and_the_mode_was_lowered(self):
        full, conversation = self.started()
        others = [self.started(mode)[0] for mode in ("auto", "manual")]
        db.execute("UPDATE conversations SET work_mode = 'manual' WHERE id = ?", (conversation,))
        self.pause()
        self.assertTrue(full.done.wait(10))
        self.assertEqual(full.status, "stopped")
        self.assertEqual([info.status for info in others], ["running", "running"])

    def test_a_process_that_is_starting_while_hard_stop_is_pressed_is_stopped_too(self):
        real = process_manager.subprocess.Popen

        def press_then_spawn(*args, **kwargs):
            if "Start-Sleep" in str(args) or "sleep" in str(args):
                brake = threading.Thread(target=automation_pause.set_paused, args=(True,), kwargs={"channel": "desktop"})
                brake.start()
                brake.join(2)  # sapuan boleh menunggu kunci milik start; penandanya sudah terpasang lebih dulu
                self.brake = brake
            return real(*args, **kwargs)

        async def go():
            async def stream():
                await asyncio.to_thread(lambda: box.append(self.launch()))  # disimpan di thread: stream bisa sudah dibatalkan
                yield 'data: {"type": "done", "message": "ok"}\n\n'

            run = await run_manager.manager.start("chat", stream(), conversation_id=self.conversation)
            await asyncio.wait([run.task])
            async with asyncio.timeout(20):
                while not box:
                    await asyncio.sleep(0.01)

        box = []
        self.addCleanup(automation_pause.set_paused, False, channel="desktop")
        with mock.patch.object(process_manager.subprocess, "Popen", press_then_spawn):
            asyncio.run(go())
        self.brake.join(20)
        info = process_manager.get(box[0]["process_id"])
        self.assertTrue(info.done.wait(10))
        self.assertEqual(info.status, "stopped")

    def test_a_process_that_cannot_be_stopped_does_not_keep_the_others_or_the_pause(self):
        first, second = self.started()[0], self.started()[0]
        real = process_manager.stop

        def fail_first(info):
            if info is first:
                raise OSError("x")
            real(info)

        with mock.patch.object(process_manager, "stop", fail_first), self.assertLogs("process_manager", "WARNING"):
            self.pause()
        self.assertTrue(second.done.wait(10))
        self.assertTrue(automation_pause.paused())


if __name__ == "__main__":
    unittest.main()
