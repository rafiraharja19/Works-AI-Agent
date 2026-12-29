"""Paritas daftar tool (15.13-a): tool baru harus didaftarkan di setiap daftar yang menjaganya, kalau tidak tes ini gagal.

Daftar yang dijaga: ``supervisor.pipeline.BUILTIN_TOOL_NAMES`` (nama yang tidak boleh diambil tool buatan agent) dan ``subagents``
(``STATIC_TOOLS`` dapat dipilih, ``NOT_SELECTABLE`` terkunci). Supervisor dilarang mengimpor ``tools_*`` (aturan batas), jadi daftarnya statis dan
kesesuaiannya dijaga di sini.
"""

from __future__ import annotations

import unittest

import artifact_tools
import bot_kickoff
import tools_bot_items
import calc_tool
import mcp_manager
import chat_file_memory
import subagents
import tools_ask_user_question
import tools_calculator
import tools_local
import tools_memory
import tools_open
from agent_context import lookup
import tools_reminders
import tools_schedule
import tools_send
import tools_skills
import tools_todo
import tool_registry
import tools_coding_agent
import tools_execute_code
import tools_capabilities
import tools_plugins
import tools_subagent_profiles
import tools_browser
import tools_vault
import tools_web_search
from supervisor import gates, pipeline

# Nama yang bukan deklarasi tool tetapi tetap dicadangkan (nama untuk kartu persetujuan/audit).
RESERVED_EXTRA = set(tool_registry.names(tool_registry.RESERVED))
# Tool yang sengaja TIDAK ada di katalog subagent (bukan terkunci, hanya tidak ditawarkan). Tool baru harus diputuskan: masuk
# ``STATIC_TOOLS``, ``NOT_SELECTABLE``, atau ditambahkan di sini dengan sadar.
SUBAGENT_UNLISTED = set(tool_registry.names(tool_registry.UNLISTED))


def declared_names() -> set[str]:
    tools = [
        tools_local.LOCAL_TOOL, tools_memory.MEMORY_TOOL, tools_skills.SKILL_TOOL, tools_todo.TODO_TOOL, tools_schedule.SCHEDULE_TOOL, tools_send.SEND_TOOL,
        tools_web_search.WEB_SEARCH_TOOL, tools_calculator.CALCULATOR_TOOL, tools_ask_user_question.ASK_USER_QUESTION_TOOL, chat_file_memory.OPEN_FILE_TOOL,
        calc_tool.CALC_TOOL, tools_reminders.PERSONAL_REMINDERS_TOOL, tools_coding_agent.CODING_AGENT_TOOL, tools_vault.VAULT_TOOL, tools_browser.BROWSER_TOOL, bot_kickoff.PROPOSE_BOT_CONFIG_TOOL, bot_kickoff.PROPOSE_BOT_TOOL, tools_bot_items.BOT_ITEM_TOOL, mcp_manager.META_TOOL, tools_execute_code.EXECUTE_CODE_TOOL, tools_plugins.PLUGINS_TOOL, tools_subagent_profiles.PROPOSE_SUBAGENT_PROFILE_TOOL, tools_capabilities.CAPABILITIES_TOOL, tools_open.OPEN_TOOL, lookup.FIND_TOOL, lookup.USE_TOOL,
    ]
    names = {declaration.name for tool in tools for declaration in tool.function_declarations}
    names.add(subagents.DELEGATE_DECL_BASE.name)
    names |= set(artifact_tools.RENDER_TOOL_NAMES)
    return names


class ToolInventoryTests(unittest.TestCase):
    def test_every_declared_tool_is_reserved_against_authored_tools(self) -> None:
        missing = declared_names() - pipeline.BUILTIN_TOOL_NAMES
        self.assertEqual(sorted(missing), [], "tool baru wajib masuk supervisor/pipeline.BUILTIN_TOOL_NAMES")

    def test_reserved_names_are_real_tools(self) -> None:
        phantom = pipeline.BUILTIN_TOOL_NAMES - declared_names() - RESERVED_EXTRA
        self.assertEqual(sorted(phantom), [], "BUILTIN_TOOL_NAMES memuat nama yang bukan tool")

    def test_subagent_lists_only_name_real_tools(self) -> None:
        declared = declared_names()
        self.assertEqual(sorted(set(subagents.STATIC_TOOLS) - declared), [])
        locked = {name for name in subagents.NOT_SELECTABLE if name != "render_*"}
        self.assertEqual(sorted(locked - declared), [])

    def test_every_declared_tool_has_a_subagent_decision(self) -> None:
        decided = set(subagents.STATIC_TOOLS) | set(subagents.NOT_SELECTABLE) | SUBAGENT_UNLISTED | set(artifact_tools.RENDER_TOOL_NAMES)
        self.assertEqual(sorted(declared_names() - decided), [], "tool baru perlu keputusan subagent")
        self.assertEqual(sorted(SUBAGENT_UNLISTED - declared_names()), [])

    def test_unlisted_tools_are_not_selectable_by_subagents(self) -> None:
        self.assertEqual(sorted(SUBAGENT_UNLISTED & set(subagents.STATIC_TOOLS)), [])
        self.assertEqual(sorted(SUBAGENT_UNLISTED & set(subagents.NOT_SELECTABLE)), [])

    def test_registry_is_the_single_source_for_every_derived_list(self) -> None:
        self.assertEqual(pipeline.BUILTIN_TOOL_NAMES, tool_registry.all_names())
        self.assertEqual(sorted(set(subagents.STATIC_TOOLS) ^ tool_registry.names(tool_registry.SELECTABLE)), [], "STATIC_TOOLS dan registri harus sama")
        self.assertEqual(subagents.NOT_SELECTABLE, tool_registry.locked_reasons())
        roles = [name for name in tool_registry.names(tool_registry.SELECTABLE) | tool_registry.names(tool_registry.LOCKED) | tool_registry.names(tool_registry.UNLISTED) | tool_registry.names(tool_registry.RESERVED)]
        self.assertEqual(len(roles), len(set(roles)), "satu nama hanya boleh punya satu peran")

    def test_authored_tool_cannot_take_a_builtin_name(self) -> None:
        for name in ("todo", "edit", "calculate", "delegate"):
            self.assertFalse(gates.gate_name(name, pipeline.BUILTIN_TOOL_NAMES).passed, name)


if __name__ == "__main__":
    unittest.main()
