"""Native function-calling tools untuk personal reminder pribadi user.

Tool baca mengeksekusi query nyata ke tabel SQLite ``personal_reminders``
(``user_id`` diterima untuk kontrak dispatcher tetapi tidak dipakai: satu
pengguna). Tool tulis hanya memvalidasi dan melakukan staging; mutasi baru
terjadi lewat ``apply_operation`` setelah pengguna menyetujui.
"""

from datetime import datetime
from typing import Any, Dict, Optional, Tuple

from google.genai import types

from store import db

import logging

logger = logging.getLogger(__name__)


LIST_PERSONAL_REMINDERS = types.FunctionDeclaration(
    name="list_personal_reminders",
    description=(
        "List the signed-in student's OWN personal reminders (private -- NOT "
        "the shared campus agenda). Use this for questions about personal "
        "reminders or before updating, completing, or deleting one."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "status": {
                "type": "STRING",
                "enum": ["all", "pending", "completed"],
                "description": "Filter by completion status. Default all.",
            },
            "limit": {
                "type": "INTEGER",
                "description": "Max reminders to return. Default 20, max 50.",
            },
        },
        "required": [],
    },
)

GET_PERSONAL_REMINDER = types.FunctionDeclaration(
    name="get_personal_reminder",
    description="Get one personal reminder's full detail by its id.",
    parameters={
        "type": "OBJECT",
        "properties": {"reminder_id": {"type": "STRING"}},
        "required": ["reminder_id"],
    },
)

CREATE_PERSONAL_REMINDER = types.FunctionDeclaration(
    name="create_personal_reminder",
    description=(
        "Propose creating a new personal reminder. It is staged and shown "
        "for approval; it is not saved yet."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "title": {"type": "STRING"},
            "detail": {"type": "STRING"},
            "category": {"type": "STRING"},
            "due_at": {
                "type": "STRING",
                "description": "ISO 8601 timestamp, e.g. 2026-09-12T09:00:00+07:00.",
            },
        },
        "required": ["title"],
    },
)

UPDATE_PERSONAL_REMINDER = types.FunctionDeclaration(
    name="update_personal_reminder",
    description=(
        "Propose changes to an existing personal reminder. Call list first "
        "when its id is unknown. Changes are staged for approval."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "reminder_id": {"type": "STRING"},
            "title": {"type": "STRING"},
            "detail": {"type": "STRING"},
            "category": {"type": "STRING"},
            "due_at": {"type": "STRING"},
        },
        "required": ["reminder_id"],
    },
)

COMPLETE_PERSONAL_REMINDER = types.FunctionDeclaration(
    name="complete_personal_reminder",
    description="Propose marking a personal reminder done or not done. Staged for approval.",
    parameters={
        "type": "OBJECT",
        "properties": {
            "reminder_id": {"type": "STRING"},
            "is_completed": {"type": "BOOLEAN"},
        },
        "required": ["reminder_id"],
    },
)

DELETE_PERSONAL_REMINDER = types.FunctionDeclaration(
    name="delete_personal_reminder",
    description=(
        "Propose deleting a specific personal reminder. This destructive "
        "action is staged for approval and must only be used on clear request."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {"reminder_id": {"type": "STRING"}},
        "required": ["reminder_id"],
    },
)

PERSONAL_REMINDERS_TOOL = types.Tool(
    function_declarations=[
        LIST_PERSONAL_REMINDERS,
        GET_PERSONAL_REMINDER,
        CREATE_PERSONAL_REMINDER,
        UPDATE_PERSONAL_REMINDER,
        COMPLETE_PERSONAL_REMINDER,
        DELETE_PERSONAL_REMINDER,
    ]
)


def _parse_due_at(value: Optional[str]) -> Optional[str]:
    """Validasi ISO 8601 dan mengembalikan string asli bila valid."""

    if not value:
        return None

    datetime.fromisoformat(value.replace("Z", "+00:00"))
    return value


