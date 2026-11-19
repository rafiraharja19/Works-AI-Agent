"""14b 10.7: tes kasus uji 20.3 (profil subagen) C19-20, C19-22, C19-23, C19-24, C19-25 dan sisi backend C19-27, dengan model palsu.

Profil yang diuji: 30 profil di ``docs/design/profil-subagen-final.json`` (berkas yang diimpor pemilik) ditambah dua profil bawaan kode.
"""

import json
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from google.genai import types
from google.genai.types import FunctionDeclaration, Tool

import gemini_client
import provider_router
import subagents
from routers import subagents as router
from store import audit, db
from store import subagents as store
from test_subagents import PARENT, DbCase

FINAL = Path(__file__).resolve().parents[2] / "docs" / "design" / "profil-subagen-final.json"
PROFILES = json.loads(FINAL.read_text(encoding="utf-8"))["profiles"]
MCP_TOOLS = sorted({name for profile in PROFILES for name in profile["tools"] if "__" in name})
# Tool yang dicoba model di luar daftar profil mana pun: berkas tulis, shell, delegasi, memori tulis, usulan profil, dsb.
OUTSIDE = ["write_file", "edit", "apply_patch", "run_shell", "delegate", "memory_save", "propose_subagent_profile", "ask_user_question", "render_chart", "gmail__send"]


def install_final_profiles() -> None:
    for profile in PROFILES:
        if store.get_profile(profile["id"]):
            store.delete_profile(profile["id"])
        store.create_profile(profile["id"], {k: v for k, v in profile.items() if k != "id"})


def fake_mcp():
    import mcp_manager

    declarations = [FunctionDeclaration(name=name, description="x") for name in MCP_TOOLS]
    manager = mcp_manager.manager
    for patch in (
        mock.patch.object(manager, "tool_names", return_value=set(MCP_TOOLS)),
        mock.patch.object(manager, "classify", return_value={"server": "s", "auto": True}),
        mock.patch.object(manager, "full_tool", return_value=Tool(function_declarations=declarations)),
    ):
        patch.start()
        yield patch.stop


class ProfileCase(DbCase):
    def setUp(self):
        super().setUp()
        for stop in fake_mcp():
            self.addCleanup(stop)
        install_final_profiles()


class EveryBuiltinProfileTests(ProfileCase):
    def test_c19_20_each_profile_may_only_use_the_tools_in_its_list(self):
        self.assertEqual(len(PROFILES), 30)
        universe = sorted({name for profile in PROFILES for name in profile["tools"]} | set(OUTSIDE))
        with mock.patch.object(subagents, "parent_ceiling", return_value=subagents.selectable_tool_names()):  # induk punya semuanya: yang membatasi hanya profil
            for profile in PROFILES:
                with self.subTest(profile=profile["id"]):
                    stored = store.get_profile(profile["id"])
                    allowed = set(profile["tools"])
                    self.assertEqual(set(subagents.effective_tools(stored)), allowed, "tool profil hilang diam-diam")
                    reached, answers, offered = [], {}, set()

                    def inner(name, args):
                        reached.append(name)
                        return {"ok": True}, None

                    def model(**kwargs):
                        offered.update(d.name for tool in kwargs["tools"] or [] for d in tool.function_declarations)
                        for name in universe:  # model palsu mencoba SEMUA tool, termasuk yang tidak ditawarkan
                            answers[name] = kwargs["tool_dispatcher"](name, {})[0]
                        yield "selesai"

                    with mock.patch("chat_pipeline.helpers._make_agentic_dispatcher", return_value=inner):
                        outcome = subagents.run_subagent(stored, "tugas contoh", PARENT, runner=model)
                    self.assertEqual(outcome["status"], "completed")
                    self.assertEqual(offered, allowed)  # deklarasi yang diberikan ke model = daftar profil
                    self.assertEqual(set(reached), allowed)  # yang sampai ke dispatcher = daftar profil
                    for name in set(universe) - allowed:
                        self.assertEqual(answers[name]["error"], "tool_not_in_profile", name)
                    for name in allowed:
                        self.assertEqual(answers[name], {"ok": True}, name)

    def test_c19_20_a_profile_never_exceeds_the_parent(self):
        # Profil menunjuk tool yang induk tidak punya (tanpa folder): subagen tidak mendapat file tool, dan panggilannya ditolak.
        profile = store.get_profile("penulis-dokumen")
        self.assertTrue({"read_file", "write_file", "edit"} <= set(profile["tools"]))
        effective = set(subagents.effective_tools(profile))
        self.assertTrue(effective.isdisjoint({"read_file", "write_file", "edit", "list_dir", "search_files"}))
        reached = []
        guarded = subagents._profile_guard(lambda n, a: (reached.append(n), None), sorted(effective))
        self.assertEqual(guarded("read_file", {})[0]["error"], "tool_not_in_profile")
        self.assertEqual(reached, [])


