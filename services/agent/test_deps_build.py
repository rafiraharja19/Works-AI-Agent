"""Fase 9.6f: dependensi pihak ketiga dibangun supervisor (hash dan lisensi dari metadata wheel), dicatat di registry, dan dipasang hanya-baca di runtime."""

import asyncio
import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import executor as host_executor
import skill_format
import tool_net
import tool_runtime
from routers import supervisor as router
from store import db
from supervisor import deps_build, gates, pipeline, registry, skill_worker
from test_tool_authoring import ARGS, Case, FakeDocker, FakeJudge
from test_tool_runtime import FakeRunner


def wheel(name="six", version="1.16.0", license_line="License-Expression: MIT"):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(f"{name}-{version}.dist-info/METADATA", f"Metadata-Version: 2.1\nName: {name}\nVersion: {version}\n{license_line}\n")
        archive.writestr(f"{name}.py", "X = 1\n")
    return buffer.getvalue()


class Docker:
    """Pengganti DockerExecutor untuk unduh/pasang: menulis ke ``out_dir`` seperti pip di kontainer."""

    def __init__(self, out_dir, wheels=None, fail_download=False, fail_install=False):
        self.out = Path(out_dir)
        self.wheels = wheels if wheels is not None else {"six-1.16.0-py2.py3-none-any.whl": wheel()}
        self.fail_download, self.fail_install, self.commands = fail_download, fail_install, []

    def run(self, command, cwd, **kwargs):
        self.commands.append(command)
        if "pip download" in command:
            if self.fail_download:
                return SimpleNamespace(exit_code=1, stdout="", stderr="no matching distribution", timed_out=False)
            for name, data in self.wheels.items():
                (self.out / "wheels" / name).write_bytes(data)
        else:
            if self.fail_install:
                return SimpleNamespace(exit_code=1, stdout="", stderr="hash mismatch", timed_out=False)
            (self.out / "site" / "six.py").write_text("X = 1\n", encoding="utf-8")
        return SimpleNamespace(exit_code=0, stdout="", stderr="", timed_out=False)


class Net:
    def __init__(self, hosts):
        self.hosts, self.name, self.env = hosts, "works-tool-x", {"HTTPS_PROXY": "http://10.0.0.2:3128"}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return None


def fake_builder(candidate, out, **kwargs):
    fake = Docker(out)
    return deps_build.build(candidate, out, download_executor=fake, install_executor=fake, network_factory=Net)


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.cand = self.root / "cand"
        self.cand.mkdir()
        self.out = self.root / "out"

    def build(self, requirements="six==1.16.0\n", **docker):
        if requirements is not None:
            (self.cand / "requirements.txt").write_text(requirements, encoding="utf-8")
        fake = Docker(self.out, **docker)
        result = deps_build.build(self.cand, self.out, download_executor=fake, install_executor=fake, network_factory=Net)
        return result, fake

    def test_no_requirements_means_nothing_to_build(self):
        result, fake = self.build(requirements=None)
        self.assertEqual((result.passed, result.has_deps, result.detail, fake.commands), (True, False, "tanpa dependensi", []))

    def test_builds_a_lock_from_wheel_metadata_and_records_the_tree_hash(self):
        result, fake = self.build()
        self.assertTrue(result.passed, result.findings)
        lock = (self.out / "deps.lock").read_text(encoding="utf-8")
        self.assertRegex(lock, r"^six==1\.16\.0 --hash=sha256:[0-9a-f]{64}  # license: MIT$")
        self.assertEqual(result.hash, skill_format.tree_hash(self.out / "site"))
        self.assertIn("hash=" + result.hash, result.detail)
        self.assertFalse((self.out / "wheels").exists())
        self.assertIn("--only-binary=:all:", fake.commands[0])
        self.assertIn("--no-index", fake.commands[1])
        self.assertIn("--require-hashes", fake.commands[1])

    def test_rejections(self):
        cases = {
            "lisensi GPL": dict(wheels={"x.whl": wheel(license_line="License-Expression: GPL-3.0-only")}),
            "tanpa lisensi": dict(wheels={"x.whl": wheel(license_line="Summary: x")}),
            "versi lain": dict(wheels={"x.whl": wheel(version="1.15.0")}),
            "paket terlarang transitif": dict(wheels={"six.whl": wheel(), "paramiko.whl": wheel("paramiko", "3.0")}),
            "unduh gagal": dict(fail_download=True),
            "pasang gagal": dict(fail_install=True),
            "tak ada wheel": dict(wheels={}),
        }
        for label, kwargs in cases.items():
            with self.subTest(label=label):
                result, _ = self.build(**kwargs)
                self.assertFalse(result.passed, label)
                self.assertFalse(result.retryable, label)

    def test_license_can_come_from_a_classifier(self):
        result, _ = self.build(wheels={"x.whl": wheel(license_line="Classifier: License :: OSI Approved :: MIT License")})
        self.assertTrue(result.passed, result.findings)

    def test_unavailable_proxy_is_retryable(self):
        (self.cand / "requirements.txt").write_text("six==1.16.0\n", encoding="utf-8")

        class Down(Net):
            def __enter__(self):
                raise tool_net.ToolNetError("PyPI tak terjangkau")

        result = deps_build.build(self.cand, self.out, network_factory=Down)
        self.assertEqual((result.passed, result.retryable), (False, True))
        self.assertTrue(result.findings[0].startswith("unavailable"))


