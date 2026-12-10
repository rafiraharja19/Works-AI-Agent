"""Test Fase 26.3: request_secret. Nilai rahasia palsu saja."""

import json
import logging
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient
from google.genai import types

import capabilities
import gemini_client
import main
import pending_tool_calls
import plan_mode
import remote_access
import run_context
import secret_store
import subagents
import tool_activity
import tools_secret
from chat_pipeline import helpers
from store import db
from resume_guard import validate_resumable_state
from test_tools_local import MODEL, FakeModels, call_stream, chunk

FAKE = "fake-secret-value-263-zzqx"
ARGS = {"name": "tavily_api_key", "service": "Tavily", "reason": "Web search needs a key."}


class SecretBase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        secret_store.set_backend(secret_store.MemoryBackend())
        self.conversation = db.insert("conversations", {})["id"]
        self.context("desktop")
        self.client = TestClient(main.app, base_url="http://127.0.0.1")

    def context(self, channel, subagent=False):
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", channel=channel, subagent=subagent))
        self.addCleanup(run_context._current.reset, token)

    def pause(self, args=ARGS):
        """Panggil tool dan simpan jeda seperti loop agentik; kembalikan (id, approval)."""
        result, _ = helpers._dispatch_any_tool_call("request_secret", dict(args))
        approval = result["__approval__"]
        question = approval.pop("question")
        approval.update({"call_id": "c1", "slot": 0, "results": [None], "image_parts": []})
        pending_id = pending_tool_calls.save_pending_tool_call(self.conversation, "ask_user_question", {"tool_name": "ask_user_question", "approval": approval})
        return pending_id, {**approval, "question": question}

    def post(self, pending_id, body):
        return self.client.post(f"/api/secrets/requests/{pending_id}", content=body if isinstance(body, bytes) else json.dumps(body).encode(), headers={"content-type": "application/json"})

    def dump(self):
        tables = [row["name"] for row in db.rows("SELECT name FROM sqlite_master WHERE type = 'table'")]
        return "".join(str(db.rows(f'SELECT * FROM "{table}"')) for table in tables)


class CardAndSaveTests(SecretBase):
    def test_card_shows_name_and_service_without_overwrite(self):
        _, approval = self.pause()
        question = approval["question"]
        text = json.dumps(question)
        for expected in ("secret:tavily_api_key", "Tavily", "save_secret"):
            self.assertIn(expected, text)
        self.assertNotIn("replace_secret", text)
        validate_resumable_state({"tool_name": "ask_user_question", "contents": [{}], "model": next(iter(__import__("model_registry").MODELS)), "system_instruction": "", "approval": {k: v for k, v in approval.items() if k != "question"}})

    def test_saved_value_stays_out_of_database_logs_and_response(self):
        pending_id, approval = self.pause()
        logging.getLogger().setLevel(logging.DEBUG)
        self.addCleanup(logging.getLogger().setLevel, logging.WARNING)
        with self.assertLogs(level="DEBUG") as logs:
            logging.getLogger("test").debug("start")
            response = self.post(pending_id, {"value": FAKE})
            result = tools_secret.resolve(approval, pending_id)
        self.assertEqual((response.status_code, response.json()), (200, {"saved": "secret:tavily_api_key"}))
        self.assertEqual(secret_store.get("tavily_api_key"), FAKE)
        self.assertEqual(result, {"result": "secret:tavily_api_key"})
        self.assertNotIn(FAKE, "\n".join(logs.output))
        self.assertNotIn(FAKE, self.dump())  # secrets terenkripsi; messages, audit_log, pending_* tanpa nilai
        self.assertIn("secret_set", self.dump())
        self.assertEqual(self.post(pending_id, {"value": FAKE}).status_code, 409)

    def test_overwrite_needs_confirmation(self):
        secret_store.put("tavily_api_key", "fake-old-value")
        pending_id, approval = self.pause()
        self.assertIn("replace_secret", json.dumps(approval["question"]))
        for body in ({"value": FAKE}, {"value": FAKE, "overwrite": "yes"}):
            response = self.post(pending_id, body)
            self.assertEqual(response.status_code, 409)
            self.assertNotIn(FAKE, response.text)
        self.assertEqual(secret_store.get("tavily_api_key"), "fake-old-value")
        self.assertEqual(self.post(pending_id, {"value": FAKE, "overwrite": True}).status_code, 200)
        self.assertEqual(secret_store.get("tavily_api_key"), FAKE)

    def test_bad_bodies_never_echo_value(self):
        pending_id, _ = self.pause()
        bodies = [f'["{FAKE}"]'.encode(), f'{{"value": "{FAKE}"'.encode(), {"value": [FAKE]}, {"value": FAKE * 400}, ('{"value": "' + FAKE + '\\ud800"}').encode(), {"value": ""}]
        for body in bodies:
            response = self.post(pending_id, body)
            self.assertEqual(response.status_code, 400)
            self.assertNotIn(FAKE, response.text)
        self.assertIsNone(secret_store.get("tavily_api_key"))
        self.assertIsNone(pending_tool_calls.load_action_result(pending_id))

    def test_only_pending_secret_card_accepts_value(self):
        self.assertEqual(self.post("missing", {"value": FAKE}).status_code, 404)
        other = pending_tool_calls.save_pending_tool_call(db.insert("conversations", {})["id"], "ask_user_question", {"approval": {"tool": "write_file", "args": {"name": "x"}}})
        self.assertEqual(self.post(other, {"value": FAKE}).status_code, 404)
        pending_id, _ = self.pause()
        db.execute("UPDATE pending_tool_calls SET status = 'running' WHERE id = ?", (pending_id,))
        self.assertEqual(self.post(pending_id, {"value": FAKE}).status_code, 409)
        self.assertIsNone(secret_store.get("tavily_api_key"))

    def test_secret_card_cannot_become_an_allow_rule(self):
        pending_id, _ = self.pause()
        response = self.client.post(f"/api/approvals/{pending_id}/rule", json={"pattern": "*", "scope": "everywhere"})
        self.assertIn(response.status_code, (400, 404, 409), response.text)
        self.assertEqual(db.rows("SELECT id FROM approval_rules"), [])
        self.assertEqual(self.post(pending_id, {"value": FAKE}).status_code, 200)  # kartu tetap menunggu

    def test_cancel_and_forged_answers_give_cancelled(self):
        pending_id, approval = self.pause()
        self.assertEqual(tools_secret.resolve(approval, pending_id), {"result": "cancelled"})
        self.assertEqual(tools_secret.resolve(approval, None), {"result": "cancelled"})


