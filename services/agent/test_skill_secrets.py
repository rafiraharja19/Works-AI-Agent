"""19.4: rahasia per skill: hanya nama yang dideklarasikan, kunci Works ditolak, disuntik hanya untuk isi yang disetujui, disamarkan dari keluaran."""

import asyncio
import base64
import json
import subprocess
import unittest
import urllib.parse
from unittest import mock

from fastapi import HTTPException
from pydantic import ValidationError

import executor as host_executor
import secret_store
import skill_requirements
import skill_sandbox
import skill_secrets
import skills_store as ss
from routers import skills as router
from store import audit, catalog
from test_skill_sandbox import Case as SandboxCase

TOKEN = "ghp_0123456789abcdefghijklmnopqrstuv"
ENV_META = 'metadata: {"openclaw": {"requires": {"env": ["GITHUB_TOKEN"]}}}\n'


def run(coro):
    return asyncio.run(coro)


class EnvSpyRunner:
    """Pengganti ``docker run`` yang membaca isi ``--env-file`` SELAMA panggilan (berkasnya dihapus sesudahnya) dan mengembalikan keluaran yang ditentukan test."""

    def __init__(self, stdout=b"ok\n", stderr=b""):
        self.calls: list[list[str]] = []
        self.env_files: list[str | None] = []
        self.result = subprocess.CompletedProcess([], 0, stdout, stderr)

    def __call__(self, argv, timeout):
        self.calls.append(list(argv))
        if "--env-file" in argv:
            with open(argv[argv.index("--env-file") + 1], encoding="utf-8") as handle:
                self.env_files.append(handle.read())
        else:
            self.env_files.append(None)
        return self.result


class SecretCase(SandboxCase):
    def setUp(self):
        super().setUp()
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        skill_requirements.recheck()
        self.addCleanup(skill_requirements.recheck)
        self.runner = EnvSpyRunner()
        patcher = mock.patch.object(host_executor, "_default_runner", self.runner)
        patcher.start()
        self.addCleanup(patcher.stop)

    def skill(self, name="converter", **kwargs):
        return self.install(name=name, extra=kwargs.pop("extra", ENV_META), **kwargs)

    def fill(self, row, variable="GITHUB_TOKEN", value=TOKEN):
        return skill_secrets.set_value(row, variable, value)


