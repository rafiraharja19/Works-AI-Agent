"""REST pengaturan untuk UI (Fase 8-API-2): provider/model/peran, backup, anggaran token, audit keputusan aksi."""

import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import gemini_client
import main
import provider_router
from store import app_settings, db


class ApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.addCleanup(provider_router.invalidate_role_cache)
        self.client = TestClient(main.app)

    def audit_tools(self):
        return [row["tool"] for row in db.rows("SELECT tool FROM audit_log ORDER BY id")]


class ProviderTests(ApiCase):
    def put(self, provider_id="groq", **extra):
        body = {"kind": "openai_compat", "name": "Groq", "base_url": "https://api.groq.com/openai/v1/", "api_key_ref": "env:GROQ_API_KEY", **extra}
        return self.client.put(f"/api/providers/{provider_id}", json=body)

    def test_builtin_gemini_is_listed_without_secrets(self):
        providers = self.client.get("/api/providers").json()["providers"]
        gemini = next(p for p in providers if p["id"] == "gemini")
        self.assertTrue(gemini["builtin"])
        self.assertIn("has_key", gemini)
        self.assertEqual(gemini["usage_today"], {"requests": 0, "input_tokens": 0, "output_tokens": 0})

    def test_put_creates_normalizes_url_and_reports_key_presence_only(self):
        with mock.patch.dict(os.environ, {"GROQ_API_KEY": "gsk_rahasia_banget"}):
            row = self.put().json()["provider"]
        self.assertEqual((row["id"], row["kind"], row["base_url"], row["enabled"]), ("groq", "openai_compat", "https://api.groq.com/openai/v1", True))
        self.assertTrue(row["has_key"])
        self.assertNotIn("gsk_rahasia_banget", str(self.client.get("/api/providers").json()))
        self.assertIn("providers", self.audit_tools())

    def test_put_without_key_has_key_false_and_updates_in_place(self):
        with mock.patch.dict(os.environ, {"GROQ_API_KEY": ""}):
            self.assertFalse(self.put().json()["provider"]["has_key"])
            self.assertEqual(self.put(name="Groq Cloud", enabled=False, daily_request_limit=500).json()["provider"]["name"], "Groq Cloud")
        self.assertEqual(db.scalar("SELECT count(*) FROM providers WHERE id = 'groq'"), 1)
        self.assertEqual(db.scalar("SELECT daily_request_limit FROM providers WHERE id = 'groq'"), 500)

    def test_validation_errors(self):
        self.assertEqual(self.put("Bad Id").status_code, 400)
        self.assertEqual(self.put(kind="mystery").status_code, 400)
        self.assertEqual(self.put(base_url=None).status_code, 400)  # openai_compat wajib base_url
        self.assertEqual(self.put(base_url="ftp://x").status_code, 400)
        self.assertEqual(self.put(api_key_ref="sk-langsung-nilai-kunci").status_code, 400)  # nilai kunci tidak boleh disimpan di sini
        self.assertEqual(self.put(daily_request_limit=0).status_code, 422)
        self.assertEqual(self.client.put("/api/providers/gemini", json={"kind": "openai_compat", "name": "x", "base_url": "https://a.b"}).status_code, 400)
        self.assertEqual(db.scalar("SELECT count(*) FROM providers"), 1)

    def test_delete_custom_provider_cascades_but_builtin_is_protected(self):
        self.put()
        self.client.put("/api/models/llama-x", json={"provider_id": "groq"})
        self.client.put("/api/roles/light", json={"models": ["llama-x"]})
        self.assertEqual(self.client.delete("/api/providers/groq").json(), {"deleted": True})
        self.assertEqual(db.scalar("SELECT count(*) FROM provider_models"), 0)
        self.assertEqual(self.client.get("/api/roles").json()["roles"], {})
        self.assertEqual(self.client.delete("/api/providers/groq").status_code, 404)
        response = self.client.delete("/api/providers/gemini")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "builtin_provider"))


