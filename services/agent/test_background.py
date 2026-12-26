"""Tugas latar (15.5-f): `/bg` (sesi agent di percakapan baru) dan `delegate` background; hasil ke percakapan, notifikasi, dan Inbox."""

import asyncio
import threading
import time
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import background
import main
import run_context
import subagents
from routers import inbox as inbox_router
from store import audit, chat_data, db
from store import subagents as subagent_store
from test_subagents import task


def make_run(run_id="run-1", conversation_id="conv-bg", status="completed"):
    async def finished():
        return None

    task = None
    return SimpleNamespace(id=run_id, conversation_id=conversation_id, task=task, status=status, frames=[])


class BgCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        background._cancel_events.clear()
        summarize = mock.patch("scheduler.summarize", return_value=("completed", "Laporan selesai.", None))
        self.summarize = summarize.start()
        self.addCleanup(summarize.stop)
        self.started = []

    def start_run(self, run=None):
        async def fake(instruction, **_scope):
            self.started.append(instruction)
            return run or make_run(f"run-{len(self.started)}", f"conv-{len(self.started)}")

        return fake

    def start(self, instruction="Rangkum catatan rapat minggu ini", source="c-source", run=None):
        async def scenario():
            row = await background.start_bg(instruction, source, start_run=self.start_run(run))
            await asyncio.gather(*background._watchers)
            return row

        return asyncio.run(scenario())

    def notifications(self):
        return db.rows("SELECT channel, event, title, body FROM notifications ORDER BY id")


class BgTests(BgCase):
    def test_a_bg_task_starts_a_session_and_records_where_the_result_lives(self):  # C13-16
        row = self.start()
        self.assertEqual(self.started, ["Rangkum catatan rapat minggu ini"])
        stored = background.get(row["id"])
        self.assertEqual((stored["kind"], stored["task_id"], stored["conversation_id"], stored["source_conversation_id"]), ("bg", "run-1", "conv-1", "c-source"))
        self.assertEqual(stored["status"], "completed")
        self.assertIsNotNone(stored["finished_at"])

    def test_finishing_notifies_on_history_and_desktop_with_the_result(self):  # C13-16
        self.start()
        rows = self.notifications()
        self.assertEqual([(r["channel"], r["event"]) for r in rows], [("history", "completed"), ("desktop", "completed")])
        self.assertIn("Background task finished: Rangkum catatan", rows[0]["title"])
        self.assertEqual(rows[0]["body"], "Laporan selesai.")

    def test_waiting_for_approval_and_failure_have_their_own_status_and_event(self):  # C13-16
        self.summarize.return_value = ("needs_approval", None, "needs_approval")
        waiting = self.start("Hapus berkas lama")
        self.assertEqual(background.get(waiting["id"])["status"], "needs_approval")
        self.assertEqual(self.notifications()[0]["event"], "needs_approval")
        self.summarize.return_value = ("failed", None, "boom")
        failed = self.start("Tugas yang gagal")
        self.assertEqual((background.get(failed["id"])["status"], background.get(failed["id"])["error"]), ("failed", "boom"))

    def test_invalid_instructions_are_refused_before_anything_starts(self):  # C13-16
        for text in ("", "   ", "x" * (background.MAX_INSTRUCTION + 1)):
            with self.assertRaises(background.BackgroundError) as caught:
                self.start(text)
            self.assertEqual(caught.exception.status, 422)
        self.assertEqual(self.started, [])

    def test_secrets_in_the_instruction_are_redacted_in_the_record(self):  # C13-16
        row = self.start("Pakai kunci sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA untuk deploy")
        self.assertNotIn("AAAAAAAAAAAAAAAAAAAA", background.get(row["id"])["instruction"])
        self.assertNotIn("AAAAAAAAAAAAAAAAAAAA", self.started[0])

    def test_at_most_three_run_at_once(self):  # C13-16
        for index in range(background.MAX_ACTIVE):
            db.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES (?, 'bg', 't', 'i', ?)", (f"r{index}", db.now_iso()))
        with self.assertRaises(background.BackgroundError) as caught:
            self.start()
        self.assertEqual((caught.exception.status, caught.exception.code), (409, "too_many_active"))
        self.assertEqual(self.started, [])

    def test_a_session_that_cannot_start_is_marked_failed_and_frees_the_slot(self):  # C13-16
        async def broken(_instruction):
            raise RuntimeError("detail rahasia")

        async def scenario():
            with self.assertRaises(background.BackgroundError) as caught:
                await background.start_bg("Tugas", None, start_run=broken)
            return caught.exception

        error = asyncio.run(scenario())
        self.assertEqual(error.status, 502)
        self.assertNotIn("rahasia", error.message)
        self.assertEqual(background.active_count(), 0)
        self.assertEqual(background.list_runs()[0]["status"], "failed")