class FakeClientCase(ProfileCase):
    """Loop agent sungguhan dengan klien Gemini palsu (seperti RealLoopTests)."""

    def install(self, streams):
        class Models:
            def __init__(self):
                self.streams = list(streams)

            def generate_content_stream(self, *, model, contents, config):
                return iter(self.streams.pop(0))

        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=Models()))
        patcher.start()
        self.addCleanup(patcher.stop)

    @staticmethod
    def chunk(*parts):
        content = types.Content(role="model", parts=list(parts))
        return SimpleNamespace(text="".join(p.text for p in parts if getattr(p, "text", None)) or None, candidates=[SimpleNamespace(content=content, finish_reason="STOP")])


class ChangingActionTests(FakeClientCase):
    def test_c19_22_a_changing_action_goes_back_to_the_parent_as_a_proposal_and_is_not_run(self):
        cases = [(p["id"], tool) for p in PROFILES for tool in ("write_file", "edit", "apply_patch", "run_shell") if tool in p["tools"]]
        self.assertTrue({"penulis-dokumen", "perancang-tes", "pengekstrak-tabel"} <= {pid for pid, _ in cases})
        for profile_id, tool in cases:
            with self.subTest(profile=profile_id, tool=tool), tempfile.TemporaryDirectory() as folder:
                audit.add_folder(folder, "readwrite")
                target = Path(folder) / "hasil.txt"
                target.write_text("lama", encoding="utf-8")
                new_file = Path(folder) / "baru.txt"
                args = {"write_file": {"path": str(new_file), "content": "x"}, "edit": {"path": str(target), "old_text": "lama", "new_text": "baru"}}[tool]
                asked_before = len(audit.recent(50, tool))
                self.install([[self.chunk(types.Part(function_call=types.FunctionCall(name=tool, args=args)))]])
                response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [{"instruction": "ubah berkas", "profile": profile_id}]})
                result = response["results"][0]
                self.assertEqual(result["status"], "needs_approval")
                self.assertEqual(result["proposed_action"]["tool"], tool)
                self.assertIn("TIDAK menjalankan", result["note"])
                self.assertEqual(target.read_text(encoding="utf-8"), "lama")
                self.assertFalse(new_file.exists())
                new = audit.recent(50, tool)[: len(audit.recent(50, tool)) - asked_before]
                self.assertEqual([r["decision"] for r in new], ["asked"])  # hanya "asked" yang dicatat; tidak ada "allowed"


