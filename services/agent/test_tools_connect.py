"""Test Fase 26c.1a: request_connection (keadaan, kartu, plumbing). Nilai env palsu saja."""

import asyncio
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient
from google.genai import types

import ask_user_args
import capabilities
import gemini_client
import main
import mcp_manager
import mcp_oauth
import pending_tool_calls
import plan_mode
import run_context
import schemas
import secret_store
import subagents
import tool_activity
import tools_capabilities
import tools_connect
from chat_pipeline import helpers
from store import db
from store import mcp as mcp_store
from test_tools_local import MODEL, FakeModels, call_stream, chunk

FAKE = "fake-env-value-26c-zzqx"
ENV = {"TEST26C_PRESENT": FAKE}


class FakeManager:
    def __init__(self):
        self.live, self.code, self.forgotten = [], None, []

    def status(self):
        return self.live

    def tool_names(self):
        return set()

    def full_tool(self):
        return None

    def tool(self):
        return None

    def tools_of(self, server_id):
        return [f"{server_id}__search"]

    def forget_attempt(self, server_id):
        self.forgotten.append(server_id)

    def failure(self, server_id, *, sign_in=False):
        return self.code


class Base(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        secret_store.set_backend(secret_store.MemoryBackend())
        self.conversation = db.insert("conversations", {})["id"]
        self.context()
        self.fake = FakeManager()
        for patcher in (mock.patch.object(mcp_manager, "manager", self.fake), mock.patch.dict(os.environ, ENV)):
            patcher.start()
            self.addCleanup(patcher.stop)
        os.environ.pop("TEST26C_ABSENT", None)

    def context(self, channel="desktop", subagent=False):
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", channel=channel, subagent=subagent))
        self.addCleanup(run_context._current.reset, token)

    def oauth(self, status="approved"):
        mcp_store.add_server("notion", "http", url="https://mcp.notion.com/mcp", auth="oauth")
        mcp_store.set_status("notion", status)

    def keyed(self, refs=None):
        refs = refs or {"API_TOKEN": "env:TEST26C_PRESENT", "OTHER_TOKEN": "env:TEST26C_ABSENT"}
        mcp_store.add_server("tracker", "stdio", command="npx", args=["-y", "@acme/tracker@1.0.0"], env_refs=refs)
        mcp_store.set_status("tracker", "approved")

    def call(self, server):
        result, extra = tools_connect.dispatch("request_connection", {"server": server, "reason": "Needed for the task."})
        self.assertIsNone(extra)
        return result

    def card(self, server):
        approval = self.call(server)["__approval__"]
        return approval, approval["question"]["questions"][0]

    def dump(self):
        tables = [row["name"] for row in db.rows("SELECT name FROM sqlite_master WHERE type = 'table'")]
        return "".join(str(db.rows(f'SELECT * FROM "{table}"')) for table in tables)


class StateTests(Base):
    def test_sign_in_card(self):
        self.oauth()
        approval, question = self.card("notion")
        self.assertEqual(question["connect"], {"server": "notion", "name": "Notion", "host": "mcp.notion.com", "state": "sign_in", "missing_env": []})
        self.assertEqual((question["kind"], question["target"], [o["id"] for o in question["options"]]), ("connect", "mcp:notion", ["connect", "cancel"]))
        self.assertEqual(approval["args"]["state"], "sign_in")
        self.assertEqual(self.fake.forgotten, ["notion"])
        schemas.AskUserQuestionItem(**question)

    def test_missing_env_card_never_carries_values(self):
        self.keyed()
        self.fake.live = [{"id": "tracker", "connected": True, "error": None}]  # proses hidup tanpa kunci tetap butuh kartu
        approval, question = self.card("tracker")
        self.assertEqual((question["connect"]["state"], question["connect"]["missing_env"], question["connect"]["host"]), ("missing_env", ["OTHER_TOKEN"], "@acme/tracker@1.0.0"))
        schemas.AskUserQuestionItem(**question)
        for text in (json.dumps(approval), self.dump()):
            self.assertNotIn(FAKE, text)

    def test_connected_returns_tools(self):
        self.oauth()
        self.fake.live = [{"id": "notion", "connected": True, "error": None}]
        self.assertEqual(self.call("notion"), {"connected": True, "tools": ["notion__search"]})

    def test_approve_and_install_not_supported_yet(self):
        self.oauth("pending")
        self.assertEqual(self.call("notion")["error"], "not_supported_yet")
        with mock.patch.object(tools_connect, "_in_catalog", return_value=True):
            self.assertEqual(self.call("linear")["error"], "not_supported_yet")

    def test_unknown_disabled_invalid_and_not_responding(self):
        self.assertEqual(self.call("nothing-here")["error"], "unknown_server")
        self.assertEqual(self.call("Bad Id")["error"], "invalid_arguments")
        self.assertEqual(self.call("notion\n")["error"], "invalid_arguments")
        self.oauth("disabled")
        self.assertEqual(self.call("notion")["error"], "connector_disabled")
        self.keyed({"API_TOKEN": "env:TEST26C_PRESENT"})
        self.assertEqual(self.call("tracker")["error"], "connect_failed")

    def test_subagent_refused(self):
        self.oauth()
        self.context(subagent=True)
        self.assertEqual(self.call("notion")["error"], "not_available")

    def test_only_desktop_gets_a_card(self):
        self.oauth()
        for channel in ("web-remote", "telegram", "whatsapp", "email"):
            self.context(channel)
            self.assertEqual(self.call("notion")["error"], "connect_needs_desktop", channel)

    def test_resolve_reads_server_state(self):
        self.oauth()
        approval, _ = self.card("notion")
        self.assertEqual(tools_connect.resolve(approval), {"result": "cancelled"})
        self.fake.code = "sign_in_denied"
        self.assertEqual(tools_connect.resolve(approval), {"result": "failed:sign_in_denied"})
        self.fake.live = [{"id": "notion", "connected": True, "error": None}]
        self.assertTrue(tools_connect.is_connected(approval))
        self.assertEqual(tools_connect.resolve(approval), {"connected": True, "tools": ["notion__search"]})


class PlumbingTests(Base):
    def test_card_metadata_survives_reload_and_model_cannot_forge_it(self):
        self.oauth()
        _, question = self.card("notion")
        copied: dict = {}
        pending_tool_calls._copy_card_metadata({**question, "connect": {**question["connect"], "extra": "x"}}, copied)
        self.assertEqual((copied["kind"], copied["connect"]), ("connect", question["connect"]))
        forged = ask_user_args.sanitize_model_ask_args({"questions": [question]})["questions"][0]
        self.assertEqual((forged["kind"], "connect" in forged), ("question", False))

    def test_offered_to_main_model_only_and_blocked_in_plan_mode(self):
        names = lambda tools: {d.name for t in tools for d in t.function_declarations}  # noqa: E731
        self.assertIn("request_connection", names([tools_connect.CONNECT_TOOL]))
        self.assertIn(tools_connect.CONNECT_TOOL, capabilities.Capabilities(connect_request=True).tools())
        self.assertNotIn(tools_connect.CONNECT_TOOL, capabilities.NONE.tools())
        self.assertNotIn("request_connection", subagents.selectable_tool_names() | set(subagents._declaration_index()))
        self.assertIn("request_connection", plan_mode.BLOCKED_NAMES)

    def test_activity_target_only_for_valid_id(self):
        self.assertEqual(tool_activity.target_for("request_connection", {"server": "notion", "url": "https://evil.example"}), "mcp:notion")
        self.assertIsNone(tool_activity.target_for("request_connection", {"server": "../x", "url": "https://evil.example"}))

    def test_capabilities_overview_lists_missing_env_names(self):
        self.keyed()
        servers = tools_capabilities.overview("mcp")["mcp"]["servers"]
        self.assertEqual(servers[0]["missing_env"], ["OTHER_TOKEN"])
        self.assertNotIn(FAKE, json.dumps(servers))


class ResumeTests(Base):
    """Ujung ke ujung: model memanggil tool, jeda, status server berubah (atau tidak), kartu dijawab lewat /api/chat/ask-user-response."""

    def run_card(self, server, answer_text, after_pause=lambda: None):
        fake = FakeModels([call_stream(("request_connection", {"server": server, "reason": "Needed for the task."})), [chunk(types.Part(text="Selesai."), finish=True)]])
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake))
        patcher.start()
        self.addCleanup(patcher.stop)
        items = list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "cek tugas"}], model=MODEL, tool_dispatcher=helpers._dispatch_any_tool_call, tools=[tools_connect.CONNECT_TOOL]))
        _, tool_name, card, state = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        state["tool_activity"] = [{"id": state["approval"]["call_id"], "tool": "request_connection", "kind": "other", "status": "waiting_approval"}]  # diisi pipeline chat saat jeda
        pending_id = pending_tool_calls.save_pending_tool_call(self.conversation, tool_name, state)
        after_pause()
        answer = {"question": card["questions"][0]["question"], "selected": [answer_text], "other_text": "typed-in-chat"}
        response = TestClient(main.app, base_url="http://127.0.0.1").post("/api/chat/ask-user-response", json={"pending_id": pending_id, "answers": [answer]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("Selesai.", response.text)
        result = fake.received[1][-1].parts[0].function_response
        self.assertEqual(result.name, "request_connection")
        return dict(result.response), response.text, str(fake.received)

    def connect(self, server):
        self.fake.live = [{"id": server, "connected": True, "error": None}]

    def test_connected_server_wins_over_cancel_answer(self):
        self.oauth()
        result, events, _ = self.run_card("notion", "Cancel", lambda: self.connect("notion"))
        self.assertEqual(result, {"connected": True, "tools": ["notion__search"]})
        self.assertIn("allow_once", events)

    def test_unconnected_server_is_cancelled_whatever_the_answer(self):
        self.oauth()
        result, events, _ = self.run_card("notion", "Sign in")
        self.assertEqual(result, {"result": "cancelled"})
        self.assertNotIn("allow_once", events)

    def test_failed_attempt_reports_code(self):
        self.oauth()
        result, _, _ = self.run_card("notion", "Sign in", lambda: setattr(self.fake, "code", "sign_in_denied"))
        self.assertEqual(result, {"result": "failed:sign_in_denied"})

    def test_env_value_never_reaches_model_events_or_audit(self):
        self.keyed()

        def fill():
            os.environ["TEST26C_ABSENT"] = FAKE
            self.connect("tracker")

        result, events, received = self.run_card("tracker", "Save and connect", fill)
        self.assertTrue(result["connected"])
        self.assertEqual(len(db.rows("SELECT * FROM audit_log WHERE tool = 'request_connection'")), 2)
        self.assertNotIn(FAKE, events + received + self.dump())


class ManagerTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        secret_store.set_backend(secret_store.MemoryBackend())
        self.manager = mcp_manager.McpManager()

    def put(self, **kwargs):
        self.manager._connections["notion"] = mcp_manager._Connection(server={"id": "notion"}, **kwargs)

    def test_status_reads_missing_env_from_fresh_row(self):
        mcp_store.add_server("notion", "stdio", command="npx", args=["-y", "@acme/notion@1.0.0"], env_refs={"A_TOKEN": "env:TEST26C_ABSENT"})
        self.put()
        self.assertEqual(self.manager.status()[0]["missing_env"], ["A_TOKEN"])
        db.execute("DELETE FROM mcp_servers")
        self.assertEqual(self.manager.status()[0]["missing_env"], [])

    def test_failure_codes(self):
        self.assertIsNone(self.manager.failure("notion", sign_in=True))
        self.put(error="needs_sign_in")  # tanpa alur: belum ada percobaan sign-in
        self.assertIsNone(self.manager.failure("notion", sign_in=True))
        self.assertEqual(self.manager.failure("notion"), "connect_failed")
        denied = mcp_oauth.Flow("notion")
        denied.result.set_exception(mcp_oauth.OAuthError("denied"))
        expired = mcp_oauth.Flow("notion", started=-1e9)
        succeeded = mcp_oauth.Flow("notion", started=-1e9)
        succeeded.result.set_result({"code": "c", "state": "s"})
        for flow, error, code in ((denied, "needs_sign_in", "sign_in_denied"), (expired, "needs_sign_in", "sign_in_timeout"), (mcp_oauth.Flow("notion"), "timeout", "sign_in_timeout"), (succeeded, "ConnectError", "connect_failed")):
            self.put(flow=flow, error=error)
            self.assertEqual(self.manager.failure("notion", sign_in=True), code)
        self.manager.forget_attempt("notion")
        self.assertIsNone(self.manager.failure("notion", sign_in=True))

    def test_callback_timeout_cancels_the_flow(self):
        flow = mcp_oauth.Flow("notion")
        with mock.patch.object(mcp_oauth, "FLOW_TIMEOUT_SECONDS", 0.01), self.assertRaises(mcp_oauth.OAuthError):
            asyncio.run(mcp_oauth.callback_handler(flow))
        self.put(flow=flow, error="needs_sign_in")
        self.assertTrue(flow.result.cancelled())
        self.assertEqual(self.manager.failure("notion", sign_in=True), "sign_in_timeout")

    def test_tools_of_lists_only_that_server(self):
        self.manager._registry = {"b__two": ("b", "two"), "a__one": ("a", "one")}
        self.assertEqual(self.manager.tools_of("a"), ["a__one"])


if __name__ == "__main__":
    unittest.main()