class ManageTests(BgCase):
    def running(self, task_id="run-x"):
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, task_id, created_at) VALUES ('r1', 'bg', 'Judul', 'isi', ?, ?)", (task_id, db.now_iso()))

    def test_cancel_stops_the_underlying_run(self):  # C13-16
        self.running()
        with mock.patch("run_manager.manager.stop", return_value=True) as stop:
            row = background.cancel("r1")
        stop.assert_called_once_with("run-x")
        self.assertEqual(row["status"], "cancelled")

    def test_cancel_errors(self):  # C13-16
        with self.assertRaises(background.BackgroundError) as missing:
            background.cancel("nope")
        self.assertEqual(missing.exception.status, 404)
        self.running()
        db.execute("UPDATE background_runs SET status = 'completed'")
        with self.assertRaises(background.BackgroundError) as done:
            background.cancel("r1")
        self.assertEqual(done.exception.status, 409)

    def test_a_finished_task_cannot_be_overwritten_by_a_late_finish(self):  # C13-16
        self.running()
        background._finish("r1", "completed", conversation_id="c1")
        background._finish("r1", "failed", error="terlambat")
        self.assertEqual(background.get("r1")["status"], "completed")

    def test_backend_restart_marks_running_tasks_failed(self):  # C13-16
        self.running()
        self.assertEqual(background.mark_interrupted(), 1)
        self.assertEqual((background.get("r1")["status"], background.get("r1")["error"]), ("failed", "backend_restarted"))


class DelegateBackgroundTests(BgCase):
    def setUp(self):
        super().setUp()
        subagent_store.ensure_defaults()
        self.profile = subagents.resolve_profile(None)
        self.parent = run_context.RunContext(channel="desktop", task_id="parent-task", conversation_id="c-parent", cancel_event=threading.Event())

    def runner(self, text="Temuan: A, B, C.", pause=False, fail=False):
        def run(**kwargs):
            if fail:
                raise RuntimeError("model mati")
            if pause:
                yield text
                yield ("__paused__", "ask_user_question", {"questions": [{"question": "Izinkan menulis berkas?"}]}, {})
                return
            yield text

        return run

    def delegate(self, tasks, **kwargs):
        pairs = [(self.profile, instruction) for instruction in tasks]
        return background.start_delegate(pairs, self.parent, max_parallel=2, runner=self.runner(**kwargs), wait=True)

    def test_results_become_an_assistant_message_in_a_new_conversation(self):  # C13-16
        row = self.delegate(["Cari harga A", "Cari harga B"])
        stored = background.get(row["id"])
        self.assertEqual((stored["kind"], stored["status"], stored["source_conversation_id"]), ("delegate", "completed", "c-parent"))
        conversation = chat_data.get_conversation(stored["conversation_id"])
        self.assertTrue(conversation["title"].startswith("Background:"))
        messages = chat_data.list_messages(stored["conversation_id"])
        self.assertEqual([m["role"] for m in messages], ["assistant"])
        self.assertIn("Cari harga A", messages[0]["content"])
        self.assertIn("Temuan: A, B, C.", messages[0]["content"])
        self.assertEqual(self.notifications()[0]["event"], "completed")

    def test_the_end_of_the_parent_turn_does_not_cancel_the_background_helpers(self):  # C13-16
        self.parent.cancel_event.set()  # induk selesai: Run Manager menyetel event ini
        row = self.delegate(["Cari sesuatu"])
        self.assertEqual(background.get(row["id"])["status"], "completed")

    def test_a_helper_that_needs_approval_is_reported_not_executed(self):  # C13-16
        row = self.delegate(["Tulis laporan ke berkas"], pause=True)
        stored = background.get(row["id"])
        self.assertEqual(stored["status"], "needs_approval")
        text = chat_data.list_messages(stored["conversation_id"])[0]["content"]
        self.assertIn("did not run", text)
        self.assertIn("Izinkan menulis berkas?", text)

    def test_when_every_helper_fails_the_task_fails(self):  # C13-16
        row = self.delegate(["Satu", "Dua"], fail=True)
        self.assertEqual(background.get(row["id"])["status"], "failed")

    def test_the_active_limit_applies_to_helpers_too(self):  # C13-16
        for index in range(background.MAX_ACTIVE):
            db.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES (?, 'delegate', 't', 'i', ?)", (f"d{index}", db.now_iso()))
        with self.assertRaises(background.BackgroundError):
            self.delegate(["Satu lagi"])