class LinkAndTargetTests(SecretBase):
    def test_https_link_reaches_pending_card_and_inbox(self):
        url = "https://app.tavily.com/home?tab=keys"
        pending_id, approval = self.pause({**ARGS, "url": url})
        self.assertEqual(approval["question"]["questions"][0]["url"], url)
        self.assertNotIn("url", approval["args"])
        restored = {}
        pending_tool_calls._copy_card_metadata(approval["question"]["questions"][0], restored)  # whitelist kartu pemulihan (muat ulang, Inbox)
        self.assertEqual(restored["url"], url)

    def test_untrusted_link_is_dropped(self):
        bad = ["http://tavily.com", "javascript:alert(1)", "https://user:pass@tavily.com", "https://tavily.com@evil.test/", "https://tàvily.com",
               "https://tavily.com/a b", "https://evil.test\\@tavily.com", "https://tavily.com/\x7f", "https://tavily.com\n", "https://", "https://tavily.com:99999/",
               "https://tavily.com/" + "a" * 300, 5, None]
        for url in bad:
            result, _ = tools_secret.dispatch("request_secret", {**ARGS, "url": url})
            self.assertNotIn("url", result["__approval__"]["question"]["questions"][0], repr(url))

    def test_model_cannot_add_link_through_ask_user_question(self):
        import ask_user_args
        self.assertIn("url", ask_user_args._SYSTEM_ITEM_KEYS)

    def test_activity_target_is_only_the_secret_name(self):
        self.assertEqual(tool_activity.target_for("request_secret", {**ARGS, "url": "https://app.tavily.com"}), "secret:tavily_api_key")
        self.assertIsNone(tool_activity.target_for("request_secret", {"name": "Bad Name", "url": "https://app.tavily.com"}))


