"""Registri nama tool bawaan (15.12-0): satu tempat untuk memutuskan setiap tool, murni tanpa impor ``tools_*``.

Setiap tool punya SATU baris di ``_ROWS`` (31e.3: kelompok, efek, kartu, Plan, subagen, penangan, dan keanggotaan daftar izin) dengan salah satu peran:
- ``selectable``: ditawarkan di katalog subagent (tingkat izin dan deskripsinya ada di ``subagents.STATIC_TOOLS``);
- ``locked``: dikunci untuk subagent, dengan alasan yang tampil di GUI;
- ``unlisted``: sengaja tidak ditawarkan ke subagent (bukan terkunci);
- ``reserved``: nama yang bukan deklarasi tool tetapi dicadangkan (kartu persetujuan/audit);
- ``internal``: tool atau kartu di luar katalog subagent dan di luar ``all_names``.

``supervisor/pipeline.BUILTIN_TOOL_NAMES`` (nama yang tidak boleh diambil tool buatan agent) dan ``subagents.NOT_SELECTABLE`` diturunkan dari sini;
``test_tool_inventory`` menjaga bahwa registri sama dengan deklarasi sebenarnya dan dengan ``subagents.STATIC_TOOLS``. Tool baru cukup ditambahkan di sini
(dan di deklarasinya); modul ini sengaja tidak mengimpor ``tools_*``/``subagents``/``chat_pipeline`` agar boleh dibaca supervisor (aturan batas impor).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

SELECTABLE = "selectable"
LOCKED = "locked"
UNLISTED = "unlisted"
RESERVED = "reserved"
INTERNAL = "internal"  # baris di luar katalog subagent dan ``all_names`` (perilaku lama; lihat docs/status/fase-31e-3-tabel-tool.md)


@dataclass(frozen=True)
class Tool:
    """Satu baris. Kolom izin di sini adalah satu-satunya sumber; modul lain menurunkannya lewat ``marked``.

    ``role``: boleh subagen (``selectable``), terkunci, tidak ditawarkan, dicadangkan, atau internal.
    ``effect``: tingkat gerbang izin (``permissions.TIER_*``); kosong = tidak lewat gerbang ``tools_local``.
    ``card``: punya kartu persetujuan sendiri; tuple = hanya untuk aksi itu.
    ``plan``: boleh di Plan; False = diblokir, tuple = aksi yang diblokir.
    ``core`` dan ``keywords`` (§4.5): baru dicatat, belum memengaruhi tool yang dikirim ke model.
    ``handler``: kunci di ``chat_pipeline.helpers._HANDLERS``; kosong = tanpa cabang (MCP, lalu dispatcher pengingat yang menolak nama tak dikenal).
    ``secret``/``outside``: kata kerja kartu berkas rahasia / luar folder; kosong = tool tidak ikut aturan itu.
    ``source``: jenis isi luar yang dibawa hasilnya ke giliran (``learning``); kosong = tidak ditandai.
    ``marks``: keanggotaan daftar lain, dipisah spasi.
    """

    name: str
    role: str
    group: str
    handler: str = ""
    effect: str = ""
    card: bool | tuple[str, ...] = False
    plan: bool | tuple[str, ...] = True
    core: bool = False
    keywords: str = ""
    secret: str = ""
    outside: str = ""
    marks: str = ""
    reason: str = ""
    source: str = ""


_SCHEDULE_WRITES = ("pause", "resume", "run_now", "delete")
_BROWSER_WRITES = ("enable", "disable", "set_mode", "allow_site", "forget_site")

# Urutan baris bermakna: daftar berurutan (amplop jadwal, alasan terkunci di GUI) mengikutinya.
_ROWS: tuple[Tool, ...] = (
    # --- berkas dan perintah ---
    Tool("list_dir", SELECTABLE, "files", "local", "read", core=True, outside="List the folder",
         marks="envelope envelope_read envelope_folder code_rpc look_around"),
    Tool("read_file", SELECTABLE, "files", "local", "read", core=True, secret="Read", outside="Read the file",
         marks="secret_read envelope envelope_read code_rpc look_around"),
    Tool("search_files", SELECTABLE, "files", "local", "read", core=True, outside="Search in",
         marks="envelope envelope_read envelope_folder code_rpc look_around"),
    Tool("write_file", SELECTABLE, "files", "local", "write", card=True, plan=False, core=True, secret="Overwrite", outside="Write the file",
         marks="secret_elsewhere outside_write file_rule file_write auto smart envelope approval side_write"),
    Tool("edit", SELECTABLE, "files", "local", "write", card=True, plan=False, core=True, secret="Change", outside="Edit the file",
         marks="outside_write file_rule file_write auto smart envelope approval side_write"),
    Tool("apply_patch", SELECTABLE, "files", "local", "write", card=True, plan=False, keywords="patch, tambalan", secret="Change", outside="Change the files",
         marks="outside_write file_rule file_write auto smart envelope approval side_write"),
    Tool("move_files", LOCKED, "files", "local", "write", card=True, plan=False, core=True, secret="Move or rename",
         marks="file_write auto smart envelope approval no_session side_write", reason="Bulk moves are only for the main agent (one plan card)."),
    Tool("cleanup_temp_files", LOCKED, "files", "local", "write", card=True, plan=False, keywords="temporary files, berkas sementara",
         marks="approval no_session hide_session side_write", reason="Cleaning up temporary files is only for the main agent, with your approval."),
    Tool("run_shell", SELECTABLE, "shell", "local", "exec", card=True, plan=False, core=True, secret="Run a command on",
         marks="secret_elsewhere auto smart envelope approval taint side_write"),
    Tool("read_shell_output", UNLISTED, "shell", "local", "read", core=True),
    Tool("process_manage", UNLISTED, "shell", "local", "read", plan=("stop",), keywords="process, server, proses"),
    Tool("view_image", UNLISTED, "files", "local", "read", keywords="image, screenshot, gambar", secret="View", outside="View the image",
         marks="secret_read", source="attachment"),
    Tool("open_file", LOCKED, "files", "open_file", keywords="attachment, attached file, lampiran", marks="bot_global mode_shown",
         reason="Attached files are opened by the main model."),
    # --- web dan hitung ---
    Tool("web_search", SELECTABLE, "web", "web_search", core=True, marks="bot_global", source="web"),
    Tool("web_extract", UNLISTED, "web", "local", "read", core=True, source="web"),
    Tool("calculate", SELECTABLE, "math", "calculator", core=True, marks="bot_global"),
    Tool("define_calculation", LOCKED, "math", keywords="formula, simulation, rumus, simulasi", marks="bot_global mode_shown",
         reason="Interactive formulas are only for the main model."),
    # --- memori dan profil ---
    Tool("memory_search", SELECTABLE, "memory", "memory", core=True),
    Tool("session_search", SELECTABLE, "memory", "memory", keywords="past conversation, percakapan lama"),
    Tool("memory_save", SELECTABLE, "memory", "memory", plan=False, core=True, marks="owner_only"),
    Tool("about_me_update", LOCKED, "memory", "memory", plan=False, keywords="about me, profile, tentang saya, profil", marks="owner_only",
         reason="The About me document is only changed by the main model."),
    # --- skill dan tool buatan agent ---
    Tool("use_skill", SELECTABLE, "skills", "skills", core=True, marks="skill_scoped"),
    Tool("find_skill", UNLISTED, "skills", "skills", keywords="skill, keahlian"),
    Tool("propose_skill", LOCKED, "skills", "skills", plan=False, keywords="skill, save procedure, simpan prosedur", marks="owner_only",
         reason="Skill proposals only come from the main model."),
    Tool("create_skill", UNLISTED, "skills", "skills", plan=False, keywords="create skill, buat skill", marks="owner_only"),
    Tool("update_skill", UNLISTED, "skills", "skills", plan=False, keywords="update skill, ubah skill", marks="owner_only"),
    Tool("delete_skill", UNLISTED, "skills", "skills", plan=False, keywords="delete skill, hapus skill", marks="owner_only"),
    Tool("skill_requests", UNLISTED, "skills", "skills", keywords="skill request, permintaan skill"),
    Tool("run_skill_script", UNLISTED, "skills", "skills", "exec", plan=False, keywords="skill script, skrip skill", marks="skill_scoped"),
    Tool("report_skill_outcome", LOCKED, "skills", "skills", plan=False, reason="Skill outcomes are reported by the main model."),
    Tool("create_tool", UNLISTED, "agent_tools", "skills", plan=False, keywords="create tool, buat tool", marks="no_inbound"),
    Tool("update_tool", UNLISTED, "agent_tools", "skills", plan=False, keywords="update tool, ubah tool", marks="no_inbound"),
    Tool("delete_tool", UNLISTED, "agent_tools", "skills", plan=False, keywords="delete tool, hapus tool", marks="owner_only"),
    Tool("list_tools", UNLISTED, "agent_tools", "skills", keywords="custom tools, daftar tool"),
    Tool("run_tool", UNLISTED, "agent_tools", "skills", "exec", plan=False, keywords="run tool, jalankan tool"),
    # --- alur kerja ---
    Tool("delegate", LOCKED, "delegate", "delegate", keywords="subagent, parallel, paralel", reason="Subagents cannot create more subagents."),
    Tool("ask_user_question", LOCKED, "interaction", core=True, marks="bot_global not_via_use_tool", reason="Subagents do not talk to the user directly."),
    Tool("render_*", LOCKED, "artifacts", keywords="table, chart, quiz, diagram, tabel, grafik, kuis",
         reason="Artifacts and diagrams are only for the main model."),
    Tool("todo", LOCKED, "planning", "todo", plan=False, core=True, marks="bot_global",
         reason="The task list and progress card are only for the main model."),
    Tool("schedule_manage", LOCKED, "schedule", "schedule", "write", card=_SCHEDULE_WRITES, plan=_SCHEDULE_WRITES,
         keywords="schedule, recurring, jadwal, rutin", marks="approval no_session bot_global",
         reason="Scheduled tasks are managed only by the main model, with your approval."),
    Tool("send_message", LOCKED, "messaging", "send", "network", card=True, plan=False, keywords="send message, kirim pesan",
         marks="approval no_session taint bot_global", reason="Sending messages to conversations is only done by the main model."),
    Tool("browser_manage", LOCKED, "browser", "browser", "write", card=_BROWSER_WRITES, plan=_BROWSER_WRITES, keywords="browser, peramban",
         marks="approval no_session hide_session taint", reason="The Works browser is configured only by the main model, with your approval.",
         source="browser"),
    Tool("coding_agent", LOCKED, "coding", "coding_agent", "exec", card=True, plan=False, keywords="coding agent, agen koding",
         marks="approval no_session hide_session taint side_write", reason="External coding agents are started only by the main model, after your approval."),
    Tool("open", LOCKED, "catalog", "open", core=True, marks="bot_always", reason="Features are only opened by the main model."),
    Tool("find", LOCKED, "catalog", "find", core=True, marks="bot_always", reason="The catalog is only searched by the main model."),
    # Tanpa penangan: diurai menjadi tool sebenarnya sebelum semua penjaga (``agent_context/lookup.resolve``).
    Tool("use_tool", LOCKED, "catalog", core=True, marks="bot_always not_via_use_tool", reason="Only the main model runs tools this way."),
    Tool("tool_search", LOCKED, "catalog", marks="mcp_meta", reason="The lazy tool catalog is only for the main model."),
    Tool("tool_describe", LOCKED, "catalog", marks="mcp_meta", reason="The lazy tool catalog is only for the main model."),
    Tool("dispatch_action", LOCKED, "catalog", marks="mcp_meta not_via_use_tool", reason="The lazy tool catalog is only for the main model."),
    Tool("execute_code", LOCKED, "coding", "execute_code", "exec", card=True, plan=False, keywords="run code, python, jalankan kode",
         marks="approval no_session hide_session taint side_write", reason="Code is run only by the main model, with your approval."),
    Tool("plugins_list", LOCKED, "capabilities", "plugins", keywords="plugin", reason="The plugin list is only for the main model."),
    Tool("propose_subagent_profile", LOCKED, "delegate", "subagent_profile", plan=False, keywords="subagent profile, profil subagen",
         reason="Subagent profile proposals only come from the main model; the owner creates the profile."),
    Tool("bot_item", LOCKED, "bots", "bot_item", plan=False, keywords="work item, butir kerja", marks="bot_always",
         reason="A bot only tracks its own work items; answering them is up to the owner."),
    Tool("propose_bot_config", LOCKED, "bots", "bot_config", plan=False, keywords="bot setup, atur bot", marks="bot_always",
         reason="A bot setup is only suggested by the bot itself; the owner approves it."),
    Tool("propose_bot", LOCKED, "bots", "bot_config", plan=False, keywords="new bot, bot baru", marks="bot_always",
         reason="A new bot is only suggested by a bot in its own chat; the owner creates it."),
    Tool("capabilities_overview", LOCKED, "capabilities", "capabilities", keywords="what can you do, kemampuan",
         reason="The capabilities overview is only for the main model."),
    Tool("vault_list", LOCKED, "vault", "vault", keywords="credential, login, kata sandi, masuk akun",
         reason="The credential vault is only used by the main model."),
    Tool("vault_fill", LOCKED, "vault", "vault", "exec", card=True, plan=False, keywords="credential, login, kata sandi, masuk akun",
         marks="approval no_session hide_session taint", reason="Filling credentials from the vault is only done by the main model, with your approval."),
    Tool("text_to_speech", UNLISTED, "media", "local", "read", plan=False, keywords="speech, voice, suara"),
    # --- pengingat ---
    Tool("list_personal_reminders", UNLISTED, "reminders", "reminders", keywords="reminder, pengingat", marks="bot_global"),
    Tool("get_personal_reminder", UNLISTED, "reminders", "reminders", keywords="reminder, pengingat", marks="bot_global"),
    Tool("create_personal_reminder", UNLISTED, "reminders", "reminders", plan=False, keywords="remind me, ingatkan, reminder, pengingat", marks="bot_global"),
    Tool("update_personal_reminder", UNLISTED, "reminders", "reminders", plan=False, keywords="reminder, pengingat", marks="bot_global"),
    Tool("complete_personal_reminder", UNLISTED, "reminders", "reminders", plan=False, keywords="reminder done, selesai", marks="bot_global"),
    Tool("delete_personal_reminder", UNLISTED, "reminders", "reminders", plan=False, keywords="reminder, pengingat", marks="bot_global"),
    # --- nama cadangan (bukan deklarasi) ---
    Tool("mcp", RESERVED, "catalog"),
    Tool("mcp_call", RESERVED, "catalog", effect="exec", secret="Open or upload in the browser", marks="secret_elsewhere approval"),
    # --- di luar katalog subagent ---
    Tool("propose_plan", INTERNAL, "planning", "plan", card=True, keywords="plan, rencana", marks="approval no_session hide_session bot_global mode_shown"),
    Tool("send_to_main", INTERNAL, "messaging", "side", keywords="side chat, main chat", marks="bot_global mode_shown"),
    Tool("request_secret", INTERNAL, "vault", "secret", card=True, plan=False, keywords="api key, token, secret", marks="input_card bot_global"),
    Tool("request_connection", INTERNAL, "capabilities", "connect", card=True, plan=False, keywords="connect, integration, sambungkan", marks="input_card bot_global"),
    Tool("generate_image", INTERNAL, "media", plan=False),  # tidak dideklarasikan; tetap diblokir di Plan seperti sebelumnya
    # --- kartu izin yang bukan tool ---
    Tool("outside_access", INTERNAL, "gate", effect="write", card=True, plan=False, marks="approval no_session side_write wraps", source="outside_file"),
    Tool("tool_gate", INTERNAL, "gate", effect="write", marks="approval no_session side_write wraps"),
    Tool("secret_file_access", INTERNAL, "gate", effect="write", marks="approval no_session hide_session wraps"),
)

TOOLS: dict[str, Tool] = {tool.name: tool for tool in _ROWS}

# Fitur berupa kelompok tool yang bisa dibuka dengan ``open`` (31e.7a, §4.5); panduannya ``agent_context/rules/guides/<nama>.md``.
FEATURE_TOOLS: dict[str, tuple[str, ...]] = {
    "reminder": tuple(tool.name for tool in _ROWS if tool.group == "reminders"),
    "schedule": ("schedule_manage",),
    "send_message": ("send_message",),
    "vault": ("vault_list", "vault_fill"),
    "text_to_speech": ("text_to_speech",),
    "browser": ("browser_manage",),
    "execute_code": ("execute_code",),
    "process": ("process_manage",),
    "view_image": ("view_image",),
    "coding_agent": ("coding_agent",),
    "session_search": ("session_search",),
    "skill": tuple(tool.name for tool in _ROWS if tool.group == "skills"),
    "connection": ("request_connection", "request_secret"),
    "delegate": ("delegate",),
}


# Kunci di ``RunContext.outcome`` dan state kartu izin: nama yang dideklarasikan ke model (31e.8c2, ``tools_open.narrow``).
SHOWN_KEY = "shown_tools"


def marked(mark: str) -> tuple[str, ...]:
    """Nama yang membawa ``mark``, berurutan seperti tabel."""
    found = tuple(tool.name for tool in _ROWS if mark in tool.marks.split())
    if not found:
        raise KeyError(mark)  # salah eja tidak boleh diam-diam jadi daftar izin kosong
    return found


# Nama deklarasi sebenarnya untuk tool ``render_*`` (satu entri ``render_*`` di atas mewakili semuanya di katalog subagent).
RENDER_TOOL_NAMES = ("render_table", "render_chart", "render_quiz", "render_diagram", "render_comparison", "render_options", "render_steps")


# Daftar baca mesin CLI (37.4): satu-satunya tool Works yang jalan tanpa kartu lewat listener sesi. Selain ini berkartu (gagal tertutup).
READ_ONLY: frozenset[str] = frozenset({"web_search", "calculate", "read_file", "list_dir", "search_files", "memory_search", "session_search", "use_skill"})
# Tambahan khusus listener Works MCP mesin CLI (37.4b): katalog dan pintu ke tool MCP. Tidak dipinjamkan ke subagen.
CLI_SEARCH = ("find", "find_skill")
CLI_CATALOG = (*CLI_SEARCH, "use_tool")


def names(role: str) -> frozenset[str]:
    return frozenset(tool.name for tool in _ROWS if tool.role == role)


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
    return {tool.name: tool.reason for tool in _ROWS if tool.role == LOCKED}


# 31e.13: tool internal di luar ``all_names``; dicadangkan agar tool/skill buatan agent tidak bisa mengambil namanya (``supervisor/pipeline.taken_names``).
INTERNAL_RESERVED = frozenset(("propose_plan", "send_to_main", "request_secret", "request_connection"))


def all_names() -> frozenset[str]:
    """Semua nama yang tidak boleh diambil tool buatan agent: setiap entri (kecuali pola ``render_*``) ditambah nama ``render_*`` yang nyata."""
    return frozenset(tool.name for tool in _ROWS if tool.name != "render_*" and tool.role != INTERNAL) | frozenset(RENDER_TOOL_NAMES)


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
