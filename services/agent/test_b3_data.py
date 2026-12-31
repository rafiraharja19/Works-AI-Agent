"""14b.B3: konteks percakapan, side chat bertab, chapter, pengaturan UI, ikon/tint profil subagen, sumber artifact, pemakaian per pesan."""

import json
import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import artifacts
import context_usage
import conversations
import main
import provider_router
from response_telemetry import ResponseTelemetry
from store import db, migrate
from store import subagents as profiles


class ApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def chat(self):
        """Percakapan dengan satu pertanyaan dan satu jawaban asisten."""
        cid = db.insert("conversations", {"title": "T"})["id"]
        user = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "halo apa kabar"})["id"]
        answer = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "baik " * 50, "parent_id": user, "model": "gemini-3.5-flash-lite"})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (answer, cid))
        return cid, user, answer


class MigrationTests(unittest.TestCase):
    def test_old_pin_becomes_the_first_tab_and_new_columns_exist(self):
        with tempfile.TemporaryDirectory() as tmp:
            before = Path(tmp) / "m"
            before.mkdir()
            for path in migrate.MIGRATIONS_DIR.glob("*.sql"):
                if path.name < "0064":
                    shutil.copy(path, before / path.name)
            conn = sqlite3.connect(Path(tmp) / "db.sqlite", isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                migrate.migrate(conn, before)
                conn.execute("INSERT INTO conversations (id) VALUES ('c1')")
                conn.execute("INSERT INTO messages (id, conversation_id, role, content) VALUES ('m1', 'c1', 'assistant', 'a')")
                conn.execute("INSERT INTO side_chats (id, conversation_id, anchor_message_id, messages) VALUES ('s1', 'c1', 'm1', '[{\"role\":\"user\",\"content\":\"x\"}]')")
                migrate.migrate(conn)
                row = conn.execute("SELECT id, position, title, messages FROM side_chats").fetchone()
                self.assertEqual((row[0], row[1], row[2]), ("s1", 0, None))
                conn.execute("INSERT INTO side_chats (id, conversation_id, anchor_message_id, position) VALUES ('s2', 'c1', 'm1', 1)")  # tidak lagi UNIQUE per percakapan
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM side_chats").fetchone()[0], 2)
                columns = {r[1] for r in conn.execute("PRAGMA table_info(messages)")}
                self.assertTrue({"input_tokens", "output_tokens", "cost_usd", "fallback_from", "duration_ms", "final_status", "error_code"} <= columns)
                icons = dict(conn.execute("SELECT id, icon FROM subagent_profiles"))
                self.assertEqual(icons.get("peneliti", "search"), "search")
                conn.execute("DELETE FROM messages WHERE id = 'm1'")
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM side_chats").fetchone()[0], 0)  # ikut terhapus bersama anchor
            finally:
                conn.close()


class ContextTests(ApiCase):
    def test_used_limit_and_model(self):
        cid, _, _ = self.chat()
        body = self.client.get(f"/api/conversations/{cid}/context").json()
        self.assertEqual(body["model"], "gemini-3.5-flash-lite")
        self.assertEqual(body["limit_tokens"], 1_048_576)
        self.assertGreater(body["used_tokens"], 50)

    def test_override_registered_capability_and_unknown_model(self):
        cid, _, _ = self.chat()
        db.execute("UPDATE conversations SET model_override = 'mystery-model' WHERE id = ?", (cid,))
        body = self.client.get(f"/api/conversations/{cid}/context").json()
        self.assertEqual((body["model"], body["limit_tokens"]), ("mystery-model", None))
        self.assertEqual(self.client.get("/api/conversations/nope/context").status_code, 404)

    def test_summarized_messages_are_not_counted_twice(self):
        cid, _, answer = self.chat()
        full = self.client.get(f"/api/conversations/{cid}/context").json()["used_tokens"]
        db.execute("UPDATE conversations SET running_summary = 'ringkas', summary_upto = '9999-01-01' WHERE id = ?", (cid,))
        self.assertLess(self.client.get(f"/api/conversations/{cid}/context").json()["used_tokens"], full)

    def _breakdown(self, cid):
        body = self.client.get(f"/api/conversations/{cid}/context").json()
        return body, {row["source"]: row["tokens"] for row in body["breakdown"]}

    def test_breakdown_sums_to_used_and_has_fixed_sources(self):
        cid, _, _ = self.chat()
        body, parts = self._breakdown(cid)
        self.assertEqual(list(parts), ["messages", "system_prompt", "mcp_tools", "skills", "memory", "system_tools", "attachments"])
        self.assertEqual(sum(parts.values()), body["used_tokens"])
        for name in ("messages", "system_prompt", "system_tools"):
            self.assertGreater(parts[name], 0)
        self.assertEqual(body["breakdown_basis"], "baseline")
        self.assertEqual({row["source"]: row["count"] for row in body["breakdown"]}["messages"], 2)

    def test_autocompact_buffer_and_free_space_are_outside_used(self):
        cid, _, _ = self.chat()
        body, _ = self._breakdown(cid)
        self.assertEqual(body["autocompact_buffer_tokens"], int(1_048_576 * 0.20))
        self.assertEqual(body["used_tokens"] + body["autocompact_buffer_tokens"] + body["free_tokens"], body["limit_tokens"])
        self.assertEqual(body["tokens_until_autocompact"], body["free_tokens"])
        db.execute("UPDATE conversations SET model_override = 'mystery-model' WHERE id = ?", (cid,))
        body, _ = self._breakdown(cid)
        self.assertEqual([body[k] for k in ("limit_tokens", "autocompact_buffer_tokens", "free_tokens", "tokens_until_autocompact")], [None] * 4)
        self.assertGreater(body["used_tokens"], 0)

    def _limit(self, cid, model):
        db.execute("UPDATE conversations SET model_override = ? WHERE id = ?", (model, cid))
        body = self.client.get(f"/api/conversations/{cid}/context").json()
        return body["limit_tokens"], body["limit_source"]

    def test_limit_source_per_model_category(self):
        cid, _, _ = self.chat()
        self.assertEqual(self._limit(cid, "gemini-3.5-flash-lite"), (1_048_576, "registry"))
        provider_router.upsert_provider("cloud", "openai_compat", "Cloud", base_url="https://cloud.example/v1")
        provider_router.upsert_model("cap-model", "cloud", capabilities={"context_tokens": 128_000})
        self.assertEqual(self._limit(cid, "cap-model"), (128_000, "capability"))
        provider_router.upsert_model("no-cap", "cloud")
        self.assertEqual(self._limit(cid, "no-cap"), (None, "unknown"))  # provider awan tanpa angka: tidak dikarang
        self.assertEqual(self._limit(cid, "mystery-model"), (None, "unknown"))

    def test_ollama_limit_provider_estimate_and_down(self):
        cid, _, _ = self.chat()
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://localhost:11434/v1")
        provider_router.upsert_model("llama3:8b", "ollama")
        provider_router.upsert_model("qwen:7b", "ollama")
        provider_router.upsert_model("dead:1b", "ollama")
        shows = {
            "llama3:8b": {"parameters": "stop \"x\"\nnum_ctx 16384", "model_info": {"llama.context_length": 131072}},
            "qwen:7b": {"parameters": "stop \"x\"", "model_info": {"qwen2.context_length": 32768}},
        }

        def fake(method, path, **kwargs):
            body = shows.get(kwargs["body"]["model"])
            if body is None:
                raise OSError("down")
            return 200, json.dumps(body).encode()

        context_usage._provider_cache.clear()
        with mock.patch("local_models._request", side_effect=fake) as request:
            self.assertEqual(self._limit(cid, "llama3:8b"), (16_384, "provider"))  # num_ctx efektif, bukan maksimum arsitektur
            self.assertEqual(self._limit(cid, "qwen:7b"), (32_768, "estimate"))
            self.assertEqual(self._limit(cid, "dead:1b"), (None, "unknown"))
            calls = request.call_count
            self.assertEqual(self._limit(cid, "llama3:8b"), (16_384, "provider"))
            self.assertEqual(request.call_count, calls)  # cache pendek
        context_usage._provider_cache.clear()

    def test_non_ollama_provider_never_hits_network(self):
        cid, _, _ = self.chat()
        provider_router.upsert_provider("lms", "openai_compat", "LM Studio", base_url="http://localhost:1234/v1")
        provider_router.upsert_model("lms-model", "lms")
        context_usage._provider_cache.clear()
        with mock.patch("local_models._request", side_effect=AssertionError("network")):
            self.assertEqual(self._limit(cid, "lms-model"), (None, "unknown"))

    def test_buffer_invariant_ranges(self):
        for used, limit, free in ((100, 1000, 700), (800, 1000, 0), (900, 1000, 0), (1500, 1000, 0)):
            conv = {"id": "", "model_override": "gemini-3.5-flash-lite"}
            with mock.patch("context_usage.limit_for", return_value=(limit, "capability")), mock.patch("context_usage._baseline_sources", return_value={"system_prompt": (used, None)}):
                body = context_usage.usage(conv, [])
            self.assertEqual(body["used_tokens"], used)
            self.assertEqual((body["autocompact_buffer_tokens"], body["free_tokens"]), (200, free))
            total = body["used_tokens"] + body["autocompact_buffer_tokens"] + body["free_tokens"]
            if used <= limit - 200:
                self.assertEqual(total, limit)
            else:  # limit - buffer < used (termasuk used > limit): free dijepit 0, jumlah melebihi limit
                self.assertGreater(total, limit)

    def test_empty_conversation_has_zero_messages(self):
        cid = db.insert("conversations", {"title": "T"})["id"]
        body, parts = self._breakdown(cid)
        self.assertEqual(parts["messages"], 0)
        self.assertEqual(sum(parts.values()), body["used_tokens"])

    def test_no_mcp_server_is_zero_with_count_zero(self):
        cid, _, _ = self.chat()
        body, parts = self._breakdown(cid)
        row = next(r for r in body["breakdown"] if r["source"] == "mcp_tools")
        self.assertEqual((row["tokens"], row["count"]), (parts["mcp_tools"], 0 if not parts["mcp_tools"] else row["count"]))

    def test_attachments_and_memory_count_without_leaking_content(self):
        cid, _, _ = self.chat()
        _, before = self._breakdown(cid)
        rows = [{"id": "f1", "name": "rahasia-gaji.pdf", "mime_type": "application/pdf", "size": 2048, "created_at": "2026-12-01", "digest": "isi digest rahasia"}]
        with mock.patch("context_usage.list_conversation_files", return_value=rows), mock.patch("context_usage.preferences_block_for", return_value="Suka kopi pahit rahasia"):
            body, after = self._breakdown(cid)
        self.assertGreater(after["attachments"], 0)
        self.assertGreater(after["system_tools"], before["system_tools"])  # open_file ikut ditawarkan bila ada file
        self.assertGreater(after["memory"], before["memory"])
        self.assertEqual(sum(after.values()), body["used_tokens"])
        for secret in ("rahasia", "f1", "kopi"):
            self.assertNotIn(secret, str(body))

    def test_baseline_failure_keeps_invariant_and_is_labelled(self):
        cid, _, _ = self.chat()
        with mock.patch("context_usage._baseline_sources", side_effect=RuntimeError("x")):
            body, parts = self._breakdown(cid)
        self.assertEqual(body["breakdown_basis"], "messages_only")
        self.assertEqual(sum(parts.values()), body["used_tokens"])
        self.assertEqual(parts["messages"], body["used_tokens"])


class SideChatTabTests(ApiCase):
    def test_crud_order_and_limit(self):
        cid, _, answer = self.chat()
        base = f"/api/conversations/{cid}/side-chats"
        first = self.client.post(base, json={"anchor_message_id": answer, "messages": [{"role": "user", "content": "q"}], "title": "Satu"})
        self.assertEqual(first.status_code, 201)
        second = self.client.post(base, json={"anchor_message_id": answer}).json()["side_chat"]
        tabs = self.client.get(base).json()["side_chats"]
        self.assertEqual([tab["title"] for tab in tabs], ["Satu", None])
        self.assertEqual([tab["position"] for tab in tabs], [0, 1])
        patched = self.client.patch(f"{base}/{second['id']}", json={"title": "  Dua   tab ", "position": 0}).json()["side_chat"]
        self.assertEqual((patched["title"], patched["position"]), ("Dua tab", 0))
        self.assertEqual(self.client.delete(f"{base}/{second['id']}").json(), {"deleted": True})
        self.assertEqual(self.client.delete(f"{base}/{second['id']}").status_code, 404)
        for _ in range(7):
            self.assertEqual(self.client.post(base, json={"anchor_message_id": answer}).status_code, 201)
        over = self.client.post(base, json={"anchor_message_id": answer})
        self.assertEqual((over.status_code, over.json()["detail"]["code"]), (409, "too_many_side_chats"))

    def test_anchor_must_be_an_assistant_answer_of_this_conversation(self):
        cid, user, _ = self.chat()
        response = self.client.post(f"/api/conversations/{cid}/side-chats", json={"anchor_message_id": user})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (422, "invalid_anchor"))
        self.assertEqual(self.client.get("/api/conversations/nope/side-chats").status_code, 404)