class StageAndRuntimeTests(Case):
    NAME = "penjumlah"

    def candidate(self):
        self.request(requirements=["six==1.16.0"])
        return Path(db.row("SELECT folder FROM skill_requests ORDER BY id DESC LIMIT 1")["folder"])

    def process_with(self, builder):
        return skill_worker.process_one(judge=FakeJudge(), tester=FakeDocker(), builder=builder, container_gate=lambda f: gates.GateResult("kontainer", True, []))

    def test_authoring_writes_requirements_txt_and_rejects_bad_ones(self):
        folder = self.candidate()
        self.assertEqual((folder / "requirements.txt").read_text(encoding="utf-8"), "six==1.16.0\n")
        for bad in (["six>=1"], ["six"], ["a==1"] * 6, "six==1", [5]):
            self.assertEqual(self.call("create_tool", **{**ARGS, "name": "lain", "requirements": bad})["error"], "invalid_arguments", bad)

    def test_the_stage_is_recorded_with_the_hash_and_unlocks_the_rest_of_the_pipeline(self):
        folder = self.candidate()
        done = self.process_with(fake_builder)
        self.assertEqual(done["status"], "menunggu_persetujuan", done)
        latest = {t["stage"]: t for t in registry.get_version(self.NAME, 1)["tests"]}
        self.assertTrue(latest["dependensi"]["passed"])
        self.assertTrue(latest["dependensi"]["detail"].startswith("hash="))
        self.assertEqual(pipeline.candidate_site(folder), folder.parent / "deps" / "site")

    def test_a_rejected_build_rejects_the_candidate(self):
        self.candidate()
        done = self.process_with(lambda c, o: deps_build.DepsResult(False, ["lisensi GPL"], has_deps=True))
        self.assertEqual(done["status"], "ditolak")
        self.assertIn("lisensi GPL", done["report"]["findings"])

    def test_an_unavailable_build_keeps_the_candidate_and_retries_later(self):
        self.candidate()
        waited = self.process_with(lambda c, o: deps_build.DepsResult(False, ["unavailable: x"], retryable=True, has_deps=True))
        self.assertNotIn(waited["status"], ("ditolak", "gagal", "menunggu_persetujuan"))
        self.assertEqual(registry.get_version(self.NAME, 1)["status"], "kandidat")
        self.assertEqual([r for r in registry.agent_view()], [])

    def approve_with_deps(self):
        self.candidate()
        self.assertEqual(self.process_with(fake_builder)["status"], "menunggu_persetujuan")
        self.assertTrue(asyncio.run(router.approve_tool(self.NAME))["approved"])

    def test_approval_stores_the_deps_and_the_runtime_mounts_them_read_only(self):
        self.approve_with_deps()
        self.assertTrue((tool_runtime.deps_version_dir(self.NAME, 1) / "site" / "six.py").is_file())
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            result = tool_runtime.run(self.NAME, "add_numbers", {"a": 1, "b": 2})
        self.assertTrue(result["ok"], result)
        self.assertEqual([(m[1], m[2]) for m in docker.call_args.kwargs["mounts"]], [("/mnt/deps", "ro")])

    def test_changed_deps_are_never_run(self):
        self.approve_with_deps()
        (tool_runtime.deps_version_dir(self.NAME, 1) / "site" / "six.py").write_text("X = 2\n", encoding="utf-8")
        runner = FakeRunner()
        self.assertEqual(tool_runtime.run(self.NAME, "add_numbers", {"a": 1, "b": 2}, executor=runner)["error"], "tampered")
        self.assertEqual(runner.calls, [])

    def test_a_tool_without_deps_cannot_smuggle_a_deps_folder(self):
        self.request()
        self.assertEqual(self.process()["status"], "menunggu_persetujuan")
        asyncio.run(router.approve_tool(self.NAME))
        smuggled = tool_runtime.deps_version_dir(self.NAME, 1) / "site"
        smuggled.mkdir(parents=True)
        (smuggled / "evil.py").write_text("X = 1\n", encoding="utf-8")
        self.assertEqual(tool_runtime.run(self.NAME, "add_numbers", {"a": 1, "b": 2}, executor=FakeRunner())["error"], "tampered")


if __name__ == "__main__":
    unittest.main()
