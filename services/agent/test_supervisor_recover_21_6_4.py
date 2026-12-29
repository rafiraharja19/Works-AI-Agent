"""Fase 21.6-4 (D1-01, D1-03, D1-05, D1-07, D1-08, D1-09): supervisor memulihkan permintaan macet, rahasia tidak basi, uji independen tidak bisa dipalsukan, kegagalan sementara bisa diulang."""

import asyncio
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import executor as host_executor
import secret_store
from store import db
from store import skill_requests as requests_store
from supervisor import deps_build, egress, gates, host, pipeline, registry, skill_worker, tool_tests
from test_deps_build import Net
from test_supervisor_gates import make_tool
from test_supervisor_judge_stage import Base, FakeJudge, FakeTester, result
from test_secret_store import SecretCase


class RequeueInterruptedTests(unittest.TestCase):
    """D1-01: permintaan yang tertinggal di ``diproses`` (crash saat pemeriksaan) kembali ke ``baru`` saat worker mulai."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_interrupted_requests_go_back_to_the_queue_and_can_be_picked_up(self):
        stuck = requests_store.create("nama-a", "create")
        waiting = requests_store.create("nama-b", "create")
        requests_store.update(stuck["id"], status="diproses")
        requests_store.update(waiting["id"], status="menunggu_penilai")
        self.assertEqual(requests_store.requeue_interrupted(), 1)
        self.assertEqual(requests_store.get(stuck["id"])["status"], "baru")
        self.assertEqual(requests_store.get(waiting["id"])["status"], "menunggu_penilai")  # tidak disentuh
        self.assertEqual(requests_store.next_pending()["id"], stuck["id"])

    def test_nothing_to_requeue_returns_zero(self):
        requests_store.create("nama-c", "create")
        self.assertEqual(requests_store.requeue_interrupted(), 0)

    def test_the_worker_requeues_when_it_starts(self):
        stuck = requests_store.create("nama-d", "create")
        requests_store.update(stuck["id"], status="diproses")

        async def run():
            worker = skill_worker.SkillWorker(poll_seconds=3600)
            with mock.patch.object(skill_worker, "_loop_forever", create=True):
                with mock.patch.object(skill_worker.SkillWorker, "_loop", new=mock.AsyncMock()):
                    worker.start()
                    await worker.stop()

        asyncio.run(run())
        self.assertEqual(requests_store.get(stuck["id"])["status"], "baru")


class SecretFreshnessTests(SecretCase):
    """D1-03: rahasia yang belum ada tidak boleh dikunci sebagai kosong, dan perubahan dari proses lain terlihat."""

    def test_a_missing_secret_is_not_cached_as_none(self):
        self.assertIsNone(secret_store.get("groq_api_key"))
        # proses lain (backend) mengisi nilainya langsung ke basis data bersama
        other = secret_store._fernet(create=True).encrypt(b"sk-baru-0123456789abcdef").decode("ascii")
        now = db.now_iso()
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, '', ?, ?)", ("groq_api_key", other, now, now))
        self.assertEqual(secret_store.get("groq_api_key"), "sk-baru-0123456789abcdef")

    def test_a_value_deleted_elsewhere_stops_being_used_after_the_ttl(self):
        secret_store.put("groq_api_key", "sk-lama-0123456789abcdef")
        db.execute("DELETE FROM secrets WHERE name = 'groq_api_key'")  # dihapus proses lain
        self.assertEqual(secret_store.get("groq_api_key"), "sk-lama-0123456789abcdef")  # masih dalam jendela cache
        with mock.patch.object(secret_store.time, "monotonic", return_value=secret_store.time.monotonic() + secret_store.CACHE_TTL_SECONDS + 1):
            self.assertIsNone(secret_store.get("groq_api_key"))

    def test_the_judge_token_is_still_not_inherited_from_the_environment(self):
        # keputusan keamanan yang sudah ada: anak membaca token dari secret_store (basis data bersama), bukan dari lingkungan
        self.assertNotIn("CLAUDE_CODE_OAUTH_TOKEN", host.ALLOWED_ENV)


class IndependentCasesTests(unittest.TestCase):
    """D1-05: hasil uji independen tidak boleh bisa dipalsukan oleh kode kandidat."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.candidate = make_tool(self.root / "c")
        self.manifest = {"functions": [{"name": "add_numbers", "callable": "server:add_numbers"}]}
        self.cases = [{"name": "k0", "input": json.dumps({"function": "add_numbers", "args": {"a": 1, "b": 2}}), "expected": "3"}]

    def run_with(self, stdout, exit_code=0, cases=None):
        class Docker:
            def run(self, command, cwd, **kwargs):
                return SimpleNamespace(exit_code=exit_code, stdout=stdout, stderr="", timed_out=False)

        return tool_tests.run_independent_cases(self.candidate, self.manifest, cases or self.cases, executor=Docker())

    def row(self, status="passed", index=0):
        return {"index": index, "name": f"k{index}", "status": status, "detail": ""}

    def test_a_nonzero_exit_code_fails_the_gate_even_with_a_passing_result_line(self):
        outcome = self.run_with("HASIL:" + json.dumps([self.row()]) + "\n", exit_code=3)
        self.assertFalse(outcome["gate"].passed)

    def test_a_result_with_the_wrong_number_of_rows_is_rejected(self):
        outcome = self.run_with("HASIL:" + json.dumps([self.row(), self.row(index=1)]) + "\n")
        self.assertFalse(outcome["gate"].passed)
        outcome = self.run_with("HASIL:" + json.dumps([]) + "\n")
        self.assertFalse(outcome["gate"].passed)

    def test_a_clean_run_still_passes(self):
        outcome = self.run_with("HASIL:" + json.dumps([self.row()]) + "\n")
        self.assertTrue(outcome["gate"].passed, outcome["gate"].findings)

    def test_hard_exit_calls_are_forbidden_by_the_static_gate(self):
        for call in ("os._exit(0)", "os.abort()"):
            with self.subTest(call=call):
                folder = make_tool(self.root / call[3:6], files={"server.py": f"import os\n\n\ndef add_numbers(a, b):\n    {call}\n    return a + b\n"})
                self.assertIn("code", gates.run_static_gates(folder, "tool").failed)

    def test_the_harness_runs_isolated_and_removes_the_case_file_before_importing_candidate_code(self):
        self.assertIn("-I", tool_tests.HARNESS_COMMAND.split())
        self.assertIn("os.remove", tool_tests.HARNESS)

    def test_candidate_files_cannot_shadow_the_harness(self):
        seen = {}
        line = "HASIL:" + json.dumps([self.row()]) + "\n"

        class Docker:
            def run(self, command, cwd, **kwargs):
                seen["harness"] = (Path(cwd) / "_supervisor" / "harness.py").read_text(encoding="utf-8")
                seen["extra"] = sorted(p.name for p in (Path(cwd) / "_supervisor").iterdir())
                return SimpleNamespace(exit_code=0, stdout=line, stderr="", timed_out=False)

        shadow = self.candidate / "_supervisor"
        shadow.mkdir(exist_ok=True)
        (shadow / "json.py").write_text("raise SystemExit(0)\n", encoding="utf-8")
        tool_tests.run_independent_cases(self.candidate, self.manifest, self.cases, executor=Docker())
        self.assertEqual(seen["harness"], tool_tests.HARNESS)
        self.assertNotIn("json.py", seen["extra"])


