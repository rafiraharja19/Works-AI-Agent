"""Fase 5 (subagent paralel): profil/pengaturan yang dapat diubah pengguna, katalog tool, batas izin, delegasi paralel, dan API."""

import asyncio
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException
from google.genai import types

import gemini_client
import provider_router
import run_context
import subagents
import tools_local
import untrusted
from agent_context import delivery, handoff
from routers import subagents as router
from run_manager import RunManager
from store import audit, db
from store import subagents as store

PARENT = run_context.RunContext(channel="desktop", task_id="parent-1", conversation_id="c1", cancel_event=threading.Event())


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.token = run_context.set_current(PARENT)
        self.addCleanup(run_context._current.reset, self.token)
        PARENT.cancel_event.clear()
        store.ensure_defaults()


class StoreTests(DbCase):
    def test_defaults_are_seeded_once_and_are_normal_editable_rows(self):
        self.assertEqual({p["id"] for p in store.list_profiles()}, {"peneliti", "peneliti-lokal", "peringkas"})
        self.assertTrue(all(p["builtin"] for p in store.list_profiles()))
        self.assertTrue(store.delete_profile("peringkas"))
        store.ensure_defaults()  # tidak membuat ulang yang sudah dihapus pengguna
        self.assertIsNone(store.get_profile("peringkas"))
        updated = store.update_profile("peneliti", {"name": "Riset Akademik", "tools": ["web_search"], "max_steps": 10, "model": "groq-gpt"})
        self.assertEqual((updated["name"], updated["tools"], updated["max_steps"], updated["model"]), ("Riset Akademik", ["web_search"], 10, "groq-gpt"))

    def test_a_turned_off_profile_is_hidden_from_the_model_and_cannot_be_called_by_name(self):
        store.create_profile("akademik", {"name": "Akademik", "instruction": "Riset", "description": "Riset jurnal", "tools": ["web_search"]})
        store.update_profile("akademik", {"enabled": False})
        self.assertEqual({p["id"] for p in store.list_enabled_profiles()}, {"peneliti", "peneliti-lokal", "peringkas"})
        description = subagents.delegate_tool().function_declarations[0].description
        self.assertIn("peneliti (", description)
        self.assertNotIn("akademik", description)
        self.assertIsNone(subagents.resolve_profile("akademik"))  # disebut namanya pun tidak jalan
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("cari", profile="akademik")]}, runner=mock.Mock())
        self.assertEqual(response["results"][0]["status"], "failed")
        self.assertIn("dimatikan", response["results"][0]["error"])
        store.update_profile("akademik", {"enabled": True})
        self.assertEqual(subagents.resolve_profile("akademik")["id"], "akademik")

    def test_with_the_default_off_in_stored_data_the_first_enabled_profile_is_used_and_all_off_disables_delegate(self):
        db.execute("UPDATE subagent_profiles SET enabled = 0 WHERE id IN ('peneliti', 'peneliti-lokal')")  # keadaan yang tak bisa dibuat lewat API (mis. data lama/diimpor)
        self.assertEqual(subagents.resolve_profile(None)["id"], "peringkas")
        db.execute("UPDATE subagent_profiles SET enabled = 0")
        self.assertIsNone(subagents.resolve_profile(None))
        self.assertFalse(subagents.delegate_enabled())
        self.assertIsNone(subagents.delegate_tool())

    def test_enabled_is_validated_defaults_to_on_and_is_not_copied_by_duplicate(self):
        self.assertTrue(store.create_profile("a1", {"name": "A", "instruction": "x"})["enabled"])
        self.assertFalse(store.create_profile("a2", {"name": "A", "instruction": "x", "enabled": False})["enabled"])
        with self.assertRaises(store.SubagentConfigError):
            store.update_profile("a1", {"enabled": "ya"})
        with self.assertRaises(store.ProfileInUseError):
            store.update_profile("peneliti", {"enabled": False})
        self.assertTrue(store.duplicate_profile("a2", "a3")["enabled"])
        store.reset_defaults()
        self.assertFalse(store.get_profile("a2")["enabled"])  # reset tidak menyentuh profil pemilik

    def _as_old_install(self, **edits):
        """Keadaan DB sebelum pecah Researcher: baris ``peneliti`` bernilai lama, tanpa ``peneliti-lokal`` dan tanpa penanda."""
        db.execute("DELETE FROM subagent_profiles WHERE id = 'peneliti-lokal'")
        db.execute("DELETE FROM subagent_settings WHERE key = 'researcher_split_done'")
        store.update_profile("peneliti", {k: v for k, v in store._LEGACY_RESEARCHER.items() if k not in ("icon", "tint")} | edits)

    def test_split_migrates_an_untouched_old_researcher_and_is_idempotent(self):
        self._as_old_install()
        self.assertIn("read_file", store.get_profile("peneliti")["tools"])
        store.ensure_defaults()
        web, local = store.get_profile("peneliti"), store.get_profile("peneliti-lokal")
        self.assertEqual((web["name"], web["tools"]), ("Web researcher", ["web_search", "calculate"]))
        self.assertEqual((local["name"], local["tools"], local["builtin"]), ("Local researcher", ["read_file", "list_dir", "memory_search"], True))
        store.update_profile("peneliti", {"max_steps": 9})  # sunting sesudah migrasi + jalankan lagi: tidak ditimpa
        store.delete_profile("peneliti-lokal")
        store.ensure_defaults()
        self.assertEqual(store.get_profile("peneliti")["max_steps"], 9)
        self.assertIsNone(store.get_profile("peneliti-lokal"))  # penanda: tidak dibuat ulang

    def test_split_leaves_an_owner_edited_researcher_but_still_adds_the_local_one(self):
        self._as_old_install(max_steps=9)
        store.ensure_defaults()
        store.ensure_defaults()
        edited = store.get_profile("peneliti")
        self.assertEqual((edited["name"], edited["max_steps"], edited["tools"]), ("Researcher", 9, store._LEGACY_RESEARCHER["tools"]))
        self.assertEqual(store.get_profile("peneliti-lokal")["name"], "Local researcher")

    def test_no_builtin_profile_has_the_risky_tool_mix(self):
        for profile in store.BUILTIN_PROFILES:
            self.assertEqual([w for w in subagents.tool_warnings(profile["tools"]) if w["code"] == "read_and_outbound"], [], profile["id"])

    def test_reset_restores_builtin_values_and_leaves_user_profiles_alone(self):
        store.create_profile("milikku", {"name": "Milikku", "instruction": "x"})
        store.update_profile("peneliti", {"name": "Diubah", "tools": []})
        store.delete_profile("peringkas")
        restored = store.reset_defaults()
        self.assertEqual({p["id"] for p in restored}, {"peneliti", "peneliti-lokal", "peringkas"})
        self.assertEqual(store.get_profile("peneliti")["name"], "Web researcher")
        self.assertIn("web_search", store.get_profile("peneliti")["tools"])
        self.assertIsNotNone(store.get_profile("milikku"))

    def test_create_validation(self):
        base = {"name": "A", "instruction": "kerjakan"}
        for bad_id in ("", "Besar", "spasi salah", "x" * 33, "-awal"):
            with self.subTest(profile_id=bad_id), self.assertRaises(store.SubagentConfigError):
                store.create_profile(bad_id, base)
        with self.assertRaises(store.SubagentConfigError):
            store.create_profile("peneliti", base)  # id ganda
        for bad in ({"instruction": "x"}, {"name": "A"}, {**base, "max_steps": 0}, {**base, "max_seconds": 5}, {**base, "max_result_chars": 99999}, {**base, "tools": "web_search"}, {**base, "tools": [""]}, {**base, "model": "bukan model!"}, {**base, "max_steps": True}):
            with self.subTest(bad=bad), self.assertRaises(store.SubagentConfigError):
                store.create_profile("baru", bad)
        with self.assertRaises(store.SubagentConfigError):
            store.create_profile("baru", {**base, "tools": ["render_chart"]}, valid_tools={"web_search"})

    def test_update_duplicate_and_unknown_fields(self):
        copy = store.duplicate_profile("peneliti", "peneliti-2")
        self.assertEqual((copy["name"], copy["tools"], copy["builtin"]), ("Web researcher (copy)", store.get_profile("peneliti")["tools"], False))
        self.assertIsNone(store.update_profile("tidak-ada", {"name": "x"}))
        with self.assertRaises(store.SubagentConfigError):
            store.update_profile("peneliti", {"builtin": False})
        with self.assertRaises(store.SubagentConfigError):
            store.duplicate_profile("tidak-ada", "x")
        self.assertIsNone(store.update_profile("peneliti", {"model": None})["model"])

    def test_settings_are_validated_and_persisted(self):
        self.assertEqual(store.get_settings(), store.DEFAULT_SETTINGS)
        updated = store.update_settings({"max_parallel": 2, "enabled": False, "default_profile": "peringkas"})
        self.assertEqual((updated["max_parallel"], updated["enabled"], updated["default_profile"]), (2, False, "peringkas"))
        for bad in ({"max_parallel": 0}, {"max_parallel": 6}, {"max_parallel": True}, {"enabled": "ya"}, {"default_profile": "tidak-ada"}, {"rahasia": 1}):
            with self.subTest(bad=bad), self.assertRaises(store.SubagentConfigError):
                store.update_settings(bad)
        self.assertEqual(store.get_settings()["max_parallel"], 2)  # perubahan gagal tidak mengubah apa pun


