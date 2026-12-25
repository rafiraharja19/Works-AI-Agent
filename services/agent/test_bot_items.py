"""Fase 35.5b: papan Item Bot dan antrean tindak lanjut (transisi, jawaban sekali, Stale, isolasi, FIFO, restart)."""

from __future__ import annotations

import dataclasses
import shutil
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path

from test_bot_kickoff import Base
import bot_policy
import run_context
import tools_bot_items
from store import bot_items, db, migrate


class ItemBase(Base):
    def setUp(self) -> None:
        super().setUp()
        self.conversation_id = self.start()

    def item(self, args, conversation_id=None, **overrides):
        values = {"channel": "desktop", "conversation_id": conversation_id or self.conversation_id, "bot_id": self.bot_id, **overrides}
        token = run_context.set_current(dataclasses.replace(run_context.current(), **values))
        try:
            return tools_bot_items.dispatch_bot_item_call("bot_item", args)[0]
        finally:
            run_context._current.reset(token)

    def items(self, team_id=None):
        return self.client.get(f"/api/bot-teams/{team_id or self.team_id}/items").json()["items"]

    def queue(self):
        return self.client.get(f"/api/conversations/{self.conversation_id}/bot-queue").json()["queue"]

    def post(self, path, **body):
        return self.client.post(path, json=body or None)

    def queue_url(self, suffix=""):
        return f"/api/conversations/{self.conversation_id}/bot-queue{suffix}"

    def age(self, hours: int) -> None:
        old = db.now_iso(-3600 * hours)
        db.execute("UPDATE bot_items SET updated_at = ?", (old,))
        db.execute("UPDATE conversations SET last_message_at = ?", (old,))

    def ask(self, **extra):
        result = self.item({"action": "ask", "title": "River data", "question": "Which set?", "options": ["A", "B"], **extra})
        self.assertNotIn("error", result)
        return result["item_id"]

    def answer(self, item_id, team_id=None, **body):
        if "question_id" not in body:
            body["question_id"] = next(i for i in self.items() if i["id"] == item_id)["question"]["id"]
        return self.client.post(f"/api/bot-teams/{team_id or self.team_id}/items/{item_id}/answer", json=body)


class BoardTests(ItemBase):
    def test_create_ask_answer_done(self) -> None:
        item_id = self.item({"action": "create", "title": "Plan", "links": ["https://github.com/a/b/pull/14"]})["item_id"]
        self.assertEqual(self.items()[0]["status"], "working")
        self.assertEqual(self.ask(item_id=item_id, title=None), item_id)
        self.assertEqual(self.items()[0]["status"], "needs_you")
        self.assertEqual(self.answer(item_id, option=1).status_code, 200)
        self.assertEqual(self.items()[0]["status"], "working")
        self.assertIsNone(self.items()[0]["question"])
        self.assertIn("B", self.queue()[0]["content"])
        self.assertEqual(self.item({"action": "done", "item_id": item_id})["status"], "ok")
        self.assertEqual(self.items()[0]["status"], "done")
        self.assertEqual(self.items()[0]["links"], ["https://github.com/a/b/pull/14"])

    def test_answered_only_once_and_stale_question_id_rejected(self) -> None:
        item_id = self.ask()
        first = self.items()[0]["question"]["id"]
        self.assertEqual(self.answer(item_id, question_id=first, text="mine").status_code, 200)
        self.assertEqual(self.answer(item_id, question_id=first, option=0).status_code, 409)
        self.ask(item_id=item_id)
        self.assertEqual(self.answer(item_id, question_id=first, option=0).status_code, 409)
        self.assertEqual(len(self.queue()), 1)

    def test_bad_answers_keep_the_question_open(self) -> None:
        item_id = self.ask()
        for body in ({}, {"option": 0, "text": "x"}, {"option": 7}, {"option": -1}, {"text": "  "}):
            self.assertEqual(self.answer(item_id, **body).status_code, 422, body)
        self.assertEqual(self.items()[0]["status"], "needs_you")

    def test_full_queue_does_not_lose_the_question(self) -> None:
        item_id = self.ask()
        for number in range(bot_items.QUEUE_LIMIT):
            self.assertEqual(self.post(self.queue_url(), content=str(number)).status_code, 201)
        self.assertEqual(self.answer(item_id, option=0).status_code, 409)
        self.assertEqual(self.items()[0]["status"], "needs_you")

    def test_stale_is_computed_and_can_resume_or_finish(self) -> None:
        item_id = self.item({"action": "create", "title": "Trail maps"})["item_id"]
        self.age(71)
        self.assertEqual(self.items()[0]["status"], "working")
        self.assertEqual(self.post(f"/api/bot-teams/{self.team_id}/items/{item_id}/resume").status_code, 409)
        self.age(73)
        self.assertEqual(self.items()[0]["status"], "stale")
        self.assertEqual(self.post(f"/api/bot-teams/{self.team_id}/items/{item_id}/resume").status_code, 200)
        self.assertEqual(self.items()[0]["status"], "working")
        self.assertIn("Trail maps", self.queue()[0]["content"])
        db.execute("UPDATE bots SET stale_after_hours = 1")
        self.age(2)
        self.assertEqual(self.items()[0]["status"], "stale")
        self.assertEqual(self.post(f"/api/bot-teams/{self.team_id}/items/{item_id}/done").status_code, 200)
        self.assertEqual(self.items()[0]["status"], "done")

    def test_other_team_cannot_read_or_write(self) -> None:
        item_id = self.ask()
        other = self.post("/api/bot-teams", slug="other", name="Other").json()
        other_id = other.get("id") or other["team"]["id"]
        self.assertEqual(self.items(other_id), [])
        self.assertEqual(self.answer(item_id, team_id=other_id, option=0).status_code, 404)
        for action in ("resume", "done"):
            self.assertEqual(self.post(f"/api/bot-teams/{other_id}/items/{item_id}/{action}").status_code, 404)
        self.assertEqual(self.client.get("/api/conversations/nope/bot-queue").status_code, 404)


    def test_two_windows_answering_at_once_send_one_reply(self) -> None:
        item_id = self.ask()
        question_id = self.items()[0]["question"]["id"]
        outcomes = []

        def reply() -> None:
            try:
                bot_items.answer(self.team_id, item_id, question_id, 0, None)
                outcomes.append("sent")
            except bot_items.ItemError as exc:
                outcomes.append(exc.code)

        windows = [threading.Thread(target=reply) for _ in range(2)]
        for window in windows:
            window.start()
        for window in windows:
            window.join()
        self.assertEqual(sorted(outcomes), ["already_answered", "sent"])
        self.assertEqual(len(self.queue()), 1)