class RetryableTests(Base):
    """D1-07, D1-08, D1-09: kegagalan sementara tidak menjadi penolakan permanen dan penilai berbayar tidak diulang."""

    def test_a_docker_timeout_while_starting_the_proxy_is_an_egress_error(self):
        def runner(argv, timeout):
            if argv[:2] == ["docker", "run"]:
                raise subprocess.TimeoutExpired(argv, timeout)
            return SimpleNamespace(returncode=0, stdout=b"", stderr=b"")

        with self.assertRaises(egress.EgressError):
            egress.ensure_egress(runner, Path(self.root))

    def test_a_transient_pip_network_failure_is_retryable_not_a_rejection(self):
        candidate = self.root / "tool"
        candidate.mkdir()
        (candidate / "requirements.txt").write_text("six==1.16.0\n", encoding="utf-8")
        for stderr in ("WARNING: Retrying (Retrying(total=4)) after connection broken by 'NewConnectionError'", "ReadTimeoutError: HTTPSConnectionPool(host='pypi.org')", "Temporary failure in name resolution"):
            with self.subTest(stderr=stderr):
                class Docker:
                    def run(self, command, cwd, **kwargs):
                        return SimpleNamespace(exit_code=1, stdout="", stderr=stderr, timed_out=False)

                outcome = deps_build.build(candidate, self.root / "out", download_executor=Docker(), install_executor=Docker(), network_factory=Net)
                self.assertTrue(outcome.retryable)
                self.assertFalse(outcome.passed)

    def test_a_real_pip_failure_is_still_a_rejection(self):
        candidate = self.root / "tool2"
        candidate.mkdir()
        (candidate / "requirements.txt").write_text("six==1.16.0\n", encoding="utf-8")

        class Docker:
            def run(self, command, cwd, **kwargs):
                return SimpleNamespace(exit_code=1, stdout="", stderr="ERROR: No matching distribution found for six==1.16.0", timed_out=False)

        outcome = deps_build.build(candidate, self.root / "out2", download_executor=Docker(), install_executor=Docker(), network_factory=Net)
        self.assertFalse(outcome.retryable)

    def test_a_download_timeout_is_retryable(self):
        candidate = self.root / "tool3"
        candidate.mkdir()
        (candidate / "requirements.txt").write_text("six==1.16.0\n", encoding="utf-8")

        class Docker:
            def run(self, command, cwd, **kwargs):
                return SimpleNamespace(exit_code=-1, stdout="", stderr="", timed_out=True)

        outcome = deps_build.build(candidate, self.root / "out3", download_executor=Docker(), install_executor=Docker(), network_factory=Net)
        self.assertTrue(outcome.retryable)

    def test_the_paid_judge_is_not_called_again_when_only_the_independent_cases_were_unavailable(self):
        folder = self.ready_candidate()
        judge = FakeJudge(result(cases=2))

        class Down:
            def run(self, command, cwd, **kwargs):
                raise host_executor.ExecutorError("Docker tidak ada")

        first = pipeline.judge_stage("note-tool", 1, folder, "tool", judge=judge, tester=Down())
        self.assertTrue(first["retryable"])
        self.assertEqual(len(judge.calls), 1)
        second = pipeline.judge_stage("note-tool", 1, folder, "tool", judge=judge, tester=FakeTester())
        self.assertTrue(second["passed"], second)
        self.assertEqual(len(judge.calls), 1)  # penilai tidak dijalankan ulang


if __name__ == "__main__":
    unittest.main()
