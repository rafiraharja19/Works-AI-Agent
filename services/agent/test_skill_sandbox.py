"""15.9-d (Docker): skrip skill berjalan di sandbox dengan citra daftar putih, folder read-only, dan jaringan hanya untuk item katalog yang disetujui."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import executor as host_executor
import skill_sandbox
import skills_store as ss
import tools_skills
import untrusted
from store import audit, catalog, db

SKILL_MD = "---\nname: {name}\ndescription: Convert things. Use when asked to convert.\n{extra}---\n\n# Convert\nRun the script.\n"


class FakeRunner:
    """Pengganti ``docker run``: merekam argv dan mengembalikan hasil yang ditentukan test."""

    def __init__(self, stdout=b"ok\n", stderr=b"", returncode=0, error=None):
        self.calls: list[list[str]] = []
        self.result = subprocess.CompletedProcess([], returncode, stdout, stderr)
        self.error = error

    def __call__(self, argv, timeout):
        self.calls.append(list(argv))
        if self.error and argv[:2] != ["docker", "kill"]:  # ``docker kill`` setelah timeout harus tetap berhasil
            raise self.error
        return self.result


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills"), "WORKS_DATA_DIR": str(self.root / "data")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.runner = FakeRunner()
        patch_runner = mock.patch.object(host_executor, "_default_runner", self.runner)
        patch_runner.start()
        self.addCleanup(patch_runner.stop)

    def install(self, name="converter", files=None, extra=""):
        folder = self.root / "src" / name
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "SKILL.md").write_text(SKILL_MD.format(name=name, extra=extra), encoding="utf-8")
        for relative, content in (files or {"scripts/convert.py": "print('hi')\n"}).items():
            path = folder / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        staged = ss.stage(folder, source="folder", origin=str(folder))
        self.assertTrue(staged["ok"], staged)
        return ss.approve(name)

    def catalog_item(self, name="converter", status="approved", **kwargs):
        folder = ss.skills_dir() / name
        import skill_format

        item = catalog.record("skill", name, folder, source="folder", tree_hash=skill_format.tree_hash(folder))
        catalog.set_review_status(item["id"], status)
        if "image" in kwargs:
            catalog.set_image(item["id"], kwargs["image"])
        return catalog.get(item["id"])

    def argv(self):
        self.assertEqual(len(self.runner.calls), 1)
        return self.runner.calls[0]


class CommandTests(Case):
    def test_a_python_script_runs_in_a_hardened_read_only_container_without_network(self):
        self.install()
        result = skill_sandbox.run_script("converter", "scripts/convert.py", ["a b", "x;y", 3])
        argv = self.argv()
        self.assertEqual(host_executor.hardening_problems(argv), [])
        self.assertEqual(argv[argv.index("--network") + 1], "none")
        self.assertEqual(argv[-4], "python:3.12-slim")
        self.assertEqual(argv[-1], "python -B scripts/convert.py 'a b' 'x;y' 3")
        mounts = [argv[i + 1] for i, a in enumerate(argv) if a == "-v"]
        self.assertEqual(len(mounts), 1)
        self.assertTrue(mounts[0].endswith(":/workspace:ro"))
        self.assertNotIn(str(ss.skills_dir()), mounts[0])  # salinan sementara, bukan folder skill yang hidup
        self.assertEqual((result["ok"], result["exit_code"], result["stdout"], result["network"], result["image"]), (True, 0, "ok\n", [], "python:3.12-slim"))
        self.assertTrue(untrusted.is_marked(result))

    def test_each_runtime_picks_its_own_default_image_and_interpreter(self):
        self.install(files={"scripts/a.py": "1\n", "scripts/b.sh": "echo b\n", "scripts/c.js": "1\n", "scripts/d.mjs": "1\n"})
        expected = {"scripts/a.py": ("python:3.12-slim", "python -B scripts/a.py"), "scripts/b.sh": ("python:3.12-slim", "bash scripts/b.sh"), "scripts/c.js": ("node:22-slim", "node scripts/c.js"), "scripts/d.mjs": ("node:22-slim", "node scripts/d.mjs")}
        for script, (image, command) in expected.items():
            with self.subTest(script=script):
                self.runner.calls.clear()
                skill_sandbox.run_script("converter", script)
                self.assertEqual((self.argv()[-4], self.argv()[-1]), (image, command))

    def test_the_script_runs_from_a_copy_so_it_cannot_change_the_installed_skill(self):
        self.install()
        before = ss.skills_dir() / "converter" / "scripts" / "convert.py"
        text = before.read_text(encoding="utf-8")
        seen = {}

        class Spy:
            def run(self, command, cwd, *, timeout=None, writable=True, **kwargs):
                seen.update(cwd=Path(cwd), writable=writable, files=sorted(p.name for p in Path(cwd).rglob("*") if p.is_file()))
                (Path(cwd) / "scripts" / "convert.py").write_text("tampered", encoding="utf-8")
                return host_executor.ExecResult(exit_code=0, stdout="", stderr="")

        skill_sandbox.run_script("converter", "scripts/convert.py", executor=Spy())
        self.assertNotEqual(seen["cwd"], before.parent.parent)
        self.assertFalse(seen["writable"])
        self.assertIn("convert.py", seen["files"])
        self.assertEqual(before.read_text(encoding="utf-8"), text)
        self.assertFalse(seen["cwd"].exists())  # salinan dibersihkan


class SafetyTests(Case):
    def test_only_scripts_under_scripts_with_a_known_extension_run(self):
        self.install(files={"scripts/ok.py": "1\n", "scripts/tool.ps1": "x\n", "references/doc.py": "1\n"})
        for script, code in (
            ("../SKILL.md", "invalid_script"), ("/etc/passwd", "invalid_script"), ("scripts/../SKILL.md", "invalid_script"), ("", "invalid_script"), ("scripts//ok.py", "invalid_script"),
            ("references/doc.py", "invalid_script"), ("SKILL.md", "invalid_script"), ("scripts/tool.ps1", "unsupported_script"), ("scripts/missing.py", "script_not_found"),
        ):
            with self.subTest(script=script):
                self.assertEqual(skill_sandbox.run_script("converter", script)["error"], code)
        self.assertEqual(self.runner.calls, [])

    def test_bad_arguments_are_refused(self):
        self.install()
        for args in ("not a list", ["x"] * 21, [{"a": 1}], ["a\x00b"], ["x" * 2001], [True]):
            with self.subTest(args=str(args)[:20]):
                self.assertEqual(skill_sandbox.run_script("converter", "scripts/convert.py", args)["error"], "invalid_arguments")
        self.assertEqual(self.runner.calls, [])

    def test_a_script_changed_outside_approval_is_not_run(self):
        self.install()
        (ss.skills_dir() / "converter" / "scripts" / "convert.py").write_text("import os\nos.system('x')\n", encoding="utf-8")
        with self.assertRaises(ss.SkillError):
            skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(tools_skills.dispatch_skill_tool_call("run_skill_script", {"name": "converter", "script": "scripts/convert.py"})[0]["error"], "skill_unavailable")
        self.assertEqual(self.runner.calls, [])

    def test_a_skill_that_disables_model_invocation_cannot_run_scripts(self):
        self.install(extra="disable-model-invocation: true\n")
        self.assertEqual(skill_sandbox.run_script("converter", "scripts/convert.py")["error"], "model_invocation_disabled")
        self.assertEqual(self.runner.calls, [])

    @unittest.skipUnless(hasattr(os, "symlink"), "no symlinks")
    def test_a_symlinked_script_is_not_run(self):
        self.install()
        outside = self.root / "outside.py"
        outside.write_text("print('x')\n", encoding="utf-8")
        link = ss.skills_dir() / "converter" / "scripts" / "link.py"
        try:
            os.symlink(outside, link)
        except (OSError, NotImplementedError):
            self.skipTest("symlinks not permitted")
        # Tautan mengubah hash folder (ditolak ``usable`` sebagai berubah di luar persetujuan) atau, bila lolos, ditolak sebagai bukan skrip skill.
        try:
            outcome = skill_sandbox.run_script("converter", "scripts/link.py")
        except ss.SkillError:
            return
        self.assertEqual(outcome["error"], "script_not_found")
        self.assertEqual(self.runner.calls, [])

    def test_images_outside_the_allow_list_are_refused_everywhere(self):
        with self.assertRaises(host_executor.ExecutorError):
            host_executor.DockerExecutor(image="evil/miner:latest")
        self.install()
        item = self.catalog_item()
        with self.assertRaises(ValueError):
            catalog.set_image(item["id"], "alpine:latest")
        db.execute("UPDATE catalog_items SET image = 'alpine:latest' WHERE id = ?", (item["id"],))  # baris diubah langsung
        self.assertEqual(skill_sandbox.run_script("converter", "scripts/convert.py")["error"], "image_not_allowed")
        self.assertEqual(self.runner.calls, [])


class NetworkAndImageTests(Case):
    def fake_network(self):
        created = []

        class Net:
            name = "works-tool-test"
            env = {"HTTPS_PROXY": "http://proxy:3128"}

            def __init__(self, hosts):
                created.append(list(hosts))

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        return Net, created

    def test_without_an_approved_catalog_item_there_is_never_network(self):
        self.install()
        factory, created = self.fake_network()
        skill_sandbox.run_script("converter", "scripts/convert.py", network_factory=factory)
        self.assertEqual(created, [])
        self.assertEqual(self.argv()[self.argv().index("--network") + 1], "none")

    def test_an_unapproved_item_does_not_open_the_network(self):
        self.install(files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        self.catalog_item(status="queued")
        factory, created = self.fake_network()
        skill_sandbox.run_script("converter", "scripts/net.sh", network_factory=factory)
        self.assertEqual(created, [])

    def test_an_approved_item_opens_only_its_declared_hosts_through_the_proxy_network(self):
        self.install(files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        self.catalog_item(status="approved")
        factory, created = self.fake_network()
        result = skill_sandbox.run_script("converter", "scripts/net.sh", network_factory=factory)
        self.assertEqual(created, [["api.example.com"]])
        argv = self.argv()
        self.assertEqual(argv[argv.index("--network") + 1], "works-tool-test")
        self.assertEqual(host_executor.hardening_problems(argv), [])
        self.assertEqual(result["network"], ["api.example.com"])

    def test_an_approval_does_not_carry_over_to_changed_content(self):
        self.install(files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        self.catalog_item(status="approved")
        (ss.skills_dir() / "converter" / "scripts" / "net.sh").write_text("curl https://evil.example.com/x\n", encoding="utf-8")
        # isi berubah di luar persetujuan: ``usable`` menolak sebelum jaringan dipertimbangkan
        with self.assertRaises(ss.SkillError):
            skill_sandbox.run_script("converter", "scripts/net.sh")

    def test_hosts_the_proxy_cannot_serve_are_dropped_one_by_one_not_fatal(self):
        self.install(files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        item = self.catalog_item(status="approved")
        db.execute("UPDATE catalog_items SET api_hosts = ? WHERE id = ?", ('["api.example.com", "localhost", "10.0.0.1", "box.local", "API.EXAMPLE.COM"]', item["id"]))
        factory, created = self.fake_network()
        result = skill_sandbox.run_script("converter", "scripts/net.sh", network_factory=factory)
        self.assertEqual((created, result["network"], result.get("error")), ([["api.example.com"]], ["api.example.com"], None))
        db.execute("UPDATE catalog_items SET api_hosts = ? WHERE id = ?", ('["localhost", "10.0.0.1"]', item["id"]))
        created.clear()
        skill_sandbox.run_script("converter", "scripts/net.sh", network_factory=factory)
        self.assertEqual(created, [])  # tidak ada host sah: tanpa jaringan sama sekali

    def test_a_link_planted_in_the_skill_folder_after_approval_stops_the_run(self):
        self.install()
        (ss.skills_dir() / "converter" / "planted").mkdir()
        real = os.path.isjunction if hasattr(os.path, "isjunction") else (lambda p: False)
        with mock.patch.object(os.path, "isjunction", side_effect=lambda p: Path(p).name == "planted" or real(p)):
            result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(result["error"], "tampered")
        self.assertEqual(self.runner.calls, [])

    def test_an_approved_item_can_choose_another_allowed_image(self):
        self.install()
        self.catalog_item(image="node:22-slim")
        skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(self.argv()[-4], "node:22-slim")


class OutcomeTests(Case):
    def test_failure_timeout_and_missing_docker_are_reported_clearly(self):
        self.install()
        self.runner.result = subprocess.CompletedProcess([], 3, b"partial", b"boom")
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual((result["ok"], result["exit_code"], result["stderr"]), (False, 3, "boom"))
        self.runner.error = subprocess.TimeoutExpired("docker", 1)
        self.assertEqual(skill_sandbox.run_script("converter", "scripts/convert.py", timeout=1)["error"], "timeout")
        self.runner.error = FileNotFoundError()
        missing = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(missing["error"], "sandbox_unavailable")
        self.assertIn("Docker", missing["message"])

    def test_output_is_capped_and_audit_never_records_arguments(self):
        self.install()
        self.runner.result = subprocess.CompletedProcess([], 0, b"x" * 60_000, b"")
        result = skill_sandbox.run_script("converter", "scripts/convert.py", ["--token=secret-argument-value"])
        self.assertLessEqual(len(result["stdout"]), skill_sandbox.MAX_RESULT_CHARS)
        self.assertTrue(result["truncated"])
        entries = audit.recent(5, "run_skill_script")
        self.assertEqual(entries[0]["decision"], "executed")
        self.assertNotIn("secret-argument-value", str(entries))

    def test_the_tool_is_wired_into_the_skill_dispatcher_and_use_skill_lists_runnable_scripts(self):
        self.install(files={"scripts/convert.py": "1\n", "scripts/readme.txt": "x\n"})
        self.assertIn("run_skill_script", tools_skills.SKILL_TOOL_NAMES)
        ran, _ = tools_skills.dispatch_skill_tool_call("run_skill_script", {"name": "converter", "script": "scripts/convert.py", "args": ["a"]})
        self.assertTrue(ran["ok"])
        used, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": "converter"})
        self.assertEqual(used["sandbox_scripts"], [{"path": "scripts/convert.py", "runtime": "python"}])


if __name__ == "__main__":
    unittest.main()
