"""Fase 9.2: registry supervisor, batas penilai, jalur terlindungi, dan batas impor (agent tidak punya jalan ke supervisor)."""

import asyncio
import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import permissions
import remote_access
import run_context
from routers import supervisor as router
from store import audit, db
from supervisor import judge_runner as jr
from supervisor import limits, registry as reg

H1, H2, H3 = "a" * 64, "b" * 64, "c" * 64


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)


class RegistryTests(Case):
    def ship(self, name="note-tool", content_hash=H1, kind="tool"):
        row = reg.propose(name, kind, content_hash, {"network": []})
        reg.record_test(name, row["version"], "gerbang", True)
        reg.record_test(name, row["version"], "penilai", True, "lolos")
        return reg.activate(name, row["version"])

    def test_propose_creates_an_invisible_candidate(self):
        row = reg.propose("note-tool", "tool", H1, {"network": ["api.example.com"]})
        self.assertEqual((row["version"], row["status"], row["tests"], row["manifest"]), (1, "kandidat", [], {"network": ["api.example.com"]}))
        self.assertEqual(reg.agent_view(), [])  # kandidat tidak terlihat agent
        self.assertEqual(db.row("SELECT decision FROM audit_log WHERE tool = 'registry:note-tool'")["decision"], "asked")

    def test_validation(self):
        for args in (("Bad Name", "tool", H1), ("x", "plugin", H1), ("x", "tool", "pendek"), ("x" * 65, "tool", H1)):
            with self.subTest(args=args), self.assertRaises(reg.RegistryError):
                reg.propose(*args)
        reg.propose("kinds", "tool", H1)
        with self.assertRaisesRegex(reg.RegistryError, "sudah terdaftar sebagai tool"):
            reg.propose("kinds", "skill", H2)
        with self.assertRaisesRegex(reg.RegistryError, "isi yang sama"):
            reg.propose("kinds", "tool", H1)
        with self.assertRaises(reg.RegistryError):
            reg.propose("big", "tool", H1, {"x": "y" * 30_000})

    def test_activation_needs_tests_and_all_must_pass(self):
        row = reg.propose("t", "tool", H1)
        with self.assertRaisesRegex(reg.RegistryError, "belum ada hasil tes"):
            reg.activate("t", row["version"])
        reg.record_test("t", row["version"], "gerbang", True)
        reg.record_test("t", row["version"], "penilai", False, "bug")
        with self.assertRaisesRegex(reg.RegistryError, "penilai"):
            reg.activate("t", row["version"])
        self.assertEqual(reg.agent_view(), [])
        with self.assertRaises(reg.RegistryError):
            reg.activate("t", row["version"], actor="agent")

    def test_new_version_replaces_and_withdraw_rolls_back(self):
        self.ship(content_hash=H1)
        second = self.ship(content_hash=H2)
        self.assertEqual(second["version"], 2)
        self.assertEqual([v["status"] for v in reg.versions("note-tool")], ["diganti", "aktif"])
        self.assertEqual([item["version"] for item in reg.agent_view()], [2])
        restored = reg.withdraw("note-tool")
        self.assertEqual((restored["version"], restored["status"]), (1, "aktif"))
        self.assertEqual([v["status"] for v in reg.versions("note-tool")], ["aktif", "ditarik"])
        self.assertIsNone(reg.withdraw("note-tool"))  # versi 1 ditarik, tidak ada yang bisa dipulihkan
        self.assertEqual(reg.agent_view(), [])
        with self.assertRaises(reg.RegistryError):
            reg.withdraw("note-tool")

    def test_only_one_active_version_per_name_is_enforced_by_the_database(self):
        self.ship()
        reg.propose("note-tool", "tool", H2)
        with self.assertRaises(Exception):
            db.execute("UPDATE registry_versions SET status = 'aktif' WHERE name = 'note-tool' AND version = 2")

    def test_rejected_and_failed_candidates_stay_invisible(self):
        row = reg.propose("t", "tool", H1)
        reg.record_test("t", 1, "gerbang", False, "rahasia ditemukan")
        reg.reject("t", 1, "gagal gerbang")
        self.assertEqual(reg.get_version("t", 1)["status"], "ditolak")
        self.assertEqual(reg.agent_view(), [])
        with self.assertRaises(reg.RegistryError):
            reg.record_test("t", 1, "lagi", True)
        self.assertEqual(row["version"], 1)

    def test_agent_view_shows_only_the_minimum(self):
        self.ship()
        item = reg.agent_view()[0]
        self.assertEqual(set(item), {"name", "kind", "version", "hash", "manifest"})
        self.assertEqual(len(item["hash"]), 16)

    def test_every_transition_is_audited(self):
        self.ship()
        reg.withdraw("note-tool")
        decisions = [r["decision"] for r in db.rows("SELECT decision FROM audit_log WHERE tool = 'registry:note-tool' ORDER BY id")]
        self.assertEqual(decisions, ["asked", "approved", "denied"])

    def test_agent_runs_cannot_mutate_the_registry_but_can_propose(self):
        row = reg.propose("t", "tool", H1)
        token = run_context.set_current(run_context.RunContext(task_id="tugas-agent"))
        self.addCleanup(run_context._current.reset, token)
        reg.propose("t2", "tool", H2)  # satu-satunya yang boleh
        for call in (
            lambda: reg.record_test("t", row["version"], "gerbang", True),
            lambda: reg.activate("t", row["version"]),
            lambda: reg.reject("t", row["version"]),
            lambda: reg.withdraw("t"),
        ):
            with self.assertRaises(reg.RegistryForbidden):
                call()
        self.assertEqual(reg.get_version("t", 1)["status"], "kandidat")


