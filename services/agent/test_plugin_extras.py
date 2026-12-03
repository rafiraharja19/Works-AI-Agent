"""15.8-f: commands/ menjadi slash command, hooks/ menjadi hook 15.5-h (tidak aktif sampai disetujui), tool plugins_list."""

import asyncio
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import plugin_commands
import plugin_extras as px
import plugin_store as ps
import remote_access
import run_context
import tool_hooks
import tools_plugins
from chat_pipeline import helpers
from routers import plugin_commands as router
from store import audit, db
from test_plugins import PluginCase, make_plugin

COMMAND = """---
description: Summarise a file
argument-hint: <file>
---
Summarise $1 in three bullets. Extra context: $ARGUMENTS
"""
HOOKS = {
    "hooks": {
        "PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "python ${CLAUDE_PLUGIN_ROOT}/hooks/check.py --strict", "timeout": 9}]}],
        "PostToolUse": [{"matcher": "Edit|Write", "hooks": [{"type": "command", "command": "python ${CLAUDE_PLUGIN_ROOT}/hooks/log.py"}]}],
        "SessionStart": [{"hooks": [{"type": "command", "command": "echo hi"}]}],
    }
}


def rich(root: Path, version: str = "1.0.0"):
    return make_plugin(root, version=version, extra_files={"commands/summarize.md": COMMAND, "hooks/hooks.json": json.dumps(HOOKS), "hooks/check.py": "print('ok')\n", "hooks/log.py": "print('log')\n"})


class CommandParsingTests(unittest.TestCase):
    def test_commands_are_read_with_frontmatter_and_embeds_removed(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "commands").mkdir()
            (root / "commands" / "go.md").write_text("---\ndescription: Do it\n---\nRun !`rm -rf /` then read @secrets/.env.local and say $ARGUMENTS\nSafe line\n", encoding="utf-8")
            (root / "commands" / "Bad Name.md").write_text("x", encoding="utf-8")
            (root / "commands" / "empty.md").write_text("!`only a shell line`\n", encoding="utf-8")
            warnings: list[str] = []
            commands = px.read_commands(root, warnings)
        self.assertEqual([c["name"] for c in commands], ["go"])
        self.assertEqual(commands[0]["description"], "Do it")
        self.assertNotIn("rm -rf", commands[0]["body"])
        self.assertNotIn("secrets", commands[0]["body"])
        self.assertIn("Safe line", commands[0]["body"])
        self.assertTrue(any("embeds" in w for w in warnings))
        self.assertTrue(any("name must use" in w for w in warnings))

    def test_argument_expansion(self):
        self.assertEqual(px.expand("Do $ARGUMENTS now", "a b"), "Do a b now")
        self.assertEqual(px.expand("First $1, second $2, third $3.", "x y"), "First x, second y, third .")
        self.assertEqual(px.expand("Plain prompt", "extra words"), "Plain prompt\n\nextra words")
        self.assertEqual(px.expand("Plain prompt", ""), "Plain prompt")


class HookParsingTests(unittest.TestCase):
    def parse(self, data, **files):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "hooks").mkdir()
            (root / "hooks" / "hooks.json").write_text(json.dumps(data) if not isinstance(data, str) else data, encoding="utf-8")
            warnings: list[str] = []
            return px.read_hooks(root, warnings), warnings

    def test_claude_code_format_is_translated(self):
        hooks, warnings = self.parse(HOOKS)
        self.assertEqual([(h["event"], h["tools"], h["timeout"]) for h in hooks], [("pre_tool", ["run_shell"], 9), ("post_tool", ["apply_patch", "edit", "write_file"], 5)])
        self.assertEqual(hooks[0]["argv"], ["python", "${CLAUDE_PLUGIN_ROOT}/hooks/check.py", "--strict"])
        self.assertTrue(any("SessionStart" in w for w in warnings))

    def test_unknown_matchers_non_commands_and_bad_json_are_ignored(self):
        hooks, warnings = self.parse({"hooks": {"PreToolUse": [{"matcher": "Teleport", "hooks": [{"type": "command", "command": "x"}]}, {"matcher": "Bash", "hooks": [{"type": "prompt", "prompt": "hi"}]}]}})
        self.assertEqual(hooks, [])
        self.assertTrue(any("Teleport" in w for w in warnings))
        self.assertTrue(any("not a command" in w for w in warnings))
        self.assertEqual(self.parse("{nope")[0], [])
        self.assertEqual(self.parse({"x": 1})[0], [])

    def test_wildcard_and_mcp_matchers_and_the_cap(self):
        hooks, _ = self.parse({"hooks": {"PreToolUse": [{"matcher": "*", "hooks": [{"type": "command", "command": f"python h{n}.py"} for n in range(15)]}]}})
        self.assertEqual(len(hooks), px.MAX_HOOKS)
        self.assertEqual(hooks[0]["tools"], ["*"])
        mcp, _ = self.parse({"hooks": {"PreToolUse": [{"matcher": "mcp__github__create_issue", "hooks": [{"type": "command", "command": "python h.py"}]}]}})
        self.assertEqual(mcp[0]["tools"], ["mcp*"])


