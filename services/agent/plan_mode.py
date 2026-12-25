"""Penegakan mode Plan (Fase 18.2, rancangan di docs/design/mode-pengerjaan.md).

Di mode ``plan`` agent hanya meneliti dan menyusun rencana: TIDAK ada efek samping. Pertahanan berlapis:

1. ``filter_tools``: deklarasi tool berefek samping tidak dikirim ke model.
2. ``blocked``: dispatcher menolak bila ada yang lolos (``plan_mode_blocked``), juga untuk subagen (mewarisi mode induk lewat ``run_context.conversation_id``).
3. ``tools_local._execute_approved`` memeriksa lagi: kartu yang dibuat di Manual tidak berjalan setelah mode diganti ke Plan.

Yang tetap boleh: membaca (berkas, web, memori, sesi, skill), perhitungan, daftar jadwal, tool MCP hanya-baca di server tepercaya, dan mendelegasikan
(subagen mewarisi Plan). Blocklist, jalur terlarang, dan aturan lain tidak berubah.
"""

from __future__ import annotations

from typing import Any, Iterable, Optional

import run_context
import work_mode

# Tool yang punya efek samping (menulis, menjalankan, mengirim, mengubah data atau konfigurasi).
BLOCKED_NAMES = frozenset({
    "write_file", "edit", "apply_patch", "move_files", "cleanup_temp_files", "run_shell", "execute_code", "coding_agent", "send_message", "vault_fill",
    "memory_save", "propose_skill", "propose_subagent_profile", "propose_bot_config", "propose_bot", "bot_item", "create_skill", "update_skill", "delete_skill", "report_skill_outcome", "run_skill_script",
    "create_tool", "update_tool", "delete_tool", "run_tool", "text_to_speech", "generate_image", "outside_access",
    "create_personal_reminder", "update_personal_reminder", "complete_personal_reminder", "delete_personal_reminder",
    "about_me_update", "todo",  # 21.6-1 (B-F3): menulis profil pengguna / daftar tugas bukan penelitian
    "request_secret",  # 26.3: mengubah penyimpanan rahasia
    "request_connection",  # 26c: berujung menyambung connector
})
PROCESS_WRITE_ACTIONS = frozenset({"stop"})
SCHEDULE_WRITE_ACTIONS = frozenset({"pause", "resume", "run_now", "delete"})
BROWSER_WRITE_ACTIONS = frozenset({"enable", "disable", "set_mode", "allow_site", "forget_site"})
MCP_META = frozenset({"tool_search", "tool_describe", "dispatch_action"})

SYSTEM_NOTE = (
    "MODE PLAN: Anda hanya boleh meneliti dan menyusun rencana. Tool yang menulis, menjalankan perintah, mengirim, atau mengubah data tidak tersedia dan akan ditolak. "
    "Baca dan cari seperlunya, lalu tulis rencana: tujuan, langkah bernomor, berkas atau jalur yang akan disentuh, perintah yang akan dijalankan, risiko, dan cara membatalkan. "
    "Jangan mengaku sudah melakukan perubahan. Pengguna akan menyetujui rencana lalu mengganti mode sebelum apa pun dijalankan."
)


def is_active(conversation_id: Optional[str] = None) -> bool:
    return work_mode.get(conversation_id or run_context.current().conversation_id) == "plan"


def _error(name: str) -> dict[str, Any]:
    return {
        "error": "plan_mode_blocked",
        "message": f"{name} is not available in Plan mode (no side effects). Finish the plan; the user will approve it and switch modes before anything runs.",
    }


def _mcp_blocked(declared: str) -> bool:
    """Tool MCP: hanya yang hanya-baca di server tepercaya (``classify.auto``) yang boleh."""
    import mcp_manager

    info = mcp_manager.manager.classify(declared)
    return info is None or not info["auto"]


def blocked(name: str, args: Optional[dict[str, Any]] = None, conversation_id: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Galat ``plan_mode_blocked`` bila mode Plan aktif dan tool ini berefek samping; selain itu None."""
    if not is_active(conversation_id):
        return None
    args = args if isinstance(args, dict) else {}
    if name in BLOCKED_NAMES:
        return _error(name)
    if name == "process_manage" and args.get("action") in PROCESS_WRITE_ACTIONS:
        return _error(f"process_manage {args.get('action')}")
    if name == "schedule_manage" and args.get("action") in SCHEDULE_WRITE_ACTIONS:
        return _error(f"schedule_manage {args.get('action')}")
    if name == "browser_manage" and args.get("action") in BROWSER_WRITE_ACTIONS:
        return _error(f"browser_manage {args.get('action')}")
    if name == "dispatch_action":
        inner = str(args.get("name") or "")
        if inner in MCP_META or _mcp_blocked(inner):
            return _error(f"dispatch_action {inner}")
        return None
    import mcp_manager

    if name in mcp_manager.manager.tool_names() and name not in MCP_META and _mcp_blocked(name):
        return _error(name)
    return None


def filter_tools(tools: Iterable[Any], conversation_id: Optional[str] = None) -> list[Any]:
    """Buang deklarasi tool berefek samping dari daftar yang ditawarkan ke model saat Plan aktif. Tool MCP tak-hanya-baca ikut dibuang."""
    items = list(tools)
    if not is_active(conversation_id):
        return items
    import mcp_manager
    from providers.tools import Tool

    kept: list[Any] = []
    for tool in items:
        declarations = getattr(tool, "function_declarations", None)
        if not declarations:
            kept.append(tool)
            continue
        allowed = []
        for declaration in declarations:
            name = declaration.name
            if name in BLOCKED_NAMES:
                continue
            if name == "dispatch_action":
                continue  # eksekusi katalog MCP tidak ditawarkan di Plan; tool_search dan tool_describe tetap
            if name in mcp_manager.manager.tool_names() and name not in MCP_META and _mcp_blocked(name):
                continue
            allowed.append(declaration)
        if allowed:
            kept.append(tool if len(allowed) == len(declarations) else Tool(function_declarations=allowed))
    return kept