class LimitTests(Case):
    def result(self, ok=True, error=None, verdict="gagal"):
        return jr.JudgeResult(verdict=verdict, ok=ok, error=error, cost_usd=0.02, duration_s=11.0)

    class Fake:
        def __init__(self, result=None, exc=None):
            self.result, self.exc, self.calls = result, exc, 0

        def judge(self, candidate, task):
            self.calls += 1
            if self.exc:
                raise self.exc
            return self.result

    def test_daily_limit_blocks_the_next_call(self):
        fake = self.Fake(self.result())
        judge = limits.LimitedJudge(fake)
        with mock.patch.object(limits, "MAX_JUDGE_PER_DAY", 3):
            for _ in range(3):
                judge.judge(Path("."), "x")
            with self.assertRaisesRegex(limits.LimitReached, "per 24 jam") as caught:
                judge.judge(Path("."), "x")
        self.assertEqual(fake.calls, 3)  # panggilan ke-4 tidak sampai ke penilai
        self.assertTrue(caught.exception.retry_after)

    def test_window_rolls(self):
        db.execute("INSERT INTO judge_usage (kind, created_at, ok) VALUES ('judge', ?, 1)", (db.now_iso(-limits.WINDOW_SECONDS - 60),))
        self.assertEqual(limits.used_in_window(), 0)

    def test_plan_limit_message_starts_a_cooldown(self):
        judge = limits.LimitedJudge(self.Fake(self.result(ok=False, error="CLI gagal (kode 1, api_error): Claude usage limit reached")))
        judge.judge(Path("."), "x")
        self.assertIsNotNone(limits.cooldown_until())
        with self.assertRaisesRegex(limits.LimitReached, "dijeda"):
            judge.judge(Path("."), "x")
        db.execute("UPDATE judge_usage SET created_at = ? WHERE kind = 'plan_limit'", (db.now_iso(-limits.PLAN_LIMIT_COOLDOWN_SECONDS - 5),))
        self.assertIsNone(limits.cooldown_until())  # jeda berakhir

    def test_unavailable_judge_is_not_counted_and_is_not_a_pass(self):
        judge = limits.LimitedJudge(self.Fake(exc=jr.JudgeUnavailable("Token belum diisi")))
        with self.assertRaises(jr.JudgeUnavailable):
            judge.judge(Path("."), "x")
        self.assertEqual(limits.used_in_window(), 0)

    def test_usage_status_and_audit(self):
        limits.LimitedJudge(self.Fake(self.result(verdict="lolos"))).judge(Path("."), "x", subject="note-tool v1")
        status = limits.status()
        self.assertEqual((status["used"], status["limit"], status["cooldown_until"]), (1, 20, None))
        self.assertGreater(status["cost_usd_window"], 0)
        entry = db.row("SELECT * FROM audit_log WHERE tool = 'judge'")
        self.assertEqual((entry["decision"], entry["actor"]), ("approved", "system"))

    def test_agents_cannot_call_the_judge(self):
        token = run_context.set_current(run_context.RunContext(task_id="tugas-agent"))
        self.addCleanup(run_context._current.reset, token)
        fake = self.Fake(self.result())
        with self.assertRaises(PermissionError):
            limits.LimitedJudge(fake).judge(Path("."), "x")
        self.assertEqual(fake.calls, 0)