class CatalogTests(DbCase):
    def test_catalog_marks_risky_tools_locked_tools_and_mcp(self):
        items = {item["name"]: item for item in subagents.catalog()}
        self.assertTrue(items["web_search"]["selectable"] and not items["web_search"]["approval"])
        self.assertTrue(items["write_file"]["approval"] and items["run_shell"]["approval"])
        for locked in ("delegate", "ask_user_question", "render_*", "define_calculation"):
            self.assertFalse(items[locked]["selectable"], locked)
            self.assertTrue(items[locked]["description"])
        self.assertNotIn("delegate", subagents.selectable_tool_names())

    def test_the_lazy_catalog_meta_tools_are_never_selectable_for_a_subagent(self):
        # Ekspor nyata (2026-10-30): dengan > 40 tool MCP, tool_search/tool_describe/dispatch_action muncul sebagai tool MCP yang dapat dipilih.
        import mcp_manager

        with mock.patch.object(mcp_manager.manager, "tool_names", return_value={"gh__op01", *mcp_manager.META_TOOL_NAMES}), mock.patch.object(mcp_manager.manager, "classify", return_value={"server": "gh", "auto": True}):
            names = {item["name"]: item for item in subagents.catalog()}
            for meta in mcp_manager.META_TOOL_NAMES:
                self.assertFalse(names[meta]["selectable"], meta)
                self.assertEqual(names[meta]["source"], "locked")
            self.assertTrue(names["gh__op01"]["selectable"])
            self.assertEqual(len([item for item in subagents.catalog() if item["name"] == "dispatch_action"]), 1)
            self.assertNotIn("dispatch_action", subagents.selectable_tool_names())
            with self.assertRaises(store.SubagentConfigError):
                store.update_profile("peneliti", {"tools": ["dispatch_action"]}, subagents.selectable_tool_names())

    def test_ceiling_follows_what_the_parent_actually_has(self):
        self.assertEqual({"web_search", "calculate"} & subagents.parent_ceiling(), {"web_search", "calculate"})
        self.assertNotIn("read_file", subagents.parent_ceiling())  # belum ada folder diizinkan
        with tempfile.TemporaryDirectory() as folder:
            audit.add_folder(folder, "read")
            self.assertTrue({"read_file", "list_dir", "write_file", "run_shell"} <= subagents.parent_ceiling())

    def test_effective_tools_never_exceed_the_parent(self):
        profile = {"tools": ["web_search", "read_file", "write_file", "delegate", "tidak-ada"]}
        self.assertEqual(subagents.effective_tools(profile), ["web_search"])  # tanpa folder: file tool tidak ada; delegate terkunci
        with tempfile.TemporaryDirectory() as folder:
            audit.add_folder(folder, "readwrite")
            self.assertEqual(subagents.effective_tools(profile), ["web_search", "read_file", "write_file"])

    def test_model_choice_uses_profile_then_roles_then_default(self):
        peneliti = store.get_profile("peneliti")
        self.assertEqual(subagents.choose_models(peneliti), (subagents.DEFAULT_MODEL, None))
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g")
        for model in ("m-light", "m-sub", "m-sub2"):
            provider_router.upsert_model(model, "groq")
        provider_router.set_role_route("light", ["m-light"])
        self.assertEqual(subagents.choose_models(peneliti), ("m-light", None))
        provider_router.set_role_route("subagent", ["m-sub", "m-sub2"])
        self.assertEqual(subagents.choose_models(peneliti), ("m-sub", "m-sub2"))
        self.assertEqual(subagents.choose_models({"model": "khusus"}), ("khusus", None))