class DelegateToolTests(BgCase):
    def setUp(self):
        super().setUp()
        subagent_store.ensure_defaults()

    def call(self, args, runner=None):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t-main", conversation_id="c-main", cancel_event=threading.Event()))
        try:
            return subagents.dispatch_delegate_tool_call("delegate", args, runner)[0]
        finally:
            run_context._current.reset(token)

    def runner(self):
        def run(**kwargs):
            yield "Hasil latar."

        return run

    def test_background_true_returns_at_once_and_the_result_arrives_later(self):  # C13-16
        result = self.call({"tasks": [task("Riset topik X")], "background": True}, self.runner())
        self.assertEqual((result["status"], result["tasks"]), ("started", 1))
        self.assertIn("Inbox", result["note"])
        for _ in range(100):
            if background.get(result["background_id"])["status"] != "running":
                break
            time.sleep(0.05)
        self.assertEqual(background.get(result["background_id"])["status"], "completed")

    def test_without_the_flag_delegate_still_waits_and_returns_the_results(self):  # C13-16
        result = self.call({"tasks": [task("Riset topik X")]}, self.runner())
        self.assertIn("results", str(result))
        self.assertEqual(background.list_runs(), [])

    def test_invalid_items_are_reported_as_rejected_and_nothing_starts_if_all_are_invalid(self):  # C13-16
        mixed = self.call({"tasks": [task(""), task("Valid")], "background": True}, self.runner())
        self.assertEqual(len(mixed["rejected"]), 1)
        for _ in range(100):  # tunggu thread latar selesai sebelum DB tes ditutup
            if background.active_count() == 0:
                break
            time.sleep(0.05)
        none = self.call({"tasks": [task("")], "background": True}, self.runner())
        self.assertNotEqual(none.get("status"), "started")

    def test_the_active_limit_is_an_error_for_the_agent(self):  # C13-16
        for index in range(background.MAX_ACTIVE):
            db.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES (?, 'bg', 't', 'i', ?)", (f"x{index}", db.now_iso()))
        self.assertEqual(self.call({"tasks": [task("Riset")], "background": True}, self.runner())["error"], "too_many_active")

    def test_the_declaration_offers_the_flag(self):  # C13-16
        properties = subagents.DELEGATE_DECL_BASE.parameters["properties"]
        self.assertEqual(properties["background"]["type"], "BOOLEAN")


class OwnerReportTests(unittest.TestCase):
    def test_chat_text_has_no_raw_report_headings_in_any_branch(self):
        text = "RESULT: Friday.\nDONE: read\nFOUND: none\nREMAINING: none\nEVIDENCE: notes.md"
        for status in ("completed", "needs_approval", "needs_connection"):
            with self.subTest(status=status):
                shown = background._format_results("t", [("g", {"status": status, "result": text})])
                self.assertIn("Friday.\n\nSources:\n\nnotes.md", shown)
                self.assertNotIn("RESULT:", shown)
                self.assertNotIn("DONE", shown)