class ToolTests(ItemBase):
    def test_closed_items_and_open_questions_refuse_changes(self) -> None:
        item_id = self.ask()
        response = self.post(f"/api/bot-teams/{self.team_id}/items/{item_id}/done")
        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(self.answer(item_id, text="x" * bot_items.CONTENT_LIMIT).status_code, 422)
        self.assertEqual(self.answer(item_id, option=0).status_code, 200)
        self.assertEqual(self.item({"action": "done", "item_id": item_id})["status"], "ok")
        self.assertEqual(self.item({"action": "done", "item_id": item_id})["error"], "item_closed")
        self.assertEqual(self.item({"action": "ask", "item_id": item_id, "question": "q"})["error"], "item_closed")
        self.assertEqual(self.items()[0]["status"], "done")

    def test_rejections(self) -> None:
        for args in (
            {"action": "answer"},
            {"action": "create", "title": "x", "bot_id": "other"},
            {"action": "create", "title": "x", "team_id": "umum"},
            {"action": "ask", "title": "x", "question": "q", "answer": "A"},
            {"action": "create", "title": "x" * 121},
            {"action": "ask", "title": "x", "question": "q" * 501},
            {"action": "ask", "title": "x", "question": "q", "options": list("abcde")},
            {"action": "ask", "title": "x", "question": "q", "options": ["o" * 81]},
            {"action": "create", "title": "x", "links": ["http://example.com"]},
            {"action": "create", "title": "x", "links": ["javascript:alert(1)"]},
            {"action": "create", "title": "x", "links": ["https://user@evil.example"]},
            {"action": "create", "title": "x", "links": ["https://a.example"] * 6},
        ):
            self.assertIn("error", self.item(args), args)
        self.assertEqual(self.items(), [])

    def test_open_item_limit(self) -> None:
        for number in range(bot_items.MAX_OPEN_ITEMS):
            self.assertEqual(self.item({"action": "create", "title": str(number)})["status"], "ok")
        self.assertEqual(self.item({"action": "create", "title": "more"})["error"], "too_many_items")

    def test_only_own_items_and_never_answers_for_the_owner(self) -> None:
        item_id = self.ask()
        self.assertEqual(self.item({"action": "done", "item_id": item_id})["error"], "waiting_for_owner")
        other = self.post("/api/bots", team_id=self.team_id, slug="editor", name="Editor").json()["bot"]["id"]
        self.assertEqual(self.item({"action": "done", "item_id": item_id}, bot_id=other)["error"], "item_not_found")
        self.assertIn("error", self.item({"action": "create", "title": "x"}, bot_id=other))
        self.assertEqual(self.items()[0]["status"], "needs_you")

    def test_not_available_outside_the_bot_desktop_chat(self) -> None:
        for override in ({"channel": "telegram"}, {"subagent": True}, {"bot_id": None}, {"work_mode": "coding"}):
            self.assertEqual(self.item({"action": "create", "title": "x"}, **override)["error"], "not_available", override)

    def test_declaration_serializes_for_every_provider(self) -> None:
        # openai_compat dan anthropic membaca json_schema; tipe google.genai tidak punya atribut itu.
        schema = tools_bot_items.BOT_ITEM_TOOL.function_declarations[0].json_schema
        self.assertEqual(schema["type"], "object")

    def test_needs_no_permission_card(self) -> None:
        policy = bot_policy.resolve(self.team_id, self.bot_id, channel="desktop")
        self.assertTrue(policy.allows_tool("bot_item"))
        self.assertIsNone(bot_policy.check_tool_dispatch("bot_item", {}, policy))


