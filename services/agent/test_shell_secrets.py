"""run_shell secrets=["secret:nama"] (15.1-i): nilai masuk env proses, disensor dari output, audit, dan database; tidak pernah melewati kartu."""

import base64
import os
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

import approval_policy as policy
import executor as executor_module
import process_manager as pm
import run_context
import secret_store
import smart_approval
import tools_local as tl
from store import audit, db, jobs

VALUE = "tok-Zq81xKd+/93LmPa7"


def py(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class SecretShellCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        secret_store.put("my_token", VALUE)
        policy.clear_session()
        self.addCleanup(policy.clear_session)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(pm.reset)
        self.work = root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def call(self, code: str, secrets=("secret:my_token",), **extra) -> dict:
        args = {"command": py(code), "cwd": str(self.work), **extra}
        if secrets is not None:
            args["secrets"] = list(secrets)
        return tl.dispatch_local_tool_call("run_shell", args)[0]

    def run_approved(self, code: str, **kwargs) -> dict:
        card = self.call(code, **kwargs)
        self.assertIn("__approval__", card, card)
        return tl.run_approval(card["__approval__"], True)

    def whole_database(self) -> str:
        dump = []
        for table in db.rows("SELECT name FROM sqlite_master WHERE type = 'table'"):
            dump.append(str(db.rows(f'SELECT * FROM "{table["name"]}"')))
        return "\n".join(dump)


class SecretEnvTests(SecretShellCase):
    def test_value_reaches_the_process_but_is_redacted_from_the_result(self):  # C12-11
        result = self.run_approved("import os;print('got', os.environ['MY_TOKEN']);import sys;print(os.environ['MY_TOKEN'], file=sys.stderr)")
        self.assertEqual(result["exit_code"], 0)
        self.assertIn("got [REDACTED]", result["stdout"])
        self.assertNotIn(VALUE, str(result))

    def test_encoded_forms_are_redacted_too(self):  # C12-11
        code = "import os,base64,urllib.parse as u;v=os.environ['MY_TOKEN'];print(base64.b64encode(v.encode()).decode());print(u.quote(v, safe=''));print(v[:6]+'|'+v[6:])"
        result = self.run_approved(code)
        for form in (base64.b64encode(VALUE.encode()).decode(), urllib.parse.quote(VALUE, safe="")):
            self.assertNotIn(form, result["stdout"])
        self.assertNotIn(VALUE, result["stdout"])

    def test_value_is_nowhere_in_the_database_card_or_audit(self):  # C12-11
        card = self.call("import os;print(os.environ['MY_TOKEN'])")
        self.assertNotIn(VALUE, str(card))
        self.assertIn("MY_TOKEN", str(card["__approval__"]["question"]))  # nama variabel terlihat, nilai tidak
        tl.run_approval(card["__approval__"], True)
        self.assertNotIn(VALUE, str(audit.recent(50)))
        self.assertNotIn(VALUE, self.whole_database())

    def test_without_secrets_the_variable_is_absent(self):  # C12-11
        result = self.run_approved("import os;print(os.environ.get('MY_TOKEN','absent'))", secrets=None)
        self.assertEqual(result["stdout"].strip(), "absent")

    def test_background_output_is_redacted(self):  # C12-11
        started = self.run_approved("import os;print(os.environ['MY_TOKEN'])", background=True)
        info = pm.get(started["process_id"])
        pm.wait(info, 20)
        shown = tl.dispatch_local_tool_call("process_manage", {"action": "output", "id": info.id})[0]
        self.assertIn("[REDACTED]", shown["output"])
        self.assertNotIn(VALUE, str(shown))
        self.assertNotIn(VALUE, str(jobs.list_notifications(None, False, 10)))


class SecretValidationTests(SecretShellCase):
    def test_unknown_malformed_reserved_and_too_many_refs_are_refused_without_a_card(self):  # C12-11
        self.assertEqual(self.call("print(1)", secrets=["secret:nope"])["error"], "secret_not_found")
        for bad in (["env:HOME"], ["secret:Bad Name"], "secret:my_token", [5]):
            self.assertEqual(self.call("print(1)", secrets=bad)["error"], "invalid_arguments", bad)
        secret_store.put("path", "C:\\evil")
        self.assertEqual(self.call("print(1)", secrets=["secret:path"])["error"], "secret_name_reserved")
        names = [f"s{i}" for i in range(9)]
        for name in names:
            secret_store.put(name, "value-" + name)
        self.assertEqual(self.call("print(1)", secrets=[f"secret:{name}" for name in names])["error"], "invalid_arguments")

    def test_very_short_values_are_refused_because_they_cannot_be_redacted_safely(self):  # C12-11
        secret_store.put("tiny", "abc")
        self.assertEqual(self.call("print(1)", secrets=["secret:tiny"])["error"], "secret_too_short")

    def test_value_is_resolved_at_execution_not_when_the_card_is_made(self):  # C12-11
        card = self.call("import os;print(os.environ['MY_TOKEN'])")
        secret_store.delete("my_token")
        secret_store._cache.clear()
        self.assertEqual(tl.run_approval(card["__approval__"], True)["error"], "secret_not_found")


class SecretApprovalTests(SecretShellCase):
    def test_allow_rule_session_and_smart_approval_never_skip_the_card(self):  # C12-11
        code = "print(1)"
        policy.add_rule("allow", "run_shell", ".")
        self.assertIn("__approval__", self.call(code))
        policy.remember_session("run_shell", {"command": py(code), "cwd": str(self.work)}, "c1")
        self.assertIn("__approval__", self.call(code))
        policy.update_settings({"smart_approval": True})
        with mock.patch("provider_router.models_for_role", return_value=["m"]), mock.patch.object(smart_approval, "_generate", return_value='{"risk": "low"}') as generate:
            self.assertIn("__approval__", self.call(code))
        generate.assert_not_called()

    def test_deny_rule_and_blocklist_still_win(self):  # C12-11
        policy.add_rule("deny", "run_shell", "print")
        self.assertEqual(self.call("print(1)")["error"], "denied_by_rule")
        self.assertEqual(tl.dispatch_local_tool_call("run_shell", {"command": "format C:", "cwd": str(self.work), "secrets": ["secret:my_token"]})[0]["error"], "blocked_by_policy")


class DockerEnvTests(unittest.TestCase):
    def test_docker_executor_merges_per_run_env_into_the_env_file(self):
        seen = {}

        def runner(argv, timeout):
            path = argv[argv.index("--env-file") + 1]
            seen["env"] = Path(path).read_text(encoding="utf-8")
            import subprocess

            return subprocess.CompletedProcess(argv, 0, b"", b"")

        executor = executor_module.DockerExecutor(runner=runner, env={"A": "1"})
        executor.run("true", Path(tempfile.gettempdir()), env={"MY_TOKEN": VALUE})
        self.assertIn("A=1", seen["env"])
        self.assertIn(f"MY_TOKEN={VALUE}", seen["env"])


if __name__ == "__main__":
    unittest.main()