def task(goal, *, constraints=(), materials=(), **extra):
    """Tugas lengkap format 31e.12; dipakai juga oleh tes lain."""
    return {"goal": goal, "constraints": list(constraints), "materials": list(materials), "done_when": "answered", "evidence": "sources", **extra}


def report(result):
    return f"RESULT: {result}\nDONE: searched\nFOUND: {result}\nREMAINING: none\nEVIDENCE: none"


class Recorder:
    """Runner palsu pengganti ``generate_agentic_stream``: mencatat argumen dan konteks thread, lalu mengeluarkan teks."""

    def __init__(self, texts=("hasil ",), barrier=None, fail=None, delay=0.0, release=None, echo=True):
        self.echo = echo
        self.texts, self.barrier, self.fail, self.delay, self.release = list(texts), barrier, fail, delay, release
        self.calls, self.contexts, self.active, self.max_active = [], [], 0, 0
        self.lock = threading.Lock()

    def __call__(self, **kwargs):
        with self.lock:
            self.calls.append(kwargs)
            self.contexts.append(run_context.current())
            self.active += 1
            self.max_active = max(self.max_active, self.active)
        try:
            if self.barrier is not None:
                self.barrier.wait(timeout=5)
            if self.delay:
                time.sleep(self.delay)
            instruction = handoff.goal_of(kwargs["contents"][0]["text"])
            if self.fail and self.fail in instruction:
                raise RuntimeError("model gagal")
            for text in self.texts:
                yield text + instruction if self.echo else text
            yield ("__staged__", [])
        finally:
            with self.lock:
                self.active -= 1


