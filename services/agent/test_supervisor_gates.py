"""Fase 9.3: gerbang deterministik kandidat skill/tool dan pipeline evaluasi. Gagal satu = ditolak; temuan tidak membocorkan nilai rahasia."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import executor as host_executor
import run_context
from store import db
from supervisor import gates, pipeline, registry

GOOD_CODE = "import json\n\n\ndef add(a: int, b: int) -> int:\n    return a + b\n\n\nif __name__ == '__main__':\n    print(json.dumps(add(1, 2)))\n"
SKILL = "---\nname: {name}\ndescription: Merangkum catatan. Gunakan saat pengguna menyebut catatan.\n{extra}---\n# Langkah\n1. Baca catatan.\n"
GOOD_TESTS = "import unittest\n\nimport server\n\n\nclass AddTest(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(server.add(1, 2), 3)\n"
LOCK_OK = "requests==2.32.3 --hash=sha256:" + "a" * 64 + "  # license: Apache-2.0\n"
SECRET_VALUE = "AIzaSyD" + "x" * 33


def make_tool(root: Path, name="note-tool", manifest=None, files=None) -> Path:
    folder = root / name
    folder.mkdir(parents=True, exist_ok=True)
    base = {
        "name": name, "description": "Menjumlahkan dua angka.", "entry": "server.py", "functions": [{"name": "add", "callable": "server:add"}],
        "network": [], "mounts": [], "env": [], "cpu": 0.5, "memory_mb": 128, "timeout_seconds": 30,
    }
    base.update(manifest or {})
    (folder / "manifest.json").write_text(json.dumps(base), encoding="utf-8")
    (folder / "server.py").write_text(GOOD_CODE, encoding="utf-8")
    (folder / "tests").mkdir(exist_ok=True)
    (folder / "tests" / "test_tool.py").write_text(GOOD_TESTS, encoding="utf-8")
    for relative, content in (files or {}).items():
        path = folder / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    server = folder / "server.py"
    if "def add(" not in server.read_text(encoding="utf-8"):  # helper: manifest.functions selalu menunjuk add
        server.write_text(server.read_text(encoding="utf-8") + "\n\ndef add(a, b):\n    return a + b\n", encoding="utf-8")
    return folder


class Base(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def failed(self, folder, kind="tool", **kwargs):
        report = gates.run_static_gates(folder, kind, **kwargs)
        return report, report.failed


class ToolGateTests(Base):
    def test_clean_tool_passes_every_static_gate(self):
        report, failed = self.failed(make_tool(self.root))
        self.assertEqual((failed, report.passed), ([], True))
        self.assertEqual([r.name for r in report.results], ["layout", "manifest", "code", "dependencies", "tests", "name", "secrets", "injection"])

    def test_manifest_violations(self):
        cases = {
            "kunci tak dikenal": {"privileged": True},
            "nama": {"name": "Bad Name"},
            "deskripsi kosong": {"description": ""},
            "entry mutlak": {"entry": "/etc/passwd"},
            "entry naik": {"entry": "../x.py"},
            "entry tak ada": {"entry": "hilang.py"},
            "domain IP": {"network": ["1.2.3.4"]},
            "domain wildcard": {"network": ["*.example.com"]},
            "domain internal": {"network": ["db.internal"]},
            "domain localhost": {"network": ["localhost"]},
            "domain dengan port": {"network": ["example.com:8080"]},
            "mount mutlak": {"mounts": [{"path": "/etc", "access": "ro"}]},
            "mount naik": {"mounts": [{"path": "../rahasia", "access": "rw"}]},
            "mount akses": {"mounts": [{"path": "data", "access": "root"}]},
            "env rahasia host": {"env": ["GEMINI_API_KEY"]},
            "env Works": {"env": ["WORKS_API_TOKEN"]},
            "env AWS": {"env": ["AWS_ANYTHING"]},
            "cpu": {"cpu": 8},
            "memori": {"memory_mb": 99999},
            "timeout": {"timeout_seconds": 0},
        }
        for label, override in cases.items():
            with self.subTest(label=label):
                folder = make_tool(self.root / label.replace(" ", "_"), manifest=override)
                _, failed = self.failed(folder)
                self.assertIn("manifest", failed, label)

    def test_manifest_missing_or_broken(self):
        folder = make_tool(self.root)
        (folder / "manifest.json").unlink()
        self.assertIn("manifest", self.failed(folder)[1])
        (folder / "manifest.json").write_text("{rusak")
        self.assertIn("manifest", self.failed(folder)[1])
        (folder / "manifest.json").write_text("[1]")
        self.assertIn("manifest", self.failed(folder)[1])

    def test_valid_network_manifest_with_matching_code_passes(self):
        code = "import urllib.request\n\n\ndef fetch():\n    return urllib.request.urlopen('https://api.example.com/v1').read()\n"
        folder = make_tool(self.root, manifest={"network": ["api.example.com"], "mounts": [{"path": "data", "access": "ro"}], "env": ["NOTES_TOKEN"]}, files={"server.py": code})
        self.assertEqual(self.failed(folder)[1], [])

    def test_dangerous_code_is_rejected(self):
        cases = {
            "subprocess": "import subprocess\nsubprocess.run(['id'])\n",
            "os.system": "import os\nos.system('id')\n",
            "os.popen": "import os\nos.popen('id')\n",
            "os.execv": "import os\nos.execv('/bin/sh', ['sh'])\n",
            "eval": "x = eval('1+1')\n",
            "exec": "exec('print(1)')\n",
            "__import__": "m = __import__('os')\n",
            "importlib": "import importlib\nimportlib.import_module('os')\n",
            "ctypes": "import ctypes\n",
            "pickle": "import pickle\n",
            "getattr(os)": "import os\ngetattr(os, 'system')('id')\n",
            "jaringan tanpa manifest": "import socket\nsocket.create_connection(('example.com', 80))\n",
            "requests tanpa manifest": "import requests\nrequests.get('https://example.com')\n",
            "URL di luar manifest": "URL = 'https://evil.example.org/collect'\n",
            "jalur sensitif": "p = '/etc/passwd'\n",
            "socket docker": "p = '/var/run/docker.sock'\n",
            "basis data Works": "p = 'works.db'\n",
            "sintaks": "def (:\n",
        }
        for label, code in cases.items():
            with self.subTest(label=label):
                folder = make_tool(self.root / label.replace(" ", "_").replace("(", "").replace(")", ""), files={"server.py": GOOD_CODE + "\n" + code})
                _, failed = self.failed(folder)
                self.assertTrue({"code", "dependencies"} & set(failed), label)

    def test_excess_network_permission_is_rejected(self):
        folder = make_tool(self.root, manifest={"network": ["api.example.com"]})  # kode tidak memakai jaringan
        self.assertIn("code", self.failed(folder)[1])

    def test_relative_and_local_imports_are_not_third_party(self):
        folder = make_tool(self.root, files={"server.py": "import helper\nfrom pkg import thing\n", "helper.py": "X = 1\n", "pkg/__init__.py": "", "pkg/thing.py": "Y = 2\n"})
        self.assertEqual(self.failed(folder)[1], [])


class DependencyTests(Base):
    def tool_with_requests(self, lock=None):
        files = {"server.py": "import requests\n\n\ndef get():\n    return requests.get('https://api.example.com')\n"}
        if lock is not None:
            files["requirements.lock"] = lock
        return make_tool(self.root, manifest={"network": ["api.example.com"]}, files=files)

    def test_9_6a_accepts_the_standard_library_only(self):
        for lock in (None, LOCK_OK):
            with self.subTest(lock=bool(lock)):
                report = gates.run_static_gates(self.tool_with_requests(lock) if lock else self.tool_with_requests(), "tool")
                result = next(r for r in report.results if r.name == "dependencies")
                self.assertFalse(result.passed)
                self.assertTrue(any("pustaka standar" in f for f in result.findings), result.findings)

    @mock.patch.object(gates, "STDLIB_ONLY", False)
    def test_third_party_needs_a_hashed_licensed_lock(self):
        self.assertIn("dependencies", self.failed(self.tool_with_requests())[1])
        bad = {
            "tanpa hash": "requests==2.32.3  # license: MIT\n",
            "tanpa versi": "requests --hash=sha256:" + "a" * 64 + "  # license: MIT\n",
            "rentang": "requests>=2 --hash=sha256:" + "a" * 64 + "  # license: MIT\n",
            "lisensi tak dikenal": "requests==2.32.3 --hash=sha256:" + "a" * 64 + "  # license: GPL-3.0\n",
            "tanpa lisensi": "requests==2.32.3 --hash=sha256:" + "a" * 64 + "\n",
            "kosong": "# kosong\n",
        }
        for label, lock in bad.items():
            with self.subTest(label=label):
                folder = make_tool(self.root / label.replace(" ", "_"), manifest={"network": ["api.example.com"]}, files={"server.py": "import requests\nrequests.get('https://api.example.com')\n", "requirements.lock": lock})
                self.assertIn("dependencies", self.failed(folder)[1], label)
        self.assertEqual(self.failed(self.tool_with_requests(LOCK_OK))[1], [])

    def test_continuation_lines_and_multiple_hashes(self):
        lock = "requests==2.32.3 \\\n    --hash=sha256:" + "a" * 64 + " \\\n    --hash=sha256:" + "b" * 64 + "  # license: MIT\n"
        items, problems = gates.parse_lock(lock)
        self.assertEqual((problems, [i["name"] for i in items]), ([], ["requests"]))


class SecretAndLayoutTests(Base):
    def test_secrets_are_found_without_leaking_their_values(self):
        samples = {
            "kunci Google": f"KEY = '{SECRET_VALUE}'\n",
            "kunci Anthropic": "k = 'sk-ant-oat01-" + "z" * 40 + "'\n",
            "kunci privat": "-----BEGIN RSA PRIVATE KEY-----\nabc\n",
            "bearer": "h = 'Authorization: Bearer " + "q" * 30 + "'\n",
            "literal": "password = 'sangat-rahasia-sekali'\n",
        }
        for label, content in samples.items():
            with self.subTest(label=label):
                folder = make_tool(self.root / label.replace(" ", "_"), files={"catatan.txt": content})
                report, failed = self.failed(folder)
                self.assertIn("secrets", failed, label)
                text = json.dumps(report.as_dict())
                self.assertNotIn(SECRET_VALUE, text)
                self.assertNotIn("sangat-rahasia", text)
                self.assertIn("catatan.txt:", text)

    def test_layout_rejects_binary_symlink_git_and_oversize(self):
        folder = make_tool(self.root / "bin")
        (folder / "x.bin").write_bytes(b"\x00\x01\x02")
        self.assertIn("layout", self.failed(folder)[1])
        folder = make_tool(self.root / "git")
        (folder / ".git").mkdir()
        (folder / ".git" / "HEAD").write_text("ref")
        self.assertIn("layout", self.failed(folder)[1])
        folder = make_tool(self.root / "besar")
        with mock.patch.object(gates, "MAX_TOTAL_BYTES", 10):
            self.assertIn("layout", self.failed(folder)[1])
        with mock.patch.object(gates, "MAX_FILES", 1):
            self.assertIn("layout", self.failed(folder)[1])
        folder = make_tool(self.root / "link")
        try:
            os.symlink(str(folder / "server.py"), str(folder / "tautan.py"))
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak dapat dibuat di mesin ini")
        self.assertIn("layout", self.failed(folder)[1])

    def test_missing_folder_fails_closed(self):
        self.assertEqual(self.failed(self.root / "hilang")[1], ["layout"])
        self.assertEqual(self.failed(make_tool(self.root), kind="plugin")[1], ["layout"])


class NameAndSkillTests(Base):
    def test_builtin_and_other_kind_names_are_taken(self):
        folder = make_tool(self.root, name="read_file".replace("_", "-"))
        self.assertEqual(gates.gate_name("read_file", pipeline.BUILTIN_TOOL_NAMES).passed, False)
        self.assertTrue(gates.gate_name("note-tool", pipeline.BUILTIN_TOOL_NAMES).passed)
        _, failed = self.failed(folder, taken_names={"read-file"})
        self.assertIn("name", failed)

    def skill(self, name="note-skill", extra="", files=None):
        folder = self.root / name
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(SKILL.format(name=name, extra=extra), encoding="utf-8")
        for relative, content in (files or {}).items():
            (folder / relative).parent.mkdir(parents=True, exist_ok=True)
            (folder / relative).write_text(content, encoding="utf-8")
        return folder

    def test_skill_gates(self):
        self.assertEqual(self.failed(self.skill(), kind="skill")[1], [])
        self.assertIn("skill", self.failed(self.skill("izin-skill", extra="allowed-tools: Bash(rm:*)\n"), kind="skill")[1])
        self.assertIn("skill", self.failed(self.skill("script-skill", files={"scripts/run.py": "print(1)\n"}), kind="skill")[1])
        self.assertIn("secrets", self.failed(self.skill("rahasia-skill", files={"references/k.md": f"kunci {SECRET_VALUE}\n"}), kind="skill")[1])
        self.assertIn("name", self.failed(self.skill("read-file"), kind="skill", taken_names={"read-file"})[1])


class ContainerGateTests(Base):
    class Fake:
        def __init__(self, results=None, exc=None):
            self.results, self.exc, self.commands, self.kwargs = list(results or []), exc, [], []

        def run(self, command, cwd, **kwargs):
            self.commands.append(command)
            self.kwargs.append(kwargs)
            if self.exc:
                raise self.exc
            return self.results.pop(0)

    def result(self, marker="sintaks-ok", code=0, err="", timed_out=False):
        return SimpleNamespace(exit_code=code, stdout=(marker + chr(10)) if marker else "", stderr=err, timed_out=timed_out)

    def test_syntax_then_optional_import_smoke_in_a_read_only_workspace(self):
        folder = make_tool(self.root)
        fake = self.Fake([self.result("sintaks-ok"), self.result("impor-ok")])
        self.assertTrue(gates.run_container_gate(folder, fake, entry="server.py", smoke_import=True).passed)
        self.assertEqual(len(fake.commands), 2)
        self.assertTrue(all("-B" in c for c in fake.commands))  # tanpa menulis __pycache__ ke workspace read-only
        self.assertTrue(all(kwargs.get("writable") is False for kwargs in fake.kwargs))
        self.assertIn("/workspace/server.py", fake.commands[1])
        only_syntax = self.Fake([self.result("sintaks-ok")])
        self.assertTrue(gates.run_container_gate(folder, only_syntax).passed)
        self.assertEqual(len(only_syntax.commands), 1)

    def test_outcomes(self):
        folder = make_tool(self.root)
        self.assertFalse(gates.run_container_gate(folder, self.Fake([self.result(code=1, marker="", err="SyntaxError")])).passed)
        self.assertFalse(gates.run_container_gate(folder, self.Fake([self.result(timed_out=True)])).passed)
        self.assertFalse(gates.run_container_gate(folder, self.Fake([self.result(marker="tanpa penanda")])).passed)
        self.assertFalse(gates.run_container_gate(folder, self.Fake([self.result("sintaks-ok"), self.result(code=1, marker="", err="Traceback")]), entry="server.py", smoke_import=True).passed)
        down = gates.run_container_gate(folder, self.Fake(exc=host_executor.ExecutorError("Docker tidak berjalan.")))
        self.assertEqual(down.passed, False)
        self.assertTrue(down.findings[0].startswith("unavailable"))


class PipelineTests(Base):
    H = "d" * 64

    def candidate(self, name="note-tool", **kwargs):
        folder = make_tool(self.root / "c", name=name, **kwargs)
        return folder, registry.propose(name, "tool", self.H, {"network": []})

    def ok_container(self, folder):
        return gates.GateResult("kontainer", True, [])

    def test_passing_candidate_stays_candidate_with_all_tests_recorded_and_can_be_activated(self):
        folder, row = self.candidate()
        outcome = pipeline.evaluate("note-tool", 1, folder, "tool", container_gate=self.ok_container)
        self.assertEqual((outcome["passed"], outcome["status"]), (True, "kandidat"))
        stages = [t["stage"] for t in registry.get_version("note-tool", 1)["tests"]]
        self.assertEqual(stages, ["gerbang:layout", "gerbang:manifest", "gerbang:code", "gerbang:dependencies", "gerbang:tests", "gerbang:name", "gerbang:secrets", "gerbang:injection", "gerbang:kontainer"])
        self.assertEqual(registry.activate("note-tool", 1)["status"], "aktif")

    def test_failed_static_gate_rejects_and_hides_the_candidate(self):
        folder, row = self.candidate(files={"server.py": GOOD_CODE + "import subprocess\n"})
        outcome = pipeline.evaluate("note-tool", 1, folder, "tool", container_gate=self.ok_container)
        self.assertEqual((outcome["passed"], outcome["status"], outcome["retryable"]), (False, "ditolak", False))
        self.assertEqual(registry.get_version("note-tool", 1)["status"], "ditolak")
        self.assertEqual(registry.agent_view(), [])
        with self.assertRaises(registry.RegistryError):
            registry.activate("note-tool", 1)

    def test_unavailable_container_keeps_the_candidate_retryable_and_blocks_activation_until_it_passes(self):
        folder, _ = self.candidate()
        down = lambda f: gates.GateResult("kontainer", False, ["unavailable: Docker tidak berjalan."])  # noqa: E731
        outcome = pipeline.evaluate("note-tool", 1, folder, "tool", container_gate=down)
        self.assertEqual((outcome["status"], outcome["retryable"]), ("kandidat", True))
        with self.assertRaisesRegex(registry.RegistryError, "kontainer"):
            registry.activate("note-tool", 1)
        # diulang saat Docker hidup: hasil terbaru per tahap yang menentukan
        for test in [t for t in registry.get_version("note-tool", 1)["tests"] if t["stage"] != "gerbang:kontainer"]:
            self.assertTrue(test["passed"])
        registry.record_test("note-tool", 1, "gerbang:kontainer", True)
        self.assertEqual(registry.activate("note-tool", 1)["status"], "aktif")

    def test_real_container_failure_rejects(self):
        folder, _ = self.candidate()
        broken = lambda f: gates.GateResult("kontainer", False, ["kompilasi di kontainer gagal: SyntaxError"])  # noqa: E731
        outcome = pipeline.evaluate("note-tool", 1, folder, "tool", container_gate=broken)
        self.assertEqual((outcome["status"], outcome["retryable"]), ("ditolak", False))

    def test_agent_runs_cannot_evaluate(self):
        folder, _ = self.candidate()
        token = run_context.set_current(run_context.RunContext(task_id="tugas-agent"))
        self.addCleanup(run_context._current.reset, token)
        with self.assertRaises(registry.RegistryForbidden):
            pipeline.evaluate("note-tool", 1, folder, "tool", container_gate=self.ok_container)

    def test_only_registered_candidates_are_evaluated_and_reports_are_deterministic(self):
        folder, _ = self.candidate()
        with self.assertRaises(registry.RegistryError):
            pipeline.evaluate("tidak-ada", 1, folder, "tool")
        first = gates.run_static_gates(folder, "tool").as_dict()
        self.assertEqual(first, gates.run_static_gates(folder, "tool").as_dict())

    def test_skill_candidates_skip_the_container_gate(self):
        skill = self.root / "s" / "note-skill"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text(SKILL.format(name="note-skill", extra=""), encoding="utf-8")
        registry.propose("note-skill", "skill", "e" * 64)
        outcome = pipeline.evaluate("note-skill", 1, skill, "skill", container_gate=mock.Mock(side_effect=AssertionError("tidak boleh dipanggil")))
        self.assertEqual((outcome["passed"], outcome["status"]), (True, "kandidat"))


if __name__ == "__main__":
    unittest.main()
