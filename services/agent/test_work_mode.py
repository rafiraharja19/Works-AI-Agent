"""Fase 18.1: mode pengerjaan per percakapan, mode terakhir, pewarisan, dan API."""

import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
import channels
import remote_access
import run_context
import work_mode
from store import db


class WorkModeStoreTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.conversation = db.insert("conversations", {})["id"]

    def test_default_is_manual_and_unknown_values_fall_back(self):
        self.assertEqual(work_mode.get(self.conversation), "manual")
        self.assertEqual(work_mode.get(None), "manual")
        self.assertEqual(work_mode.get("tidak-ada"), "manual")
        db.execute("UPDATE conversations SET work_mode = 'rusak' WHERE id = ?", (self.conversation,))
        self.assertEqual(work_mode.get(self.conversation), "manual")

    def test_set_mode_returns_previous_and_remembers_the_last_mode(self):
        self.assertEqual(work_mode.set_mode(self.conversation, "plan"), "manual")
        self.assertEqual(work_mode.get(self.conversation), "plan")
        self.assertEqual(work_mode.last_mode(), "plan")
        self.assertEqual(work_mode.set_mode(self.conversation, "auto"), "plan")
        self.assertEqual(work_mode.last_mode(), "auto")
        self.assertIsNone(work_mode.set_mode("tidak-ada", "plan"))
        with self.assertRaises(work_mode.WorkModeError):
            work_mode.set_mode(self.conversation, "bebas")

    def test_new_conversations_inherit_the_last_mode(self):
        work_mode.set_mode(self.conversation, "plan")
        created = db.insert("conversations", {})["id"]
        self.assertEqual(work_mode.inherit_for_new(created, "desktop"), "plan")
        self.assertEqual(work_mode.get(created), "plan")

    def test_get_or_create_conversation_inherits_through_the_real_path(self):
        from conversations import get_or_create_conversation

        work_mode.set_last_mode("auto")
        created = get_or_create_conversation(None)
        self.assertEqual(work_mode.get(created["id"]), "auto")

    def test_remote_channels_never_inherit_auto_and_web_remote_cannot_set_it(self):
        work_mode.set_last_mode("auto")
        created = db.insert("conversations", {})["id"]
        for channel in ("telegram", "web-remote"):
            self.assertEqual(work_mode.inherit_for_new(created, channel), "manual")
        with self.assertRaises(work_mode.WorkModeError):
            work_mode.set_mode(created, "auto", channel="web-remote")
        self.assertEqual(work_mode.get(created), "manual")
        token = run_context.set_current(run_context.RunContext(channel="telegram"))
        self.addCleanup(run_context._current.reset, token)
        from conversations import get_or_create_conversation

        self.assertEqual(work_mode.get(get_or_create_conversation(None)["id"]), "manual")

    def test_telegram_can_set_auto_but_it_does_not_become_the_desktop_default(self):  # Fase 18.9
        created = db.insert("conversations", {})["id"]
        work_mode.set_mode(created, "auto", channel="telegram")
        self.assertEqual(work_mode.get(created), "auto")
        self.assertEqual(work_mode.last_mode(), "manual")

    def test_a_remote_channel_choosing_plan_does_not_change_the_last_desktop_mode(self):
        work_mode.set_last_mode("auto")
        work_mode.set_mode(self.conversation, "plan", channel="telegram")
        self.assertEqual(work_mode.last_mode(), "auto")
        self.assertEqual(work_mode.get(self.conversation), "plan")


class WorkModeApiTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        self.conversation = db.insert("conversations", {})["id"]

    def test_get_and_put_conversation_mode_with_audit(self):
        self.assertEqual(self.client.get(f"/api/conversations/{self.conversation}/mode").json(), {"mode": "manual", "last_mode": "manual", "modes": ["manual", "plan", "auto", "full_access"]})
        response = self.client.put(f"/api/conversations/{self.conversation}/mode", json={"mode": "plan"})
        self.assertEqual(response.json(), {"mode": "plan"})
        self.assertEqual(self.client.get(f"/api/conversations/{self.conversation}/mode").json()["last_mode"], "plan")
        row = db.row("SELECT * FROM audit_log WHERE tool = 'conversation:mode' ORDER BY id DESC LIMIT 1")
        self.assertEqual((row["decision"], row["actor"]), ("approved", "user"))

    def test_validation_and_missing_conversation(self):
        self.assertEqual(self.client.put(f"/api/conversations/{self.conversation}/mode", json={"mode": "bebas"}).status_code, 422)
        self.assertEqual(self.client.put(f"/api/conversations/{self.conversation}/mode", json={"mode": "plan", "x": 1}).status_code, 422)
        self.assertEqual(self.client.put("/api/conversations/tidak-ada/mode", json={"mode": "plan"}).status_code, 404)
        self.assertEqual(self.client.get("/api/conversations/tidak-ada/mode").status_code, 404)

    def test_settings_set_the_mode_for_new_conversations(self):
        self.assertEqual(self.client.get("/api/work-mode/settings").json()["last_mode"], "manual")
        self.assertEqual(self.client.put("/api/work-mode/settings", json={"mode": "auto"}).json(), {"last_mode": "auto"})
        self.assertEqual(self.client.get("/api/work-mode/settings").json()["last_mode"], "auto")

    def test_new_conversation_created_by_the_api_inherits_the_last_mode(self):  # C15-08
        self.client.put("/api/work-mode/settings", json={"mode": "plan"})
        created = self.client.post("/api/conversations").json()["conversation"]
        self.assertEqual(self.client.get(f"/api/conversations/{created['id']}/mode").json()["mode"], "plan")
        self.client.put("/api/work-mode/settings", json={"mode": "manual"})
        created = self.client.post("/api/conversations").json()["conversation"]
        self.assertEqual(self.client.get(f"/api/conversations/{created['id']}/mode").json()["mode"], "manual")

    def test_a_conversation_created_from_web_remote_starts_as_manual(self):  # F4 (audit 31d.9)
        self.client.put("/api/work-mode/settings", json={"mode": "auto"})
        with mock.patch("routers.conversations.principal_for", return_value=channels.Principal("web-remote", "hp")):
            created = self.client.post("/api/conversations").json()["conversation"]
        self.assertEqual((created["work_mode"], created["origin_channel"]), ("manual", "web-remote"))
        self.assertEqual(self.client.post("/api/conversations").json()["conversation"]["work_mode"], "auto")

    def test_mode_routes_are_not_reachable_from_remote_devices(self):
        for method, path in (("GET", "/api/conversations/abc/mode"), ("PUT", "/api/conversations/abc/mode"), ("GET", "/api/work-mode/settings"), ("PUT", "/api/work-mode/settings")):
            with self.subTest(path=path, method=method):
                self.assertFalse(any(method in methods and pattern.match(path) for methods, pattern in remote_access.ALLOWED))


if __name__ == "__main__":
    unittest.main()
