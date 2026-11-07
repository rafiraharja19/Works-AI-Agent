"""Penegakan mode Auto (Fase 18.4, docs/design/mode-pengerjaan.md bagian 3.3).

Auto BUKAN "izinkan semua": aksi berjalan tanpa kartu hanya bila SEMUA syarat terpenuhi. Dipanggil dari ``tools_local.request_approval`` SETELAH blocklist keras,
aturan tolak, aturan izinkan, dan izin sesi, jadi tidak pernah melonggarkan keputusan mereka. Selain syarat di bawah, hasilnya tetap kartu.

Syarat (semua):
* percakapan berada di mode ``auto`` dan kanalnya bukan kanal jauh (Telegram, web-remote);
* tool termasuk ``AUTO_TOOLS`` (berkas dan shell; MCP, kirim pesan, vault, jadwal, skill/tool baru, kode, agent coding TIDAK pernah otomatis);
* tanpa ``secrets`` dan tanpa hook yang meminta kartu;
* semua jalur ada di dalam folder izin dengan akses cukup (izin luar folder 16b, termasuk "Setujui sesi ini", tidak dihitung: tetap kartu, keputusan pemilik);
* shell tidak mengandung kata kerja berisiko atau jaringan (``smart_approval._RISKY``);
* pencadangan (checkpoint) siap untuk perubahan berkas;
* penilai risiko (peran ``light``) menyatakan ``{"risk": "low"}``; galat atau tanpa model ``light`` = kartu.

Tidak ada batas jumlah aksi otomatis berturut-turut (keputusan pemilik); anggaran langkah/token tugas dan tombol Stop tetap berlaku.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

import permissions
import smart_approval
import work_mode
from store import checkpoints

logger = logging.getLogger(__name__)

AUTO_TOOLS = frozenset({"run_shell", "write_file", "edit", "apply_patch", "move_files"})
FILE_TOOLS = frozenset({"write_file", "edit", "apply_patch", "move_files"})


def active(conversation_id: Optional[str], channel: str = "desktop") -> bool:
    return work_mode.get(conversation_id) == "auto" and channel in work_mode.AUTO_CHANNELS


def _paths(tool: str, args: dict[str, Any]) -> list[str]:
    if tool == "apply_patch":
        changes = args.get("changes")
        return [str(item.get("path") or "") for item in changes if isinstance(item, dict)] if isinstance(changes, list) else []
    if tool == "move_files":
        moves = args.get("moves")
        return [str(item.get(key) or "") for item in moves if isinstance(item, dict) for key in ("from", "to")] if isinstance(moves, list) else []
    if tool == "run_shell":
        return [str(args.get("cwd") or "")]
    return [str(args.get("path") or "")]


def allows(tool: str, args: dict[str, Any], summary: str = "", *, conversation_id: Optional[str] = None, channel: str = "desktop", hooks_forced: bool = False) -> tuple[bool, str]:
    """(boleh jalan tanpa kartu, alasan). Tidak pernah melempar."""
    try:
        if not active(conversation_id, channel):
            return False, "not in auto mode"
        if tool not in AUTO_TOOLS:
            return False, "tool never runs automatically"
        if args.get("secrets") or hooks_forced:
            return False, "needs a card (secrets or hook)"
        paths = [item for item in _paths(tool, args) if item]
        if not paths:
            return False, "no path"
        if not all(permissions.inside_allowed(item, "readwrite", conversation_id) for item in paths):
            return False, "outside the allowed folders"
        if tool in FILE_TOOLS and not checkpoints.ready():
            return False, "no rollback copy available"
        passed, why = smart_approval.allows(tool, args, summary)
        return passed, why
    except Exception as exc:  # noqa: BLE001 - gagal menilai = tanya pengguna
        logger.warning("mode auto gagal menilai: %s", type(exc).__name__)
        return False, "assessment failed"