class QuickAddTests(ApiCase):  # 22.2-c
    KEY = "gsk_rahasia_quick_add_123456"

    def setUp(self):
        super().setUp()
        import secret_store

        self.secrets = secret_store
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())

    def add(self, **extra):
        body = {"preset_id": "groq", "api_key": self.KEY, "models": [{"model_id": "llama-3.1-8b-instant", "input_usd_per_mtok": 0.05, "output_usd_per_mtok": 0.08}], **extra}
        return self.client.post("/api/providers/quick-add", json=body)

    def test_preset_saves_key_creates_provider_registers_models_and_touches_no_role(self):
        before = db.rows("SELECT * FROM role_routes")
        response = self.add()
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual((result["provider"]["id"], result["provider"]["kind"], result["provider"]["api_key_ref"], result["provider"]["has_key"]), ("groq", "openai_compat", "env:GROQ_API_KEY", True))
        self.assertEqual(result["models"][0]["input_usd_per_mtok"], 0.05)
        self.assertEqual(self.secrets.get("groq_api_key"), self.KEY)
        self.assertNotIn(self.KEY, response.text)
        self.assertIn({"id": "llama-3.1-8b-instant", "provider_id": "groq"}, self.client.get("/api/models").json()["selectable"])
        self.assertEqual(db.rows("SELECT * FROM role_routes"), before)  # K-9: tidak masuk rute mana pun
        self.assertEqual(self.client.get("/api/roles").json()["roles"], {})
        self.assertIn("providers", self.audit_tools())

    def test_local_preset_needs_no_key_and_custom_entry_works(self):
        self.assertEqual(self.client.post("/api/providers/quick-add", json={"preset_id": "ollama", "models": [{"model_id": "llama3.2:3b"}]}).json()["provider"]["api_key_ref"], None)
        custom = {"provider_id": "mine", "kind": "openai_compat", "name": "Mine", "base_url": "https://llm.example.com/v1/", "secret_name": "mine_key", "api_key": self.KEY, "models": [{"model_id": "m1", "capabilities": {"tools": True}}]}
        response = self.client.post("/api/providers/quick-add", json=custom)
        self.assertEqual((response.status_code, response.json()["provider"]["base_url"], response.json()["models"][0]["capabilities"]), (200, "https://llm.example.com/v1", {"tools": True}))
        self.assertEqual(self.secrets.get("mine_key"), self.KEY)

    def test_existing_provider_or_model_is_a_conflict_and_nothing_is_overwritten(self):
        self.assertEqual(self.add().status_code, 200)
        again = self.add(api_key="gsk_kunci_baru_999999999", models=[{"model_id": "other"}])
        self.assertEqual((again.status_code, again.json()["detail"]["code"]), (409, "already_exists"))
        self.assertEqual(self.secrets.get("groq_api_key"), self.KEY)
        self.assertIsNone(db.row("SELECT 1 FROM provider_models WHERE model_id = 'other'"))
        taken = self.add(preset_id="ollama", api_key=None, models=[{"model_id": "llama-3.1-8b-instant"}])  # id model milik groq
        self.assertEqual(taken.status_code, 409)
        self.assertEqual(db.scalar("SELECT count(*) FROM providers WHERE id = 'ollama'"), 0)

    def test_failure_midway_leaves_no_provider_model_or_secret(self):
        with mock.patch.object(provider_router, "upsert_model", side_effect=RuntimeError("disk penuh")):
            with self.assertRaises(RuntimeError):
                self.add()
        self.assertEqual(db.scalar("SELECT count(*) FROM providers WHERE id = 'groq'"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM provider_models"), 0)
        self.assertIsNone(self.secrets.get("groq_api_key"))  # cache juga bersih
        self.assertEqual(db.scalar("SELECT count(*) FROM secrets"), 0)

    def test_validation_errors_change_nothing(self):
        cases = [
            {"preset_id": "nope"},
            {"name": "ubah nama preset"},
            {"models": []},
            {"models": [{"model_id": "a"}, {"model_id": "a"}]},
            {"models": [{"model_id": "bad id"}]},
            {"preset_id": None},  # kustom tanpa id/kind/name
            {"preset_id": None, "provider_id": "gemini", "kind": "gemini", "name": "x"},
            {"preset_id": None, "provider_id": "x", "kind": "mystery", "name": "x"},
            {"preset_id": None, "provider_id": "x", "kind": "openai_compat", "name": "x", "base_url": "ftp://x"},
            {"preset_id": None, "provider_id": "x", "kind": "anthropic", "name": "x"},  # api_key tanpa secret_name
            {"api_key": "   "},
        ]
        for extra in cases:
            self.assertEqual(self.add(**extra).status_code, 400, extra)
        self.assertEqual(db.scalar("SELECT count(*) FROM providers WHERE id <> 'gemini'"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM secrets"), 0)


class ModelAndRoleTests(ApiCase):
    def setUp(self):
        super().setUp()
        self.client.put("/api/providers/groq", json={"kind": "openai_compat", "name": "Groq", "base_url": "https://api.groq.com/openai/v1"})

    def test_model_crud_with_slashes_in_id_and_prices(self):
        response = self.client.put("/api/models/openai/gpt-oss-120b", json={"provider_id": "groq", "remote_name": "openai/gpt-oss-120b", "capabilities": {"tools": True}, "input_usd_per_mtok": 0.15, "output_usd_per_mtok": 0.6})
        self.assertEqual(response.status_code, 200)
        model = response.json()["model"]
        self.assertEqual((model["model_id"], model["capabilities"], model["input_usd_per_mtok"]), ("openai/gpt-oss-120b", {"tools": True}, 0.15))
        self.assertEqual([m["model_id"] for m in self.client.get("/api/models").json()["models"]], ["openai/gpt-oss-120b"])
        self.assertEqual(self.client.delete("/api/models/openai/gpt-oss-120b").json(), {"deleted": True})
        self.assertEqual(self.client.delete("/api/models/openai/gpt-oss-120b").status_code, 404)

    def test_models_list_also_names_the_selectable_models_for_a_new_chat(self):  # 14b.10a-R: pemilih model di halaman awal
        self.client.put("/api/models/openai/gpt-oss-120b", json={"provider_id": "groq", "remote_name": "openai/gpt-oss-120b"})
        selectable = self.client.get("/api/models").json()["selectable"]
        self.assertIn({"id": "openai/gpt-oss-120b", "provider_id": "groq"}, selectable)

    def test_models_carry_a_cost_label_derived_from_their_prices(self):  # C13-10
        def label(model_id, provider_id="groq", **prices):
            self.client.put(f"/api/models/{model_id}", json={"provider_id": provider_id, **prices})
            return next(m for m in self.client.get("/api/models").json()["models"] if m["model_id"] == model_id)["cost_label"]

        self.assertEqual(label("free-model", input_usd_per_mtok=0, output_usd_per_mtok=0), "free")
        self.assertEqual(label("cheap-model", input_usd_per_mtok=0.15, output_usd_per_mtok=0.6), "cheap")
        self.assertEqual(label("edge-model", input_usd_per_mtok=1.0, output_usd_per_mtok=8), "cheap")  # batas: input <= $1,00
        self.assertEqual(label("paid-model", input_usd_per_mtok=1.01, output_usd_per_mtok=8), "paid")
        self.assertEqual(label("free-in", input_usd_per_mtok=0, output_usd_per_mtok=2), "cheap")  # hanya satu harga 0 bukan gratis
        self.assertEqual(label("no-price"), "unpriced")  # tanpa harga TIDAK dianggap gratis
        self.assertEqual(label("only-out", output_usd_per_mtok=3), "unpriced")
        self.assertEqual(label("gemini-test-model", provider_id="gemini"), "default")  # model provider bawaan tanpa harga
        self.assertEqual(label("gemini-priced", provider_id="gemini", input_usd_per_mtok=0.3, output_usd_per_mtok=2.5), "cheap")

    def test_model_requires_known_provider_and_valid_values(self):
        self.assertEqual(self.client.put("/api/models/m1", json={"provider_id": "tidak-ada"}).status_code, 400)
        self.assertEqual(self.client.put("/api/models/m1", json={"provider_id": "groq", "input_usd_per_mtok": -1}).status_code, 422)
        self.assertEqual(self.client.put("/api/models/m1", json={"provider_id": "groq", "bogus": 1}).status_code, 422)

    def test_remote_name_defaults_to_model_id_and_is_used_by_router(self):
        self.client.put("/api/models/alias-lokal", json={"provider_id": "groq", "remote_name": "nama-remote"})
        self.assertEqual(self.client.get("/api/models").json()["models"][0]["remote_name"], "nama-remote")
        self.client.put("/api/models/sama", json={"provider_id": "groq"})
        sama = next(m for m in self.client.get("/api/models").json()["models"] if m["model_id"] == "sama")
        self.assertEqual(sama["remote_name"], "sama")

    def test_role_route_order_validation_and_clearing(self):
        for model_id in ("a", "b"):
            self.client.put(f"/api/models/{model_id}", json={"provider_id": "groq"})
        self.assertEqual(self.client.put("/api/roles/agent_step", json={"models": ["b", "a"]}).json(), {"role": "agent_step", "models": ["b", "a"]})
        self.assertEqual(provider_router.models_for_role("agent_step"), ["b", "a"])  # router memakai urutan baru langsung
        self.assertEqual(self.client.put("/api/roles/agent_step", json={"models": ["a", "a"]}).status_code, 400)
        self.assertEqual(self.client.put("/api/roles/agent_step", json={"models": ["a", "tak-ada"]}).status_code, 400)
        self.assertEqual(self.client.put("/api/roles/Bad Role", json={"models": []}).status_code, 400)
        self.assertEqual(self.client.put("/api/roles/agent_step", json={"models": ["x"] * 9}).status_code, 422)
        self.assertEqual(self.client.get("/api/roles").json()["roles"], {"agent_step": ["b", "a"]})  # gagal tidak mengubah rute
        self.assertEqual(self.client.put("/api/roles/agent_step", json={"models": []}).json()["models"], [])
        self.assertEqual(self.client.get("/api/roles").json()["roles"], {})

    def test_disabling_provider_removes_its_models_from_role_resolution(self):
        self.client.put("/api/models/a", json={"provider_id": "groq"})
        self.client.put("/api/roles/light", json={"models": ["a"]})
        self.client.put("/api/providers/groq", json={"kind": "openai_compat", "name": "Groq", "base_url": "https://api.groq.com/openai/v1", "enabled": False})
        self.assertEqual(provider_router.models_for_role("light"), [])


class BackupTests(ApiCase):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_create_list_and_delete_backup_inside_app_folder(self):
        db.insert("conversations", {"title": "ikut backup"})
        created = self.client.post("/api/backups")
        self.assertEqual(created.status_code, 201)
        backup = created.json()["backup"]
        self.assertTrue(Path(backup["path"]).is_file())
        self.assertEqual(Path(backup["path"]).parent, Path(self.tmp.name) / "backups")
        self.assertGreater(backup["size"], 0)
        names = [b["name"] for b in self.client.get("/api/backups").json()["backups"]]
        self.assertEqual(names, [backup["name"]])
        self.assertEqual(self.client.delete(f"/api/backups/{backup['name']}").json(), {"deleted": True})
        self.assertFalse(Path(backup["path"]).exists())
        self.assertEqual(self.client.get("/api/backups").json()["backups"], [])
        self.assertEqual(self.audit_tools().count("backup"), 2)

    def test_backup_is_a_valid_database_with_data_and_without_secrets(self):
        import sqlite3

        db.insert("conversations", {"title": "ikut backup"})
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('gemini_api_key', 'xxx', 'abcd', 'n', 'n')")
        backup = self.client.post("/api/backups").json()["backup"]
        import zipfile

        with zipfile.ZipFile(backup["path"]) as archive:  # backup lengkap = ZIP (works.db + files/)
            archive.extract("works.db", self.tmp.name)
        conn = sqlite3.connect(str(Path(self.tmp.name) / "works.db"))
        try:
            self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(conn.execute("SELECT title FROM conversations").fetchone()[0], "ikut backup")
            self.assertEqual(conn.execute("SELECT count(*) FROM secrets").fetchone()[0], 0)
        finally:
            conn.close()

    def test_two_backups_in_one_second_do_not_collide(self):
        first = self.client.post("/api/backups").json()["backup"]["name"]
        second = self.client.post("/api/backups").json()["backup"]["name"]
        self.assertNotEqual(first, second)

    def test_delete_rejects_unknown_and_path_like_names(self):
        self.assertEqual(self.client.delete("/api/backups/works-20260101-000000.db").status_code, 404)
        outside = Path(self.tmp.name) / "rahasia.db"
        outside.write_text("x")
        self.assertEqual(self.client.delete("/api/backups/..%2Frahasia.db").status_code, 404)
        self.assertEqual(self.client.delete("/api/backups/rahasia.db").status_code, 404)
        self.assertTrue(outside.exists())


class BudgetTests(ApiCase):
    def test_default_zero_set_read_and_validate(self):
        self.assertEqual(self.client.get("/api/settings/budget").json(), {"max_tokens_per_task": 0, "max_usd_per_month": None})
        self.assertEqual(self.client.put("/api/settings/budget", json={"max_tokens_per_task": 120000}).json(), {"max_tokens_per_task": 120000, "max_usd_per_month": None})
        self.assertEqual(app_settings.max_tokens_per_task(), 120000)
        self.assertEqual(self.client.put("/api/settings/budget", json={"max_tokens_per_task": -1}).status_code, 422)
        self.assertEqual(self.client.put("/api/settings/budget", json={"max_tokens_per_task": 1.5}).status_code, 422)
        self.assertEqual(self.client.put("/api/settings/budget", json={"other": 1}).status_code, 422)
        self.assertEqual(app_settings.max_tokens_per_task(), 120000)
        self.assertIn("settings", self.audit_tools())

    def test_monthly_usd_limit_set_keep_clear_and_validate(self):
        url = "/api/settings/budget"
        self.assertEqual(self.client.put(url, json={"max_usd_per_month": 10.5}).json(), {"max_tokens_per_task": 0, "max_usd_per_month": 10.5})
        self.assertEqual(self.client.put(url, json={"max_tokens_per_task": 50000}).json(), {"max_tokens_per_task": 50000, "max_usd_per_month": 10.5})  # tidak terhapus
        self.assertEqual(self.client.put(url, json={"max_usd_per_month": None}).json()["max_usd_per_month"], None)
        self.assertEqual(self.client.put(url, json={"max_usd_per_month": -1}).status_code, 422)
        self.assertEqual(self.client.put(url, json={"max_usd_per_month": "x"}).status_code, 422)
        self.assertEqual(self.client.get(url).json(), {"max_tokens_per_task": 50000, "max_usd_per_month": None})

    @staticmethod
    def telemetry(*totals):
        return mock.MagicMock(attempts=[SimpleNamespace(total_tokens=t, input_tokens=None, output_tokens=None) for t in totals])

    def test_exceeded_only_when_budget_set_and_reported_tokens_reach_it(self):
        self.assertFalse(gemini_client.token_budget_exceeded(self.telemetry(10**9)))  # 0 = tanpa batas
        app_settings.update_settings({"max_tokens_per_task": 1000})
        self.assertFalse(gemini_client.token_budget_exceeded(self.telemetry(400, 500)))
        self.assertTrue(gemini_client.token_budget_exceeded(self.telemetry(400, 600)))
        self.assertFalse(gemini_client.token_budget_exceeded(None))  # tanpa telemetri tidak ada yang bisa dihitung

    def test_agent_loop_stops_between_tool_rounds_when_budget_is_reached(self):
        from providers import messages as msg
        from providers.base import Delta
        from providers.tools import FunctionDeclaration, Tool

        app_settings.update_settings({"max_tokens_per_task": 100})
        telemetry = self.telemetry(150)  # sudah melewati batas setelah putaran pertama
        calls = {"n": 0}

        def fake_stream(recovery, request_factory, tel, label):
            calls["n"] += 1
            yield Delta(text="", parts=[{"type": "tool_call", "name": "ping", "args": {}, "id": "1"}], raw=None)

        tool = Tool([FunctionDeclaration(name="ping", description="x", parameters={"type": "OBJECT", "properties": {}})])
        with mock.patch.object(gemini_client, "_stream_with_recovery", fake_stream), mock.patch.object(gemini_client, "max_tool_iterations", return_value=5):
            frames = list(
                gemini_client._run_agentic_loop(
                    [msg.message("user", [msg.text_part("tes")])], "m", [tool], lambda name, args: ({"ok": True}, None), "", 0.1, [], telemetry=telemetry
                )
            )
        self.assertEqual(calls["n"], 1)  # putaran kedua tidak pernah dimulai
        self.assertIn(gemini_client.TOKEN_BUDGET_NOTICE, frames)
        self.assertEqual(frames[-1], ("__staged__", []))

    def test_agent_loop_keeps_going_without_a_budget(self):
        from providers import messages as msg
        from providers.base import Delta
        from providers.tools import FunctionDeclaration, Tool

        calls = {"n": 0}

        def fake_stream(recovery, request_factory, tel, label):
            calls["n"] += 1
            if calls["n"] < 3:
                yield Delta(text="", parts=[{"type": "tool_call", "name": "ping", "args": {}, "id": str(calls["n"])}], raw=None)
            else:
                yield Delta(text="selesai", parts=[], raw=None)

        tool = Tool([FunctionDeclaration(name="ping", description="x", parameters={"type": "OBJECT", "properties": {}})])
        with mock.patch.object(gemini_client, "_stream_with_recovery", fake_stream), mock.patch.object(gemini_client, "max_tool_iterations", return_value=5):
            frames = list(gemini_client._run_agentic_loop([msg.message("user", [msg.text_part("tes")])], "m", [tool], lambda name, args: ({"ok": True}, None), "", 0.1, [], telemetry=self.telemetry(10**9)))
        self.assertEqual(calls["n"], 3)
        self.assertIn("selesai", frames)


class ActionAuditTests(ApiCase):
    def make_action(self):
        cid = db.insert("conversations", {})["id"]
        operation = {"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": "Buat reminder uji.", "payload": {"title": "Uji audit"}}
        mid = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "x", "artifacts": [{"type": "action", "operations": [operation]}]})["id"]
        return cid, mid

    def respond(self, cid, mid, decision):
        return self.client.post("/api/chat/action-response", json={"conversation_id": cid, "message_id": mid, "decisions": [{"id": "op-1", "decision": decision}]})

    def test_approved_action_is_audited_as_executed_without_payload_content(self):
        cid, mid = self.make_action()
        self.assertEqual(self.respond(cid, mid, "approve").json()["results"][0]["status"], "applied")
        row = db.row("SELECT * FROM audit_log WHERE tool LIKE 'action:%'")
        self.assertEqual((row["tool"], row["tier"], row["decision"], row["actor"], row["conversation_id"]), ("action:personal_reminder.create", "write", "executed", "user", cid))
        self.assertNotIn("Uji audit", row["detail"] or "")
        self.assertIn("op-1", row["detail"])

    def test_rejected_action_is_audited_as_denied_and_repeat_is_not_audited_twice(self):
        cid, mid = self.make_action()
        self.respond(cid, mid, "reject")
        self.respond(cid, mid, "reject")  # idempoten: keputusan lama dikembalikan
        rows = db.rows("SELECT decision FROM audit_log WHERE tool LIKE 'action:%'")
        self.assertEqual([r["decision"] for r in rows], ["denied"])
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)


if __name__ == "__main__":
    unittest.main()