class ResumeTests(SecretBase):
    """Ujung ke ujung: model memanggil tool, jeda, nilai diisi lewat endpoint, kartu dijawab lewat /api/chat/ask-user-response."""

    def run_card(self, fill):
        fake = FakeModels([call_stream(("request_secret", ARGS)), [chunk(types.Part(text="Selesai."), finish=True)]])
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake))
        patcher.start()
        self.addCleanup(patcher.stop)
        items = list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "cari di web"}], model=MODEL, tool_dispatcher=helpers._dispatch_any_tool_call, tools=[tools_secret.SECRET_TOOL]))
        _, tool_name, card, state = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        pending_id = pending_tool_calls.save_pending_tool_call(self.conversation, tool_name, state)
        if fill:
            self.assertEqual(self.post(pending_id, {"value": FAKE}).status_code, 200)
        answer = {"question": card["questions"][0]["question"], "selected": ["Save"], "other_text": "typed-in-chat"}
        response = self.client.post("/api/chat/ask-user-response", json={"pending_id": pending_id, "answers": [answer]})
        self.assertEqual(response.status_code, 200, response.text)
        return fake, response

    def test_saved_value_never_reaches_model_events_or_database(self):
        fake, response = self.run_card(fill=True)
        result = fake.received[1][-1].parts[0].function_response
        self.assertEqual((result.name, dict(result.response)), ("request_secret", {"result": "secret:tavily_api_key"}))
        self.assertIn("Selesai.", response.text)
        everything = str(fake.received) + response.text + self.dump()
        self.assertNotIn(FAKE, everything)
        self.assertNotIn("typed-in-chat", everything)  # teks bebas kartu generik: rahasia yang salah ketik tidak boleh tersimpan
        self.assertTrue(db.rows("SELECT 1 FROM messages"))

    def test_answering_without_filling_is_cancelled(self):
        fake, _ = self.run_card(fill=False)
        self.assertEqual(dict(fake.received[1][-1].parts[0].function_response.response), {"result": "cancelled"})
        self.assertIsNone(secret_store.get("tavily_api_key"))


class DeniedTests(SecretBase):
    def test_channels_are_refused_with_guidance(self):
        for channel in ("telegram", "whatsapp", "email", "scheduler", "webhook"):
            self.context(channel)
            result, _ = helpers._dispatch_any_tool_call("request_secret", dict(ARGS))
            self.assertEqual(result["error"], "secret_needs_desktop", channel)
            self.assertIn("Works", result["message"])
        self.assertEqual(db.rows("SELECT id FROM pending_tool_calls"), [])

    def test_remote_cannot_fill_or_overwrite(self):
        # 31.10 K7a (audit 26 S3): kartu boleh muncul di remote, tetapi mengisinya hanya dari desktop.
        self.context("web-remote")
        self.assertIn("__approval__", tools_secret.dispatch("request_secret", dict(ARGS))[0])
        for method, path in (("POST", "/api/secrets/requests/abc"), ("GET", "/api/secrets"), ("PUT", "/api/secrets/requests"), ("POST", "/api/secrets/requests/a/b"), ("POST", "/api/secrets/x/test")):
            self.assertFalse(remote_access.is_allowed(method, path), path)
        self.assertFalse([1 for _, pattern in remote_access.ALLOWED if "secrets" in pattern.pattern])

    def test_overwrite_from_web_remote_principal_is_refused(self):
        secret_store.put("tavily_api_key", "fake-old-value")
        pending_id, _ = self.pause()
        with mock.patch("routers.secrets.principal_for", return_value=SimpleNamespace(channel="web-remote")):
            response = self.post(pending_id, {"value": FAKE, "overwrite": True})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (403, "not_available_remotely"))
        self.assertEqual(secret_store.get("tavily_api_key"), "fake-old-value")

    def test_subagents_do_not_get_the_tool(self):
        self.assertIn(tools_secret.SECRET_TOOL, capabilities.gather("", True).tools())
        self.assertNotIn(tools_secret.SECRET_TOOL, capabilities.NONE.tools())
        self.assertNotIn("request_secret", subagents.selectable_tool_names() | set(subagents._declaration_index()))
        self.context("desktop", subagent=True)
        self.assertEqual(helpers._dispatch_any_tool_call("request_secret", dict(ARGS))[0]["error"], "not_available")

    def test_plan_mode_and_arguments(self):
        self.assertIn("request_secret", plan_mode.BLOCKED_NAMES)
        for bad in ({"name": "Bad-Name"}, {"name": "ok", "service": ""}, {"name": 5}):
            self.assertEqual(tools_secret.dispatch("request_secret", {**ARGS, **bad})[0]["error"], "invalid_arguments")


if __name__ == "__main__":
    unittest.main()
