"""15.11-b: feed aktivitas terpadu dari tabel yang sudah ada (tanpa tabel feed), ``waiting`` dari pending_tool_calls, dan ``seen_at``."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from store import activity, db

NOW = datetime(2026, 10, 25, 12, 0, tzinfo=timezone.utc)


def ago(days: float) -> str:
    return (NOW - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


class ActivityCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)

    def conversation(self, conversation_id: str, title: str = "Chat") -> None:
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)", (conversation_id, title, ago(1), ago(1)))

    def task(self, task_id: str, status: str, created: str, error: str | None = None, conversation_id: str | None = None) -> None:
        db.execute("INSERT INTO agent_tasks (id, kind, conversation_id, status, error, created_at, updated_at) VALUES (?, 'chat', ?, ?, ?, ?, ?)", (task_id, conversation_id, status, error, created, created))

    def message(self, message_id: str, conversation_id: str, content: str, created: str, role: str = "user") -> None:
        db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)", (message_id, conversation_id, role, content, created))

    def pending(self, pending_id: str, conversation_id: str, header: str = "Approval", question: str = "Run it?") -> None:
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions, status) VALUES (?, ?, 'ask_user_question', '{}', ?, 'pending')",
            (pending_id, conversation_id, json.dumps([{"header": header, "kind": "approval" if header == "Approval" else "question", "question": question}])),
        )


class FeedTests(ActivityCase):
    def test_empty_database_gives_an_empty_feed(self):
        self.assertEqual(activity.collect(now=NOW), {"items": [], "total": 0, "waiting_count": 0, "unread_count": 0})

    def test_waiting_comes_first_then_running_then_the_rest(self):
        self.conversation("c1", "Deploy chat")
        self.task("t-done", "completed", ago(1))
        self.task("t-run", "running", ago(0.1))
        self.task("t-fail", "failed", ago(2), "boom")
        self.pending("p1", "c1")
        feed = activity.collect(now=NOW)
        self.assertEqual([(item["source"], item["status"]) for item in feed["items"]], [("pending", "waiting"), ("task", "running"), ("task", "failed"), ("task", "done")])
        self.assertEqual((feed["waiting_count"], feed["unread_count"]), (1, 2))
        self.assertEqual(feed["items"][0]["reason"], "approval")
        self.assertEqual(feed["items"][0]["title"], "Deploy chat")

    def test_a_chat_task_is_named_after_its_conversation_then_its_first_user_message(self):
        self.conversation("titled", "Release notes")
        self.message("m0", "titled", "ignored when there is a title", ago(3))
        self.conversation("untitled", None)
        self.message("m1", "untitled", "assistant text is not a title", ago(3), role="assistant")
        self.message("m2", "untitled", "Check the\nsupplier invoice with password=hunter2secret " + "x" * 300, ago(2))
        self.message("m3", "untitled", "a later message", ago(1))
        self.conversation("empty", "  ")
        for task_id, conversation_id in (("a", "titled"), ("b", "untitled"), ("c", "empty"), ("d", "deleted"), ("e", None)):
            self.task(task_id, "completed", ago(1), conversation_id=conversation_id)
        titles = {item["id"]: item["title"] for item in activity.collect(now=NOW)["items"]}
        self.assertEqual(titles["a"], "Release notes")
        self.assertTrue(titles["b"].startswith("Check the supplier invoice"), titles["b"])
        self.assertNotIn("hunter2secret", titles["b"])
        self.assertLessEqual(len(titles["b"]), 160)
        self.assertEqual((titles["c"], titles["d"], titles["e"]), ("Chat task",) * 3)

    def test_status_filter_and_unknown_status(self):
        self.task("t1", "running", ago(0.1))
        self.task("t2", "completed", ago(0.2))
        self.assertEqual([item["id"] for item in activity.collect("running", now=NOW)["items"]], ["t1"])
        self.assertEqual(activity.collect("running", now=NOW)["total"], 1)
        with self.assertRaises(ValueError):
            activity.collect("bogus")

    def test_window_hides_old_finished_rows_but_never_active_or_waiting_ones(self):
        self.conversation("c1")
        self.task("old-done", "completed", ago(30))
        self.task("old-run", "running", ago(30))
        self.pending("p-old", "c1")
        db.execute("UPDATE pending_tool_calls SET created_at = ?, updated_at = ?", (ago(30), ago(30)))
        ids = {item["id"] for item in activity.collect(now=NOW)["items"]}
        self.assertEqual(ids, {"old-run", "p-old"})

    def test_a_task_that_belongs_to_a_job_run_is_not_listed_twice(self):
        db.execute("INSERT INTO scheduled_jobs (id, name, instruction, schedule_kind, schedule_spec, status, created_at, updated_at) VALUES ('j1', 'Digest', 'do', 'daily', '{}', 'active', ?, ?)", (ago(3), ago(3)))
        db.execute("INSERT INTO job_runs (id, job_id, status, task_id, started_at, finished_at, created_at) VALUES ('r1', 'j1', 'completed', 't-job', ?, ?, ?)", (ago(1), ago(1), ago(1)))
        self.task("t-job", "completed", ago(1))
        self.task("t-chat", "completed", ago(1))
        items = activity.collect(now=NOW)["items"]
        self.assertEqual(sorted((item["source"], item["id"]) for item in items), [("job_run", "r1"), ("task", "t-chat")])
        self.assertEqual(next(item for item in items if item["source"] == "job_run")["title"], "Scheduled: Digest")

    def test_a_waiting_run_covers_the_pending_card_of_the_same_conversation(self):
        self.conversation("c1")
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, conversation_id, status, created_at) VALUES ('b1', 'bg', 'Report', 'x', 'c1', 'needs_approval', ?)", (ago(0.1),))
        self.pending("p1", "c1")
        feed = activity.collect(now=NOW)
        self.assertEqual([(item["source"], item["status"]) for item in feed["items"]], [("background_run", "waiting")])
        self.assertEqual(feed["waiting_count"], 1)

    def test_waiting_entries_say_whether_they_need_approval_or_an_answer(self):
        for name in ("ask", "allow", "blank", "job"):
            self.conversation(name)
        self.pending("p-ask", "ask", header="Question")
        self.pending("p-allow", "allow")
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions, status) VALUES ('p-blank', 'blank', 't', '{}', '[{}]', 'pending')")
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, conversation_id, status, created_at) VALUES ('b1', 'bg', 'Report', 'x', 'job', 'needs_approval', ?)", (ago(0.1),))
        self.pending("p-job", "job", header="Question")  # kartu pertanyaan di bawah baris run: jenis kartu menang
        items = activity.collect(now=NOW)["items"]
        self.assertEqual({item["conversation_id"]: item["waiting_kind"] for item in items}, {"ask": "question", "allow": "approval", "blank": "question", "job": "question"})

    def test_goals_show_only_while_alive_or_stopped(self):
        for number, phase in enumerate(("working", "paused", "waiting", "done", "stopped")):
            self.conversation(f"g{number}")
            db.execute("INSERT INTO conversation_goals (conversation_id, text, phase, max_steps, max_tokens, created_at, updated_at) VALUES (?, 'goal', ?, 5, 100, ?, ?)", (f"g{number}", phase, ago(0.5), ago(0.5)))
        feed = activity.collect(now=NOW)
        self.assertEqual(sorted(item["status"] for item in feed["items"] if item["source"] == "goal"), ["cancelled", "paused", "running"])

    def test_processes_are_passed_in_and_never_unread(self):
        feed = activity.collect(now=NOW, processes=[{"id": "pr1", "status": "exited", "exit_code": 1, "label": "pytest", "started_at": 1700000000.0, "finished_at": 1700000100.0}])
        self.assertEqual([(item["source"], item["status"], item["unread"]) for item in feed["items"]], [("process", "failed", False)])

    def test_limit_applies_to_items_not_to_the_counts(self):
        for number in range(5):
            self.task(f"t{number}", "running", ago(0.1 * (number + 1)))
        feed = activity.collect(limit=2, now=NOW)
        self.assertEqual((len(feed["items"]), feed["total"]), (2, 5))
        self.assertEqual(activity.collect(limit=0, now=NOW)["items"].__len__(), 1)  # batas bawah 1


class SeenTests(ActivityCase):
    def test_mark_seen_clears_unread_for_finished_rows_only(self):
        self.task("t-done", "completed", ago(1))
        self.task("t-run", "running", ago(1))
        db.execute("INSERT INTO workflow_runs (id, name, steps, status, created_at, updated_at) VALUES ('w-wait', 'Flow', '[]', 'waiting', ?, ?)", (ago(1), ago(1)))
        db.execute("INSERT INTO workflow_runs (id, name, steps, status, created_at, updated_at) VALUES ('w-done', 'Flow', '[]', 'completed', ?, ?)", (ago(1), ago(1)))
        self.assertEqual(activity.collect(now=NOW)["unread_count"], 2)
        refs = [{"source": "task", "id": "t-done"}, {"source": "task", "id": "t-run"}, {"source": "workflow_run", "id": "w-wait"}, {"source": "workflow_run", "id": "w-done"}, {"source": "pending", "id": "x"}, {"source": "nope", "id": "1"}]
        self.assertEqual(activity.mark_seen(refs), 2)  # yang masih berjalan/menunggu dan sumber tanpa seen_at diabaikan
        self.assertEqual(activity.collect(now=NOW)["unread_count"], 0)
        self.assertEqual(activity.mark_seen(refs), 0)  # idempoten

    def test_seen_at_columns_exist_on_every_run_table(self):
        for table in ("agent_tasks", "job_runs", "subagent_runs", "background_runs", "workflow_runs"):
            names = [row["name"] for row in db.rows(f"PRAGMA table_info({table})")]
            self.assertIn("seen_at", names, table)


class NotificationDedupeTests(ActivityCase):
    def test_same_key_and_channel_is_written_once_but_other_channels_and_null_keys_are_free(self):
        insert = "INSERT OR IGNORE INTO notifications (event, channel, title, dedupe_key) VALUES ('completed', ?, 't', ?)"
        self.assertEqual(db.execute(insert, ("history", "task:1:done")).rowcount, 1)
        self.assertEqual(db.execute(insert, ("history", "task:1:done")).rowcount, 0)
        self.assertEqual(db.execute(insert, ("desktop", "task:1:done")).rowcount, 1)
        self.assertEqual(db.execute(insert, ("history", None)).rowcount, 1)
        self.assertEqual(db.execute(insert, ("history", None)).rowcount, 1)


    def test_add_notification_with_a_key_writes_once_per_channel(self):
        import run_status
        from store import jobs

        key = run_status.dedupe_key("background_run", "b1", "completed")
        self.assertEqual(key, "background_run:b1:completed")
        self.assertEqual(run_status.dedupe_key("workflow_run", "w1", "needs_approval", 2), "workflow_run:w1:needs_approval:2")
        first = jobs.add_notification("history", "completed", "Done", "", dedupe_key=key)
        self.assertGreater(first, 0)
        self.assertEqual(jobs.add_notification("history", "completed", "Done", "", dedupe_key=key), 0)
        self.assertGreater(jobs.add_notification("desktop", "completed", "Done", "", dedupe_key=key), 0)
        self.assertGreater(jobs.add_notification("history", "completed", "Plain", ""), 0)  # tanpa kunci: perilaku lama
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM notifications")["n"], 3)

    def test_a_restarted_workflow_notifies_again_for_a_later_step_but_not_twice_for_the_same_step(self):
        import workflows

        run = {"id": "w1", "name": "Flow", "current_step": 1}
        for _ in range(2):
            workflows._notify(run, "needs_approval", "Continue?")
        workflows._notify({**run, "current_step": 2}, "needs_approval", "Continue?")
        history = db.rows("SELECT dedupe_key FROM notifications WHERE channel = 'history' ORDER BY id")
        self.assertEqual([row["dedupe_key"] for row in history], ["workflow_run:w1:needs_approval:1", "workflow_run:w1:needs_approval:2"])

    def test_background_finish_notifies_history_and_desktop_once(self):
        import background

        db.execute("INSERT INTO background_runs (id, kind, title, instruction, status, created_at) VALUES ('b1', 'bg', 'Report', 'x', 'running', ?)", (db.now_iso(),))
        background._finish("b1", "completed", notify_body="ok")
        background._finish("b1", "completed", notify_body="ok")
        rows = db.rows("SELECT channel, event, dedupe_key FROM notifications ORDER BY channel")
        self.assertEqual([(row["channel"], row["event"], row["dedupe_key"]) for row in rows], [("desktop", "completed", "background_run:b1:completed"), ("history", "completed", "background_run:b1:completed")])


if __name__ == "__main__":
    unittest.main()
