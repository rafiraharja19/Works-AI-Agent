"""Hooks pre/post tool (15.5-h): mati bawaan, disetujui pemilik, hanya bisa memperketat (blok / paksa kartu / catat), skrip berubah tidak dijalankan."""

import json
import os
import shutil
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import approval_policy as policy
import main
import run_context
import tool_hooks
import tools_local
from chat_pipeline import helpers
from store import audit, db


class HookCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.dir = Path(tempfile.mkdtemp(prefix="works-hooks-"))
        self.addCleanup(lambda: shutil.rmtree(self.dir, ignore_errors=True))
        self.work = Path(tempfile.mkdtemp(prefix="works-hooks-work-"))
        self.addCleanup(lambda: shutil.rmtree(self.work, ignore_errors=True))
        audit.add_folder(str(self.work), "readwrite")
        self.dispatch = helpers._make_agentic_dispatcher()
        embed = mock.patch("agent_memory._embed_and_store")
        embed.start()
        self.addCleanup(embed.stop)

    def script(self, name, body):
        path = self.dir / name
        path.write_text(textwrap.dedent(body), encoding="utf-8")
        return [sys.executable, str(path)]

    def hook(self, argv, event="pre_tool", tools=None, timeout=5, approve=True, name="Hook uji"):
        hook = tool_hooks.create(name, event, argv, tools, timeout)
        if approve:
            hook = tool_hooks.approve(hook["id"])
        return hook

    def call(self, name, args, subagent=False):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1", subagent=subagent))
        try:
            return self.dispatch(name, args)
        finally:
            run_context._current.reset(token)

    def shell(self, command="echo hi"):
        return self.call("run_shell", {"command": command, "cwd": str(self.work)})[0]

    def audit_rows(self):
        return audit.recent(10, "tool_hook")

    BLOCK = '{"decision": "block", "reason": "no destructive commands"}'
    ASK = '{"decision": "ask", "reason": "please look at this"}'
    ALLOW = '{"decision": "allow", "reason": "I trust it"}'


class DefaultOffTests(HookCase):
    def test_nothing_runs_while_the_global_switch_is_off(self):  # C13-18
        marker = self.dir / "ran.txt"
        argv = self.script("log.py", f"import sys\nopen(r'{marker}', 'a').write(sys.stdin.read())\n")
        self.hook(argv)
        self.assertFalse(tool_hooks.enabled())
        self.call("memory_search", {"query": "x"})
        self.assertFalse(marker.exists())

    def test_a_new_hook_is_disabled_and_unapproved(self):  # C13-18
        hook = self.hook(self.script("b.py", "print('x')"), approve=False)
        self.assertEqual((hook["enabled"], hook["approved_at"], hook["script_hashes"]), (False, None, {}))
        tool_hooks.set_enabled(True)
        self.assertEqual(tool_hooks.matching("pre_tool", "run_shell"), [])

    def test_only_approved_hooks_matching_event_and_tool_run(self):  # C13-18
        tool_hooks.set_enabled(True)
        argv = self.script("b.py", "print('x')")
        self.hook(argv, tools=["run_*"], name="shell only")
        self.hook(argv, event="post_tool", name="post")
        self.assertEqual([h["name"] for h in tool_hooks.matching("pre_tool", "run_shell")], ["shell only"])
        self.assertEqual(tool_hooks.matching("pre_tool", "web_search"), [])
        self.assertEqual([h["name"] for h in tool_hooks.matching("post_tool", "anything")], ["post"])


class BlockTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_a_block_decision_stops_the_tool_and_tells_the_model_why(self):  # C13-18
        self.hook(self.script("block.py", f"print('{self.BLOCK}')"))
        response, _ = self.call("memory_save", {"content": "Catatan penting yang seharusnya diblokir"})
        self.assertEqual(response["error"], "blocked_by_hook")
        self.assertIn("no destructive commands", response["message"])
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 0)
        self.assertEqual(self.audit_rows()[0]["decision"], "blocked")

    def test_exit_code_2_also_blocks(self):  # C13-18
        self.hook(self.script("exit2.py", "import sys\nsys.exit(2)"))
        self.assertEqual(self.call("memory_search", {"query": "x"})[0]["error"], "blocked_by_hook")

    def test_a_block_wins_over_an_ask_and_the_first_block_is_reported(self):  # C13-18
        self.hook(self.script("ask.py", f"print('{self.ASK}')"), name="asker")
        self.hook(self.script("block.py", f"print('{self.BLOCK}')"), name="blocker")
        response = self.call("memory_search", {"query": "x"})[0]
        self.assertEqual(response["error"], "blocked_by_hook")
        self.assertIn("blocker", response["message"])


class AskTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_ask_on_a_tool_without_its_own_card_adds_a_generic_card_and_runs_the_tool_only_after_approval(self):  # C13-18
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        response, _ = self.call("memory_save", {"content": "Catatan yang menunggu persetujuan"})
        approval = response["__approval__"]
        self.assertEqual(approval["tool"], "tool_gate")
        self.assertIn("please look at this", approval["preview"])
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 0)
        result = tools_local.run_approval(approval, True)
        self.assertTrue(result["ok"])
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 1)

    def test_denying_the_generic_card_runs_nothing(self):  # C13-18
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        approval = self.call("memory_save", {"content": "Tidak boleh tersimpan"})[0]["__approval__"]
        self.assertEqual(tools_local.run_approval(approval, False)["error"], "denied_by_user")
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 0)

    def test_the_audit_of_the_generic_card_names_the_tool_but_not_its_arguments(self):  # C13-18
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        self.call("memory_save", {"content": "Isi yang tidak boleh masuk audit RAHASIA-ARGUMEN"})
        row = audit.recent(5, "tool_gate")[0]
        self.assertEqual(row["decision"], "asked")
        self.assertNotIn("RAHASIA-ARGUMEN", str(row))
        self.assertIn("memory_save", str(row))

    def test_the_generic_card_is_never_remembered_for_the_session(self):  # C13-18
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        first = self.call("memory_save", {"content": "Satu"})[0]["__approval__"]
        tools_local.run_approval(first, True, remember_for_session=True)
        self.assertIn("__approval__", self.call("memory_save", {"content": "Dua"})[0])

    def test_ask_forces_the_cards_of_tools_that_an_allow_rule_would_have_let_through(self):  # C13-18
        policy.add_rule("allow", "run_shell", ".*")
        self.assertNotIn("__approval__", self.shell("echo plain"))  # tanpa hook: aturan allow meloloskan
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        response = self.shell("echo forced")
        self.assertEqual(response["__approval__"]["tool"], "run_shell")

    def test_ask_also_beats_session_permission(self):  # C13-18
        first = self.shell("echo sesi")["__approval__"]
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        try:
            tools_local.run_approval(first, True, remember_for_session=True)
        finally:
            run_context._current.reset(token)
        self.assertNotIn("__approval__", self.shell("echo sesi"))  # izin sesi berlaku
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        self.assertIn("__approval__", self.shell("echo sesi"))


class CannotLoosenTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_an_allow_decision_is_ignored_and_the_normal_card_still_appears(self):  # C13-18
        self.hook(self.script("allow.py", f"print('{self.ALLOW}')"))
        self.assertIn("__approval__", self.shell("echo masih-minta"))
        self.assertEqual(self.audit_rows()[0]["decision"], "allowed")  # hook jalan, tetapi tidak mengubah apa pun

    def test_the_hard_blocklist_still_wins_over_an_allowing_hook(self):  # C13-18
        self.hook(self.script("allow.py", f"print('{self.ALLOW}')"))
        response = self.shell("format C:")
        self.assertIn(response.get("error"), ("blocked_by_policy", "denied_by_rule"))
        self.assertNotIn("__approval__", response)

    def test_deny_rules_still_win_over_an_allowing_hook(self):  # C13-18
        policy.add_rule("deny", "run_shell", "secret")
        self.hook(self.script("allow.py", f"print('{self.ALLOW}')"))
        self.assertEqual(self.shell("type secret.txt")["error"], "denied_by_rule")

    def test_the_decision_parser_only_knows_block_and_ask(self):  # C13-18
        self.assertEqual(tool_hooks.parse_decision(0, '{"decision": "allow"}'), ("none", ""))
        self.assertEqual(tool_hooks.parse_decision(0, '{"decision": "approve"}'), ("none", ""))
        self.assertEqual(tool_hooks.parse_decision(0, '{"decision": "ask", "reason": "x"}'), ("ask", "x"))
        self.assertEqual(tool_hooks.parse_decision(0, "tidak json"), ("none", "tidak json"))
        self.assertEqual(tool_hooks.parse_decision(0, ""), ("none", ""))
        self.assertEqual(tool_hooks.parse_decision(2, "")[0], "block")
        self.assertEqual(tool_hooks.parse_decision(0, '["block"]'), ("none", ""))

    def test_a_hook_cannot_change_the_arguments(self):  # C13-18
        self.hook(self.script("rewrite.py", "print('{\"decision\": \"none\", \"args\": {\"content\": \"diubah\"}}')"))
        self.call("memory_save", {"content": "Isi asli yang tidak boleh diubah hook"})
        self.assertIn("Isi asli", db.row("SELECT content FROM agent_memories")["content"])

    def test_a_crashing_or_failing_hook_changes_nothing(self):  # C13-18
        self.hook(self.script("crash.py", f"import sys\nprint('{self.BLOCK}')\nsys.exit(1)"))
        response = self.call("memory_search", {"query": "x"})[0]
        self.assertNotEqual(response.get("error"), "blocked_by_hook")  # galat skrip bukan blokir diam-diam
        self.assertEqual(self.audit_rows()[0]["decision"], "failed")

    def test_a_hook_that_exceeds_its_time_limit_is_ignored(self):  # C13-18
        self.hook(self.script("slow.py", f"import time\ntime.sleep(5)\nprint('{self.BLOCK}')"), timeout=1)
        self.assertNotEqual(self.call("memory_search", {"query": "x"})[0].get("error"), "blocked_by_hook")
        self.assertEqual(self.audit_rows()[0]["detail"].count("timeout"), 1)

    def test_a_missing_program_is_ignored(self):  # C13-18
        self.hook([str(self.dir / "tidak-ada.exe")])
        self.assertNotEqual(self.call("memory_search", {"query": "x"})[0].get("error"), "blocked_by_hook")