def execute_list_personal_reminders(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    status = args.get("status", "all")
    limit = min(int(args.get("limit") or 20), 50)
    where = {"pending": " WHERE is_completed = 0", "completed": " WHERE is_completed = 1"}.get(status, "")
    rows = db.rows(
        "SELECT id, title, detail, category, due_at, is_completed FROM personal_reminders"
        f"{where} ORDER BY due_at IS NULL, due_at ASC LIMIT ?",  # tanpa due_at di akhir
        (limit,),
    )
    return {"reminders": rows}, None


def execute_get_personal_reminder(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    reminder_id = args.get("reminder_id")
    reminder = db.row("SELECT * FROM personal_reminders WHERE id = ?", (reminder_id,))
    if reminder is None:
        return {"error": "Reminder tidak ditemukan."}, None
    return {"reminder": reminder}, None


def execute_create_personal_reminder(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    title = (args.get("title") or "").strip()
    if not title:
        return {"error": "title wajib diisi."}, None
    try:
        due_at = _parse_due_at(args.get("due_at"))
    except ValueError:
        return {"error": "due_at harus format ISO 8601 yang valid."}, None

    payload = {"title": title, "detail": args.get("detail"), "category": args.get("category"), "due_at": due_at}
    summary = f'Buat reminder baru: "{title}"'
    if due_at:
        summary += f" ({due_at})"
    return {"status": "staged", "summary": summary}, {
        "kind": "create", "resource": "personal_reminder", "summary": summary, "payload": payload,
    }


def _find_reminder(reminder_id: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(reminder_id, str):
        return None
    return db.row("SELECT id, title FROM personal_reminders WHERE id = ?", (reminder_id,))


def execute_update_personal_reminder(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    reminder_id = args.get("reminder_id")
    existing = _find_reminder(reminder_id)
    if existing is None:
        return {"error": "Reminder tidak ditemukan atau bukan milik kamu."}, None
    try:
        due_at = _parse_due_at(args.get("due_at"))
    except ValueError:
        return {"error": "due_at harus format ISO 8601 yang valid."}, None

    payload: Dict[str, Any] = {"reminder_id": reminder_id}
    for field in ("title", "detail", "category"):
        if args.get(field) is not None:
            payload[field] = args[field]
    if due_at is not None:
        payload["due_at"] = due_at
    summary = f'Ubah reminder "{existing["title"]}"'
    return {"status": "staged", "summary": summary}, {
        "kind": "update", "resource": "personal_reminder", "summary": summary, "payload": payload,
    }


def execute_complete_personal_reminder(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    reminder_id = args.get("reminder_id")
    is_completed = bool(args.get("is_completed", True))
    existing = _find_reminder(reminder_id)
    if existing is None:
        return {"error": "Reminder tidak ditemukan atau bukan milik kamu."}, None
    verb = "selesai" if is_completed else "belum selesai"
    summary = f'Tandai reminder "{existing["title"]}" sebagai {verb}'
    return {"status": "staged", "summary": summary}, {
        "kind": "complete", "resource": "personal_reminder", "summary": summary,
        "payload": {"reminder_id": reminder_id, "is_completed": is_completed},
    }


def execute_delete_personal_reminder(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    reminder_id = args.get("reminder_id")
    existing = _find_reminder(reminder_id)
    if existing is None:
        return {"error": "Reminder tidak ditemukan atau bukan milik kamu."}, None
    summary = f'Hapus reminder "{existing["title"]}"'
    return {"status": "staged", "summary": summary}, {
        "kind": "delete", "resource": "personal_reminder", "summary": summary,
        "payload": {"reminder_id": reminder_id},
    }


TOOL_EXECUTORS = {
    "list_personal_reminders": execute_list_personal_reminders,
    "get_personal_reminder": execute_get_personal_reminder,
    "create_personal_reminder": execute_create_personal_reminder,
    "update_personal_reminder": execute_update_personal_reminder,
    "complete_personal_reminder": execute_complete_personal_reminder,
    "delete_personal_reminder": execute_delete_personal_reminder,
}


def dispatch_tool_call(
    user_id: str, name: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Titik masuk tunggal untuk ``generate_agentic_stream``."""

    executor = TOOL_EXECUTORS.get(name)
    if executor is None:
        return {"error": f"Tool tidak dikenal: {name}"}, None
    try:
        return executor(user_id, args)
    except Exception as exc:
        logger.warning(f"{name} error: {type(exc).__name__}")
        return {"error": "Terjadi kendala saat memproses permintaan ini."}, None


def apply_operation(
    user_id: str,
    operation: Dict[str, Any],
) -> Dict[str, Any]:
    """Eksekusi nyata satu operasi personal_reminder yang disetujui user."""

    kind = operation.get("kind")
    payload = operation.get("payload") or {}

    try:
        if kind == "create":
            title = (payload.get("title") or "").strip()

            if not title:
                return {"status": "failed", "detail": "title kosong."}

            due_at = _parse_due_at(payload.get("due_at"))
            row = {
                "title": title,
                "detail": payload.get("detail"),
                "category": payload.get("category"),
                "due_at": due_at,
            }
            created = db.insert("personal_reminders", row)

            return {
                "status": "applied",
                "detail": f'Reminder "{title}" tersimpan.',
                "reminder_id": created["id"],
            }

        reminder_id = payload.get("reminder_id")

        if not reminder_id:
            return {"status": "failed", "detail": "reminder_id tidak ada."}

        existing = _find_reminder(reminder_id)

        if existing is None:
            return {
                "status": "failed",
                "detail": "Reminder tidak ditemukan atau bukan milik kamu.",
            }

        title = existing["title"]

        if kind == "update":
            update_fields: Dict[str, Any] = {}

            for field in ("title", "detail", "category"):
                if payload.get(field) is not None:
                    update_fields[field] = payload[field]

            if payload.get("due_at") is not None:
                update_fields["due_at"] = _parse_due_at(payload.get("due_at"))

            if not update_fields:
                return {
                    "status": "failed",
                    "detail": "Tidak ada perubahan yang valid.",
                }

            assignments = ", ".join(f"{column} = ?" for column in update_fields)
            db.execute(
                f"UPDATE personal_reminders SET {assignments} WHERE id = ?", (*update_fields.values(), reminder_id)
            )

            return {"status": "applied", "detail": f'Reminder "{title}" diubah.'}

        if kind == "complete":
            is_completed = bool(payload.get("is_completed", True))
            update_fields = {
                "is_completed": is_completed,
                "completed_at": db.now_iso() if is_completed else None,
            }

            db.execute(
                "UPDATE personal_reminders SET is_completed = ?, completed_at = ? WHERE id = ?",
                (is_completed, update_fields["completed_at"], reminder_id),
            )

            verb = "selesai" if is_completed else "belum selesai"
            return {
                "status": "applied",
                "detail": f'Reminder "{title}" ditandai {verb}.',
            }

        if kind == "delete":
            db.execute("DELETE FROM personal_reminders WHERE id = ?", (reminder_id,))

            return {"status": "applied", "detail": f'Reminder "{title}" dihapus.'}

        return {"status": "failed", "detail": f"kind tidak dikenal: {kind}"}

    except Exception as exc:
        logger.warning(f"apply_operation error: {type(exc).__name__}")
        return {
            "status": "failed",
            "detail": "Terjadi kendala saat menyimpan perubahan.",
        }