class QueueTests(ItemBase):
    def add(self, *contents):
        return [self.post(self.queue_url(), content=content).json()["id"] for content in contents]

    def claim(self):
        return self.post(self.queue_url("/claim")).json()["entry"]

    def test_fifo_one_at_a_time_edit_and_remove(self) -> None:
        first, second, third = self.add("one", "two", "three")
        self.assertEqual(self.client.patch(self.queue_url(f"/{second}"), json={"content": "two edited"}).status_code, 200)
        self.assertEqual(self.client.delete(self.queue_url(f"/{third}")).status_code, 200)
        self.assertEqual(self.claim()["content"], "one")
        self.assertIsNone(self.claim())  # jendela kedua tidak mengirim apa pun selama ada yang dikirim
        self.assertEqual(self.client.delete(self.queue_url(f"/{first}")).status_code, 409)
        self.post(self.queue_url(f"/{first}/sent"))
        self.assertEqual(self.claim()["content"], "two edited")

    def test_empty_content_and_message_being_sent_are_refused(self) -> None:
        self.assertEqual(self.post(self.queue_url(), content="   ").status_code, 422)
        (first,) = self.add("one")
        self.claim()
        self.assertEqual(self.client.patch(self.queue_url(f"/{first}"), json={"content": "late"}).status_code, 409)
        self.assertEqual(self.queue()[0]["content"], "one")

    def test_limit(self) -> None:
        self.add(*[str(n) for n in range(bot_items.QUEUE_LIMIT)])
        self.assertEqual(self.post(self.queue_url(), content="more").status_code, 409)

    def test_hold_and_release(self) -> None:
        self.add("one", "two")
        self.claim()
        self.post(self.queue_url("/hold"))
        self.add("three")
        self.assertIsNone(self.claim())
        self.assertEqual(self.client.get("/api/bot-queue").json()["conversation_ids"], [])
        self.post(self.queue_url("/release"))
        self.assertEqual(self.claim()["content"], "one")

    def test_restart_holds_and_never_resends(self) -> None:
        self.add("one", "two")
        self.claim()
        db.execute(
            "INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('m1', ?, 'user', 'one', ?)",
            (self.conversation_id, db.now_iso()),
        )
        bot_items.recover_queue()
        self.assertEqual([(e["content"], e["status"]) for e in self.queue()], [("two", "held")])
        self.assertIsNone(self.claim())


class Migration0091Tests(unittest.TestCase):
    def test_upgrade_from_0089_reaches_0091_and_keeps_rows(self) -> None:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "until-0089"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 89:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, subset), 89)
            conn.execute("INSERT INTO conversations (id, title) VALUES ('c1', 'keep me')")
            conn.close()
            self.addCleanup(db.close)
            db.reset(str(path))
            self.assertEqual(db.scalar("SELECT title FROM conversations WHERE id = 'c1'"), "keep me")
            self.assertEqual(db.scalar("SELECT count(*) FROM bot_items"), 0)
            self.assertEqual(db.scalar("SELECT count(*) FROM bot_item_queue"), 0)
            self.assertEqual(db.scalar("SELECT count(*) FROM conversation_engine_sessions"), 0)  # 0090
            self.assertGreaterEqual(migrate.current_version(db.connection()), 91)


if __name__ == "__main__":
    unittest.main()
