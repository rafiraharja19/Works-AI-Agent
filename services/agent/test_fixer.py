"""Fase 9.7: fixer terpisah dan putaran penilai-fixer. Fixer tidak dipercaya; hasilnya hanya kandidat baru yang melewati pipeline penuh."""

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import run_context
from store import db
from supervisor import fixer_runner as fr, gates, judge_runner as jr, limits, registry, skill_worker
from test_supervisor_gates import make_tool
from test_tool_authoring import ARGS, Case, FakeJudge, judge_ok

TOKEN = "tok-uji-fixer"


def argv_for(tmp):
    root = Path(tmp)
    for sub in ("cand", "prompt", "out"):
        (root / sub).mkdir(exist_ok=True)
    return fr.build_fixer_argv(root / "cand", root / "prompt", root / "out", "http://10.0.0.2:3128", "works-fix-x", fr.fixer_claude_args(), "img")


def cli_json(structured, **extra):
    return json.dumps({"is_error": False, "terminal_reason": "completed", "total_cost_usd": 0.05, "structured_output": structured, **extra}).encode()


class HardeningTests(unittest.TestCase):
    def test_the_container_is_locked_down_with_exactly_one_writable_mount(self):
        with tempfile.TemporaryDirectory() as tmp:
            argv = argv_for(tmp)
            self.assertEqual(fr.fixer_hardening_problems(argv), [])
            self.assertEqual([a for a in argv if a.endswith(":rw")][0].rsplit(":", 2)[1], "/out")
            joined = " ".join(argv)
            for bad in ("--privileged", "docker.sock", "--cap-add"):
                self.assertNotIn(bad, joined)

    def test_violations_are_detected(self):
        with tempfile.TemporaryDirectory() as tmp:
            argv = argv_for(tmp)
            self.assertTrue(fr.fixer_hardening_problems([*argv[:-3], "-v", "C:/x:/src2:rw", *argv[-3:]]))
            self.assertTrue(fr.fixer_hardening_problems([a if not a.endswith(":/src:ro") else a[:-2] + "rw" for a in argv]))
            wrong = list(argv)
            wrong[wrong.index("--network") + 1] = "bridge"
            self.assertTrue(fr.fixer_hardening_problems(wrong))
            self.assertTrue(fr.fixer_hardening_problems([*argv[:-3], "-e", "CLAUDE_CODE_OAUTH_TOKEN=bocor", *argv[-3:]]))

    def test_the_tools_are_edit_and_write_without_a_shell_or_web(self):
        args = fr.fixer_claude_args()
        self.assertEqual(args[args.index("--tools") + 1], "Read,Grep,Glob,Edit,Write")
        disallowed = args[args.index("--disallowedTools") + 1]
        for banned in ("Bash", "WebFetch", "WebSearch", "mcp__*"):
            self.assertIn(banned, disallowed)
        self.assertIn("--no-session-persistence", args)


class ParseTests(unittest.TestCase):
    def test_a_clean_result_and_failures(self):
        ok = fr.parse_fix_output(cli_json({"summary": "diperbaiki", "changed_files": ["server.py"], "unfixable": False}), 0, 3.0)
        self.assertEqual((ok.ok, ok.unfixable, ok.cost_usd), (True, False, 0.05))
        self.assertTrue(fr.parse_fix_output(cli_json({"summary": "x", "changed_files": [], "unfixable": True, "reason": "butuh jaringan"}), 0).unfixable)
        for stdout, code in ((b"bukan json", 0), (cli_json(None), 0), (cli_json({"summary": "x", "changed_files": []}), 0), (cli_json({"summary": "x", "changed_files": [], "unfixable": False}, is_error=True), 1)):
            self.assertFalse(fr.parse_fix_output(stdout, code).ok)


class ValidateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.old = make_tool(self.root / "old")
        self.new = self.root / "new"
        shutil.copytree(self.old, self.new)

    def edit_manifest(self, **changes):
        path = self.new / "manifest.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data.update(changes)
        path.write_text(json.dumps(data), encoding="utf-8")

    def test_a_code_only_fix_is_accepted(self):
        (self.new / "server.py").write_text((self.new / "server.py").read_text(encoding="utf-8") + "\n# diperbaiki\n", encoding="utf-8")
        self.assertEqual(fr.validate_fix(self.old, self.new), [])

    def test_changes_that_game_the_review_are_refused(self):
        cases = {
            "ubah spesifikasi": lambda: self.edit_manifest(description="Mengalikan dua angka."),
            "ubah nama": lambda: self.edit_manifest(name="lain"),
            "lebarkan jaringan": lambda: self.edit_manifest(network=["api.example.com"]),
            "tambah mount": lambda: self.edit_manifest(mounts=[{"path": "data", "access": "rw"}]),
            "tambah env": lambda: self.edit_manifest(env=["TOKEN_X"]),
            "naikkan batas": lambda: self.edit_manifest(memory_mb=1024),
            "hapus fungsi": lambda: self.edit_manifest(functions=[{"name": "baru", "callable": "server:baru"}]),
            "kurangi tes": lambda: (self.new / "tests" / "test_tool.py").write_text("import unittest\n", encoding="utf-8"),
            "folder _supervisor": lambda: (self.new / "_supervisor").mkdir(),
        }
        for label, change in cases.items():
            with self.subTest(label=label):
                shutil.rmtree(self.new)
                shutil.copytree(self.old, self.new)
                change()
                self.assertTrue(fr.validate_fix(self.old, self.new), label)

    def test_adding_a_function_or_a_test_is_fine(self):
        self.edit_manifest(functions=[*json.loads((self.new / "manifest.json").read_text(encoding="utf-8"))["functions"], {"name": "baru", "callable": "server:baru"}])
        (self.new / "server.py").write_text((self.new / "server.py").read_text(encoding="utf-8") + "\n\ndef baru():\n    return 1\n", encoding="utf-8")
        (self.new / "tests" / "test_tool.py").write_text((self.new / "tests" / "test_tool.py").read_text(encoding="utf-8") + "\n    def test_baru(self):\n        self.assertEqual(server.baru(), 1)\n", encoding="utf-8")
        self.assertEqual(fr.validate_fix(self.old, self.new), [])


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cand = make_tool(Path(self.tmp.name), name="c")

    def runner(self, docker, token=TOKEN):
        return fr.FixerRunner(runner=docker, ensure_proxy=lambda: "http://10.0.0.2:3128", token_provider=lambda: token)

    def docker(self, structured=None, mutate=None, code=0, timeout=False):
        calls = []

        def run(argv, timeout_s, env=None):
            calls.append((list(argv), env))
            if argv[:3] == ["docker", "image", "inspect"]:
                return SimpleNamespace(returncode=0, stdout=b"", stderr=b"")
            if argv[:2] == ["docker", "kill"]:
                return SimpleNamespace(returncode=0, stdout=b"", stderr=b"")
            if timeout:
                raise subprocess.TimeoutExpired(argv, 1)
            out = Path([a for a in argv if a.endswith(":/out:rw")][0].rsplit(":", 2)[0])
            src = Path([a for a in argv if a.endswith(":/src:ro")][0].rsplit(":", 2)[0])
            shutil.copytree(src, out, dirs_exist_ok=True)
            (mutate or (lambda d: None))(out)
            return SimpleNamespace(returncode=code, stdout=cli_json(structured or {"summary": "ok", "changed_files": ["server.py"], "unfixable": False}), stderr=b"")

        run.calls = calls
        return run

    def test_a_valid_fix_is_returned_as_a_new_folder_and_the_token_never_reaches_argv(self):
        docker = self.docker(mutate=lambda d: (d / "server.py").write_text("def add(a, b):\n    return a + b\n", encoding="utf-8"))
        result = self.runner(docker).fix(self.cand, ["tes gagal"], "perbaiki")
        self.assertTrue(result.ok, result.error)
        self.assertEqual((result.output_dir / "server.py").read_text(encoding="utf-8"), "def add(a, b):\n    return a + b\n")
        run_argv, env = docker.calls[-1]
        self.assertNotIn(TOKEN, " ".join(run_argv))
        self.assertEqual(env[jr.TOKEN_ENV], TOKEN)
        self.addCleanup(shutil.rmtree, result.output_dir, True)

    def test_unfixable_timeout_invalid_and_unavailable(self):
        self.assertTrue(self.runner(self.docker(structured={"summary": "x", "changed_files": [], "unfixable": True, "reason": "butuh jaringan"})).fix(self.cand, [], "t").unfixable)
        self.assertIn("batas waktu", self.runner(self.docker(timeout=True)).fix(self.cand, [], "t").error)
        bad = self.runner(self.docker(mutate=lambda d: (d / "manifest.json").write_text((d / "manifest.json").read_text(encoding="utf-8").replace("Menjumlahkan", "Mengalikan"), encoding="utf-8")))
        refused = bad.fix(self.cand, [], "t")
        self.assertFalse(refused.ok)
        self.assertIn("manifest.description", " ".join(refused.problems))
        with self.assertRaises(jr.JudgeUnavailable):
            self.runner(self.docker(), token=None).fix(self.cand, [], "t")


