"""Registri nama tool bawaan (15.12-0): satu tempat untuk memutuskan setiap tool, murni tanpa impor ``tools_*``.

Setiap tool bawaan punya SATU entri dengan salah satu peran:
- ``selectable``: ditawarkan di katalog subagent (tingkat izin dan deskripsinya ada di ``subagents.STATIC_TOOLS``);
- ``locked``: dikunci untuk subagent, dengan alasan yang tampil di GUI;
- ``unlisted``: sengaja tidak ditawarkan ke subagent (bukan terkunci);
- ``reserved``: nama yang bukan deklarasi tool tetapi dicadangkan (kartu persetujuan/audit).

``supervisor/pipeline.BUILTIN_TOOL_NAMES`` (nama yang tidak boleh diambil tool buatan agent) dan ``subagents.NOT_SELECTABLE`` diturunkan dari sini;
``test_tool_inventory`` menjaga bahwa registri sama dengan deklarasi sebenarnya dan dengan ``subagents.STATIC_TOOLS``. Tool baru cukup ditambahkan di sini
(dan di deklarasinya); modul ini sengaja tidak mengimpor ``tools_*``/``subagents``/``chat_pipeline`` agar boleh dibaca supervisor (aturan batas impor).
"""

from __future__ import annotations

SELECTABLE = "selectable"
LOCKED = "locked"
UNLISTED = "unlisted"
RESERVED = "reserved"

# (nama, peran, alasan untuk ``locked``)
_ENTRIES: tuple[tuple[str, str, str], ...] = (
    # dapat dipilih subagent
    *((name, SELECTABLE, "") for name in (
        "web_search", "calculate", "read_file", "list_dir", "search_files", "memory_search", "session_search", "memory_save", "use_skill",
        "write_file", "edit", "apply_patch", "run_shell",
    )),
    # terkunci untuk subagent (alasan tampil di GUI)
    ("move_files", LOCKED, "Bulk moves are only for the main agent (one plan card)."),
    ("cleanup_temp_files", LOCKED, "Cleaning up temporary files is only for the main agent, with your approval."),
    ("delegate", LOCKED, "Subagents cannot create more subagents."),
    ("ask_user_question", LOCKED, "Subagents do not talk to the user directly."),
    ("render_*", LOCKED, "Artifacts and diagrams are only for the main model."),
    ("define_calculation", LOCKED, "Interactive formulas are only for the main model."),
    ("open_file", LOCKED, "Attached files are opened by the main model."),
    ("propose_skill", LOCKED, "Skill proposals only come from the main model."),
    ("about_me_update", LOCKED, "The About me document is only changed by the main model."),
    ("todo", LOCKED, "The task list and progress card are only for the main model."),
    ("schedule_manage", LOCKED, "Scheduled tasks are managed only by the main model, with your approval."),
    ("send_message", LOCKED, "Sending messages to conversations is only done by the main model."),
    ("browser_manage", LOCKED, "The Works browser is configured only by the main model, with your approval."),
    ("coding_agent", LOCKED, "External coding agents are started only by the main model, after your approval."),
    ("tool_search", LOCKED, "The lazy tool catalog is only for the main model."),
    ("tool_describe", LOCKED, "The lazy tool catalog is only for the main model."),
    ("dispatch_action", LOCKED, "The lazy tool catalog is only for the main model."),
    ("execute_code", LOCKED, "Code is run only by the main model, with your approval."),
    ("plugins_list", LOCKED, "The plugin list is only for the main model."),
    ("propose_subagent_profile", LOCKED, "Subagent profile proposals only come from the main model; the owner creates the profile."),
    ("bot_item", LOCKED, "A bot only tracks its own work items; answering them is up to the owner."),
    ("propose_bot_config", LOCKED, "A bot setup is only suggested by the bot itself; the owner approves it."),
    ("propose_bot", LOCKED, "A new bot is only suggested by a bot in its own chat; the owner creates it."),
    ("capabilities_overview", LOCKED, "The capabilities overview is only for the main model."),
    ("vault_list", LOCKED, "The credential vault is only used by the main model."),
    ("vault_fill", LOCKED, "Filling credentials from the vault is only done by the main model, with your approval."),
    ("report_skill_outcome", LOCKED, "Skill outcomes are reported by the main model."),
    # sengaja tidak ditawarkan
    *((name, UNLISTED, "") for name in (
        "process_manage", "read_shell_output", "view_image", "web_extract", "text_to_speech",
        "create_skill", "update_skill", "delete_skill", "skill_requests", "run_skill_script", "find_skill",
        "create_tool", "update_tool", "delete_tool", "list_tools", "run_tool",
        "list_personal_reminders", "get_personal_reminder", "create_personal_reminder", "update_personal_reminder", "complete_personal_reminder", "delete_personal_reminder",
    )),
    # nama dicadangkan yang bukan deklarasi
    ("mcp", RESERVED, ""),
    ("mcp_call", RESERVED, ""),
)

