"""Test Fase 26c.1–26c.2: request_connection (keadaan sign_in, missing_env, approve, install, keamanan, OSV, resume). Nilai env palsu saja."""

import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient
from google.genai import types

import ask_user_args
import capabilities
import catalog_import
import curated_catalog
import gemini_client
import main
import mcp_manager
import mcp_oauth
import osv_check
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
from store import audit, catalog, db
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
        osv_check.clear_cache()
        self.addCleanup(osv_check.clear_cache)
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

    def test_approve_card_pending_and_reapproval_make_no_changes(self):
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"], env_refs={"API_TOKEN": "env:TEST26C_PRESENT"})
        approval, question = self.card("notes")
        self.assertEqual(question["question"], "Approve Notes")
        self.assertEqual([o["label"] for o in question["options"]], ["Approve and connect", "Cancel"])
        self.assertEqual(
            question["connect"],
            {
                "server": "notes",
                "name": "Notes",
                "host": "notes-mcp@1.4.1",
                "state": "approve",
                "missing_env": [],
                "transport": "stdio",
                "command": "npx -y notes-mcp@1.4.1",
                "auth": "none",
                "env": ["API_TOKEN"],
                "source": "installed",
                "reapproval": False,
            },
        )
        schemas.AskUserQuestionItem(**question)
        self.assertEqual(mcp_store.get("notes")["status"], "pending")  # tanpa klik pemilik tidak ada perubahan
        self.assertNotIn(FAKE, json.dumps(approval) + self.dump())

        # reapproval (command_changed/reapproval=1) tetap kartu approve, dan batal bukan connect_failed
        mcp_store.set_status("notes", "approved")
        mcp_store.set_reapproval("notes", True)
        self.fake.live = [{"id": "notes", "connected": False, "error": "command_changed"}]
        self.fake.code = "connect_failed"
        re_approval, re_question = self.card("notes")
        self.assertEqual((re_question["connect"]["state"], re_question["connect"]["reapproval"]), ("approve", True))
        self.assertEqual(tools_connect.resolve(re_approval), {"result": "cancelled"})

    def test_install_card_from_catalog_makes_no_changes(self):
        approval, question = self.card("google-workspace")
        self.assertEqual(question["question"], "Install Google Workspace")
        self.assertEqual([o["label"] for o in question["options"]], ["Install", "Cancel"])
        connect = question["connect"]
        self.assertEqual((connect["server"], connect["state"], connect["source"], connect["transport"], connect["auth"]), ("google-workspace", "install", "catalog", "stdio", "none"))
        self.assertEqual(connect["host"], "taylorwilsdon")
        self.assertIn("workspace-mcp==", connect["command"])
        self.assertEqual(connect["env"], ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"])
        self.assertIn("gmail.googleapis.com", connect["api_hosts"])
        schemas.AskUserQuestionItem(**question)
        self.assertEqual(mcp_store.list_servers(), [])  # belum terpasang atau diantrekan
        self.assertEqual(catalog.list_items(), [])

    def test_invalid_catalog_id_and_non_mcp_items_are_refused(self):
        self.assertEqual(self.call("not-in-catalog")["error"], "unknown_server")
        self.assertEqual(self.call("openclaw-weather")["error"], "unknown_server")  # skill katalog bukan server MCP
        for bad in ("Bad Id", "notion\n", "../etc/passwd", "https://evil.example/mcp", "npx -y evil@1.0.0", "notes;rm -rf /", "a" * 33):
            with self.subTest(bad=bad):
                self.assertEqual(self.call(bad)["error"], "invalid_arguments")
        with mock.patch.object(curated_catalog, "all_items", side_effect=curated_catalog.CuratedError("curated_manifest_invalid", "broken")):
            self.assertEqual(self.call("google-workspace")["error"], "unknown_server")

    def test_argument_injection_is_refused_and_audited(self):
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])
        for extra in (
            {"command": "powershell -c calc"},
            {"args": ["-y", "evil@1.0.0"]},
            {"url": "https://evil.example/mcp"},
            {"repo": "https://evil.example/repo"},
            {"state": "connected"},
            {"connect": {"command": "evil"}},
        ):
            with self.subTest(extra=extra):
                result, _ = tools_connect.dispatch("request_connection", {"server": "google-workspace", "reason": "Need it.", **extra})
                self.assertEqual(result["error"], "invalid_arguments")
        self.assertEqual(mcp_store.get("notes")["status"], "pending")
        self.assertEqual(catalog.list_items(), [])
        blocked = [row for row in audit.recent(20, "request_connection") if row["decision"] == "blocked"]
        self.assertGreaterEqual(len(blocked), 6)
        self.assertEqual(tools_connect.dispatch("request_connection", {"server": "notes", "reason": ["not-a-string"]})[0]["error"], "invalid_arguments")
        self.assertEqual(tools_connect.dispatch("request_connection", "not-a-dict")[0]["error"], "invalid_arguments")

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
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])
        self.context(subagent=True)
        for server in ("notion", "notes", "google-workspace"):
            with self.subTest(server=server):
                self.assertEqual(self.call(server)["error"], "not_available")
        self.assertEqual(mcp_store.get("notes")["status"], "pending")
        self.assertEqual(catalog.list_items(), [])

    def test_channel_policy_allows_only_sign_in_on_messaging_channels(self):
        self.oauth()
        self.keyed()
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])
        for channel in ("web-remote", "scheduler", "webhook"):
            self.context(channel)
            for server in ("notion", "tracker", "notes", "google-workspace"):
                self.assertEqual(self.call(server)["error"], "connect_needs_desktop", (channel, server))
        for channel in ("telegram", "whatsapp", "email"):
            self.context(channel)
            for server in ("tracker", "notes", "google-workspace"):
                result = self.call(server)
                self.assertEqual(result["error"], "connect_needs_desktop", (channel, server))
                self.assertIn("Open Works on your PC to connect", result["message"])
            approval, question = self.card("notion")
            self.assertEqual((question["kind"], question["connect"]["state"], question["connect"]["server"]), ("connect", "sign_in", "notion"))
            self.assertNotIn("http://", json.dumps(approval))
            self.assertNotIn("https://", json.dumps(approval))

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
        _, install_q = self.card("google-workspace")
        copied_install: dict = {}
        pending_tool_calls._copy_card_metadata({**install_q, "connect": {**install_q["connect"], "extra": "x"}}, copied_install)
        self.assertEqual((copied_install["kind"], copied_install["connect"]), ("connect", install_q["connect"]))
        forged = ask_user_args.sanitize_model_ask_args({"questions": [install_q]})["questions"][0]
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