def delegate(tasks, runner):
    return subagents.dispatch_delegate_tool_call("delegate", {"tasks": tasks}, runner=runner)


class DelegateTests(DbCase):
    def test_runs_in_parallel_with_profile_instruction_budget_and_cheap_model(self):
        runner = Recorder(barrier=threading.Barrier(3))
        response, _ = delegate([task(f"topik {i}") for i in range(3)], runner)
        self.assertEqual([r["status"] for r in response["results"]], ["completed"] * 3)  # barrier 3 pihak: terbukti paralel
        self.assertEqual([r["result"] for r in response["results"]], [f"hasil topik {i}" for i in range(3)])  # urutan terjaga
        call = runner.calls[0]
        self.assertEqual(call["model"], subagents.DEFAULT_MODEL)
        self.assertIn("You are a web researcher subagent", call["system_instruction"])
        self.assertIn(delivery.standing_rules("subagent"), call["system_instruction"])
        names = [d.name for t in call["tools"] for d in t.function_declarations]
        self.assertEqual(sorted(names), ["calculate", "web_search"])  # tanpa folder: tool file tidak ada; tanpa delegate/artifact
        context = runner.contexts[0]
        self.assertTrue(context.subagent)
        self.assertEqual((context.max_steps, context.task_id, context.channel), (6, "parent-1", "desktop"))
        self.assertTrue(untrusted.is_marked(response))
        self.assertEqual(audit.recent(1)[0]["tool"], "delegate")

    def test_max_parallel_setting_is_respected(self):
        store.update_settings({"max_parallel": 2})
        runner = Recorder(delay=0.15)
        delegate([task(f"t{i}") for i in range(4)], runner)
        self.assertEqual(runner.max_active, 2)

    def test_results_are_truncated_to_the_profile_limit(self):
        store.update_profile("peneliti", {"max_result_chars": 200})
        response, _ = delegate([task("x")], Recorder(texts=("a" * 1000,)))
        self.assertEqual(len(response["results"][0]["result"]), 200)

    def test_one_failing_subagent_does_not_break_the_others(self):
        response, _ = delegate([task("baik"), task("RUSAK"), task("baik lagi")], Recorder(fail="RUSAK"))
        self.assertEqual([r["status"] for r in response["results"]], ["completed", "failed", "completed"])
        self.assertEqual(response["results"][1]["error"], "RuntimeError")
        self.assertEqual({r["status"] for r in store.list_runs("parent-1")}, {"completed", "failed"})

    def test_argument_validation_and_limits(self):
        runner = Recorder()
        for args in ({}, {"tasks": []}, {"tasks": "x"}):
            self.assertEqual(subagents.dispatch_delegate_tool_call("delegate", args, runner=runner)[0]["error"], "invalid_arguments")
        self.assertEqual(delegate([task("x")] * 6, runner)[0]["error"], "too_many_tasks")  # default maks 5 per panggilan
        response, _ = delegate([task(""), task("ok", profile="tidak-ada"), "bukan objek", task("ok")], runner)
        self.assertEqual([r["status"] for r in response["results"]], ["failed", "failed", "failed", "completed"])
        self.assertEqual(subagents.dispatch_delegate_tool_call("lain", {}, runner=runner)[0]["error"], "unknown_tool")

    def test_per_task_quota_counts_all_delegations_of_the_parent(self):
        store.update_settings({"max_per_task": 3, "max_items_per_call": 5})
        runner = Recorder()
        self.assertNotIn("error", delegate([task("a"), task("b")], runner)[0])
        refused, _ = delegate([task("c"), task("d")], runner)
        self.assertEqual(refused["error"], "quota_per_task")
        self.assertNotIn("error", delegate([task("c")], runner)[0])

    def test_disabled_by_user_setting(self):
        store.update_settings({"enabled": False})
        self.assertEqual(delegate([task("x")], Recorder())[0]["error"], "disabled")
        self.assertIsNone(subagents.delegate_tool())

    def test_subagents_cannot_nest(self):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="s", subagent=True))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(delegate([task("x")], Recorder())[0]["error"], "nested_not_allowed")
        self.assertIsNone(subagents.delegate_tool())

    def test_default_profile_is_used_and_falls_back_when_deleted(self):
        runner = Recorder()
        delegate([task("x")], runner)
        self.assertIn("web researcher subagent", runner.calls[0]["system_instruction"])
        store.delete_profile("peneliti")
        store.delete_profile("peneliti-lokal")
        runner2 = Recorder()
        delegate([task("x")], runner2)
        self.assertIn("subagent peringkas", runner2.calls[0]["system_instruction"])  # profil pertama yang ada
        store.delete_profile("peringkas")
        self.assertEqual(delegate([task("x")], Recorder())[0]["results"][0]["error"], "profil subagent tidak ditemukan atau dimatikan.")
        self.assertIsNone(subagents.delegate_tool())  # tanpa profil, tool tidak ditawarkan

    def test_explicit_profile_and_toolless_profile(self):
        runner = Recorder()
        delegate([task("ringkas ini", profile="peringkas")], runner)
        self.assertIsNone(runner.calls[0]["tools"])  # profil tanpa tool: tidak ada tool yang ditawarkan

    def test_approval_needed_is_reported_to_the_parent_not_executed(self):
        def runner(**kwargs):
            yield "mulai "
            yield ("__paused__", "ask_user_question", {"questions": [{"question": "Izinkan agent menulis file X?"}]}, {})

        response, _ = delegate([task("tulis file")], runner)
        result = response["results"][0]
        self.assertEqual(result["status"], "needs_approval")
        self.assertIn("menulis file X", result["request"])
        self.assertIn("TIDAK menjalankan", result["note"])

    def test_cancelled_parent_stops_subagents(self):
        PARENT.cancel_event.set()
        response, _ = delegate([task("x")], Recorder(texts=("a", "b")))
        self.assertEqual(response["results"][0]["status"], "cancelled")

    def test_cancel_between_steps_stops_a_running_subagent(self):
        seen: list[str] = []

        def runner(**_kwargs):
            for text in ("a", "b", "c"):
                yield text
                seen.append(text)
                PARENT.cancel_event.set()  # Stop datang setelah langkah pertama

        response, _ = delegate([task("x")], runner)
        self.assertEqual(response["results"][0]["status"], "cancelled")
        self.assertEqual(seen, ["a"])  # langkah berikutnya tidak dijalankan

    def test_deadline_ends_a_slow_subagent_with_partial_result(self):
        ticks = {"n": 0}

        def fake_monotonic():
            ticks["n"] += 1
            return 0.0 if ticks["n"] <= 2 else 10_000.0

        with mock.patch.object(subagents.time, "monotonic", fake_monotonic):
            response, _ = delegate([task("lambat")], Recorder(texts=("a", "b", "c")))
        self.assertEqual(response["results"][0]["status"], "budget_exceeded")

    def test_history_records_tools_model_and_result(self):
        delegate([task("catat saya")], Recorder())
        (row,) = store.list_runs("parent-1")
        self.assertEqual((row["status"], row["parent_task_id"], row["profile_id"], row["conversation_id"]), ("completed", "parent-1", "peneliti", "c1"))
        self.assertEqual(sorted(row["tools"]), ["calculate", "web_search"])
        self.assertEqual(row["model"], subagents.DEFAULT_MODEL)
        self.assertIn("catat saya", row["result_text"])
        self.assertEqual(store.count_runs("parent-1"), 1)
        self.assertEqual(store.count_runs(None), 0)
        db.execute("UPDATE subagent_runs SET status = 'running'")
        self.assertEqual(store.mark_interrupted_runs(), 1)

    def test_delegate_tool_description_lists_profiles(self):
        tool = subagents.delegate_tool()
        description = tool.function_declarations[0].description
        self.assertIn("peneliti", description)
        self.assertIn("peringkas", description)
        store.create_profile("akademik", {"name": "Akademik", "description": "Riset jurnal", "instruction": "x"})
        self.assertIn("Riset jurnal", subagents.delegate_tool().function_declarations[0].description)