class InboxTests(BgCase):
    def row(self, run_id, status, *, seen=None, created=None, conversation="c1"):
        db.execute(
            "INSERT INTO background_runs (id, kind, title, instruction, status, conversation_id, created_at, seen_at) VALUES (?, 'bg', ?, 'i', ?, ?, ?, ?)",
            (run_id, f"Tugas {run_id}", status, conversation, created or db.now_iso(), seen),
        )

    def items(self):
        return [i for i in inbox_router.collect()["items"] if i["kind"] == "background"]

    def test_running_tasks_show_but_do_not_count_and_finished_ones_do_until_seen(self):  # C13-16
        self.row("a", "running")
        self.row("b", "completed")
        self.row("c", "completed", seen=db.now_iso())
        items = {i["background_id"]: i for i in self.items()}
        self.assertEqual(set(items), {"a", "b"})
        self.assertFalse(items["a"]["actionable"])
        self.assertTrue(items["b"]["actionable"])
        self.assertEqual(inbox_router.collect()["count"], 1)
        self.assertEqual(items["b"]["link"], {"route": "chat", "conversation": "c1"})

    def test_old_finished_tasks_drop_off(self):  # C13-16
        self.row("old", "completed", created="2020-01-01T00:00:00.000000+00:00")
        self.assertEqual(self.items(), [])

    def test_a_task_without_a_conversation_links_to_the_activity_tab(self):  # C13-16
        self.row("n", "running", conversation=None)
        self.assertEqual(self.items()[0]["link"], {"route": "tasks", "tab": "activity"})