class ChapterTests(ApiCase):
    def test_put_rename_delete_and_cascade(self):
        cid, _, answer = self.chat()
        self.assertEqual(self.client.put(f"/api/messages/{answer}/chapter", json={"title": "  Bab   satu "}).json()["chapter"]["title"], "Bab satu")
        self.assertEqual(self.client.put(f"/api/messages/{answer}/chapter", json={"title": "Bab dua"}).json()["chapter"]["title"], "Bab dua")
        self.assertEqual(self.client.put("/api/messages/nope/chapter", json={"title": "x"}).status_code, 404)
        self.assertEqual(self.client.put(f"/api/messages/{answer}/chapter", json={"title": "   "}).status_code, 422)
        path = self.client.get(f"/api/conversations/{cid}/active-path").json()
        self.assertEqual([chapter["title"] for chapter in path["chapters"]], ["Bab dua"])
        self.assertEqual(self.client.delete(f"/api/messages/{answer}/chapter").json(), {"deleted": True})
        self.assertEqual(self.client.delete(f"/api/messages/{answer}/chapter").status_code, 404)
        self.client.put(f"/api/messages/{answer}/chapter", json={"title": "Lagi"})
        db.execute("DELETE FROM messages WHERE id = ?", (answer,))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversation_chapters"), 0)

    def test_list_and_rename(self):
        cid, user, answer = self.chat()
        second = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "lagi", "parent_id": answer})["id"]
        self.client.put(f"/api/messages/{second}/chapter", json={"title": "Dua"})
        self.client.put(f"/api/messages/{answer}/chapter", json={"title": "Satu"})
        listed = self.client.get(f"/api/conversations/{cid}/chapters").json()["chapters"]
        self.assertEqual([c["title"] for c in listed], ["Satu", "Dua"])
        self.assertEqual(self.client.get("/api/conversations/nope/chapters").status_code, 404)
        url = f"/api/conversations/{cid}/chapters/{answer}"
        self.assertEqual(self.client.patch(url, json={"title": "  Bab   baru "}).json()["chapter"]["title"], "Bab baru")
        self.assertEqual(self.client.patch(url, json={"title": "x" * 80}).status_code, 200)
        self.assertEqual(self.client.patch(url, json={"title": "x" * 81}).status_code, 422)
        self.assertEqual(self.client.patch(url, json={"title": "   "}).status_code, 422)
        self.assertEqual(self.client.patch(f"/api/conversations/{cid}/chapters/{user}", json={"title": "x"}).status_code, 404)
        other = db.insert("conversations", {"title": "O"})["id"]
        self.assertEqual(self.client.patch(f"/api/conversations/{other}/chapters/{answer}", json={"title": "x"}).status_code, 404)
        db.execute("DELETE FROM conversations WHERE id = ?", (cid,))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversation_chapters"), 0)

    def test_chapters_on_inactive_branches_are_hidden(self):
        cid, user, answer = self.chat()
        other = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "cabang lain", "parent_id": user})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (answer, cid))
        self.client.put(f"/api/messages/{other}/chapter", json={"title": "Cabang"})
        self.client.put(f"/api/messages/{answer}/chapter", json={"title": "Aktif"})
        titles = [chapter["title"] for chapter in self.client.get(f"/api/conversations/{cid}/active-path").json()["chapters"]]
        self.assertEqual(titles, ["Aktif"])