class _ResumeBase(Base):
    """Helper ujung ke ujung: model memanggil tool, jeda, status server berubah (atau tidak), kartu dijawab lewat /api/chat/ask-user-response."""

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


class ResumeTests(_ResumeBase):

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


def _osv_reply(*vulns):
    return lambda url, body, limit: json.dumps({"vulns": list(vulns)}).encode("utf-8")


def _catalog_mcp_entry(entry_id="notes-cat", pkg="notes-cat@1.2.3"):
    raw = {
        "id": entry_id,
        "kind": "mcp",
        "repo": "https://github.com/acme/notes-cat",
        "path": "",
        "commit_sha": "a" * 40,
        "license": "MIT",
        "tier": 1,
        "windows": "ok",
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", pkg],
        "requires": {"bins": ["npx"], "env": ["NOTES_KEY"], "os": []},
        "install_hints": {},
        "api_hosts": ["api.notes.example"],
        "summary": "Notes connector.",
        "suggested_profiles": [],
        "read_tools": ["list_notes"],
    }
    raw["tree_hash"] = curated_catalog.manifest_hash(raw)
    return curated_catalog.validate_entry(raw)


class ApproveInstallFlowTests(_ResumeBase):
    """26c.2: ujung ke ujung approve & install lewat rute admin/katalog yang ada, cek OSV, dan jaminan tanpa klik pemilik = tanpa perubahan."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.cat_entry = _catalog_mcp_entry()
        self.manifest = self.root / "curated.json"
        self.manifest.write_text(json.dumps({"version": 1, "items": [self.cat_entry]}), encoding="utf-8")
        self.fake.connect = mock.Mock(side_effect=self._fake_connect)
        for patcher in (
            mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data")}),
            mock.patch.object(curated_catalog, "MANIFEST", self.manifest),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def _fake_connect(self, server_id, **_kwargs):
        self.connect(server_id)
        return True

    def client(self):
        return TestClient(main.app, base_url="http://127.0.0.1")

    def test_approve_without_owner_click_changes_nothing(self):
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])
        result, events, _ = self.run_card("notes", "Approve and connect")
        self.assertEqual(result, {"result": "cancelled"})
        self.assertNotIn("allow_once", events)
        self.assertEqual(mcp_store.get("notes")["status"], "pending")
        self.fake.connect.assert_not_called()

    def test_approve_osv_malware_blocks_and_fails_card(self):
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "evil-notes@1.0.0"])

        def owner_clicks():
            with mock.patch.object(osv_check, "default_transport", _osv_reply({"id": "MAL-2026-9999", "summary": "Malware"})):
                adv = self.client().post("/api/mcp/servers/notes/advisory")
                self.assertEqual((adv.status_code, adv.json()["status"]), (200, "malware"))
                res = self.client().post("/api/mcp/servers/notes/approve")
                self.assertEqual((res.status_code, res.json()["detail"]["code"]), (409, "package_malware"))

        result, events, _ = self.run_card("notes", "Cancel", owner_clicks)
        self.assertEqual(result, {"result": "failed:package_malware"})
        self.assertNotIn("allow_once", events)
        self.assertEqual(mcp_store.get("notes")["status"], "pending")
        self.fake.connect.assert_not_called()

    def test_approve_osv_clean_connects_and_resumes_tools(self):
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "good-notes@1.4.1"])

        def owner_clicks():
            with mock.patch.object(osv_check, "default_transport", _osv_reply()):
                adv = self.client().post("/api/mcp/servers/notes/advisory")
                self.assertEqual((adv.status_code, adv.json()["status"]), (200, "clean"))
                res = self.client().post("/api/mcp/servers/notes/approve")
                self.assertEqual((res.status_code, res.json()["status"], res.json()["connected"]), (200, "approved", True))

        result, events, _ = self.run_card("notes", "Approve and connect", owner_clicks)
        self.assertEqual(result, {"connected": True, "tools": ["notes__search"]})
        self.assertIn("allow_once", events)
        self.assertEqual(mcp_store.get("notes")["status"], "approved")

    def test_install_without_owner_click_changes_nothing(self):
        result, events, _ = self.run_card("notes-cat", "Install")
        self.assertEqual(result, {"result": "cancelled"})
        self.assertNotIn("allow_once", events)
        self.assertEqual(mcp_store.list_servers(), [])
        self.assertEqual(catalog.list_items(), [])
        self.fake.connect.assert_not_called()

    def test_install_osv_malware_blocks_and_fails_card(self):
        def owner_clicks():
            inst = self.client().post("/api/catalog/recommended/notes-cat/install")
            self.assertEqual(inst.status_code, 202)
            item_id = inst.json()["queued"][0]["id"]
            self.assertEqual(mcp_store.list_servers(), [])  # klik Install belum mendaftarkan server
            with mock.patch.object(osv_check, "default_transport", _osv_reply({"id": "MAL-2026-8888", "summary": "Malware"})):
                adv = self.client().post("/api/mcp/servers/notes-cat/advisory")
                self.assertEqual((adv.status_code, adv.json()["status"]), (200, "malware"))
                res = self.client().post(f"/api/catalog/{item_id}/approve")
                self.assertEqual((res.status_code, res.json()["detail"]["code"]), (409, "package_malware"))

        result, events, _ = self.run_card("notes-cat", "Cancel", owner_clicks)
        self.assertEqual(result, {"result": "failed:package_malware"})
        self.assertNotIn("allow_once", events)
        self.assertEqual(mcp_store.list_servers(), [])
        self.fake.connect.assert_not_called()

    def test_install_two_click_flow_clean_connects_and_reinstall_after_delete_works(self):
        def owner_clicks():
            inst = self.client().post("/api/catalog/recommended/notes-cat/install")
            self.assertEqual(inst.status_code, 202)
            item_id = inst.json()["queued"][0]["id"]
            self.assertEqual(mcp_store.list_servers(), [])
            with mock.patch.object(osv_check, "default_transport", _osv_reply()):
                adv = self.client().post("/api/mcp/servers/notes-cat/advisory")
                self.assertEqual((adv.status_code, adv.json()["status"]), (200, "clean"))
                res = self.client().post(f"/api/catalog/{item_id}/approve")
                self.assertEqual((res.status_code, res.json()["review_status"], res.json()["connected"]), (200, "approved", True))

        result, events, _ = self.run_card("notes-cat", "Install", owner_clicks)
        self.assertEqual(result, {"connected": True, "tools": ["notes-cat__search"]})
        self.assertIn("allow_once", events)
        server = mcp_store.get("notes-cat")
        self.assertEqual((server["status"], server["trust"], server["command"], server["args"]), ("approved", "ask", "npx", ["-y", "notes-cat@1.2.3"]))

        # hapus server lalu pasang ulang dari katalog harus kembali ke antrean dan bisa disetujui
        mcp_store.delete("notes-cat")
        self.fake.live = []
        re_inst = self.client().post("/api/catalog/recommended/notes-cat/install")
        self.assertEqual((re_inst.status_code, re_inst.json()["queued"][0]["review_status"]), (202, "queued"))

    def test_advisory_refuses_tampered_queued_catalog_definition(self):
        inst = self.client().post("/api/catalog/recommended/notes-cat/install")
        item_id = inst.json()["queued"][0]["id"]
        path = catalog_import.cache_dir(item_id) / catalog_import.MCP_DEFINITION
        data = json.loads(path.read_text(encoding="utf-8"))
        data["args"] = ["-y", "tampered@9.9.9"]
        path.write_text(json.dumps(data), encoding="utf-8")
        adv = self.client().post("/api/mcp/servers/notes-cat/advisory")
        self.assertEqual((adv.status_code, adv.json()["detail"]["code"]), (404, "mcp_server_not_found"))

    def test_install_http_oauth_catalog_card_and_osv_unchecked_allowed(self):
        http_raw = {
            "id": "notion-cat",
            "kind": "mcp",
            "repo": "https://github.com/makenotion/notion-mcp",
            "path": "",
            "commit_sha": "b" * 40,
            "license": "MIT",
            "tier": 1,
            "windows": "ok",
            "transport": "http",
            "url": "https://mcp.notion.com/mcp",
            "auth": "oauth",
            "requires": {"bins": [], "env": [], "os": []},
            "install_hints": {},
            "api_hosts": ["api.notion.com"],
            "summary": "Notion connector.",
            "suggested_profiles": [],
            "read_tools": [],
        }
        http_raw["tree_hash"] = curated_catalog.manifest_hash(http_raw)
        http_entry = curated_catalog.validate_entry(http_raw)
        self.manifest.write_text(json.dumps({"version": 1, "items": [self.cat_entry, http_entry]}), encoding="utf-8")

        _, question = self.card("notion-cat")
        connect = question["connect"]
        self.assertEqual((connect["transport"], connect["auth"], connect["host"], connect["command"]), ("http", "oauth", "mcp.notion.com", "https://mcp.notion.com/mcp"))
        self.assertEqual(connect["api_hosts"], ["api.notion.com", "mcp.notion.com"])
        schemas.AskUserQuestionItem(**question)

        # K-13: OSV tidak terjangkau = unchecked, pemilik tetap boleh menyetujui
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "unchecked-notes@1.0.0"])

        def owner_clicks():
            def down(*_):
                raise OSError("osv unreachable")

            with mock.patch.object(osv_check, "default_transport", down):
                adv = self.client().post("/api/mcp/servers/notes/advisory")
                self.assertEqual((adv.status_code, adv.json()["status"]), (200, "unchecked"))
                res = self.client().post("/api/mcp/servers/notes/approve")
                self.assertEqual((res.status_code, res.json()["status"]), (200, "approved"))

        result, events, _ = self.run_card("notes", "Approve and connect", owner_clicks)
        self.assertEqual(result, {"connected": True, "tools": ["notes__search"]})
        self.assertIn("allow_once", events)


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
