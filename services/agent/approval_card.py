"""Kontrak kartu keputusan (14b.B2, K2): `kind`, `id` opsi, `tone`, `detail`, dan metadata kartu izin.

Murni (tanpa DB/jaringan). Teks tampil dibuat klien dari `kind`/`id`/data ini (K6); `header` dan `question` lama tetap dikirim agar UI
yang masih ada dan kartu tersimpan dari versi lama tetap bisa dirender dan dijawab (aturan siap rilis §3.4).
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

KIND_QUESTION = "question"
KIND_APPROVAL = "approval"
KIND_PLAN = "plan"
KIND_CONNECT = "connect"  # 26c: kartu Connect untuk connector MCP
KINDS = (KIND_QUESTION, KIND_APPROVAL, KIND_PLAN, KIND_CONNECT)

APPROVE_ID = "approve"
SESSION_ID = "approve_session"
DENY_ID = "deny"
TONES = ("primary", "danger", "neutral")

DETAIL_TYPES = ("code", "diff", "command", "path", "text")
DETAIL_MAX_CHARS = 100_000  # batas `detail.text` dan `diff` (mis. kartu dimuat ulang); `question` lama tetap 4.000
ID_MAX_CHARS = 64

_SAFE_ID = re.compile(r"[^A-Za-z0-9_.:-]+")

# Perintah yang jelas merusak/sulit dibatalkan: tombol setujui diberi `tone: danger`.
_DESTRUCTIVE = re.compile(
    r"(\brm\s+(-[a-z]*[rf][a-z]*\s+)+|\bdel\s+(/[a-z]\s+)*|\brmdir\s+/s\b|\bremove-item\b[^\n]*-recurse|\bformat\s+[a-z]:|"
    r"\bdrop\s+(table|database)\b|\btruncate\s+table\b|\bgit\s+(push\s+[^\n]*(--force|-f)\b|reset\s+--hard|clean\s+-[a-z]*f)|\bmkfs\b|\bdd\s+if=)",
    re.IGNORECASE,
)


def option_id(index: int, label: str = "") -> str:
    """Id opsi pertanyaan model yang tidak membawa id: `opt-<n>` (stabil menurut posisi)."""
    return f"opt-{index + 1}"


def clean_id(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    cleaned = _SAFE_ID.sub("", value.strip())[:ID_MAX_CHARS]
    return cleaned or None


def with_option_ids(options: list) -> list:
    """Salinan opsi dengan `id` unik (id yang ada dipertahankan bila aman dan unik; selain itu `opt-<n>`)."""
    seen: set[str] = set()
    result = []
    for index, option in enumerate(options):
        if not isinstance(option, dict):
            result.append(option)
            continue
        wanted = clean_id(option.get("id")) or option_id(index)
        if wanted in seen:
            wanted = option_id(index)
        seen.add(wanted)
        result.append({**option, "id": wanted})
    return result


def is_destructive_command(command: str) -> bool:
    return bool(_DESTRUCTIVE.search(command or ""))


def expires_at(asked_at: Any, timeout_seconds: int) -> Optional[str]:
    """ISO UTC kapan kartu izin kedaluwarsa (`asked_at` + timeout kebijakan), atau None bila `asked_at` tidak sah."""
    if not isinstance(asked_at, (int, float)) or isinstance(asked_at, bool):
        return None
    return datetime.fromtimestamp(asked_at + timeout_seconds, tz=timezone.utc).isoformat()


def detail_for(tool: str, args: dict[str, Any], preview: str, diff: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Blok detail kartu izin: diff > perintah > kode > jalur > teks pratinjau. Tanpa isi = None."""
    if diff:
        return {"type": "diff", "text": diff[:DETAIL_MAX_CHARS]}
    command = args.get("command")
    if tool == "run_shell" and isinstance(command, str) and command:
        return {"type": "command", "text": command[:DETAIL_MAX_CHARS]}
    code = args.get("code")
    if tool == "execute_code" and isinstance(code, str) and code:
        return {"type": "code", "language": str(args.get("language") or "python")[:20], "text": code[:DETAIL_MAX_CHARS]}
    path = args.get("path")
    if isinstance(path, str) and path and not preview:
        return {"type": "path", "text": path[:DETAIL_MAX_CHARS]}
    if preview:
        return {"type": "text", "text": preview[:DETAIL_MAX_CHARS]}
    return None


def target_for(tool: str, args: dict[str, Any]) -> Optional[str]:
    """Sasaran aksi dalam satu baris: perintah, jalur, atau URL. None bila tidak ada."""
    for key in ("command", "path", "url", "source", "name"):
        value = args.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip().splitlines()[0][:500]
    paths = args.get("paths")
    if isinstance(paths, list) and paths and isinstance(paths[0], str):
        return paths[0][:500]
    return None


REASON_BY_TIER = {
    "read": "Works wants to read information it cannot access on its own.",
    "write": "Works wants to change or create something on your computer.",
    "exec": "Works wants to run something on your computer.",
    "network": "Works wants to send something outside this computer.",
}


def reason_for(tier: Any) -> str:
    return REASON_BY_TIER.get(str(tier), "Works needs your permission to continue.")