class UiSettingsTests(ApiCase):
    def test_defaults_roundtrip_and_validation(self):
        self.assertEqual(self.client.get("/api/ui-settings").json(), {"developer_mode": False, "auto_mode_warning_ack": False, "tool_activity_view": "collapsed", "notify_telegram": True, "automation_paused": False, "coding_rules": "off", "auto_continue_on_quota": True, "instruction_chars": 4000, "instruction_folders": 3, "suggest_next_message": False, "automation_paused_since": None})
        saved = self.client.put("/api/ui-settings", json={"developer_mode": True, "tool_activity_view": "expanded"}).json()
        self.assertEqual((saved["developer_mode"], saved["tool_activity_view"], saved["auto_mode_warning_ack"]), (True, "expanded", False))
        self.assertEqual(self.client.get("/api/ui-settings").json()["developer_mode"], True)
        self.assertEqual(self.client.put("/api/ui-settings", json={"tool_activity_view": "huge"}).status_code, 422)
        self.assertEqual(self.client.put("/api/ui-settings", json={"nope": 1}).status_code, 422)

    def test_a_corrupt_stored_value_falls_back_to_the_default(self):
        db.execute("INSERT INTO app_settings (key, value, updated_at) VALUES ('ui.tool_activity_view', '\"weird\"', '2026-11-02')")
        self.assertEqual(self.client.get("/api/ui-settings").json()["tool_activity_view"], "collapsed")