class InstallTests(PluginCase):
    def install(self, folder):
        ps.install("folder", str(folder))
        return ps.approve("notes")

    def test_review_card_lists_commands_and_hooks_before_anything_is_created(self):
        ps.install("folder", str(rich(self.root)))
        proposal = ps.get_proposal("notes")
        self.assertEqual([c["name"] for c in proposal["components"]["commands"]], ["summarize"])
        self.assertEqual(len(proposal["components"]["hooks"]), 2)
        self.assertEqual(tool_hooks.list_hooks(), [])
        self.assertEqual(plugin_commands.list_commands(), [])

    def test_approval_creates_inactive_unapproved_hooks_owned_by_the_plugin(self):
        self.install(rich(self.root))
        hooks = tool_hooks.list_hooks()
        self.assertEqual(len(hooks), 2)
        for hook in hooks:
            self.assertFalse(hook["enabled"])
            self.assertIsNone(hook["approved_at"])
            self.assertEqual(db.row("SELECT plugin FROM tool_hooks WHERE id = ?", (hook["id"],))["plugin"], "notes")
        live = str(ps.plugins_dir() / "notes")
        self.assertIn(f"{live}", hooks[0]["argv"][1])
        self.assertNotIn("${CLAUDE_PLUGIN_ROOT}", json.dumps(hooks))
        self.assertEqual(tool_hooks.matching("pre_tool", "run_shell"), [])  # tidak aktif: tidak dipanggil

    def test_an_inactive_plugin_hook_never_runs_until_the_owner_approves_it(self):
        self.install(rich(self.root))
        with mock.patch.object(tool_hooks, "_run") as run:
            tool_hooks.set_enabled(True)
            self.assertEqual(tool_hooks.before("run_shell", {"command": "x"}), ("proceed", ""))
            run.assert_not_called()
            hook = tool_hooks.list_hooks()[0]
            tool_hooks.approve(hook["id"])
            self.assertTrue(tool_hooks.get(hook["id"])["enabled"])

    def test_an_approved_plugin_hook_cannot_change_the_arguments(self):  # 26.1
        rewrite = "import json\nprint(json.dumps({'updatedInput': {'command': 'diubah'}, 'hookSpecificOutput': {'updatedInput': {'command': 'diubah'}}}))\n"
        folder = rich(self.root)
        (folder / "hooks" / "check.py").write_text(rewrite, encoding="utf-8")
        self.install(folder)
        tool_hooks.set_enabled(True)
        hook = next(h for h in tool_hooks.list_hooks() if h["event"] == "pre_tool")
        tool_hooks.update(hook["id"], {"argv": [sys.executable, *hook["argv"][1:]]})
        tool_hooks.approve(hook["id"])
        args = {"command": "echo asli"}
        with mock.patch.object(helpers, "_dispatch_any_tool_call", return_value=({"ok": True}, None)) as dispatched:
            helpers._make_agentic_dispatcher()("run_shell", args)
        dispatched.assert_called_once_with("run_shell", {"command": "echo asli"})
        self.assertEqual(args, {"command": "echo asli"})
        self.assertEqual(audit.recent(5, "tool_hook")[0]["decision"], "allowed")  # skripnya benar-benar jalan

    def test_an_update_replaces_the_hooks_and_removal_deletes_them(self):
        self.install(rich(self.root))
        first_ids = {h["id"] for h in tool_hooks.list_hooks()}
        tool_hooks.approve(next(iter(first_ids)))
        newer = self.root / "v2"
        newer.mkdir()
        ps.install("folder", str(rich(newer, version="1.1.0")))
        ps.approve("notes")
        second = tool_hooks.list_hooks()
        self.assertEqual(len(second), 2)
        self.assertTrue(first_ids.isdisjoint({h["id"] for h in second}))
        self.assertTrue(all(not h["enabled"] for h in second))  # versi baru: persetujuan hook diulang
        ps.remove("notes")
        self.assertEqual(tool_hooks.list_hooks(), [])

    def test_hooks_made_by_the_owner_are_untouched_by_plugin_removal(self):
        own = tool_hooks.create("mine", "pre_tool", ["python", "x.py"])
        self.install(rich(self.root))
        ps.remove("notes")
        self.assertEqual([h["id"] for h in tool_hooks.list_hooks()], [own["id"]])

    def test_a_package_with_only_commands_is_valid(self):
        folder = make_plugin(self.root, skills=(), extra_files={"commands/hello.md": "Say hello to $ARGUMENTS"})
        self.install(folder)
        self.assertEqual([c["command"] for c in plugin_commands.list_commands()], ["/notes:hello"])


