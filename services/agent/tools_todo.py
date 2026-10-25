"""Tool ``todo`` (Fase 15.5-a): daftar langkah kerja untuk tugas panjang, ditampilkan sebagai kartu progres di chat.

* Hanya untuk agent utama di percakapan tersimpan (bukan incognito/side chat) dan TIDAK tersedia untuk subagent: tool ini tidak ada di
  ``subagents.STATIC_TOOLS`` sehingga tidak bisa dipilih, dan terdaftar di ``NOT_SELECTABLE`` dengan alasannya.
* Satu daftar per percakapan, diganti utuh tiap panggilan (maks 20 butir, teks maks 200 karakter, paling banyak satu ``in_progress``).
  Daftar hanya catatan kemajuan: tidak memberi izin apa pun dan tidak menjalankan apa pun.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Optional

import run_context
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import audit, db

logger = logging.getLogger(__name__)

STATUSES = ("pending", "in_progress", "completed")
MAX_ITEMS = 20
MAX_CONTENT = 200

TODO = FunctionDeclaration(
    name="todo",
    description=(
        "Catat dan perbarui daftar langkah untuk tugas yang butuh 3 langkah atau lebih, supaya pengguna melihat kemajuannya. Kirim SELURUH daftar "
        "setiap kali (menggantikan yang lama): tiap butir berisi content singkat dan status pending | in_progress | completed, dengan paling banyak "
        "satu in_progress. Tandai completed segera setelah selesai. Jangan dipakai untuk pertanyaan sederhana. Daftar kosong menghapusnya."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "items": {
                "type": "ARRAY",
                "description": f"Seluruh daftar (maks {MAX_ITEMS} butir).",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "content": {"type": "STRING", "description": f"Langkah, satu kalimat (maks {MAX_CONTENT} karakter)."},
                        "status": {"type": "STRING", "description": "pending | in_progress | completed."},
                    },
                    "required": ["content", "status"],
                },
            }
        },
        "required": ["items"],
    },
)
TODO_TOOL = Tool(function_declarations=[TODO])
TODO_TOOL_NAMES = {"todo"}


def _clean(items: Any) -> list[dict[str, str]]:
    if not isinstance(items, list):
        raise ValueError("items must be a list.")
    if len(items) > MAX_ITEMS:
        raise ValueError(f"At most {MAX_ITEMS} items.")
    out: list[dict[str, str]] = []
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Each item needs content and status.")
        content = redact_secrets(str(item.get("content") or "")).strip()
        status = item.get("status")
        if not content or len(content) > MAX_CONTENT:
            raise ValueError(f"content must be 1 to {MAX_CONTENT} characters.")
        if status not in STATUSES:
            raise ValueError("status must be pending, in_progress or completed.")
        out.append({"content": content, "status": status})
    if sum(1 for item in out if item["status"] == "in_progress") > 1:
        raise ValueError("At most one item can be in_progress.")
    return out


def get(conversation_id: str) -> dict[str, Any]:
    row = db.row("SELECT items, updated_at FROM todo_lists WHERE conversation_id = ?", (conversation_id,))
    if row is None:
        return {"items": [], "updated_at": None}
    return {"items": json.loads(row["items"]), "updated_at": row["updated_at"]}


def save(conversation_id: str, items: Any) -> dict[str, Any]:
    cleaned = _clean(items)
    if not cleaned:
        db.execute("DELETE FROM todo_lists WHERE conversation_id = ?", (conversation_id,))
        return {"items": [], "updated_at": None}
    now = db.now_iso()
    db.execute(
        "INSERT INTO todo_lists (conversation_id, items, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (conversation_id) DO UPDATE SET items = excluded.items, updated_at = excluded.updated_at",
        (conversation_id, json.dumps(cleaned, ensure_ascii=False), now),
    )
    return {"items": cleaned, "updated_at": now}


def dispatch_todo_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    args = args if isinstance(args, dict) else {}
    context = run_context.current()
    if name != "todo":
        return {"error": "unknown_tool", "message": f"Tool tidak dikenal: {name}"}, None
    if context.subagent:
        return {"error": "not_available", "message": "Subagent tidak punya daftar tugas."}, None
    if not context.conversation_id:
        return {"error": "no_conversation", "message": "Daftar tugas hanya ada di percakapan tersimpan."}, None
    try:
        saved = save(context.conversation_id, args.get("items"))
    except ValueError as exc:
        return {"error": "invalid_arguments", "message": str(exc)}, None
    except Exception as exc:  # noqa: BLE001 - catatan kemajuan tidak boleh menjatuhkan giliran chat
        logger.warning("tool todo gagal: %s", type(exc).__name__)
        return {"error": "todo_unavailable", "message": "Daftar tugas tidak tersedia."}, None
    try:
        audit.record("todo", "write", "executed", summary=f"{len(saved['items'])} butir", channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    except Exception:  # noqa: BLE001
        logger.warning("gagal menulis audit_log untuk todo")
    done = sum(1 for item in saved["items"] if item["status"] == "completed")
    return {"ok": True, "items": saved["items"], "completed": done, "total": len(saved["items"])}, None
