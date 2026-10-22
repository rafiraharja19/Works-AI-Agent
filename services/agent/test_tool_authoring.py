"""Fase 9.6a: kandidat tool buatan agent. Agent menulis permintaan; supervisor menguji di kontainer; pengguna menyetujui dengan izin terlihat."""

import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

import remote_access
import run_context
import tool_authoring
import tools_skills as ts
from routers import supervisor as router
from store import db
from store import skill_requests as requests_store
from supervisor import gates, manifest as manifest_view, pipeline, registry, skill_worker, tool_store, tool_tests
from supervisor import judge_runner as jr

CODE = "def add_numbers(a, b):\n    return a + b\n"
TESTS = "import unittest\n\nimport server\n\n\nclass AddTest(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(server.add_numbers(1, 2), 3)\n"
ARGS = {
    "name": "penjumlah",
    "description": "Menjumlahkan dua bilangan dan mengembalikan hasilnya.",
    "code": CODE,
    "tests": TESTS,
    "functions": ["add_numbers"],
}


def judge_ok(cases=3, verdict="lolos", injection=False):
    return jr.JudgeResult(
        verdict=verdict, ok=True, reasons=["sesuai spesifikasi"], bugs_found=[] if verdict == "lolos" else ["bug"], injection_detected=injection, cost_usd=0.03, duration_s=12.0,
        independent_cases=[{"name": f"kasus {i}", "input": json.dumps({"function": "add_numbers", "args": {"a": i, "b": 1}}), "expected": str(i + 1)} for i in range(cases)],
    )


class FakeJudge:
    def __init__(self, result=None, exc=None):
        self.result, self.exc, self.calls = result or judge_ok(), exc, 0

    def judge(self, candidate_dir, task, *, subject="", supervisor_files=None):
        self.calls += 1
        if self.exc:
            raise self.exc
        return self.result


class FakeDocker:
    """Eksekutor Docker palsu: menjawab perintah tes agent dan harness kasus independen."""

    def __init__(self, unit_ok=True, case_status="passed", down=False):
        self.unit_ok, self.case_status, self.down, self.commands = unit_ok, case_status, down, []

    def run(self, command, cwd, **kwargs):
        import executor as host_executor

        self.commands.append(command)
        if self.down:
            raise host_executor.ExecutorError("Docker tidak berjalan.")
        if command == tool_tests.UNIT_COMMAND:
            if self.unit_ok:
                return SimpleNamespace(exit_code=0, stdout="", stderr="..\nRan 2 tests in 0.001s\n\nOK\n", timed_out=False)
            return SimpleNamespace(exit_code=1, stdout="", stderr="FAIL: test_add\nRan 1 test\nFAILED (failures=1)\n", timed_out=False)
        cases = json.loads((Path(cwd) / "_supervisor" / "cases.json").read_text(encoding="utf-8"))
        rows = [{"index": i, "name": c["name"], "status": self.case_status, "detail": "harapan 3, hasil 2" if self.case_status == "failed" else ""} for i, c in enumerate(cases)]
        return SimpleNamespace(exit_code=0, stdout="HASIL:" + json.dumps(rows) + "\n", stderr="", timed_out=False)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_SKILLS_DIR": str(self.root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, tool, **args):
        return ts.dispatch_skill_tool_call(tool, args)[0]

    def request(self, **overrides):
        result = self.call("create_tool", **{**ARGS, **overrides})
        self.assertTrue(result.get("ok"), result)
        return requests_store.get(result["request_id"])

    def process(self, judge=None, docker=None, container_ok=True):
        docker = docker or FakeDocker()
        return skill_worker.process_one(
            judge=judge or FakeJudge(), tester=docker, container_gate=lambda f: gates.GateResult("kontainer", container_ok, [] if container_ok else ["unavailable: Docker tidak berjalan."])
        )