# Nama deklarasi sebenarnya untuk tool ``render_*`` (satu entri ``render_*`` di atas mewakili semuanya di katalog subagent).
RENDER_TOOL_NAMES = ("render_table", "render_chart", "render_quiz", "render_diagram", "render_comparison", "render_options", "render_steps")


# Daftar baca mesin CLI (37.4): satu-satunya tool Works yang jalan tanpa kartu lewat listener sesi. Selain ini berkartu (gagal tertutup).
READ_ONLY: frozenset[str] = frozenset({"web_search", "calculate", "read_file", "list_dir", "search_files", "memory_search", "session_search", "use_skill"})


def names(role: str) -> frozenset[str]:
    return frozenset(name for name, entry_role, _ in _ENTRIES if entry_role == role)


# Satu peta deskripsi bahasa Inggris untuk tool bawaan yang bisa dipilih subagent (B2e): dipakai katalog subagent dan Developer › Tools.
BUILTIN_DESCRIPTIONS: dict[str, str] = {
    "web_search": "Search the web and images.",
    "calculate": "Exact arithmetic.",
    "read_file": "Read a text file in an allowed folder.",
    "list_dir": "List an allowed folder.",
    "search_files": "Search files by name or content in allowed folders.",
    "memory_search": "Search long-term memory.",
    "session_search": "Search past conversations.",
    "memory_save": "Save a memory (audited, at most 5 per task).",
    "use_skill": "Load an approved skill's instructions.",
    "write_file": "Write a file (always asks you first).",
    "edit": "Replace text in a file (always asks you first).",
    "apply_patch": "Apply several text replacements across files (always asks you first).",
    "run_shell": "Run a shell command (always asks you first).",
}


def mcp_description(server: object) -> str:
    """Deskripsi tool MCP: ``MCP tool from {server}``; ``MCP tool`` bila server tidak diketahui (tidak pernah ``?``)."""
    name = str(server or "").strip()
    return f"MCP tool from {name}" if name and name != "?" else "MCP tool"


def locked_reasons() -> dict[str, str]:
    return {name: reason for name, role, reason in _ENTRIES if role == LOCKED}


def all_names() -> frozenset[str]:
    """Semua nama yang tidak boleh diambil tool buatan agent: setiap entri (kecuali pola ``render_*``) ditambah nama ``render_*`` yang nyata."""
    return frozenset(name for name, _, _ in _ENTRIES if name != "render_*") | frozenset(RENDER_TOOL_NAMES)


# 31c.3: tabel "tool mana untuk tugas apa" untuk system prompt. Urutan baris dan nama tetap supaya cache prefiks tidak pecah.
# Tool per-pesan (render_*, define_calculation) dan tool MCP pihak ketiga sengaja tidak masuk.
TASK_ROWS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Current or web facts", ("web_search", "web_extract")),
    ("Arithmetic", ("calculate",)),
    ("Find and read files", ("search_files", "list_dir", "read_file", "view_image", "open_file")),
    ("Change files", ("edit", "apply_patch", "write_file")),
    ("Run commands or code", ("run_shell", "execute_code", "process_manage", "read_shell_output")),
    ("Move or clean up files", ("move_files", "cleanup_temp_files")),
    ("Recall or save memory", ("memory_search", "session_search", "memory_save")),
    ("Reminders", ("create_personal_reminder", "list_personal_reminders")),
    ("Scheduled or recurring jobs", ("schedule_manage",)),
    ("Parallel subtasks", ("delegate",)),
    ("Multi-step progress", ("todo",)),
    ("Saved procedures", ("use_skill",)),
    ("A decision only the user can make", ("ask_user_question",)),
    ("Message a channel", ("send_message",)),
    ("Large coding jobs", ("coding_agent",)),
    ("Browser control", ("browser_manage",)),
    ("Website sign-in", ("vault_list", "vault_fill")),
)
TABLE_HEADER = "TOOLS FOR THE JOB (offered in this turn)"


def task_table(available: Iterable[str]) -> str:
    """Baris hanya memuat tool yang ada di ``available``; kosong bila tidak satu pun."""
    names = set(available)
    lines = [f"- {task}: {', '.join(found)}" for task, tools in TASK_ROWS if (found := [t for t in tools if t in names])]
    return "\n".join([TABLE_HEADER, *lines]) if lines else ""