class MigrationTests(DbCase):
    def test_c19_23_seeding_adds_only_missing_builtins_and_never_overwrites_owner_profiles(self):
        db.execute("DELETE FROM subagent_profiles")
        db.execute("DELETE FROM subagent_settings WHERE key = 'defaults_seeded'")  # keadaan sebelum migrasi/seed
        store.create_profile("peneliti", {"name": "Riset saya", "instruction": "Instruksi pemilik", "tools": ["calculate"], "max_steps": 9, "model": "milik-pemilik"})  # id sama dengan profil bawaan
        store.create_profile("milikku", {"name": "Milikku", "instruction": "x", "enabled": False})
        store.ensure_defaults()
        mine = store.get_profile("peneliti")
        self.assertEqual((mine["name"], mine["instruction"], mine["tools"], mine["max_steps"], mine["model"], mine["builtin"]), ("Riset saya", "Instruksi pemilik", ["calculate"], 9, "milik-pemilik", False))
        self.assertIsNotNone(store.get_profile("peringkas"))  # yang belum ada ditambahkan
        self.assertTrue(store.get_profile("peringkas")["builtin"])
        self.assertFalse(store.get_profile("milikku")["enabled"])
        self.assertEqual({p["id"] for p in store.list_profiles()}, {"peneliti", "peneliti-lokal", "peringkas", "milikku"})
        store.ensure_defaults()  # kedua kali: tidak mengubah apa pun
        self.assertEqual(store.get_profile("peneliti")["name"], "Riset saya")

    def test_c19_23_the_enabled_column_migration_keeps_existing_rows_on_and_untouched(self):
        # Migrasi 0059 menambah kolom enabled: profil pemilik yang sudah ada tetap utuh dan menyala.
        import shutil
        import sqlite3

        from store import migrate as migrator

        with tempfile.TemporaryDirectory() as old_dir:
            for version, path in migrator.migration_files():
                if version < 59:
                    shutil.copy(path, Path(old_dir) / path.name)
            conn = sqlite3.connect(":memory:")
            conn.row_factory = sqlite3.Row
            self.addCleanup(conn.close)
            migrator.migrate(conn, Path(old_dir))
            self.assertNotIn("enabled", {r["name"] for r in conn.execute("PRAGMA table_info(subagent_profiles)")})
            conn.execute("INSERT INTO subagent_profiles (id, name, instruction, builtin) VALUES ('pemilik', 'Pemilik', 'ins', 0)")
            conn.commit()
            migrator.migrate(conn)
            row = conn.execute("SELECT * FROM subagent_profiles WHERE id = 'pemilik'").fetchone()
            self.assertEqual((row["name"], row["instruction"], row["builtin"], row["enabled"]), ("Pemilik", "ins", 0, 1))


class AvailabilityWarningTests(ProfileCase):
    def test_c19_24_a_builtin_profile_pointing_to_unavailable_items_is_flagged(self):
        listing = {p["id"]: p for p in __import__("asyncio").run(router.list_profiles())["profiles"]}
        warned = listing["peneliti"]["availability_warnings"]  # skill arxiv/research tidak terpasang pada DB uji
        self.assertEqual(sorted(w["code"] for w in warned), ["skill_unavailable", "skill_unavailable"])
        self.assertTrue(any("'arxiv'" in w["message"] for w in warned))
        for pid, profile in listing.items():  # setiap profil dengan skill yang tidak terpasang diberi peringatan; yang tanpa skill dan tool tersedia bersih
            skills_missing = [w for w in profile["availability_warnings"] if w["code"] == "skill_unavailable"]
            self.assertEqual(len(skills_missing), len(profile["skills"]), pid)
        self.assertEqual(listing["peringkas"]["availability_warnings"], [])

    def test_c19_24_a_tool_that_is_not_available_is_flagged_and_the_flag_clears_when_it_returns(self):
        with mock.patch.object(subagents, "selectable_tool_names", return_value={"web_search"}):
            warned = subagents.profile_warnings(store.get_profile("peneliti-api"))
        self.assertIn("tool_unavailable", {w["code"] for w in warned})
        self.assertIn("deepwiki__ask_wiki_question", " ".join(w["message"] for w in warned))
        self.assertEqual([w for w in subagents.profile_warnings(store.get_profile("peneliti-api")) if w["code"] == "tool_unavailable"], [])  # MCP tersambung (palsu): bersih


class ModelRoleTests(ProfileCase):
    def routes(self, **roles):
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g")
        for model in ("m-light", "m-sub", "m-sub2", "m-light2"):
            provider_router.upsert_model(model, "groq")
        for role, models in roles.items():
            provider_router.set_role_route(role, models)

    def test_c19_25_the_model_comes_from_the_subagent_role_then_light(self):
        profile = store.get_profile("peneliti")  # model profil kosong
        self.assertIsNone(profile["model"])
        self.assertEqual(subagents.choose_models(profile), (subagents.DEFAULT_MODEL, None))  # tanpa rute: bawaan
        self.routes(light=["m-light", "m-light2"])
        self.assertEqual(subagents.choose_models(profile), ("m-light", "m-light2"))  # hanya light
        self.routes(subagent=["m-sub", "m-sub2"])
        self.assertEqual(subagents.choose_models(profile), ("m-sub", "m-sub2"))  # subagent mengalahkan light
        provider_router.set_role_route("subagent", [])
        self.assertEqual(subagents.choose_models(profile), ("m-light", "m-light2"))  # subagent kosong: kembali ke light
        self.routes(subagent=["m-sub"])
        self.assertEqual(subagents.choose_models(store.update_profile("peneliti", {"model": "pilihan-pemilik"})), ("pilihan-pemilik", None))  # model profil mengalahkan peran

    def test_c19_25_every_delegated_run_gets_the_chosen_models(self):
        self.routes(subagent=["m-sub", "m-sub2"], light=["m-light"])
        seen = []

        def runner(**kwargs):
            seen.append((kwargs["model"], kwargs["fallback_model"]))
            yield "ok"

        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [{"instruction": "a", "profile": "analis-kode"}, {"instruction": "b", "profile": "peninjau-diff"}]}, runner=runner)
        self.assertEqual([r["status"] for r in response["results"]], ["completed", "completed"])
        self.assertEqual(seen, [("m-sub", "m-sub2")] * 2)
        self.assertEqual({row["model"] for row in store.list_runs()}, {"m-sub"})