class AgentToolTests(Case):
    def test_request_is_recorded_with_a_complete_candidate_folder(self):
        row = self.request(network=["api.example.com"], mounts=[{"path": "data", "access": "ro"}], memory_mb=256)
        self.assertEqual((row["item_kind"], row["kind"], row["status"]), ("tool", "create", "baru"))
        folder = Path(row["folder"])
        manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["functions"], [{"name": "add_numbers", "callable": "server:add_numbers"}])
        self.assertEqual((manifest["entry"], manifest["network"], manifest["memory_mb"]), ("server.py", ["api.example.com"], 256))
        self.assertEqual((folder / "server.py").read_text(encoding="utf-8"), CODE)
        self.assertTrue((folder / "tests" / "test_tool.py").is_file())
        self.assertEqual(registry.list_all(), [])  # belum ada yang terdaftar atau aktif

    def test_malformed_requests_are_rejected(self):
        for label, override in {
            "nama": {"name": "Nama Salah"},
            "deskripsi": {"description": ""},
            "tanpa tes": {"tests": "  "},
            "tanpa kode": {"code": ""},
            "fungsi kosong": {"functions": []},
            "fungsi tidak valid": {"functions": ["Add-Numbers"]},
            "fungsi ganda": {"functions": ["a", "a"]},
            "terlalu besar": {"code": "x" * (tool_authoring.MAX_CODE_CHARS + 1)},
        }.items():
            with self.subTest(label=label):
                result = self.call("create_tool", **{**ARGS, **override})
                self.assertIn(result.get("error"), ("invalid_arguments", "too_large"), label)
        self.assertEqual(requests_store.recent(), [])

    def test_existence_similarity_and_open_request_rules(self):
        self.assertEqual(self.call("update_tool", **ARGS)["error"], "not_found")
        self.request()
        self.assertEqual(self.call("create_tool", **ARGS)["error"], "request_open")
        self.process()
        approved = asyncio.run(router.approve_tool("penjumlah"))
        self.assertTrue(approved["approved"])
        self.assertEqual(self.call("create_tool", **ARGS)["error"], "already_exists")
        similar = self.call("create_tool", **{**ARGS, "name": "pencacah-angka", "description": "Menjumlahkan dua bilangan dan mengembalikan hasilnya dengan cepat."})
        self.assertEqual(similar["error"], "similar_exists")
        self.assertIn("penjumlah", similar["message"])
        self.assertEqual(self.call("update_tool", **ARGS)["kind"], "update")

    def test_caps_per_task_and_per_day(self):
        token = run_context.set_current(run_context.RunContext(task_id="tugas-1"))
        self.addCleanup(run_context._current.reset, token)
        for index in range(tool_authoring.MAX_PER_TASK):
            self.assertTrue(self.call("create_tool", **{**ARGS, "name": f"alat-{index}", "description": f"Alat nomor {index} untuk keperluan {index * 7919} yang unik."})["ok"])
        blocked = self.call("create_tool", **{**ARGS, "name": "alat-9", "description": "Keperluan lain sama sekali."})
        self.assertEqual(blocked["error"], "limit_reached")

    def test_delete_requires_an_existing_tool(self):
        self.assertEqual(self.call("delete_tool", name="tidak-ada")["error"], "not_found")

    def test_tool_names_are_exposed_and_the_agent_has_no_approve_tool(self):
        self.assertTrue({"create_tool", "update_tool", "delete_tool"} <= ts.SKILL_TOOL_NAMES)
        self.assertEqual(ts.dispatch_skill_tool_call("approve_tool", {"name": "x"})[0]["error"], "unknown_tool")