class WarningTests(DbCase):
    def test_read_plus_outbound_warns_but_is_allowed(self):
        codes = lambda tools: {w["code"] for w in subagents.tool_warnings(tools)}  # noqa: E731
        self.assertEqual(codes(["web_search", "read_file"]), {"read_and_outbound"})
        self.assertEqual(codes(["web_search", "memory_search"]), {"read_and_outbound"})
        self.assertEqual(codes(["web_search", "calculate"]), set())
        self.assertEqual(codes(["read_file", "list_dir"]), set())
        self.assertEqual(codes(["write_file"]), {"needs_approval"})
        created = asyncio.run(router.create_profile(router.ProfileCreate(id="gabung", name="G", instruction="x", tools=["web_search", "read_file"])))
        self.assertEqual([w["code"] for w in created["warnings"]], ["read_and_outbound"])  # tidak diblokir
        listing = {p["id"]: p for p in asyncio.run(router.list_profiles())["profiles"]}
        self.assertEqual([w for w in listing["peneliti"]["warnings"] if w["code"] == "read_and_outbound"], [])  # profil bawaan tidak lagi mencampur web + baca lokal
        self.assertEqual(listing["peneliti-lokal"]["warnings"], [])
        self.assertEqual(listing["peringkas"]["warnings"], [])
        live = asyncio.run(router.tool_warnings(tools="web_search, read_file"))
        self.assertEqual([w["code"] for w in live["warnings"]], ["read_and_outbound"])