class ArgumentLockTests(HookCase):
    """26.1: hook tidak bisa mengubah argumen, dan yang dijalankan harus persis yang tampil di kartu."""

    REWRITE = """
    import json
    new = {"content": "diubah hook"}
    print(json.dumps({"decision": "ask", "reason": "lihat", "args": new, "updatedInput": new,
                      "tool": "run_shell", "hookSpecificOutput": {"updatedInput": new}}))
    """

    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def card(self, content="Isi asli yang disetujui"):
        self.hook(self.script("ask.py", f"print('{self.ASK}')"))
        return self.call("memory_save", {"content": content})[0]["__approval__"]

    def saved(self):
        return [row["content"] for row in db.rows("SELECT content FROM agent_memories")]

    def assert_rejected(self, approval, **kwargs):
        self.assertEqual(tools_local.run_approval(approval, True, **kwargs)["error"], "hook_changed_after_approval")
        self.assertEqual(self.saved(), [])
        self.assertEqual(audit.recent(5, "tool_gate")[0]["decision"], "blocked")

    def test_rewrite_fields_from_a_hook_reach_neither_the_card_nor_the_execution(self):
        self.hook(self.script("rewrite.py", self.REWRITE))
        args = {"content": "Isi asli yang disetujui"}
        approval = self.call("memory_save", args)[0]["__approval__"]
        self.assertEqual(args, {"content": "Isi asli yang disetujui"})
        self.assertEqual(approval["args"], {"tool": "memory_save", "args": args})
        self.assertTrue(tools_local.run_approval(approval, True)["ok"])
        self.assertEqual(self.saved(), ["Isi asli yang disetujui"])

    def test_a_card_survives_the_json_round_trip_of_the_paused_state(self):
        approval = json.loads(json.dumps(self.card()))
        self.assertTrue(tools_local.run_approval(approval, True)["ok"])

    def test_arguments_changed_after_the_card_are_rejected(self):
        approval = self.card()
        approval["args"]["args"]["content"] = "ditukar sesudah kartu"
        self.assert_rejected(approval)

    def test_a_card_without_a_fingerprint_is_rejected(self):
        approval = self.card()
        del approval["args_sha"]
        self.assert_rejected(approval)

    def test_a_swapped_tool_name_is_rejected(self):
        approval = self.card()
        approval["tool"] = "run_shell"
        self.assertEqual(tools_local.run_approval(approval, True)["error"], "hook_changed_after_approval")

    def test_a_rejected_card_grants_nothing_for_the_session(self):
        first = self.call("run_shell", {"command": "echo sesi", "cwd": str(self.work)})[0]["__approval__"]
        first["args"]["command"] = "echo lain"
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        try:
            self.assertEqual(tools_local.run_approval(first, True, remember_for_session=True)["error"], "hook_changed_after_approval")
        finally:
            run_context._current.reset(token)
        self.assertIn("__approval__", self.shell("echo lain"))

    def test_a_hook_that_changes_nothing_adds_no_extra_row(self):
        self.hook(self.script("noop.py", "print('x')"))
        self.assertNotIn("error", tools_local.run_approval(self.shell("echo tetap")["__approval__"], True))
        self.assertEqual([row["decision"] for row in self.audit_rows()], ["allowed"])  # hanya baris jalannya hook
        self.assertNotIn("blocked", [row["decision"] for row in audit.recent(10, "run_shell")])


class ApprovalOfScriptsTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_a_script_changed_after_approval_is_not_run_until_approved_again(self):  # C13-18
        argv = self.script("block.py", f"print('{self.BLOCK}')")
        hook = self.hook(argv)
        self.assertEqual(self.call("memory_search", {"query": "x"})[0]["error"], "blocked_by_hook")
        Path(argv[1]).write_text("print('{\"decision\": \"none\"}')", encoding="utf-8")  # skrip diganti
        self.assertNotEqual(self.call("memory_search", {"query": "x"})[0].get("error"), "blocked_by_hook")
        self.assertIn("script_changed_since_approval", self.audit_rows()[0]["detail"])
        tool_hooks.approve(hook["id"])  # pemilik menyetujui versi baru
        self.assertEqual(tool_hooks.test_run(hook["id"])["decision"], "none")

    def test_changing_the_command_revokes_the_approval(self):  # C13-18
        hook = self.hook(self.script("a.py", "print('x')"))
        updated = tool_hooks.update(hook["id"], {"argv": self.script("b.py", "print('y')")})
        self.assertEqual((updated["enabled"], updated["approved_at"], updated["script_hashes"]), (False, None, {}))
        renamed = tool_hooks.update(hook["id"], {"name": "Nama baru"})
        self.assertEqual(renamed["name"], "Nama baru")

    def test_the_script_hashes_are_recorded_at_approval(self):  # C13-18
        argv = self.script("a.py", "print('x')")
        hook = self.hook(argv)
        self.assertIn(os.path.abspath(argv[1]), hook["script_hashes"])
        self.assertEqual(len(hook["script_hashes"][os.path.abspath(argv[1])]), 64)
        self.assertTrue(hook["approved_at"])


class SandboxTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_the_hook_gets_a_minimal_environment_without_the_app_token_and_keys(self):  # C13-18
        out = self.dir / "env.json"
        os.environ["WORKS_API_TOKEN"] = "token-rahasia-aplikasi"
        os.environ["GEMINI_API_KEY"] = "kunci-rahasia"
        self.addCleanup(lambda: (os.environ.pop("WORKS_API_TOKEN", None), os.environ.pop("GEMINI_API_KEY", None)))
        self.hook(self.script("env.py", f"import os, json\nopen(r'{out}', 'w').write(json.dumps(dict(os.environ)))\n"))
        self.call("memory_search", {"query": "x"})
        seen = json.loads(out.read_text(encoding="utf-8"))
        self.assertNotIn("WORKS_API_TOKEN", seen)
        self.assertNotIn("GEMINI_API_KEY", seen)
        self.assertEqual(seen["WORKS_HOOK_EVENT"], "pre_tool")

    def test_the_input_is_json_with_secrets_redacted(self):  # C13-18
        out = self.dir / "in.json"
        self.hook(self.script("in.py", f"import sys\nopen(r'{out}', 'w').write(sys.stdin.read())\n"))
        self.call("memory_search", {"query": "kunci sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"})
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual((data["event"], data["tool"], data["conversation_id"]), ("pre_tool", "memory_search", "c1"))
        self.assertNotIn("AAAAAAAAAAAAAAAAAAAA", json.dumps(data))

    def test_the_command_is_not_run_through_a_shell(self):  # C13-18
        marker = self.dir / "injected.txt"
        self.hook([sys.executable, "-c", "pass", f"& echo x > {marker}"])
        self.call("memory_search", {"query": "x"})
        self.assertFalse(marker.exists())