class FakeFixer:
    """Fixer palsu untuk worker: mengganti server.py dengan versi yang benar (atau tidak melakukan apa-apa)."""

    def __init__(self, fix=True, unfixable=False):
        self.fix_it, self.unfixable, self.calls = fix, unfixable, []

    def fix(self, candidate_dir, findings, task, *, subject=""):
        self.calls.append({"findings": list(findings), "task": task, "subject": subject})
        if self.unfixable:
            return fr.FixResult(ok=True, unfixable=True, summary="tidak bisa")
        out = Path(tempfile.mkdtemp(prefix="works-fakefix-"))
        shutil.copytree(candidate_dir, out, dirs_exist_ok=True)
        if self.fix_it:
            (out / "server.py").write_text("def add_numbers(a, b):\n    return a + b\n\n# diperbaiki\n", encoding="utf-8")
        return fr.FixResult(ok=True, summary="diperbaiki", output_dir=out)


class BuggyThenFixedDocker:
    """Tes agent gagal selama server.py belum berisi penanda perbaikan."""

    def __init__(self):
        self.unit_runs = 0

    def run(self, command, cwd, **kwargs):
        from test_tool_authoring import FakeDocker

        if "unittest" in command:
            self.unit_runs += 1
            fixed = "# diperbaiki" in (Path(cwd) / "server.py").read_text(encoding="utf-8")
            return FakeDocker(unit_ok=fixed).run(command, cwd, **kwargs)
        return FakeDocker().run(command, cwd, **kwargs)