class StoreTests(SecretCase):
    def test_only_declared_variables_can_be_set_and_the_value_never_comes_back(self):
        row = self.skill()
        self.assertEqual(skill_secrets.status(row), [{"name": "GITHUB_TOKEN", "set": False}])
        status = self.fill(row)
        self.assertEqual(status, [{"name": "GITHUB_TOKEN", "set": True}])
        self.assertNotIn(TOKEN, json.dumps(status) + json.dumps(audit.recent(20)))
        with self.assertRaises(skill_secrets.SkillSecretError) as undeclared:
            skill_secrets.set_value(row, "OTHER_VAR", "nilai-lain-0123")
        self.assertIn("does not declare", str(undeclared.exception))

    def test_works_keys_process_settings_and_odd_values_are_refused(self):
        for variable in ("GEMINI_API_KEY", "WORKS_API_TOKEN", "PATH", "http_proxy", "HTTPS_PROXY", "9BAD", "has space", ""):
            with self.subTest(variable), self.assertRaises(skill_secrets.SkillSecretError):
                skill_secrets.check_variable(variable)
        row = self.skill()
        for value in ("", "   ", "dua\nbaris", "nul\x00di-tengah"):
            with self.subTest(repr(value)), self.assertRaises(skill_secrets.SkillSecretError):
                skill_secrets.set_value(row, "GITHUB_TOKEN", value)

    def test_a_skill_that_declares_a_works_key_cannot_receive_it(self):
        row = self.skill(extra='metadata: {"openclaw": {"requires": {"env": ["GEMINI_API_KEY"]}}}\n')
        self.assertEqual([item["name"] for item in skill_secrets.status(row)], ["GEMINI_API_KEY"])
        with self.assertRaises(skill_secrets.SkillSecretError):
            skill_secrets.set_value(row, "GEMINI_API_KEY", "AIzaSyA1234567890abcdefghijklmnopqrstuv")

    def test_secrets_belong_to_one_skill_and_are_cleared_when_it_is_removed(self):
        first, second = self.skill("converter"), self.skill("transcoder")
        self.fill(first)
        self.assertTrue(skill_secrets.is_set("converter", "GITHUB_TOKEN"))
        self.assertFalse(skill_secrets.is_set("transcoder", "GITHUB_TOKEN"))
        self.assertNotEqual(skill_secrets.secret_name("converter", "GITHUB_TOKEN"), skill_secrets.secret_name("transcoder", "GITHUB_TOKEN"))
        self.assertTrue(skill_secrets.clear_value(first, "GITHUB_TOKEN"))
        self.assertFalse(skill_secrets.clear_value(first, "GITHUB_TOKEN"))
        self.fill(second)
        ss.remove("transcoder")
        self.assertFalse(skill_secrets.is_set("transcoder", "GITHUB_TOKEN"))

    def test_a_stored_value_counts_as_the_variable_being_set_for_the_requirements_check(self):
        row = self.skill()
        with mock.patch.dict("os.environ", {}, clear=False):
            import os

            os.environ.pop("GITHUB_TOKEN", None)
            self.assertEqual([skill["name"] for skill in ss.model_visible_skills()], [])
            self.fill(row)
            self.assertEqual([skill["name"] for skill in ss.model_visible_skills()], ["converter"])
            skill_secrets.clear_value(row, "GITHUB_TOKEN")
            self.assertEqual(ss.model_visible_skills(), [])


class InjectionTests(SecretCase):
    def test_nothing_is_injected_without_an_approved_catalog_item_for_the_same_content(self):
        row = self.skill()
        self.fill(row)
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(result["secrets"], {"injected": [], "withheld": ["GITHUB_TOKEN"]})
        self.assertNotIn("--env-file", self.runner.calls[0])

    def test_an_approved_item_receives_the_value_through_the_env_file_only(self):
        row = self.skill()
        self.fill(row)
        self.catalog_item("converter")
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        argv = self.runner.calls[0]
        self.assertEqual(result["secrets"], {"injected": ["GITHUB_TOKEN"], "withheld": []})
        self.assertIn(f"GITHUB_TOKEN={TOKEN}", self.runner.env_files[0])
        self.assertNotIn(TOKEN, " ".join(argv))  # tidak pernah di argv (terlihat proses lain)
        self.assertEqual(host_executor.hardening_problems(argv), [])

    def test_changed_content_withholds_every_secret_until_it_is_approved_again(self):
        row = self.skill()
        self.fill(row)
        self.catalog_item("converter")
        self.skill(files={"scripts/convert.py": "print('versi dua')\n"})  # isi berubah, hash baru
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(result["secrets"], {"injected": [], "withheld": ["GITHUB_TOKEN"]})
        self.assertNotIn("--env-file", self.runner.calls[0])
        self.catalog_item("converter")  # disetujui lagi untuk isi baru
        again = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(again["secrets"]["injected"], ["GITHUB_TOKEN"])

    def test_a_secret_of_another_skill_is_never_injected(self):
        self.fill(self.skill("converter"))
        self.skill("transcoder")
        self.catalog_item("transcoder")
        result = skill_sandbox.run_script("transcoder", "scripts/convert.py")
        self.assertEqual(result["secrets"], {"injected": [], "withheld": []})
        self.assertNotIn("--env-file", self.runner.calls[0])

    def test_skills_without_secrets_run_exactly_as_before(self):
        self.install()
        self.catalog_item("converter")
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertEqual(result["secrets"], {"injected": [], "withheld": []})
        self.assertNotIn("--env-file", self.runner.calls[0])

    def test_output_is_redacted_in_every_common_form_and_the_audit_keeps_names_only(self):
        row = self.skill()
        self.fill(row)
        self.catalog_item("converter")
        leaked = "\n".join([TOKEN, urllib.parse.quote(TOKEN, safe=""), base64.b64encode(TOKEN.encode()).decode(), json.dumps(TOKEN)[1:-1], "aman"])
        self.runner.result = subprocess.CompletedProcess([], 0, leaked.encode(), f"galat {TOKEN}".encode())
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        self.assertNotIn(TOKEN, result["stdout"] + result["stderr"])
        self.assertNotIn(base64.b64encode(TOKEN.encode()).decode(), result["stdout"])
        self.assertIn("[REDACTED]", result["stdout"])
        self.assertIn("aman", result["stdout"])
        entries = json.dumps(audit.recent(30))
        self.assertNotIn(TOKEN, entries)
        self.assertIn("GITHUB_TOKEN", entries)


    def test_a_secret_on_the_output_limit_leaves_no_prefix_behind(self):
        row = self.skill()
        self.fill(row)
        self.catalog_item("converter")
        leaked = ("x" * (skill_sandbox.MAX_RESULT_CHARS - 10) + TOKEN).encode()
        self.runner.result = subprocess.CompletedProcess([], 0, leaked, leaked)
        result = skill_sandbox.run_script("converter", "scripts/convert.py")
        for stream in ("stdout", "stderr"):
            with self.subTest(stream):
                self.assertNotIn(TOKEN[:6], result[stream])
                self.assertTrue(result[stream].endswith("[REDACTED]"))
                self.assertEqual(len(result[stream]), skill_sandbox.MAX_RESULT_CHARS)
        self.assertTrue(result["truncated"])


