"""36.5 Activity insights: hitungan saja dari data yang sudah tersimpan (`GET /api/usage/activity`)."""

import json
import unittest
import uuid
from datetime import datetime, time, timedelta, timezone

from fastapi.testclient import TestClient

import conversations
import main
import remote_access
from store import activity_stats, db, retention

NOW = datetime(2026, 6, 30, 12, 0, tzinfo=timezone.utc)
TODAY = NOW.astimezone().date()


def stamp(days_ago=0, at=time(10, 0)):
    """Waktu lokal mesin → teks UTC seperti di basis data."""
    local = datetime.combine(TODAY - timedelta(days=days_ago), at).astimezone()
    return local.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def insert(table, **values):
    values.setdefault("id", str(uuid.uuid4()))
    db.insert(table, values)
    return values["id"]


def conversation(channel="desktop", **extra):
    return insert("conversations", origin_channel=channel, title="SECRET TITLE", **extra)


def message(conversation_id, when=None, role="user", **extra):
    return insert("messages", conversation_id=conversation_id, role=role, content="SECRET CONTENT", created_at=when or stamp(), **extra)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def stats(self, days=30):
        return activity_stats.snapshot(days, now=NOW)

    def kind(self, data, name):
        return next(row for row in data["results"] if row["kind"] == name)


class MessageTests(Case):
    def test_empty_database(self):
        data = self.stats()
        self.assertEqual((data["messages_sent"], data["active_days"], data["waiting_now"], data["bots"], data["sources"]), (0, 0, 0, [], []))
        self.assertEqual(len(data["daily"]), 30)
        self.assertEqual(data["hours"], [0] * 6)
        self.assertTrue(all(row["done"] == row["failed"] == 0 for row in data["results"]))

    def test_the_window_starts_at_local_midnight_and_days_and_hours_are_local(self):
        cid = conversation()
        message(cid, stamp(6, time(0, 0, 30)))
        message(cid, stamp(7, time(23, 59, 30)))  # sehari sebelum jendela 7 hari
        message(cid, stamp(0, time(17, 30)))
        data = self.stats(7)
        self.assertEqual((data["messages_sent"], data["active_days"]), (2, 2))
        self.assertEqual([data["daily"][0]["count"], data["daily"][-1]["count"]], [1, 1])
        self.assertEqual(data["daily"][0]["day"], (TODAY - timedelta(days=6)).isoformat())
        self.assertEqual(data["hours"], [1, 0, 0, 0, 1, 0])

    def test_only_owner_messages_from_owner_channels_count(self):
        message(conversation("telegram"))
        cid = conversation()
        message(cid, origin="tool")
        message(cid, origin="channel_untrusted")
        message(cid, role="assistant")
        for channel in ("email", "webhook", "scheduler"):
            other = conversation(channel)
            message(other)
            message(other, role="assistant", final_status="done")
        data = self.stats()
        self.assertEqual(data["messages_sent"], 1)
        self.assertEqual(data["sources"], [{"channel": "telegram", "count": 1}])
        self.assertEqual(self.kind(data, "chat")["done"], 0)

    def test_side_chat_messages_are_not_counted(self):  # incognito tidak pernah disimpan (run_manager), side chat tabel terpisah
        cid = conversation()
        anchor = message(cid, role="assistant")
        insert("side_chats", conversation_id=cid, anchor_message_id=anchor, messages=[{"role": "user", "content": "x"}])
        self.assertEqual(self.stats()["messages_sent"], 0)

    def test_fork_copies_are_not_counted_twice(self):
        cid = insert("conversations", title="t")
        first = conversations.insert_message(conversation_id=cid, role="user", content="hello", model=None, route=None)
        db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (db.now_iso(-3600), first["id"]))
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (first["id"], cid))
        fork = conversations.fork_conversation_from_message(db.row("SELECT * FROM conversations WHERE id = ?", (cid,)), first["id"])
        now = datetime.now(timezone.utc)
        self.assertEqual(activity_stats.snapshot(7, now=now)["messages_sent"], 1)
        conversations.insert_message(conversation_id=fork["conversation"]["id"], role="user", content="new question", model=None, route=None)
        self.assertEqual(activity_stats.snapshot(7, now=now)["messages_sent"], 2)

    def test_chat_replies_by_final_status(self):
        cid = conversation()
        for status in ("done", "done", "stopped", "failed", "timeout", None):
            message(cid, role="assistant", final_status=status)
        row = self.kind(self.stats(), "chat")
        self.assertEqual((row["done"], row["stopped"], row["failed"]), (2, 1, 2))


class BotTests(Case):
    def test_deleted_and_archived_bots_keep_their_numbers(self):
        for bot_id, archived in (("kept", 0), ("old", 1)):
            insert("bots", id=bot_id, team_id="umum", slug=bot_id, name=bot_id.title(), archived=archived)
        for bot_id in ("kept", "old", "gone", None):
            message(conversation(bot_id=bot_id))
        rows = {row["bot_id"]: (row["state"], row["name"], row["messages"]) for row in self.stats()["bots"]}
        self.assertEqual(rows["kept"], ("active", "Kept", 1))
        self.assertEqual(rows["old"], ("archived", "Old", 1))
        self.assertEqual(rows["gone"], ("deleted", None, 1))
        self.assertEqual(rows[None], ("none", None, 1))


class RunTests(Case):
    def job_run(self, status, days_ago=0, job=None):
        job = job or insert("scheduled_jobs", name="SECRET JOB", instruction="SECRET INSTRUCTION", schedule_kind="interval", schedule_spec={"minutes": 60})
        return insert("job_runs", job_id=job, status=status, created_at=stamp(days_ago))

    def test_statuses_are_mapped_and_old_runs_left_out(self):
        for status in ("completed", "failed", "budget_exceeded", "cancelled", "interrupted", "skipped", "running"):
            self.job_run(status)
        self.job_run("completed", days_ago=40)
        data = self.stats()
        row = self.kind(data, "scheduled")
        self.assertEqual((row["done"], row["failed"], row["stopped"], row["waiting"]), (1, 2, 3, 0))
        self.assertEqual(sum(bot["runs"] for bot in data["bots"]), 6)
        self.assertEqual(sum(bot["failed"] for bot in data["bots"]), 2)

    def test_waiting_now_ignores_the_period_and_matches_the_tables(self):
        self.job_run("needs_approval", days_ago=40)
        data = self.stats(7)
        self.assertEqual(data["waiting_now"], 1)
        self.assertEqual(self.kind(data, "scheduled")["waiting"], 1)
        self.assertEqual(sum(bot["waiting"] for bot in data["bots"]), 1)

    def test_the_answer_holds_no_content_titles_or_instructions(self):
        cid = conversation()
        message(cid)
        self.job_run("needs_approval")
        self.assertNotIn("SECRET", json.dumps(self.stats()))


class RouteTests(Case):
    def test_route_and_log_days(self):
        retention.update_settings({"log_days": 31})
        client = TestClient(main.app, base_url="http://127.0.0.1")
        response = client.get("/api/usage/activity?days=90")
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual((body["days"], body["log_days"], len(body["daily"])), (90, 31, 90))
        self.assertEqual(client.get("/api/usage/activity").json()["days"], 30)
        self.assertEqual(client.get("/api/usage/activity?days=14").status_code, 422)

    def test_web_remote_is_refused(self):
        self.assertFalse(remote_access.is_allowed("GET", "/api/usage/activity"))


if __name__ == "__main__":
    unittest.main()
