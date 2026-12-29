"""31e.11c2 Settings › Developer: pilihan Classic/Lean (env menang) dan daftar yang dikirim per jawaban, hanya nama dan jumlah."""

import json
import os
import unittest
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from agent_context import assembler
from routers import agent_instructions
from store import db

SECRET = "rahasia-isi-pesan"
URL = "/api/agent-instructions"


class AgentInstructionsCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ)
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop("AI_CONTEXT_PROFILE", None)
        app = FastAPI()
        app.include_router(agent_instructions.router)
        self.client = TestClient(app)
        self.conversation = db.insert("conversations", {"title": f"judul {SECRET}"})["id"]

    def message(self, log, *, role="assistant", created_at="2026-12-29T10:00:00+00:00", model="gemini-x"):
        row = db.insert("messages", {"conversation_id": self.conversation, "role": role, "content": SECRET, "model": model, "created_at": created_at})
        db.connection().execute("UPDATE messages SET context_log = ? WHERE id = ?", (log, row["id"]))

    def test_classic_is_default_and_the_choice_is_saved(self):
        self.assertEqual(assembler.context_profile(), "classic")
        body = self.client.get(URL).json()
        self.assertEqual((body["profile"], body["env_locked"], body["answers"]), ("classic", False, []))
        self.assertEqual(self.client.put(URL, json={"profile": "lean"}).json()["profile"], "lean")
        self.assertEqual(assembler.context_profile(), "lean")
        self.client.put(URL, json={"profile": "classic"})
        self.assertEqual(assembler.context_profile(), "classic")
        self.assertEqual(self.client.put(URL, json={"profile": "fast"}).status_code, 422)

    def test_env_wins_and_is_reported(self):
        self.client.put(URL, json={"profile": "classic"})
        os.environ["AI_CONTEXT_PROFILE"] = "lean"
        body = self.client.get(URL).json()
        self.assertEqual((body["profile"], body["env_locked"]), ("lean", True))
        self.assertEqual(assembler.context_profile(), "lean")

    def test_answers_hold_names_and_never_content(self):
        log = {"profile": "lean", "rules": ["core/act", SECRET + " spasi", 7], "tools": ["read_file", "x " + SECRET], "prepared": ["reminder"], "note": SECRET}
        self.message(json.dumps(log))
        response = self.client.get(URL)
        self.assertNotIn(SECRET, response.text)
        (answer,) = response.json()["answers"]
        self.assertEqual(answer, {"created_at": "2026-12-29T10:00:00+00:00", "model": "gemini-x", "conversation_id": self.conversation, "profile": "lean", "rules": ["core/act"], "tools": ["read_file"]})

    def test_old_and_broken_rows_are_skipped(self):
        self.message(None)
        self.message('"bukan objek"')  # JSON tidak sah ditolak CHECK di database
        self.message("[1,2]")
        self.message(json.dumps({"rules": "bukan daftar"}))
        self.message(json.dumps({"tools": ["open"]}), role="user")
        response = self.client.get(URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([(a["profile"], a["rules"], a["tools"]) for a in response.json()["answers"]], [("classic", [], [])])

    def test_a_deleted_chat_does_not_break_the_page(self):
        self.message(json.dumps({"profile": "classic"}))
        db.execute("DELETE FROM conversations WHERE id = ?", (self.conversation,))
        response = self.client.get(URL)
        self.assertEqual((response.status_code, response.json()["answers"]), (200, []))

    def test_the_list_is_capped_newest_first(self):
        for n in range(agent_instructions.LIMIT + 5):
            self.message(json.dumps({"profile": "classic"}), created_at=f"2026-12-29T10:{n:02d}:00+00:00")
        answers = self.client.get(URL).json()["answers"]
        self.assertEqual(len(answers), agent_instructions.LIMIT)
        self.assertEqual(answers[0]["created_at"], f"2026-12-29T10:{agent_instructions.LIMIT + 4:02d}:00+00:00")


if __name__ == "__main__":
    unittest.main()
