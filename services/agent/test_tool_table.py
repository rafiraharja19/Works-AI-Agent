"""31e.3: satu tabel tool (``tool_registry``). Menjaga kontrak konteks agen aturan 7.

1. Setiap tool yang bisa dipanggil punya baris; tanpa baris = tes gagal dan ditolak saat berjalan.
2. Kumpulan nama deklarasi per modul sama dengan kolom ``handler``.
3. Tidak ada modul lain yang menulis sendiri daftar nama tool untuk keputusan izin (pemindaian AST; pengecualian di ``NOT_PERMISSION`` beralasan).
"""

from __future__ import annotations

import ast
import pathlib
import unittest

import tool_registry

ROOT = pathlib.Path(__file__).resolve().parent

# handler -> (modul, atribut) kumpulan nama deklarasinya.
HANDLER_SETS = {
    "calculator": ("tools_calculator", "CALCULATOR_TOOL_NAMES"),
    "open_file": ("chat_file_memory", "OPEN_FILE_TOOL_NAMES"),
    "skills": ("tools_skills", "SKILL_TOOL_NAMES"),
    "memory": ("tools_memory", "MEMORY_TOOL_NAMES"),
    "todo": ("tools_todo", "TODO_TOOL_NAMES"),
    "schedule": ("tools_schedule", "SCHEDULE_TOOL_NAMES"),
    "send": ("tools_send", "SEND_TOOL_NAMES"),
    "coding_agent": ("tools_coding_agent", "CODING_AGENT_TOOL_NAMES"),
    "vault": ("tools_vault", "VAULT_TOOL_NAMES"),
    "execute_code": ("tools_execute_code", "EXECUTE_CODE_TOOL_NAMES"),
    "plugins": ("tools_plugins", "PLUGINS_TOOL_NAMES"),
    "subagent_profile": ("tools_subagent_profiles", "PROPOSE_SUBAGENT_PROFILE_TOOL_NAMES"),
    "bot_item": ("tools_bot_items", "TOOL_NAMES"),
    "bot_config": ("bot_kickoff", "TOOL_NAMES"),
    "capabilities": ("tools_capabilities", "CAPABILITIES_TOOL_NAMES"),
    "browser": ("tools_browser", "BROWSER_TOOL_NAMES"),
    "plan": ("tools_plan", "PLAN_TOOL_NAMES"),
    "side": ("tools_side_chat", "SIDE_TOOL_NAMES"),
    "secret": ("tools_secret", "SECRET_TOOL_NAMES"),
    "connect": ("tools_connect", "CONNECT_TOOL_NAMES"),
}

# (berkas, alasan): daftar nama tool yang tersisa dan BUKAN keputusan izin, atau berada di luar wilayah irisan ini.
NOT_PERMISSION = {
    "artifact_tools.py": "render_* declarations",
    "bot_templates/catalog.py": "bot template content",
    "chat_pipeline/resume_response.py": "outside 31e.3 territory; picks which pending card to redraw",
    "cli_engine/events.py": "engine event kinds",
    "cli_engine/live_cards.py": "card wording",
    "cli_engine/permissions.py": "maps CLI engine calls to Works wording",
    "learning.py": "skill-learning filters",
    "mcp_manager.py": "declares the MCP meta tools",
    "plugin_extras.py": "maps foreign tool names",
    "quality_gate.py": "answer quality check",
    "routers/approvals.py": "API field type",
    "skill_format.py": "names accepted in imported skill files",
    "store/subagents.py": "built-in profile content (store/* belongs to 31e.2)",
    "store/tool_checkpoints.py": "outside 31e.3 territory; checked against the table below",
    "subagents.py": "catalog labels and prompt warnings; checked by test_tool_inventory",
    "tool_activity.py": "UI labels",
    "tool_compress.py": "output compression",
    "tools_memory.py": "declaration set, checked against the table below",
    "tools_reminders.py": "handler map",
    "tools_skills.py": "declaration sets, checked against the table below",
    "tools_vault.py": "declaration set, checked against the table below",
}


def _tool_names() -> set[str]:
    return set(tool_registry.all_names()) | set(tool_registry.TOOLS)


def _literal_lists(path: pathlib.Path, names: set[str]):
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        items = node.elts if isinstance(node, (ast.Set, ast.Tuple, ast.List)) else node.keys if isinstance(node, ast.Dict) else None
        if items and len([i for i in items if isinstance(i, ast.Constant) and i.value in names]) >= 2:
            yield node.lineno


class ToolTableTest(unittest.TestCase):
    def test_every_handler_set_matches_its_rows(self) -> None:
        import importlib

        for handler, (module, attribute) in HANDLER_SETS.items():
            declared = set(getattr(importlib.import_module(module), attribute))
            rows = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == handler}
            self.assertEqual(rows, declared, handler)

    def test_local_and_retry_and_render_sets(self) -> None:
        import artifact_tools
        import tools_local
        from store import tool_checkpoints

        local = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == "local"}
        self.assertEqual(local, tools_local.LOCAL_TOOL_NAMES)
        self.assertEqual(local, set(tool_checkpoints.RETRYABLE))
        self.assertEqual(set(tool_registry.RENDER_TOOL_NAMES), set(artifact_tools.RENDER_TOOL_NAMES))

    def test_reminder_rows_match_the_reminder_dispatcher(self) -> None:
        import tools_reminders

        rows = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == "reminders"}
        self.assertEqual(rows, {d.name for d in tools_reminders.PERSONAL_REMINDERS_TOOL.function_declarations})

    def test_every_handler_has_a_dispatcher(self) -> None:
        from chat_pipeline import helpers

        used = {tool.handler for tool in tool_registry.TOOLS.values() if tool.handler}
        self.assertEqual(used - {"reminders"}, set(helpers._HANDLERS))  # pengingat = jalur cadangan sesudah MCP

    def test_a_name_without_a_row_is_refused(self) -> None:
        from chat_pipeline import helpers

        result, _ = helpers._dispatch_any_tool_call("no_such_tool", {})
        self.assertIn("Unknown tool", result["error"])

    def test_no_other_module_keeps_its_own_permission_list(self) -> None:
        names = _tool_names()
        found = []
        for path in ROOT.rglob("*.py"):
            relative = path.relative_to(ROOT).as_posix()
            if relative.startswith((".venv", "evaluation", "scripts/")) or path.name.startswith("test_") or "/testing/" in relative:
                continue
            if relative == "tool_registry.py" or relative in NOT_PERMISSION:
                continue
            found += [f"{relative}:{line}" for line in _literal_lists(path, names)]
        self.assertEqual(sorted(found), [], "daftar nama tool untuk izin harus diturunkan dari tool_registry")


if __name__ == "__main__":
    unittest.main()