class RouteTests(SecretCase):
    def test_put_get_and_delete_report_status_without_values(self):
        self.skill()
        listed = run(router.get_skill_env("converter"))
        self.assertEqual(listed["env"], [{"name": "GITHUB_TOKEN", "set": False}])
        stored = run(router.put_skill_env("converter", "GITHUB_TOKEN", router.SkillEnvValue(value=TOKEN)))
        self.assertEqual(stored["env"], [{"name": "GITHUB_TOKEN", "set": True}])
        self.assertNotIn(TOKEN, json.dumps(run(router.get_skill_env("converter"))) + json.dumps(audit.recent(20)))
        self.assertEqual(audit.recent(5, "skill:converter")[0]["decision"], "approved")
        removed = run(router.delete_skill_env("converter", "GITHUB_TOKEN"))
        self.assertEqual(removed["env"], [{"name": "GITHUB_TOKEN", "set": False}])

    def test_errors_map_to_http_codes(self):
        self.skill()
        for call, status in (
            (lambda: router.put_skill_env("tidak-ada", "GITHUB_TOKEN", router.SkillEnvValue(value=TOKEN)), 404),
            (lambda: router.get_skill_env("tidak-ada"), 404),
            (lambda: router.put_skill_env("converter", "OTHER", router.SkillEnvValue(value=TOKEN)), 400),
            (lambda: router.put_skill_env("converter", "GEMINI_API_KEY", router.SkillEnvValue(value=TOKEN)), 400),
            (lambda: router.delete_skill_env("converter", "GITHUB_TOKEN"), 404),
        ):
            with self.subTest(status=status), self.assertRaises(HTTPException) as caught:
                run(call())
            self.assertEqual(caught.exception.status_code, status)
        with self.assertRaises(ValidationError):
            router.SkillEnvValue(value="")

    def test_the_env_routes_are_not_reachable_from_a_remote_device(self):
        import remote_access

        for method in ("GET", "PUT", "DELETE", "POST"):
            self.assertFalse(remote_access.is_allowed(method, "/api/skills/converter/env/GITHUB_TOKEN"))
        self.assertFalse(remote_access.is_allowed("GET", "/api/skills/converter/env"))
        self.assertFalse(remote_access.is_allowed("POST", "/api/skills/recheck"))


if __name__ == "__main__":
    unittest.main()