class WorkerLoopTests(Case):
    def process(self, fixer=None, judge=None, docker=None):
        return skill_worker.process_one(
            judge=judge or FakeJudge(), tester=docker or BuggyThenFixedDocker(), fixer=fixer,
            container_gate=lambda f: gates.GateResult("kontainer", True, []),
        )

    def versions(self):
        return [(v["version"], v["status"]) for v in registry.versions(ARGS["name"])]

    def test_without_a_fixer_the_rejection_stays_as_before(self):
        self.request()
        done = self.process()
        self.assertEqual(done["status"], "ditolak")
        self.assertNotIn("fix_rounds", done["report"])

    def test_one_round_fixes_the_candidate_and_the_new_version_passes_the_whole_pipeline(self):
        self.request()
        fixer = FakeFixer()
        docker = BuggyThenFixedDocker()
        done = self.process(fixer=fixer, docker=docker)
        self.assertEqual(done["status"], "menunggu_persetujuan", done)
        self.assertEqual(done["report"]["fix_rounds"], 1)
        self.assertEqual(self.versions(), [(1, "ditolak"), (2, "kandidat")])
        self.assertEqual(len(fixer.calls), 1)
        self.assertIn("uji-fungsi", " ".join(f"{t['stage']}" for t in registry.get_version(ARGS["name"], 2)["tests"]))
        self.assertEqual(docker.unit_runs, 2)  # tes agent dijalankan ulang pada versi hasil perbaikan, tidak dilewati
        self.assertEqual(registry.agent_view(), [])  # hasil fixer tidak aktif sebelum persetujuan pengguna

    def test_rounds_stop_at_the_limit_and_the_agent_gets_the_report(self):
        self.request()
        fixer = FakeFixer(fix=False)  # "perbaikan" yang tidak memperbaiki apa pun
        done = self.process(fixer=fixer)
        self.assertEqual(done["status"], "ditolak")
        self.assertEqual(len(fixer.calls), skill_worker.MAX_FIX_ROUNDS)
        self.assertIn(f"setelah {skill_worker.MAX_FIX_ROUNDS} putaran perbaikan", done["report"]["note"])
        self.assertEqual(len(self.versions()), skill_worker.MAX_FIX_ROUNDS + 1)

    def test_unfixable_and_unavailable_fixers_keep_the_original_rejection(self):
        self.request()
        done = self.process(fixer=FakeFixer(unfixable=True))
        self.assertEqual(done["status"], "ditolak")
        self.assertTrue(any(f.startswith("fixer:") for f in done["report"]["findings"]))
        self.setUp()
        self.request()

        class Broken:
            def fix(self, *args, **kwargs):
                raise jr.JudgeUnavailable("token belum diisi")

        self.assertIn("fixer tidak tersedia", self.process(fixer=Broken())["report"]["note"])

    def test_injection_and_secrets_are_never_sent_to_the_fixer(self):
        self.request()
        fixer = FakeFixer()
        done = self.process(fixer=fixer, judge=FakeJudge(judge_ok(verdict="gagal", injection=True)), docker=__import__("test_tool_authoring").FakeDocker())
        self.assertEqual(done["status"], "ditolak")
        self.assertEqual(fixer.calls, [])
        self.setUp()
        key = "AI" + "za" + "SyD" + "x" * 35
        self.request(code=ARGS["code"] + f"\nKEY = '{key}'\n")
        done = self.process(fixer=fixer)
        self.assertEqual(done["status"], "ditolak")
        self.assertEqual(fixer.calls, [])

    def test_a_judge_rejection_is_fixable_and_reaches_the_judge_again(self):
        self.request()
        judge = FakeJudge(judge_ok(verdict="gagal"))
        fixer = FakeFixer()
        done = self.process(fixer=fixer, judge=judge, docker=__import__("test_tool_authoring").FakeDocker())
        self.assertEqual(done["status"], "ditolak")
        self.assertEqual(judge.calls, skill_worker.MAX_FIX_ROUNDS + 1)  # penilai menilai ulang tiap versi baru; tidak ada yang lolos tanpanya

    def test_the_fixer_cannot_be_called_from_inside_an_agent_task(self):
        limited = limits.LimitedFixer(runner=FakeFixer())
        token = run_context.set_current(run_context.RunContext(task_id="t1"))
        self.addCleanup(run_context._current.reset, token)
        with self.assertRaises(PermissionError):
            limited.fix(Path("."), [], "x")

    def test_fixer_calls_count_on_the_shared_daily_limit(self):
        limited = limits.LimitedFixer(runner=FakeFixer())
        before = limits.used_in_window()
        result = limited.fix(Path(tempfile.mkdtemp()), ["x"], "t", subject="uji")
        shutil.rmtree(result.output_dir, ignore_errors=True)
        self.assertEqual(limits.used_in_window(), before + 1)
        self.assertEqual(db.scalar("SELECT verdict FROM judge_usage ORDER BY id DESC LIMIT 1"), "fix")


if __name__ == "__main__":
    unittest.main()