class WorkerTests(Case):
    def test_passing_candidate_runs_every_stage_and_waits_for_the_user(self):
        row = self.request()
        judge, docker = FakeJudge(), FakeDocker()
        done = self.process(judge, docker)
        self.assertEqual((done["id"], done["status"], done["registry_version"]), (row["id"], "menunggu_persetujuan", 1))
        stages = {t["stage"]: t["passed"] for t in registry.get_version("penjumlah", 1)["tests"]}
        self.assertEqual(set(stages), set(pipeline.REQUIRED_STAGES["tool"]))
        self.assertTrue(all(stages.values()))
        self.assertEqual(pipeline.activation_blockers("penjumlah", 1, "tool"), [])
        self.assertEqual(registry.agent_view(), [])  # belum aktif
        self.assertIn(tool_tests.UNIT_COMMAND, docker.commands)
        self.assertIn(tool_tests.HARNESS_COMMAND, docker.commands)
        self.assertEqual(judge.calls, 1)

    def test_static_gate_failure_is_returned_without_running_tests_or_the_judge(self):
        self.request(code="import subprocess\n\n\ndef add_numbers(a, b):\n    return a + b\n")
        judge, docker = FakeJudge(), FakeDocker()
        done = self.process(judge, docker)
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any(f.startswith("code") for f in done["report"]["findings"]), done["report"])
        self.assertEqual((judge.calls, docker.commands), (0, []))

    def test_missing_function_in_the_manifest_target_is_a_gate_failure(self):
        self.request(functions=["tidak_ada"])
        done = self.process()
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any("fungsi tidak ditemukan" in f for f in done["report"]["findings"]), done["report"])

    def test_failing_agent_tests_reject_before_the_judge_is_spent(self):
        self.request()
        judge = FakeJudge()
        done = self.process(judge, FakeDocker(unit_ok=False))
        self.assertEqual(done["status"], "ditolak")
        self.assertIn("tes yang kamu tulis gagal", done["report"]["note"])
        self.assertEqual(judge.calls, 0)
        self.assertEqual(registry.get_version("penjumlah", 1)["status"], "ditolak")

    def test_failing_independent_cases_reject_a_tool_the_judge_liked(self):
        self.request()
        done = self.process(FakeJudge(judge_ok(cases=3)), FakeDocker(case_status="failed"))
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any("harapan" in f for f in done["report"]["findings"]), done["report"])
        stages = {t["stage"]: t["passed"] for t in registry.get_version("penjumlah", 1)["tests"]}
        self.assertEqual((stages["penilai"], stages["uji-independen"]), (True, False))

    def test_a_judge_without_runnable_cases_cannot_pass_a_tool(self):
        self.request()
        done = self.process(FakeJudge(judge_ok(cases=0)))
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any("tidak ada kasus uji independen" in f for f in done["report"]["findings"]))

    def test_judge_verdicts_and_injection_reject(self):
        for label, outcome in (("gagal", judge_ok(verdict="gagal")), ("ragu", judge_ok(verdict="ragu")), ("injeksi", judge_ok(injection=True))):
            with self.subTest(label=label):
                db.reset(":memory:")
                self.request()
                self.assertEqual(self.process(FakeJudge(outcome))["status"], "ditolak")

    def test_docker_down_waits_and_resumes_without_redoing_finished_stages(self):
        row = self.request()
        waiting = self.process(docker=FakeDocker(), container_ok=False)
        self.assertEqual((waiting["status"], waiting["attempts"]), ("menunggu_penilai", 1))
        db.execute("UPDATE skill_requests SET updated_at = ? WHERE id = ?", (db.now_iso(-700), row["id"]))
        done = self.process()
        self.assertEqual(done["status"], "menunggu_persetujuan")
        self.assertEqual(len(registry.versions("penjumlah")), 1)

    def test_unavailable_docker_for_unit_tests_also_waits(self):
        self.request()
        waiting = self.process(docker=FakeDocker(down=True))
        self.assertEqual(waiting["status"], "menunggu_penilai")
        self.assertEqual(registry.get_version("penjumlah", 1)["status"], "kandidat")

    def test_third_party_imports_without_requirements_are_rejected(self):
        self.request(code="import requests\n\n\ndef add_numbers(a, b):\n    return requests.get('https://x.example.com')\n", network=["x.example.com"])
        done = self.process()
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any("requirements.txt" in f for f in done["report"]["findings"]))


