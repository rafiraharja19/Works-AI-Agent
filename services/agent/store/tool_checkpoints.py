"""Checkpoint satu langkah tool yang galat (14c-5, AS-41): dasar tombol Retry di kartu galat.

Hanya langkah lokal yang boleh dijalankan ulang (``RETRYABLE``), tanpa argumen ``secrets``, dan bukan penolakan kebijakan/pengguna.
Checkpoint menyimpan nama, argumen penuh, tingkat izin, dan izin yang dipakai; keputusan izin TIDAK disimpan (retry selalu lewat
``request_approval`` lagi). Retensi 7 hari. Tidak pernah melempar saat mencatat.
"""

import json
import logging
from typing import Any, Optional

from store import db

logger = logging.getLogger(__name__)

# Tool lokal (tools_local.LOCAL_TOOL_NAMES). Mesin CLI (coding_agent), MCP, delegate, dll. tidak ikut: Retry tidak berlaku untuknya.
RETRYABLE = frozenset({
    "list_dir", "read_file", "search_files", "write_file", "edit", "apply_patch", "move_files", "cleanup_temp_files",
    "run_shell", "process_manage", "read_shell_output", "view_image", "web_extract", "text_to_speech",
})
# Penolakan yang disengaja: mengulang tidak boleh ditawarkan.
NOT_RETRYABLE_CODES = frozenset({
    "denied_by_user", "denied_by_policy", "blocked_by_policy", "denied_by_rule", "approval_expired", "invalid_approval",
    "blocked_by_hook", "tool_unavailable", "deferred",
})
RETENTION_DAYS = 7
MAX_ARGS_BYTES = 64 * 1024
STALE_RETRY_SECONDS = 600  # klaim "retrying" yang macet (proses mati) dianggap gagal lagi setelah ini


def retryable(tool: str, args: Any, error_code: Optional[str]) -> bool:
    return (
        tool in RETRYABLE and isinstance(args, dict) and "secrets" not in args
        and error_code not in NOT_RETRYABLE_CODES
    )


def record(call_id: str, conversation_id: Optional[str], tool: str, args: Any, tier: str, channel: str, permission: Optional[str], error_code: Optional[str], tainted: Optional[str] = None) -> bool:
    """Simpan checkpoint langkah galat. False bila tidak layak atau gagal tulis (galat tulis hanya dicatat)."""
    if not call_id or not conversation_id or not retryable(tool, args, error_code):
        return False
    try:
        text = json.dumps(args, ensure_ascii=False, default=str)
        if len(text.encode("utf-8")) > MAX_ARGS_BYTES:
            return False
        now = db.now_iso()
        db.execute("DELETE FROM tool_checkpoints WHERE created_at < ?", (db.now_iso(-RETENTION_DAYS * 86400),))
        db.execute(
            "INSERT OR REPLACE INTO tool_checkpoints (call_id, conversation_id, tool, args, tier, channel, permission, tainted, status, attempts, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'failed', COALESCE((SELECT attempts FROM tool_checkpoints WHERE call_id = ?), 0), ?, ?)",
            (call_id, conversation_id, tool, text, tier, channel or "desktop", permission, tainted, call_id, now, now),
        )
        return True
    except Exception:  # noqa: BLE001 - checkpoint hanya tambahan; giliran tidak boleh gagal karenanya
        logger.warning("tool_checkpoints: gagal mencatat", exc_info=True)
        return False


def get(conversation_id: str, call_id: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT * FROM tool_checkpoints WHERE call_id = ? AND conversation_id = ?", (call_id, conversation_id))
    if row is None:
        return None
    found = dict(row)
    found["args"] = json.loads(found["args"]) if isinstance(found["args"], str) else found["args"]
    return found


def claim(conversation_id: str, call_id: str) -> bool:
    """Klaim atomik ``failed`` (atau ``retrying`` yang macet) -> ``retrying``. False = sudah berjalan, sudah berhasil, atau tidak ada."""
    cursor = db.execute(
        "UPDATE tool_checkpoints SET status = 'retrying', updated_at = ? WHERE call_id = ? AND conversation_id = ? "
        "AND (status = 'failed' OR (status = 'retrying' AND updated_at < ?))",
        (db.now_iso(), call_id, conversation_id, db.now_iso(-STALE_RETRY_SECONDS)),
    )
    return cursor.rowcount == 1


def release(call_id: str) -> None:
    """Kembalikan ke ``failed`` tanpa menambah percobaan (retry tidak jadi dijalankan, mis. butuh izin lagi)."""
    db.execute("UPDATE tool_checkpoints SET status = 'failed', updated_at = ? WHERE call_id = ? AND status = 'retrying'", (db.now_iso(), call_id))


def finish(call_id: str, ok: bool) -> None:
    db.execute(
        "UPDATE tool_checkpoints SET status = ?, attempts = attempts + 1, updated_at = ? WHERE call_id = ?",
        ("done" if ok else "failed", db.now_iso(), call_id),
    )