class ChosenProfileTests(ProfileCase):
    def test_c19_27_the_profile_the_model_picks_is_reported_and_actually_used(self):
        seen = {}

        def runner(**kwargs):
            seen["instruction"], seen["steps"] = kwargs["system_instruction"], kwargs["tools"]
            yield "selesai"

        with mock.patch.object(subagents, "parent_ceiling", return_value=subagents.selectable_tool_names()):
            response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [{"instruction": "periksa pindai.py", "profile": "pemindai-rahasia"}]}, runner=runner)
        result = response["results"][0]
        profile = store.get_profile("pemindai-rahasia")
        self.assertEqual((result["profile"], result["status"]), ("pemindai-rahasia", "completed"))
        self.assertTrue(seen["instruction"].startswith(profile["instruction"]))  # instruksi profil itu yang dipakai
        self.assertEqual([d.name for d in seen["steps"][0].function_declarations], profile["tools"])  # dan tool-nya
        run = store.get_run(result["run_id"])
        self.assertEqual((run["profile_id"], json.loads(run["tools"])), ("pemindai-rahasia", profile["tools"]))
        description = subagents.delegate_tool().function_declarations[0].description
        self.assertIn("pemindai-rahasia (", description)  # profil ditawarkan ke model lewat deskripsi delegate

    def test_c19_27_the_activity_frame_carries_the_profile_for_the_delegation_row(self):
        from chat_pipeline.finalize import ResponseFinalizer
        from response_telemetry import ResponseTelemetry

        fin = ResponseFinalizer(protocol_version=1, telemetry=ResponseTelemetry())
        fin.accept_item(("__tool_call__", "delegate", {}, "x"))
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [{"instruction": "a", "profile": "penulis-email"}, {"instruction": "b", "profile": "triase-inbox"}]}, runner=lambda **kw: iter(["ok"]))
        frames = fin.accept_item(("__tool_result__", "delegate", response, "x", 5))
        self.assertEqual([(f["type"], f["profile"]) for f in frames if f["type"] == "subagent_activity"], [("subagent_activity", "penulis-email"), ("subagent_activity", "triase-inbox")])

    def test_c19_27_a_turned_off_or_unknown_profile_is_not_used(self):
        store.update_profile("penulis-email", {"enabled": False})
        runner = mock.Mock()
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [{"instruction": "a", "profile": "penulis-email"}, {"instruction": "b", "profile": "tidak-ada"}]}, runner=runner)
        self.assertEqual([r["status"] for r in response["results"]], ["failed", "failed"])
        runner.assert_not_called()


class DisabledProfileTests(ProfileCase):
    def test_c19_26_backend_half_changes_persist_and_a_disabled_profile_is_not_offered(self):
        patched = __import__("asyncio").run(router.update_profile("peneliti-api", router.ProfileUpdate(name="Peneliti API 2", max_steps=3, enabled=False)))
        self.assertEqual((patched["name"], patched["max_steps"], patched["enabled"]), ("Peneliti API 2", 3, False))
        stored = store.get_profile("peneliti-api")  # dibaca ulang dari DB
        self.assertEqual((stored["name"], stored["max_steps"], stored["enabled"]), ("Peneliti API 2", 3, False))
        description = subagents.delegate_tool().function_declarations[0].description
        self.assertNotIn("peneliti-api", description)
        self.assertIn("peneliti-pustaka", description)
        self.assertIsNone(subagents.resolve_profile("peneliti-api"))


if __name__ == "__main__":
    unittest.main()