class ApprovalTests(Case):
    def waiting(self, **overrides):
        self.request(**overrides)
        done = self.process()
        self.assertEqual(done["status"], "menunggu_persetujuan", done)

    def test_card_shows_the_requested_permissions_and_what_is_new(self):
        net_code = "import urllib.request\n\n\ndef add_numbers(a, b):\n    return a + b\n\n\ndef fetch():\n    return urllib.request.urlopen('https://api.example.com/x').read()\n"
        self.waiting(code=net_code, network=["api.example.com"], mounts=[{"path": "data", "access": "rw"}], env=["NOTES_TOKEN"], memory_mb=256)
        listing = asyncio.run(router.list_tools())
        card = listing["waiting"][0]
        self.assertEqual(card["name"], "penjumlah")
        self.assertEqual(card["permissions"]["network"], ["api.example.com"])
        self.assertEqual(card["permissions"]["mounts"], [{"path": "data", "access": "rw"}])
        self.assertEqual(card["permissions"]["env"], ["NOTES_TOKEN"])
        self.assertEqual(card["permissions"]["functions"], ["add_numbers"])
        self.assertEqual(card["permissions"]["limits"]["memory_mb"], 256)
        self.assertEqual((card["changes"]["is_new"], card["changes"]["widens"], card["changes"]["has_rw_mount"]), (True, True, True))
        self.assertEqual((card["blockers"], card["runs_now"], card["unsupported"]), ([], True, None))
        self.assertEqual(card["env_set"], {"NOTES_TOKEN": False})  # hanya status isi, tidak pernah nilainya

    def test_approval_stores_an_immutable_hashed_copy_and_activates(self):
        self.waiting()
        approved = asyncio.run(router.approve_tool("penjumlah"))
        self.assertTrue(approved["approved"])
        self.assertEqual([item["name"] for item in registry.agent_view()], ["penjumlah"])
        stored = tool_store.verify("penjumlah", 1)
        self.assertEqual((stored / "server.py").read_text(encoding="utf-8"), CODE)
        self.assertEqual(requests_store.recent(1)[0]["status"], "selesai")
        decisions = [r["decision"] for r in db.rows("SELECT decision FROM audit_log WHERE tool = 'registry:penjumlah' ORDER BY id")]
        self.assertEqual(decisions, ["asked", "approved"])
        (stored / "server.py").write_text(CODE + "# diubah", encoding="utf-8")
        with self.assertRaisesRegex(tool_store.ToolStoreError, "changed"):
            tool_store.verify("penjumlah", 1)

    def test_approval_is_blocked_by_missing_or_failed_stages(self):
        self.waiting()
        registry.record_test("penjumlah", 1, "uji-fungsi", False, "gagal belakangan")
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(router.approve_tool("penjumlah"))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertIn("uji-fungsi", caught.exception.detail["message"])
        self.assertEqual(registry.agent_view(), [])
        self.assertFalse(tool_store.version_dir("penjumlah", 1).exists())

    def test_candidate_changed_after_the_checks_cannot_be_approved(self):
        self.waiting()
        folder = Path(requests_store.recent(1)[0]["folder"])
        (folder / "server.py").write_text(CODE + "import subprocess\n", encoding="utf-8")
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(router.approve_tool("penjumlah"))
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(registry.agent_view(), [])

    def test_reject_marks_everything_and_nothing_is_visible(self):
        self.waiting()
        self.assertEqual(asyncio.run(router.reject_tool("penjumlah")), {"rejected": True})
        self.assertEqual(registry.get_version("penjumlah", 1)["status"], "ditolak")
        self.assertEqual((registry.agent_view(), requests_store.recent(1)[0]["status"]), ([], "ditolak"))
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(router.reject_tool("penjumlah"))
        self.assertEqual(caught.exception.status_code, 404)

    def test_a_wider_update_is_flagged_and_withdraw_rolls_back(self):
        self.waiting()
        asyncio.run(router.approve_tool("penjumlah"))
        wider_code = "import urllib.request\n\n\ndef add_numbers(a, b):\n    return a + b\n\n\ndef lebih(a):\n    return urllib.request.urlopen('https://api.example.com/x').read()\n"
        updated = self.call("update_tool", **{**ARGS, "code": wider_code, "functions": ["add_numbers", "lebih"], "network": ["api.example.com"], "memory_mb": 512})
        self.assertEqual(updated["kind"], "update")
        self.assertEqual(self.process()["status"], "menunggu_persetujuan")
        card = asyncio.run(router.list_tools())["waiting"][0]
        self.assertEqual((card["version"], card["active_version"]), (2, 1))
        self.assertEqual(card["changes"]["network_added"], ["api.example.com"])
        self.assertEqual(card["changes"]["limits_increased"], {"memory_mb": {"from": 128, "to": 512}})
        self.assertTrue(card["changes"]["widens"])
        asyncio.run(router.approve_tool("penjumlah"))
        self.assertEqual([i["version"] for i in registry.agent_view()], [2])
        restored = registry.withdraw("penjumlah", actor="user")
        self.assertEqual(restored["version"], 1)

    def test_delete_request_withdraws_the_active_version(self):
        self.waiting()
        asyncio.run(router.approve_tool("penjumlah"))
        self.assertTrue(self.call("delete_tool", name="penjumlah", reason="tidak terpakai")["ok"])
        done = self.process()
        self.assertEqual(done["status"], "selesai")
        self.assertEqual(registry.agent_view(), [])

    def test_agents_cannot_approve_or_run_the_pipeline(self):
        self.request()
        token = run_context.set_current(run_context.RunContext(task_id="tugas-agent"))
        self.addCleanup(run_context._current.reset, token)
        done = skill_worker.process_one(judge=FakeJudge(), tester=FakeDocker())
        self.assertEqual(done["status"], "gagal")  # registry menolak konteks agent
        self.assertEqual(registry.agent_view(), [])

    def test_owner_only_endpoints(self):
        for method, path in [("GET", "/api/supervisor/tools"), ("POST", "/api/supervisor/tools/x/approve"), ("POST", "/api/supervisor/tools/x/reject")]:
            self.assertFalse(remote_access.is_allowed(method, path), f"{method} {path}")


