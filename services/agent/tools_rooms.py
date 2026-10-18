"""Function-calling tools read-only untuk data room (kelas).

Tool ini hanya membaca room yang diikuti pengguna, task room, progress, dan
submission FINAL. Keanggotaan serta hak melihat semua anggota diverifikasi
manual karena Supabase service-role melewati RLS.
"""

from typing import Any, Dict, List, Optional, Tuple

from google.genai import types

from rag import supabase

import logging

logger = logging.getLogger(__name__)


def _get_room_membership(user_id: str, room_id: str) -> Optional[dict]:
    """Kembalikan room bila user adalah creator atau anggota; selain itu None."""

    room = (
        supabase.table("rooms")
        .select("id, name, created_by")
        .eq("id", room_id)
        .limit(1)
        .execute()
    )

    if not room.data:
        return None

    room_row = room.data[0]
    if room_row["created_by"] == user_id:
        return room_row

    membership = (
        supabase.table("room_members")
        .select("id")
        .eq("room_id", room_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    if not membership.data:
        return None

    return room_row


def _is_room_creator(user_id: str, room_row: dict) -> bool:
    return room_row["created_by"] == user_id


def _room_task_ids(room_id: str, task_id: Optional[str]) -> Optional[List[str]]:
    """Kembalikan task di room; None bila task spesifik tidak berada di room."""

    query = supabase.table("tasks").select("id").eq("room_id", room_id)
    if task_id:
        query = query.eq("id", task_id)

    result = query.execute()
    task_ids = [row["id"] for row in (result.data or [])]
    if task_id and not task_ids:
        return None
    return task_ids


LIST_MY_ROOMS = types.FunctionDeclaration(
    name="list_my_rooms",
    description=(
        "List the classes/rooms the signed-in student belongs to (member "
        "or creator). Call this first if you don't know a room_id."
    ),
    parameters={"type": "OBJECT", "properties": {}, "required": []},
)

LIST_ROOM_TASKS = types.FunctionDeclaration(
    name="list_room_tasks",
    description="List tasks/assignments in a room the user belongs to.",
    parameters={
        "type": "OBJECT",
        "properties": {"room_id": {"type": "STRING"}},
        "required": ["room_id"],
    },
)

LIST_ROOM_TASK_PROGRESS = types.FunctionDeclaration(
    name="list_room_task_progress",
    description=(
        "List task completion progress in a room. Room creators see every "
        "member's progress; regular members only see their own."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "room_id": {"type": "STRING"},
            "task_id": {
                "type": "STRING",
                "description": "Optional: limit to one specific task.",
            },
        },
        "required": ["room_id"],
    },
)

LIST_ROOM_SUBMISSIONS = types.FunctionDeclaration(
    name="list_room_submissions",
    description=(
        "List FINAL (already submitted, not draft) files in a room. Room "
        "creators see everyone's final submissions; regular members only "
        "see their own."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "room_id": {"type": "STRING"},
            "task_id": {
                "type": "STRING",
                "description": "Optional: limit to one specific task.",
            },
        },
        "required": ["room_id"],
    },
)

ROOM_TOOL = types.Tool(
    function_declarations=[
        LIST_MY_ROOMS,
        LIST_ROOM_TASKS,
        LIST_ROOM_TASK_PROGRESS,
        LIST_ROOM_SUBMISSIONS,
    ]
)


def execute_list_my_rooms(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Daftarkan room milik dan room yang diikuti user tanpa duplikasi."""

    created = (
        supabase.table("rooms")
        .select("id, name, course_name")
        .eq("created_by", user_id)
        .execute()
    )
    memberships = (
        supabase.table("room_members")
        .select("room_id")
        .eq("user_id", user_id)
        .execute()
    )
    member_room_ids = [row["room_id"] for row in (memberships.data or [])]
    member_rooms = []
    if member_room_ids:
        member_rooms = (
            supabase.table("rooms")
            .select("id, name, course_name")
            .in_("id", member_room_ids)
            .execute()
            .data
            or []
        )

    rooms_by_id: Dict[str, Dict[str, Any]] = {
        row["id"]: {**row, "role": "creator"} for row in (created.data or [])
    }
    for row in member_rooms:
        rooms_by_id.setdefault(row["id"], {**row, "role": "member"})
    return {"rooms": list(rooms_by_id.values())}, None


def execute_list_room_tasks(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    room_id = args.get("room_id")
    room = _get_room_membership(user_id, room_id)
    if room is None:
        return {"error": "Kamu bukan anggota room ini."}, None

    result = (
        supabase.table("tasks")
        .select("id, title, description, type, due_date, due_time, course, location")
        .eq("room_id", room_id)
        .order("due_date", desc=False)
        .execute()
    )
    return {"tasks": result.data or []}, None


def execute_list_room_task_progress(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    room_id = args.get("room_id")
    task_id = args.get("task_id")
    room = _get_room_membership(user_id, room_id)
    if room is None:
        return {"error": "Kamu bukan anggota room ini."}, None

    task_ids = _room_task_ids(room_id, task_id)
    if task_ids is None:
        return {"error": "Task tidak ditemukan di room ini."}, None
    if not task_ids:
        return {"progress": []}, None

    query = (
        supabase.table("task_progress")
        .select("id, task_id, user_id, status, completed_at")
        .in_("task_id", task_ids)
    )
    if not _is_room_creator(user_id, room):
        query = query.eq("user_id", user_id)
    result = query.execute()
    return {"progress": result.data or []}, None


def execute_list_room_submissions(
    user_id: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    room_id = args.get("room_id")
    task_id = args.get("task_id")
    room = _get_room_membership(user_id, room_id)
    if room is None:
        return {"error": "Kamu bukan anggota room ini."}, None

    task_ids = _room_task_ids(room_id, task_id)
    if task_ids is None:
        return {"error": "Task tidak ditemukan di room ini."}, None
    if not task_ids:
        return {"submissions": []}, None

    query = (
        supabase.table("room_task_submissions")
        .select("id, task_id, user_id, file_name, file_size, finalized_at")
        .in_("task_id", task_ids)
        .not_.is_("finalized_at", "null")
    )
    if not _is_room_creator(user_id, room):
        query = query.eq("user_id", user_id)
    result = query.execute()
    return {"submissions": result.data or []}, None


TOOL_EXECUTORS = {
    "list_my_rooms": execute_list_my_rooms,
    "list_room_tasks": execute_list_room_tasks,
    "list_room_task_progress": execute_list_room_task_progress,
    "list_room_submissions": execute_list_room_submissions,
}


def dispatch_tool_call(
    user_id: str, name: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Titik masuk tunggal function-calling tool room."""

    executor = TOOL_EXECUTORS.get(name)
    if executor is None:
        return {"error": f"Tool tidak dikenal: {name}"}, None
    try:
        return executor(user_id, args)
    except Exception as exc:
        logger.warning(f"{name} error: {type(exc).__name__}")
        return {"error": "Terjadi kendala saat memproses permintaan ini."}, None