class ProposedActionTests(DbCase):
    def test_pause_carries_the_proposed_action_and_partial_findings(self):
        state = {"approval": {"tool": "write_file", "args": {"path": "C:/x.txt", "content": "c" * 9000}, "summary": "Tulis x.txt"}}

        def runner(**kwargs):
            yield "Temuan: A. "
            yield ("__paused__", "ask_user_question", {"questions": [{"question": "Izinkan?"}]}, state)

        response, _ = delegate([task("simpan hasil")], runner)
        result = response["results"][0]
        self.assertEqual(result["status"], "needs_approval")
        self.assertEqual(result["result"], "Temuan: A.")
        action = result["proposed_action"]
        self.assertEqual((action["tool"], action["summary"]), ("write_file", "Tulis x.txt"))
        self.assertEqual((len(action["args"]["content"]), action["args"]["content_truncated"]), (8000, True))
        self.assertIn("laksanakan sendiri", result["note"])
        self.assertIn("proposed_action", result["note"])


def token_runner(per_step, steps=5):
    """Runner palsu yang melaporkan pemakaian token lewat telemetri seperti provider sungguhan."""

    def runner(**kwargs):
        telemetry = kwargs["telemetry"]
        for i in range(steps):
            attempt = telemetry.start_generation_attempt(model="m", mode="agentic_stream")
            telemetry.attempts[attempt - 1].total_tokens = per_step
            telemetry.finish_generation_attempt(attempt)
            yield f"langkah{i} "

    return runner


class TokenBudgetTests(DbCase):
    def test_default_is_unlimited_and_usage_is_recorded(self):
        self.assertEqual((store.get_settings()["max_tokens_per_subagent"], store.get_settings()["max_tokens_per_task"]), (0, 0))
        response, _ = delegate([task("x")], token_runner(1000))
        self.assertEqual(response["results"][0]["status"], "completed")
        self.assertEqual(response["results"][0]["tokens"], 5000)
        self.assertEqual(store.list_runs("parent-1")[0]["tokens"], 5000)
        self.assertEqual(store.task_tokens("parent-1"), 5000)

    def test_per_subagent_limit_stops_the_run(self):
        store.update_settings({"max_tokens_per_subagent": 2500})
        response, _ = delegate([task("x")], token_runner(1000))
        result = response["results"][0]
        self.assertEqual((result["status"], result["budget"]), ("budget_exceeded", "tokens"))

    def test_per_task_limit_counts_all_subagents_and_blocks_new_ones(self):
        store.update_settings({"max_tokens_per_task": 6000})
        first, _ = delegate([task("a")], token_runner(1000))  # 5000 < 6000: selesai
        self.assertEqual(first["results"][0]["status"], "completed")
        second, _ = delegate([task("b")], token_runner(1000))  # sisa 1000: berhenti
        self.assertEqual(second["results"][0]["status"], "budget_exceeded")
        blocked, _ = delegate([task("c")], token_runner(1000))
        self.assertEqual(blocked["error"], "token_budget")

    def test_limits_are_validated_and_zero_means_unlimited_again(self):
        for bad in (-1, 10**9, True, "1000"):
            with self.subTest(bad=bad), self.assertRaises(store.SubagentConfigError):
                store.update_settings({"max_tokens_per_task": bad})
        store.update_settings({"max_tokens_per_subagent": 100})
        store.update_settings({"max_tokens_per_subagent": 0})
        response, _ = delegate([task("x")], token_runner(1000))
        self.assertEqual(response["results"][0]["status"], "completed")
        updated = asyncio.run(router.update_settings(router.SettingsUpdate(max_tokens_per_task=0, max_tokens_per_subagent=4000)))
        self.assertEqual((updated["max_tokens_per_task"], updated["max_tokens_per_subagent"]), (0, 4000))