class ManifestAndStoreTests(Case):
    def test_diff_rules(self):
        base = {"network": ["a.example.com"], "mounts": [{"path": "d", "access": "ro"}], "env": ["X"], "memory_mb": 128}
        same = manifest_view.diff(base, dict(base))
        self.assertFalse(same["widens"])
        narrower = manifest_view.diff(base, {**base, "network": [], "env": []})
        self.assertEqual((narrower["widens"], narrower["network_removed"], narrower["env_added"]), (False, ["a.example.com"], []))
        rw = manifest_view.diff(base, {**base, "mounts": [{"path": "d", "access": "rw"}]})
        self.assertEqual((rw["widens"], rw["mounts_added"], rw["has_rw_mount"]), (True, [{"path": "d", "access": "rw"}], True))
        self.assertTrue(manifest_view.diff(base, {**base, "network": ["a.example.com", "b.example.com"]})["widens"])
        self.assertTrue(manifest_view.diff(base, {**base, "env": ["X", "Y"]})["widens"])
        self.assertTrue(manifest_view.diff(base, {**base, "memory_mb": 256})["widens"])
        self.assertFalse(manifest_view.diff(base, {**base, "memory_mb": 64})["widens"])
        self.assertTrue(manifest_view.diff(None, {})["is_new"])

    def test_store_refuses_a_mismatched_hash_and_overwrites(self):
        folder = self.root / "f"
        (folder / "tests").mkdir(parents=True)
        (folder / "server.py").write_text(CODE, encoding="utf-8")
        import skill_format

        registry.propose("t", "tool", skill_format.tree_hash(folder), {})
        tool_store.store_version("t", 1, folder)
        with self.assertRaisesRegex(tool_store.ToolStoreError, "already stored"):
            tool_store.store_version("t", 1, folder)
        (folder / "server.py").write_text(CODE + "#x", encoding="utf-8")
        registry.propose("t", "tool", "a" * 64, {})
        with self.assertRaisesRegex(tool_store.ToolStoreError, "do not match"):
            tool_store.store_version("t", 2, folder)

    def test_function_and_test_gates(self):
        folder = self.root / "g"
        (folder / "tests").mkdir(parents=True)
        (folder / "manifest.json").write_text(json.dumps({"name": "g", "description": "d", "entry": "server.py", "functions": [{"name": "f", "callable": "server:f"}]}), encoding="utf-8")
        (folder / "server.py").write_text("def f():\n    return 1\n", encoding="utf-8")
        report = gates.run_static_gates(folder, "tool")
        self.assertEqual(report.failed, ["tests"])  # tanpa tests/test_*.py
        (folder / "tests" / "test_x.py").write_text("import unittest\n", encoding="utf-8")
        self.assertEqual(gates.run_static_gates(folder, "tool").failed, [])
        for bad in ([], [{"name": "f"}], [{"name": "F", "callable": "server:f"}], [{"name": "f", "callable": "server:f"}, {"name": "f", "callable": "server:f"}], [{"name": "f", "callable": "../server:f"}], [{"name": "f", "callable": "hilang:f"}]):
            with self.subTest(functions=bad):
                (folder / "manifest.json").write_text(json.dumps({"name": "g", "description": "d", "entry": "server.py", "functions": bad}), encoding="utf-8")
                self.assertIn("manifest", gates.run_static_gates(folder, "tool").failed)


if __name__ == "__main__":
    unittest.main()
