"""Fase 12.6: inbox persetujuan terpusat dan status kesiapan (onboarding)."""

import json
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db
from store import jobs as job_store
from store import mcp as mcp_store
from store import skill_requests
from store.chat_data import create_conversation


class InboxCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def inbox(self):
        response = self.client.get("/api/inbox")
        self.assertEqual(response.status_code, 200)
        return response.json()


class InboxTests(InboxCase):
    def test_empty_inbox(self):
        self.assertEqual(self.inbox(), {"count": 0, "items": []})

    def test_every_waiting_source_is_listed_with_a_link_and_counted(self):
        mcp_store.add_server("notes", "stdio", command="python", args=["server.py"])
        proposal = {"name": "recap", "description": "Recap meetings", "created_at": "2026-10-22T01:00:00.000000+00:00"}
        plugin = {"name": "toolbox", "description": "Plugin pack", "created_at": "2026-10-22T02:00:00.000000+00:00"}
        with mock.patch("routers.inbox.skills_store.list_proposals", return_value=[proposal]), mock.patch("routers.inbox.plugin_store.list_proposals", return_value=[plugin]):
            body = self.inbox()
        kinds = {item["kind"]: item for item in body["items"]}
        self.assertEqual(set(kinds), {"skill", "mcp", "plugin"})
        self.assertEqual(body["count"], 3)
        self.assertEqual(kinds["skill"]["link"], {"route": "knowledge", "tab": "waiting"})
        self.assertEqual(kinds["mcp"]["link"], {"route": "settings", "section": "access"})
        self.assertEqual(kinds["plugin"]["link"], {"route": "knowledge", "tab": "waiting"})
        self.assertTrue(all(item["actionable"] for item in body["items"]))

    def test_tool_candidates_show_their_blockers(self):
        card = {"name": "summer", "description": "Adds numbers", "blockers": ["penilai"], "updated_at": "2026-10-22T03:30:00.000000+00:00"}
        with mock.patch("routers.supervisor.waiting_tool_cards", return_value=[card]):
            item = self.inbox()["items"][0]
        self.assertEqual((item["kind"], item["title"], item["detail"]), ("tool", "Tool: summer", "Not ready yet: penilai"))
        self.assertEqual(item["link"], {"route": "knowledge", "tab": "waiting"})

    def test_pending_question_links_to_its_conversation(self):
        conversation = create_conversation()
        db.execute("UPDATE conversations SET title = 'Plan trip' WHERE id = ?", (conversation["id"],))
        questions = [{"question": "Write file notes.txt?", "options": [{"label": "Allow"}, {"label": "Deny"}]}]
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p1', ?, 'write_file', '{}', ?)", (conversation["id"], json.dumps(questions)))
        item = self.inbox()["items"][0]
        self.assertEqual((item["kind"], item["title"], item["detail"]), ("question", "Chat is waiting for you: Plan trip", "Write file notes.txt?"))
        self.assertEqual(item["link"], {"route": "chat", "conversation": conversation["id"]})

    def test_question_items_carry_their_waiting_kind(self):
        for pending_id, questions, expected in (("k1", [{"kind": "approval"}], "approval"), ("k2", [{"kind": "plan"}], "question"), ("k3", [], "question")):
            conversation = create_conversation()
            db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES (?, ?, 't', '{}', ?)", (pending_id, conversation["id"], json.dumps(questions)))
            item = next(item for item in self.inbox()["items"] if item["id"] == f"question:{pending_id}")
            self.assertEqual(item["waiting_kind"], expected)

    def test_a_scheduled_job_waiting_for_approval_is_named_after_the_job(self):
        conversation = create_conversation()
        job = job_store.create_job("Morning report", "Summarize", "interval", {"every_minutes": 60})
        run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conversation["id"])
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p2', ?, 'write_file', '{}', '[]')", (conversation["id"],))
        item = self.inbox()["items"][0]
        self.assertEqual(item["title"], "Scheduled job needs approval: Morning report")

    def test_approval_card_carries_decision_data_and_job_id(self):
        conversation = create_conversation()
        job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
        run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conversation["id"])
        questions = [{"question": "Run it?", "kind": "approval", "tool": "run_shell", "target": "robocopy D:\Backup E:\\",
                      "options": [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "deny", "label": "Deny", "tone": "danger"}]}]
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p3', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps(questions)))
        decision = self.inbox()["items"][0]["decision"]
        self.assertEqual((decision["pending_id"], decision["tool"], decision["job_id"]), ("p3", "run_shell", job["id"]))
        self.assertEqual([o["id"] for o in decision["options"]], ["approve", "deny"])

    def test_approval_card_without_option_ids_is_answered_by_label(self):
        conversation = create_conversation()
        questions = [{"question": "Run it?", "kind": "approval", "options": [{"label": "Setujui"}, {"label": "Tolak"}]}]
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p6', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps(questions)))
        self.assertEqual([o["id"] for o in self.inbox()["items"][0]["decision"]["options"]], ["Setujui", "Tolak"])

    def test_job_approval_carries_a_grant_only_when_it_is_safe(self):
        import os
        import tempfile

        from store import audit

        conversation = create_conversation()
        job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
        run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conversation["id"])
        with tempfile.TemporaryDirectory() as folder:
            audit.add_folder(folder, "readwrite")  # amplop hanya menerima folder yang sudah diizinkan
            self.addCleanup(audit.remove_folder, folder)
            target = os.path.join(folder, "a.txt")
            card = {"question": "Write?", "kind": "approval", "tool": "write_file", "target": target, "options": [{"id": "approve", "label": "Allow once"}]}
            db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p7', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps([card])))
            grant = self.inbox()["items"][0]["decision"]["grant"]
        self.assertEqual(grant["adds"]["write_folders"], [os.path.normcase(os.path.realpath(folder))])
        self.assertIsNone(grant["base_hash"])

    def test_approval_without_a_job_has_no_grant(self):
        conversation = create_conversation()
        card = {"question": "Write?", "kind": "approval", "tool": "write_file", "target": "D:\\x\\a.txt", "options": [{"id": "approve", "label": "Allow once"}]}
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p8', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps([card])))
        self.assertIsNone(self.inbox()["items"][0]["decision"]["grant"])

    def test_outside_folder_card_offers_only_deny(self):
        conversation = create_conversation()
        job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
        run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conversation["id"])
        card = {"question": "Read?", "kind": "approval", "tool": "outside_access", "target": "D:\\x\\a.txt", "desktop_only": True,
                "options": [{"id": "approve", "label": "Allow once"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny"}]}
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p9', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps([card])))
        decision = self.inbox()["items"][0]["decision"]
        self.assertEqual([o["id"] for o in decision["options"]], ["deny"])
        self.assertIsNone(decision["grant"])

    def test_plain_question_has_no_decision_buttons(self):
        conversation = create_conversation()
        questions = [{"question": "Which color?", "kind": "question", "options": [{"id": "opt-1", "label": "Red"}]}]
        db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('p4', ?, 'ask_user_question', '{}', ?)", (conversation["id"], json.dumps(questions)))
        self.assertNotIn("decision", self.inbox()["items"][0])

    def test_done_card_of_another_conversation_does_not_borrow_a_job_name(self):
        job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
        job_store.create_run(job["id"], "manual", None, status="needs_approval")
        conversation = create_conversation()
        message = db.insert("messages", {"conversation_id": conversation["id"], "role": "assistant", "content": "ok"})
        db.execute("INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, response) VALUES ('p7', 'a1', ?, ?, '{}')", (conversation["id"], message["id"]))
        self.assertTrue(self.inbox()["items"][0]["title"].startswith("Chat is waiting for you:"))

    def test_recently_answered_card_is_listed_as_done_and_not_counted(self):
        conversation = create_conversation()
        message = db.insert("messages", {"conversation_id": conversation["id"], "role": "assistant", "content": "ok"})
        db.execute("INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, response) VALUES ('p5', 'a1', ?, ?, '{}')", (conversation["id"], message["id"]))
        body = self.inbox()
        self.assertEqual(body["count"], 0)
        self.assertEqual([(i["id"], i["done"], i["actionable"]) for i in body["items"]], [("question:p5", True, False)])
        db.execute("UPDATE pending_tool_call_receipts SET created_at = '2020-01-01T00:00:00.000000+00:00'")
        self.assertEqual(self.inbox()["items"], [])

    def test_recent_rejected_agent_requests_are_shown_but_not_counted(self):
        request = skill_requests.create("bad-skill", "create", reason="try")
        skill_requests.update(request["id"], status="ditolak", report={"findings": ["secrets: API key in SKILL.md"]})
        old = skill_requests.create("ancient", "create")
        skill_requests.update(old["id"], status="ditolak")
        db.execute("UPDATE skill_requests SET updated_at = '2020-01-01T00:00:00.000000+00:00' WHERE id = ?", (old["id"],))
        body = self.inbox()
        self.assertEqual(body["count"], 0)
        self.assertEqual([item["id"] for item in body["items"]], [f"request:{request['id']}"])
        self.assertIn("API key", body["items"][0]["detail"])
        self.assertFalse(body["items"][0]["actionable"])


class SetupStatusTests(InboxCase):
    def test_not_ready_without_a_provider_key(self):
        with mock.patch("provider_router.resolve_secret", return_value=None), mock.patch("routers.inbox.executor.docker_available", return_value=False):
            body = self.client.get("/api/setup/status").json()
        self.assertFalse(body["ready"])
        self.assertEqual((body["providers_with_key"], body["ready_providers"], body["folders"], body["docker"]), ([], [], 0, False))
        self.assertEqual([(step["id"], step["done"], step["required"]) for step in body["steps"]], [("provider", False, True), ("folders", False, False), ("docker", False, False)])

    def test_ready_once_an_enabled_provider_has_a_key(self):
        with mock.patch("provider_router.resolve_secret", return_value="sk-test"), mock.patch("routers.inbox.executor.docker_available", return_value=True):
            body = self.client.get("/api/setup/status").json()
        self.assertTrue(body["ready"])
        self.assertIn("gemini", body["providers_with_key"])
        self.assertIn("gemini", body["ready_providers"])
        self.assertTrue(body["docker"])

    def test_ready_with_local_providers_without_key_and_no_network(self):
        import provider_router

        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://localhost:11434/v1", None, True)
        provider_router.upsert_provider("lmstudio", "openai_compat", "LM Studio", "http://127.0.0.1:1234/v1", None, True)
        provider_router.upsert_provider("vllm", "openai_compat", "vLLM", "http://[::1]:8000/v1", None, True)
        with (
            mock.patch("provider_router.resolve_secret", return_value=None),
            mock.patch("routers.inbox.executor.docker_available", return_value=False),
            mock.patch("local_runtime.port_alive", side_effect=AssertionError("setup_status tidak boleh memanggil jaringan")),
        ):
            body = self.client.get("/api/setup/status").json()
        self.assertTrue(body["ready"])
        self.assertEqual(body["providers_with_key"], [])
        self.assertCountEqual(body["ready_providers"], ["ollama", "lmstudio", "vllm"])
        self.assertEqual(body["steps"][0], {"id": "provider", "done": True, "required": True})

    def test_disabled_local_provider_is_not_ready(self):
        import provider_router

        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://localhost:11434/v1", None, False)
        with mock.patch("provider_router.resolve_secret", return_value=None), mock.patch("routers.inbox.executor.docker_available", return_value=False):
            body = self.client.get("/api/setup/status").json()
        self.assertFalse(body["ready"])
        self.assertEqual(body["providers_with_key"], [])
        self.assertEqual(body["ready_providers"], [])
        self.assertEqual(body["steps"][0], {"id": "provider", "done": False, "required": True})

    def test_cloud_providers_without_key_stay_not_ready(self):
        import provider_router

        provider_router.upsert_provider("groq", "openai_compat", "Groq", "https://api.groq.com/openai/v1", "env:GROQ_API_KEY", True)
        provider_router.upsert_provider("spoof", "openai_compat", "Spoof", "https://localhost.evil.com/v1", None, True)
        provider_router.upsert_provider("gemini", "gemini", "Google Gemini", "http://localhost:11434/v1", "env:GEMINI_API_KEY", True)
        with mock.patch("provider_router.resolve_secret", return_value=None), mock.patch("routers.inbox.executor.docker_available", return_value=False):
            body = self.client.get("/api/setup/status").json()
        self.assertFalse(body["ready"])
        self.assertEqual(body["providers_with_key"], [])
        self.assertEqual(body["ready_providers"], [])

    def test_mixed_keyed_cloud_and_local_providers(self):
        import provider_router

        provider_router.upsert_provider("groq", "openai_compat", "Groq", "https://api.groq.com/openai/v1", "env:GROQ_API_KEY", True)
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://localhost:11434/v1", None, True)
        provider_router.upsert_provider("localkeyed", "openai_compat", "Local Keyed", "http://127.0.0.1:9000/v1", "env:LOCAL_KEY", True)

        def fake_secret(ref):
            return "sk-ok" if ref in ("env:GEMINI_API_KEY", "env:LOCAL_KEY") else None

        with mock.patch("provider_router.resolve_secret", side_effect=fake_secret), mock.patch("routers.inbox.executor.docker_available", return_value=False):
            body = self.client.get("/api/setup/status").json()
        self.assertTrue(body["ready"])
        self.assertCountEqual(body["providers_with_key"], ["gemini", "localkeyed"])
        self.assertCountEqual(body["ready_providers"], ["gemini", "ollama", "localkeyed"])

    def test_error_frame_code_for_local_only_user_is_not_provider_unconfigured(self):
        import provider_router
        from providers.errors import ProviderError, error_frame_code

        with (
            mock.patch("provider_router.resolve_secret", return_value=None),
            mock.patch("routers.inbox.executor.docker_available", side_effect=AssertionError("error_frame_code tidak boleh memanggil docker")),
        ):
            self.assertEqual(error_frame_code(ConnectionError("connection refused")), "provider_unconfigured")
            provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://localhost:11434/v1", None, True)
            self.assertEqual(error_frame_code(ConnectionError("connection refused")), "network")
            self.assertEqual(error_frame_code(ProviderError("server error", status=503)), "provider_unavailable")
            provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://localhost:11434/v1", None, False)
            self.assertEqual(error_frame_code(ConnectionError("connection refused")), "provider_unconfigured")


if __name__ == "__main__":
    unittest.main()