class ApiTests(BgCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def test_start_list_seen_and_cancel(self):  # C13-16
        with mock.patch.object(background, "_default_start", new=self.start_run(make_run("run-9", "conv-9"))), mock.patch("scheduler.summarize", return_value=("completed", "ok", None)):
            response = self.client.post("/api/background", json={"instruction": "Rapikan folder unduhan", "conversation_id": "c-src"})
            self.assertEqual(response.status_code, 202, response.text)
        body = response.json()
        self.assertEqual((body["kind"], body["source_conversation_id"]), ("bg", "c-src"))
        self.assertNotIn("instruction", body)
        listed = self.client.get("/api/background").json()
        self.assertEqual((len(listed["runs"]), listed["max_active"]), (1, 3))
        seen = self.client.post(f"/api/background/{body['id']}/seen").json()
        self.assertTrue(seen["seen_at"])
        self.assertEqual(audit.recent(1, "background")[0]["decision"], "executed")

    def test_validation_and_errors(self):  # C13-16
        for bad in ({}, {"instruction": ""}, {"instruction": "x", "extra": 1}, {"instruction": "x" * 4001}):
            self.assertEqual(self.client.post("/api/background", json=bad).status_code, 422, bad)
        self.assertEqual(self.client.post("/api/background/nope/cancel").status_code, 404)
        self.assertEqual(self.client.post("/api/background/nope/seen").status_code, 404)
        self.assertEqual(self.client.get("/api/background", params={"limit": 0}).status_code, 422)


class AdoptTests(BgCase):
    """5.7c S1: giliran chat yang sudah berjalan didaftarkan sebagai tugas latar (tanpa memindahkan eksekusi)."""

    def setUp(self):
        super().setUp()
        from run_manager import Run, manager

        self.Run, self.manager = Run, manager
        self.addCleanup(manager.runs.clear)
        self.conv = chat_data.create_conversation()["id"]
        from conversations import insert_message

        insert_message(self.conv, "user", "Tolong rapikan folder unduhan token=sk-abcdefghijklmnop1234")

    def scenario(self, body):
        self.gate = None

        async def run():
            self.gate = asyncio.Event()
            try:
                return await body()
            finally:
                self.gate.set()
                await asyncio.gather(*background._watchers, return_exceptions=True)

        return asyncio.run(run())

    def live(self, kind="chat", persistent=True, conversation_id=None, run_id="t-1"):
        run = self.Run(id=run_id, kind=kind, conversation_id=conversation_id or self.conv, persistent=persistent)
        run.task = asyncio.ensure_future(self.gate.wait())
        self.manager.runs[run_id] = run
        return run

    def test_a_live_turn_becomes_a_bg_row_and_notifies_when_it_ends(self):
        async def body():
            run = self.live()
            row = background.adopt("t-1", self.conv)
            self.assertEqual((row["kind"], row["status"], row["task_id"]), ("bg", "running", "t-1"))
            self.assertEqual((row["conversation_id"], row["source_conversation_id"]), (self.conv, self.conv))
            self.assertIn("Tolong rapikan", row["title"])
            self.assertNotIn("sk-abcdefghijklmnop1234", row["instruction"])
            self.gate.set()
            await asyncio.gather(*background._watchers)
            return background.get(row["id"])

        done = self.scenario(body)
        self.assertEqual(done["status"], "completed")
        self.assertEqual([n["event"] for n in self.notifications()], ["completed", "completed"])

    def test_missing_or_mismatched_run_is_404(self):
        async def body():
            self.live()
            for args in (("nope", self.conv), ("t-1", "other-conv")):
                with self.assertRaises(background.BackgroundError) as ctx:
                    background.adopt(*args)
                self.assertEqual(ctx.exception.status, 404)

        self.scenario(body)

    def test_incognito_side_chat_and_other_kinds_are_rejected(self):
        async def body():
            self.live(persistent=False, run_id="inc")
            self.live(kind="schedule", run_id="sch")
            for task_id in ("inc", "sch"):
                with self.assertRaises(background.BackgroundError) as ctx:
                    background.adopt(task_id, self.conv)
                self.assertEqual((ctx.exception.status, ctx.exception.code), (422, "not_adoptable"))
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM background_runs"), 0)

        self.scenario(body)

    def test_finished_run_is_409_not_running(self):
        async def body():
            run = self.live()
            run.status = "completed"
            with self.assertRaises(background.BackgroundError) as ctx:
                background.adopt("t-1", self.conv)
            self.assertEqual((ctx.exception.status, ctx.exception.code), (409, "not_running"))

        self.scenario(body)

    def test_adopting_twice_is_409_already_background(self):
        async def body():
            self.live()
            background.adopt("t-1", self.conv)
            with self.assertRaises(background.BackgroundError) as ctx:
                background.adopt("t-1", self.conv)
            self.assertEqual((ctx.exception.status, ctx.exception.code), (409, "already_background"))
            self.assertEqual(db.scalar("SELECT COUNT(*) FROM background_runs"), 1)

        self.scenario(body)

    def test_slots_are_shared_with_other_background_tasks(self):
        async def body():
            for index in range(background.MAX_ACTIVE):
                db.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES (?, 'delegate', 't', 'i', ?)", (f"x{index}", db.now_iso()))
            self.live()
            with self.assertRaises(background.BackgroundError) as ctx:
                background.adopt("t-1", self.conv)
            self.assertEqual((ctx.exception.status, ctx.exception.code), (409, "too_many_active"))

        self.scenario(body)

    def test_cancel_stops_the_live_run_and_marks_cancelled(self):
        async def body():
            run = self.live()
            row = background.adopt("t-1", self.conv)
            result = background.cancel(row["id"])
            await asyncio.sleep(0)
            return result, run

        result, run = self.scenario(body)
        self.assertEqual(result["status"], "cancelled")
        self.assertTrue(run.stop_requested)

    def test_a_card_at_the_end_maps_to_needs_approval(self):
        async def body():
            run = self.live()
            row = background.adopt("t-1", self.conv)
            self.summarize.return_value = ("needs_approval", "Izinkan?", None)
            self.gate.set()
            await asyncio.gather(*background._watchers)
            return background.get(row["id"])

        self.assertEqual(self.scenario(body)["status"], "needs_approval")

    def test_restart_marks_an_adopted_turn_failed(self):
        async def body():
            self.live()
            return background.adopt("t-1", self.conv)["id"]

        run_id = self.scenario(body)
        db.execute("UPDATE background_runs SET status = 'running' WHERE id = ?", (run_id,))
        background.mark_interrupted()
        row = background.get(run_id)
        self.assertEqual((row["status"], row["error"]), ("failed", "backend_restarted"))

    def test_endpoint_maps_errors_and_succeeds(self):
        client = TestClient(main.app)
        self.assertEqual(client.post("/api/background/adopt", json={"task_id": "nope", "conversation_id": self.conv}).status_code, 404)
        self.assertEqual(client.post("/api/background/adopt", json={"task_id": "t"}).status_code, 422)
        run = self.Run(id="t-9", kind="chat", conversation_id=self.conv, persistent=True)
        self.manager.runs["t-9"] = run
        with mock.patch.object(background, "_spawn_watch"):
            response = client.post("/api/background/adopt", json={"task_id": "t-9", "conversation_id": self.conv})
            self.assertEqual(response.status_code, 202, response.text)
            self.assertEqual(response.json()["source_conversation_id"], self.conv)
            self.assertNotIn("instruction", response.json())
            again = client.post("/api/background/adopt", json={"task_id": "t-9", "conversation_id": self.conv})
        self.assertEqual((again.status_code, again.json()["detail"]["code"]), (409, "already_background"))


if __name__ == "__main__":
    unittest.main()