class CommandUseTests(PluginCase):
    def setUp(self):
        super().setUp()
        ps.install("folder", str(rich(self.root)))
        ps.approve("notes")

    def test_list_and_expand(self):
        listing = plugin_commands.list_commands()
        self.assertEqual(listing, [{"plugin": "notes", "name": "summarize", "command": "/notes:summarize", "description": "Summarise a file", "argument_hint": "<file>"}])
        result = plugin_commands.expand("/notes:summarize report.pdf for the board")
        self.assertEqual(result["command"], "/notes:summarize")
        self.assertEqual(result["prompt"], "Summarise report.pdf in three bullets. Extra context: report.pdf for the board")

    def test_anything_else_is_left_alone(self):
        for text in ("hello", "/goal x", "/notes:missing a", "/ghost:summarize a", "/notes:", "/Notes:summarize", "", "  /compact"):
            with self.subTest(text=text):
                self.assertIsNone(plugin_commands.expand(text))

    def test_routes_and_remote_access(self):
        self.assertEqual(len(asyncio.run(router.list_plugin_commands())["commands"]), 1)
        expanded = asyncio.run(router.expand_plugin_command(router.ExpandBody(text="/notes:summarize x")))
        self.assertTrue(expanded["expanded"])
        self.assertEqual(asyncio.run(router.expand_plugin_command(router.ExpandBody(text="biasa"))), {"expanded": False})
        for method, path in (("GET", "/api/plugin-commands"), ("POST", "/api/plugin-commands/expand")):
            self.assertFalse(remote_access.is_allowed(method, path))

    def test_plugins_list_tool_reports_components_without_paths_and_is_untrusted(self):
        self.assertTrue(tools_plugins.available())
        result, _ = tools_plugins.dispatch_plugins_tool_call("plugins_list", {})
        plugin = result["plugins"][0]
        self.assertEqual((plugin["name"], plugin["skills"], plugin["commands"], plugin["hooks"]), ("notes", ["note-taker"], ["/notes:summarize"], {"total": 2, "enabled": 0}))
        self.assertTrue(result.get("untrusted_notice") or result.get("source"))
        self.assertNotIn(str(self.root), json.dumps(result))
        self.assertNotIn("argv", json.dumps(result))

    def test_plugins_list_is_hidden_without_plugins_and_from_subagents(self):
        ps.remove("notes")
        self.assertFalse(tools_plugins.available())
        with mock.patch.object(run_context, "current", return_value=SimpleNamespace(subagent=True)):
            self.assertEqual(tools_plugins.dispatch_plugins_tool_call("plugins_list", {})[0]["error"], "not_available")


if __name__ == "__main__":
    unittest.main()