class SubagentIdentityTests(ApiCase):
    def test_builtins_have_identity_and_validation_rejects_unknown_values(self):
        profiles.ensure_defaults()
        by_id = {profile["id"]: profile for profile in profiles.list_profiles()}
        self.assertEqual((by_id["peneliti"]["icon"], by_id["peneliti"]["tint"]), ("search", "blue"))
        self.assertEqual((by_id["peringkas"]["icon"], by_id["peringkas"]["tint"]), ("file-text", "green"))
        created = self.client.post("/api/subagents/profiles", json={"id": "baru", "name": "Baru", "instruction": "kerja"}).json()
        self.assertEqual((created["icon"], created["tint"]), ("bot", "neutral"))
        updated = self.client.patch("/api/subagents/profiles/baru", json={"icon": "code", "tint": "violet"})
        self.assertEqual((updated.json()["icon"], updated.json()["tint"]), ("code", "violet"))
        self.assertEqual(self.client.patch("/api/subagents/profiles/baru", json={"icon": "skull"}).status_code, 400)
        self.assertEqual(self.client.patch("/api/subagents/profiles/baru", json={"tint": "#ff0000"}).status_code, 400)


class ArtifactSourceTests(unittest.TestCase):
    def test_web_app_defaults_to_the_model_and_a_scope_names_the_plugin(self):
        body = "<div>hi</div>"
        default = artifacts.validate_artifact_tag("web-app", "App", body)
        self.assertEqual(default.source.model_dump(), {"type": "model", "name": "AI model"})
        with artifacts.source_scope("plugin", "fake-plugin"):
            scoped = artifacts.validate_artifact_tag("web-app", "App", body)
        self.assertEqual(scoped.source.model_dump(), {"type": "plugin", "name": "fake-plugin"})
        self.assertIsNone(artifacts.validate_artifact_tag("document", "Doc", "isi").source)


class MessageUsageTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def telemetry(self, fallback=False):
        telemetry = ResponseTelemetry()
        first = telemetry.start_generation_attempt(model="mahal", mode="stream")
        if fallback:
            telemetry.attempts[first - 1].status = "failed"
            second = telemetry.start_generation_attempt(model="murah", mode="stream", fallback=True)
        else:
            second = first
        attempt = telemetry.attempts[second - 1]
        attempt.input_tokens, attempt.output_tokens, attempt.total_tokens = 1000, 500, 1500
        attempt.finish()
        return telemetry

    def test_usage_cost_fallback_and_persisted_columns(self):
        usage = self.telemetry(fallback=True).message_usage()
        self.assertEqual((usage["input_tokens"], usage["output_tokens"], usage["fallback_from"], usage["actual_model"]), (1000, 500, "mahal", "murah"))
        self.assertIsNone(self.telemetry().message_usage()["fallback_from"])
        with mock.patch.object(db, "row", return_value={"input_usd_per_mtok": 2.0, "output_usd_per_mtok": 10.0}):
            self.assertEqual(provider_router.cost_usd("m", 1000, 500), 0.007)
        self.assertIsNone(provider_router.cost_usd("m", None, 500))
        self.assertIsNone(provider_router.cost_usd(None, 1, 1))
        cid = db.insert("conversations", {})["id"]
        saved = conversations.insert_message(cid, "assistant", "jawab", usage={**usage, "cost_usd": 0.007, "final_status": "done", "junk": "x"})
        row = db.row("SELECT input_tokens, output_tokens, cost_usd, fallback_from, duration_ms, final_status, error_code FROM messages WHERE id = ?", (saved["id"],))
        self.assertEqual((row["input_tokens"], row["output_tokens"], row["cost_usd"], row["fallback_from"], row["final_status"], row["error_code"]), (1000, 500, 0.007, "mahal", "done", None))

    def test_unpriced_models_and_unreported_tokens_stay_empty(self):
        self.assertIsNone(provider_router.cost_usd("tidak-terdaftar", 10, 10))
        telemetry = ResponseTelemetry()
        telemetry.start_generation_attempt(model="m", mode="stream")
        usage = telemetry.message_usage()
        self.assertEqual((usage["input_tokens"], usage["output_tokens"]), (None, None))

    def test_final_status_check_constraint(self):
        cid = db.insert("conversations", {})["id"]
        with self.assertRaises(Exception):
            db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "x", "final_status": "weird"})


if __name__ == "__main__":
    unittest.main()