class ProtectedPathTests(Case):
    def test_protected_files_cannot_be_written_even_in_a_readwrite_folder(self):
        root = Path(permissions.__file__).resolve().parent
        audit.add_folder(str(root), "readwrite")
        for relative in ("supervisor/registry.py", "supervisor/judge_image/Dockerfile", "permissions.py", "executor.py", "store/audit.py", "local_access.py", "store/migrations/0001_init.sql"):
            with self.subTest(relative=relative), self.assertRaisesRegex(permissions.PermissionDenied, "terlindungi"):
                permissions.resolve_path(str(root / relative), "readwrite")
        permissions.resolve_path(str(root / "supervisor" / "registry.py"), "read")  # membaca tetap boleh
        permissions.resolve_path(str(root / "agent_memory.py"), "readwrite")  # selain itu tidak terdampak

    def test_shell_working_directory_cannot_be_a_protected_folder(self):
        root = Path(permissions.__file__).resolve().parent
        audit.add_folder(str(root), "readwrite")
        with self.assertRaises(permissions.PermissionDenied):
            permissions.resolve_cwd(str(root / "supervisor"))


class ImportBoundaryTests(unittest.TestCase):
    """Agent tidak punya jalan ke supervisor: tak satu pun modul aplikasi selain router pemilik yang mengimpornya."""

    def test_only_the_owner_router_imports_the_supervisor(self):
        root = Path(__file__).resolve().parent
        pattern = re.compile(r"^\s*(?:from|import)\s+supervisor\b", re.MULTILINE)
        offenders = []
        for path in root.rglob("*.py"):
            relative = path.relative_to(root).as_posix()
            if relative.startswith(("supervisor/", "scripts/", "evaluation/", ".venv/")) or path.name.startswith("test_") or relative == "routers/supervisor.py":
                continue
            if pattern.search(path.read_text(encoding="utf-8", errors="replace")):
                offenders.append(relative)
        self.assertEqual(offenders, [])

    def test_supervisor_modules_do_not_import_agent_tooling(self):
        root = Path(__file__).resolve().parent / "supervisor"
        pattern = re.compile(r"^\s*(?:from|import)\s+(tools_\w+|subagents|chat_pipeline|providers|gemini_client)\b", re.MULTILINE)
        for path in root.glob("*.py"):
            self.assertIsNone(pattern.search(path.read_text(encoding="utf-8")), path.name)

    def test_owner_routes_are_not_reachable_remotely(self):
        for method, path in [("GET", "/api/supervisor"), ("POST", "/api/supervisor/registry/x/withdraw")]:
            self.assertFalse(remote_access.is_allowed(method, path), f"{method} {path}")


class RouterTests(Case):
    def test_status_and_withdraw(self):
        row = reg.propose("t", "tool", H1)
        reg.record_test("t", row["version"], "gerbang", True)
        reg.activate("t", row["version"])
        with mock.patch.dict(os.environ, {jr.TOKEN_ENV: "ada"}):
            status = asyncio.run(router.supervisor_status())
        self.assertTrue(status["token_set"])
        self.assertEqual(status["limits"]["limit"], 20)
        self.assertEqual(status["registry"][0]["versions"][0]["status"], "aktif")
        self.assertNotIn("ada", str(status))  # nilai token tidak pernah dikembalikan
        self.assertEqual(asyncio.run(router.withdraw("t"))["withdrawn"], True)
        with self.assertRaises(router.HTTPException) as caught:
            asyncio.run(router.withdraw("t"))
        self.assertEqual(caught.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
