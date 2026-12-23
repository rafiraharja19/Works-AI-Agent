"""``GET/PUT /api/conversations/{id}/engine`` (37.2): pilihan mesin per percakapan."""

from __future__ import annotations

import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from cli_engine.registry import registry
from cli_engine.testing.contract import set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from conversations import get_or_create_conversation
from run_manager import manager
from store import audit, chat_data, db


class EngineApiTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(registry._engines, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        registry.register(FakeEngine())
        set_enabled("fake", True)
        self.client = TestClient(main.app)
        self.conversation = chat_data.create_conversation()["id"]
        self.url = f"/api/conversations/{self.conversation}/engine"

    def put(self, engine: object, model: object = None):
        return self.client.put(self.url, json={"engine": engine, "model": model})

    def stored(self) -> tuple:
        row = get_or_create_conversation(self.conversation)
        return (row["engine_id"], row["engine_model"])

    def test_default_is_the_works_loop(self) -> None:
        self.assertEqual(self.client.get(self.url).json(), {"engine": None, "model": None})

    def test_set_and_clear_are_stored_and_audited(self) -> None:
        self.assertEqual(self.put("fake", "opus[1m]").json(), {"engine": "fake", "model": "opus[1m]"})
        self.assertEqual(self.client.get(self.url).json(), {"engine": "fake", "model": "opus[1m]"})
        self.assertEqual(self.stored(), ("fake", "opus[1m]"))
        self.assertIn("fake", str(audit.recent(1, "conversation:engine")[0]["detail"]))
        self.assertEqual(self.put(None, "opus").json(), {"engine": None, "model": None})
        self.assertEqual(self.stored(), (None, None))

    def test_disabled_or_unknown_engine_is_refused(self) -> None:
        for engine in ("nope", "fake"):
            set_enabled("fake", False)
            reply = self.put(engine)
            self.assertEqual((reply.status_code, reply.json()["detail"]["code"]), (400, "engine_unavailable"), engine)
        self.assertEqual(self.stored(), (None, None))

    def test_engine_can_be_cleared_after_it_was_switched_off(self) -> None:
        self.put("fake")
        set_enabled("fake", False)
        self.assertEqual(self.put(None).status_code, 200)

    def test_bad_input(self) -> None:
        reply = self.put("fake", "--dangerous flag")
        self.assertEqual((reply.status_code, reply.json()["detail"]["code"]), (400, "invalid_model"))
        self.assertEqual(self.client.put(self.url, json={"engine": "fake", "extra": 1}).status_code, 422)
        self.assertEqual(self.client.put(self.url, json={}).status_code, 422)
        self.assertEqual(self.client.get("/api/conversations/nope/engine").status_code, 404)
        self.assertEqual(self.client.put("/api/conversations/nope/engine", json={"engine": None}).status_code, 404)

    def test_refused_while_a_run_is_active(self) -> None:
        with mock.patch.object(manager, "active_for", return_value=True):
            reply = self.put("fake")
        self.assertEqual((reply.status_code, reply.json()["detail"]["code"]), (409, "run_active"))
        self.assertEqual(self.stored(), (None, None))


if __name__ == "__main__":
    unittest.main()