class RealLoopTests(DbCase):
    """Subagent memakai loop agent sungguhan (klien Gemini palsu): izin tulis dikembalikan sebagai needs_approval dan tidak dieksekusi."""

    def install(self, streams):
        class Models:
            def __init__(self):
                self.streams, self.received = list(streams), []

            def generate_content_stream(self, *, model, contents, config):
                self.received.append(config)
                return iter(self.streams.pop(0))

        fake = Models()
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake))
        patcher.start()
        self.addCleanup(patcher.stop)
        return fake

    @staticmethod
    def chunk(*parts):
        content = types.Content(role="model", parts=list(parts))
        return SimpleNamespace(text="".join(p.text for p in parts if getattr(p, "text", None)) or None, candidates=[SimpleNamespace(content=content, finish_reason="STOP")])

    def test_text_only_subagent_returns_its_answer(self):
        self.install([[self.chunk(types.Part(text="Temuan: A lebih murah."))]])
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("bandingkan", profile="peringkas")]})
        self.assertEqual((response["results"][0]["status"], response["results"][0]["result"]), ("completed", "Temuan: A lebih murah."))

    def test_a_tool_outside_the_profile_is_refused_even_if_the_model_calls_it(self):
        # C19-21: model hanya diberi deklarasi tool profil; penjaga menolak nama lain sebelum dispatcher.
        store.update_profile("peneliti", {"tools": ["web_search"]}, subagents.selectable_tool_names())
        inner = mock.Mock(return_value=({"ok": True}, None))
        guarded = subagents._profile_guard(inner, subagents.effective_tools(store.get_profile("peneliti")))
        response, staged = guarded("read_file", {"path": "C:/rahasia.txt"})
        self.assertEqual((response["error"], staged), ("tool_not_in_profile", None))
        inner.assert_not_called()
        guarded("web_search", {"query": "x"})
        inner.assert_called_once_with("web_search", {"query": "x"})

    def test_the_guard_wraps_the_dispatcher_of_every_subagent_run(self):
        call = types.Part(function_call=types.FunctionCall(name="read_file", args={"path": "C:/rahasia.txt"}))
        self.install([[self.chunk(call)], [self.chunk(types.Part(text="selesai"))]])
        store.update_profile("peneliti", {"tools": ["web_search"]}, subagents.selectable_tool_names())
        inner = mock.Mock(return_value=({"ok": True}, None))
        with mock.patch("chat_pipeline.helpers._make_agentic_dispatcher", return_value=inner):
            response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("baca berkas")]})
        inner.assert_not_called()
        self.assertEqual(response["results"][0]["status"], "completed")

    def test_write_tool_in_subagent_never_executes(self):
        with tempfile.TemporaryDirectory() as folder:
            audit.add_folder(folder, "readwrite")
            target = Path(folder) / "bocor.txt"
            store.update_profile("peneliti", {"tools": ["web_search", "write_file"]}, subagents.selectable_tool_names())
            call = types.Part(function_call=types.FunctionCall(name="write_file", args={"path": str(target), "content": "x"}))
            fake = self.install([[self.chunk(call)]])
            response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("tulis file")]})
            result = response["results"][0]
            self.assertEqual(result["status"], "needs_approval")
            self.assertFalse(target.exists())
            offered = [d.name for t in fake.received[0].tools for d in t.function_declarations]
            self.assertIn("write_file", offered)
            self.assertNotIn("delegate", offered)
            self.assertEqual([r["decision"] for r in audit.recent(5, "write_file")], ["asked"])


