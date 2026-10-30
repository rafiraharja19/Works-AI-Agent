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
    ("move_files", LOCKED, "Pemindahan massal hanya untuk agent utama (satu kartu rencana)."),
    ("delegate", LOCKED, "Subagent tidak boleh membuat subagent lagi."),
    ("ask_user_question", LOCKED, "Subagent tidak berbicara langsung dengan pengguna."),
    ("render_*", LOCKED, "Artifact dan diagram hanya untuk model utama."),
    ("define_calculation", LOCKED, "Rumus interaktif hanya untuk model utama."),
    ("open_file", LOCKED, "Berkas lampiran dibuka oleh model utama."),
    ("propose_skill", LOCKED, "Usulan skill hanya dari model utama."),
    ("about_me_update", LOCKED, "Dokumen Tentang pengguna hanya diubah oleh model utama."),
    ("todo", LOCKED, "Daftar tugas dan kartu progres hanya untuk model utama."),
    ("schedule_manage", LOCKED, "Mengelola tugas terjadwal hanya lewat model utama dengan persetujuan Anda."),
    ("send_message", LOCKED, "Mengirim pesan ke percakapan hanya lewat model utama."),
    ("browser_manage", LOCKED, "Mengatur browser Works hanya lewat model utama dengan persetujuan Anda."),
    ("coding_agent", LOCKED, "Agen coding eksternal hanya dimulai model utama setelah persetujuan Anda."),
    ("tool_search", LOCKED, "Katalog tool malas hanya untuk model utama."),
    ("tool_describe", LOCKED, "Katalog tool malas hanya untuk model utama."),
    ("dispatch_action", LOCKED, "Katalog tool malas hanya untuk model utama."),
    ("execute_code", LOCKED, "Menjalankan kode hanya lewat model utama dengan persetujuan Anda."),
    ("plugins_list", LOCKED, "Daftar plugin hanya untuk model utama."),
    ("propose_subagent_profile", LOCKED, "Usulan profil subagen hanya dari model utama; pemilik yang membuat profilnya."),
    ("capabilities_overview", LOCKED, "Gambaran kemampuan hanya untuk model utama."),
    ("vault_list", LOCKED, "Brankas kredensial hanya lewat model utama."),
    ("vault_fill", LOCKED, "Mengisi kredensial dari brankas hanya lewat model utama dengan persetujuan Anda."),
    ("report_skill_outcome", LOCKED, "Hasil skill dilaporkan oleh model utama."),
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


def names(role: str) -> frozenset[str]:
    return frozenset(name for name, entry_role, _ in _ENTRIES if entry_role == role)


def locked_reasons() -> dict[str, str]:
    return {name: reason for name, role, reason in _ENTRIES if role == LOCKED}


def all_names() -> frozenset[str]:
    """Semua nama yang tidak boleh diambil tool buatan agent: setiap entri (kecuali pola ``render_*``) ditambah nama ``render_*`` yang nyata."""
    return frozenset(name for name, _, _ in _ENTRIES if name != "render_*") | frozenset(RENDER_TOOL_NAMES)