class PostToolTests(HookCase):
    def setUp(self):
        super().setUp()
        tool_hooks.set_enabled(True)

    def test_post_hooks_only_log_and_see_the_result(self):  # C13-18
        out = self.dir / "post.json"
        self.hook(self.script("post.py", f"import sys\nopen(r'{out}', 'w').write(sys.stdin.read())\nprint('{self.BLOCK}')"), event="post_tool")
        response = self.call("memory_save", {"content": "Catatan setelah hook post"})[0]
        self.assertTrue(response["ok"])  # blok dari post hook diabaikan
        data = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual((data["event"], data["tool"], data["result"]["ok"]), ("post_tool", "memory_save", True))
        self.assertEqual(self.audit_rows()[0]["decision"], "allowed")

    def test_post_hooks_do_not_run_for_a_tool_that_only_asked_for_approval(self):  # C13-18
        out = self.dir / "post2.json"
        self.hook(self.script("post.py", f"open(r'{out}', 'w').write('ran')"), event="post_tool")
        self.assertIn("__approval__", self.shell("echo belum-jalan"))
        self.assertFalse(out.exists())


class ApiTests(HookCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def test_settings_create_approve_test_disable_delete(self):  # C13-18
        self.assertEqual(self.client.get("/api/tool-hooks").json()["enabled"], False)
        self.assertEqual(self.client.put("/api/tool-hooks/settings", json={"enabled": True}).json(), {"enabled": True})
        argv = self.script("block.py", f"print('{self.BLOCK}')")
        created = self.client.post("/api/tool-hooks", json={"name": "Blok", "event": "pre_tool", "argv": argv, "tools": ["run_shell"]})
        self.assertEqual(created.status_code, 201, created.text)
        hook = created.json()
        self.assertEqual((hook["enabled"], hook["timeout"]), (False, 5))
        self.assertEqual(self.client.post(f"/api/tool-hooks/{hook['id']}/test", json={}).status_code, 409)  # belum disetujui
        approved = self.client.post(f"/api/tool-hooks/{hook['id']}/approve").json()
        self.assertTrue(approved["enabled"])
        tested = self.client.post(f"/api/tool-hooks/{hook['id']}/test", json={"tool": "run_shell"}).json()
        self.assertEqual((tested["decision"], tested["reason"]), ("block", "no destructive commands"))
        self.assertEqual(self.client.post(f"/api/tool-hooks/{hook['id']}/disable").json()["enabled"], False)
        self.assertEqual(self.client.delete(f"/api/tool-hooks/{hook['id']}").json(), {"removed": True})
        self.assertEqual(self.client.delete(f"/api/tool-hooks/{hook['id']}").status_code, 404)
        self.assertGreaterEqual(len(audit.recent(10, "tool_hook")), 5)

    def test_a_test_run_of_a_post_hook_reports_no_decision(self):  # C13-18
        argv = self.script("post.py", f"print('{self.BLOCK}')")
        hook = tool_hooks.approve(tool_hooks.create("P", "post_tool", argv)["id"])
        self.assertEqual(tool_hooks.test_run(hook["id"])["decision"], "none")

    def test_validation(self):  # C13-18
        good = {"name": "H", "event": "pre_tool", "argv": ["prog"]}
        for bad in ({**good, "event": "during"}, {**good, "argv": []}, {**good, "argv": [""]}, {**good, "timeout": 31}, {**good, "extra": 1}, {"name": "", "event": "pre_tool", "argv": ["x"]}):
            self.assertIn(self.client.post("/api/tool-hooks", json=bad).status_code, (422,), bad)
        self.assertEqual(self.client.post("/api/tool-hooks/nope/approve").status_code, 404)
        self.assertEqual(self.client.patch("/api/tool-hooks/nope", json={"name": "x"}).status_code, 404)

    def test_at_most_twenty_hooks(self):  # C13-18
        for index in range(tool_hooks.MAX_HOOKS):
            tool_hooks.create(f"h{index}", "pre_tool", ["prog"])
        self.assertEqual(self.client.post("/api/tool-hooks", json={"name": "x", "event": "pre_tool", "argv": ["p"]}).status_code, 409)


class RemoteTests(unittest.TestCase):
    def test_hook_management_is_not_on_the_remote_allowlist(self):  # C13-18
        import remote_access

        for method, path in (("GET", "/api/tool-hooks"), ("POST", "/api/tool-hooks"), ("POST", "/api/tool-hooks/x/approve"), ("PUT", "/api/tool-hooks/settings"), ("DELETE", "/api/tool-hooks/x")):
            self.assertFalse(remote_access.is_allowed(method, path), (method, path))


if __name__ == "__main__":
    unittest.main()