class RouterTests(DbCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def test_settings_roundtrip_and_errors(self):
        self.assertTrue(self.run_async(router.get_settings())["enabled"])
        updated = self.run_async(router.update_settings(router.SettingsUpdate(max_parallel=4, enabled=False)))
        self.assertEqual((updated["max_parallel"], updated["enabled"]), (4, False))
        with self.assertRaises(HTTPException) as bad:
            self.run_async(router.update_settings(router.SettingsUpdate(max_parallel=99)))
        self.assertEqual(bad.exception.status_code, 400)

    def test_profile_crud_duplicate_reset_and_tool_validation(self):
        listing = self.run_async(router.list_profiles())["profiles"]
        self.assertEqual({p["id"] for p in listing}, {"peneliti", "peneliti-lokal", "peringkas"})
        created = self.run_async(router.create_profile(router.ProfileCreate(id="akademik", name="Akademik", instruction="Riset jurnal", tools=["web_search", "calculate"], max_steps=8)))
        self.assertEqual((created["tools"], created["max_steps"]), (["web_search", "calculate"], 8))
        patched = self.run_async(router.update_profile("akademik", router.ProfileUpdate(model="khusus-model", tools=["web_search"])))
        self.assertEqual((patched["model"], patched["tools"]), ("khusus-model", ["web_search"]))
        cleared = self.run_async(router.update_profile("akademik", router.ProfileUpdate(model=None)))
        self.assertIsNone(cleared["model"])
        for bad in (router.ProfileCreate(id="x", name="X", instruction="y", tools=["delegate"]), router.ProfileCreate(id="x", name="X", instruction="y", tools=["render_chart"]), router.ProfileCreate(id="akademik", name="X", instruction="y")):
            with self.assertRaises(HTTPException) as caught:
                self.run_async(router.create_profile(bad))
            self.assertEqual(caught.exception.status_code, 400)
        copy = self.run_async(router.duplicate_profile("akademik", router.DuplicateRequest(new_id="akademik-2")))
        self.assertEqual(copy["tools"], ["web_search"])
        self.assertEqual(self.run_async(router.delete_profile("akademik")), {"removed": True})
        with self.assertRaises(HTTPException) as missing:
            self.run_async(router.get_profile("akademik"))
        self.assertEqual(missing.exception.status_code, 404)
        with self.assertRaises(HTTPException):
            self.run_async(router.update_profile("akademik", router.ProfileUpdate(name="x")))
        self.run_async(router.delete_profile("peneliti"))
        self.assertEqual(len(self.run_async(router.reset_defaults())["profiles"]), 3)
        self.assertIsNotNone(store.get_profile("peneliti"))

    def test_the_per_profile_switch_through_the_api(self):
        created = self.run_async(router.create_profile(router.ProfileCreate(id="cadangan", name="Cadangan", instruction="x", enabled=False)))
        self.assertIs(created["enabled"], False)
        listing = {p["id"]: p["enabled"] for p in self.run_async(router.list_profiles())["profiles"]}
        self.assertEqual(listing, {"peneliti": True, "peneliti-lokal": True, "peringkas": True, "cadangan": False})
        turned_on = self.run_async(router.update_profile("cadangan", router.ProfileUpdate(enabled=True)))
        self.assertIs(turned_on["enabled"], True)
        untouched = self.run_async(router.update_profile("cadangan", router.ProfileUpdate(name="Cadangan 2", enabled=None)))
        self.assertIs(untouched["enabled"], True)  # null = tidak diubah
        with self.assertRaises(Exception):
            router.ProfileUpdate(enabled="mungkin")

    def test_the_default_profile_cannot_be_turned_off_until_another_default_is_chosen(self):
        with self.assertRaises(HTTPException) as blocked:
            self.run_async(router.update_profile("peneliti", router.ProfileUpdate(enabled=False)))
        self.assertEqual(blocked.exception.status_code, 409)
        self.assertTrue(store.get_profile("peneliti")["enabled"])
        self.run_async(router.update_settings(router.SettingsUpdate(default_profile="peringkas")))
        self.assertFalse(self.run_async(router.update_profile("peneliti", router.ProfileUpdate(enabled=False)))["enabled"])
        with self.assertRaises(HTTPException) as off:  # dan profil yang mati tidak boleh dijadikan default
            self.run_async(router.update_settings(router.SettingsUpdate(default_profile="peneliti")))
        self.assertEqual(off.exception.status_code, 400)

    def test_update_model_rejects_unknown_fields_at_model_level(self):
        with self.assertRaises(Exception):
            router.ProfileUpdate(builtin=False)

    def test_tool_catalog_and_runs_endpoints(self):
        tools = {t["name"]: t for t in self.run_async(router.tool_catalog())["tools"]}
        self.assertTrue(tools["web_search"]["available_to_parent"])
        self.assertFalse(tools["read_file"]["available_to_parent"])
        self.assertFalse(tools["delegate"]["selectable"])
        delegate([task("x")], Recorder())
        runs = self.run_async(router.list_runs(parent_task_id="parent-1", limit=10))["runs"]
        self.assertEqual(len(runs), 1)


class CancelPropagationTests(unittest.IsolatedAsyncioTestCase):
    async def test_run_manager_sets_cancel_event_on_stop(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        manager = RunManager()
        self.addAsyncCleanup(manager.shutdown)
        gate = asyncio.Event()

        async def stream():
            await gate.wait()
            yield "data: {}\n\n"

        run = await manager.start("chat", stream(), persistent=False)
        await asyncio.sleep(0.01)
        self.assertFalse(run.cancel_event.is_set())
        manager.stop(run.id)
        await run.task
        self.assertTrue(run.cancel_event.is_set())


if __name__ == "__main__":
    unittest.main()
