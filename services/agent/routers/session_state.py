"""Keadaan sesi dari server (14b-L L1.2, N14b-5): data yang sudah tersimpan dan hilang di klien setelah muat ulang."""

import asyncio
from typing import Any

from fastapi import APIRouter
from api_errors import api_error

import goal as goals
import tools_todo
from account_memory import ALLOWED_KEYS
from store import chat_data, db

router = APIRouter()

_RUN_COLUMNS = "id, parent_task_id, profile_id, profile_name, status, instruction, tokens, error, created_at, finished_at, message_id"
_BG_PUBLIC = ("id", "kind", "title", "status", "conversation_id", "source_conversation_id", "error", "created_at", "finished_at", "seen_at", "message_id")
_GOAL_PUBLIC = ("text", "phase", "steps", "tokens", "max_steps", "max_tokens", "reason", "updated_at", "message_id")


def _collect(conversation_id: str) -> dict[str, Any]:
    runs = db.rows(f"SELECT {_RUN_COLUMNS} FROM subagent_runs WHERE conversation_id = ? ORDER BY created_at, id LIMIT 200", (conversation_id,))
    bg = db.rows(
        "SELECT * FROM background_runs WHERE source_conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT 50",
        (conversation_id,),
    )
    goal = goals.get(conversation_id)
    prefs = db.rows(
        "SELECT preference_key, preference_value, version, source_message_id, updated_at FROM account_preferences "
        "WHERE source_conversation_id = ? ORDER BY updated_at, preference_key",
        (conversation_id,),
    )
    return {
        "subagents": runs,
        "background": [{key: row.get(key) for key in _BG_PUBLIC} for row in bg],
        "todos": tools_todo.get(conversation_id),
        "goal": {key: goal[key] for key in _GOAL_PUBLIC} if goal else None,
        "saved_preferences": [
            {
                "key": p["preference_key"],
                "label": ALLOWED_KEYS[p["preference_key"]].label if p["preference_key"] in ALLOWED_KEYS else p["preference_key"],
                "value": p["preference_value"],
                "version": p["version"],
                "message_id": p["source_message_id"],
                "updated_at": p["updated_at"],
            }
            for p in prefs
        ],
    }


@router.get("/api/conversations/{conversation_id}/session-state")
async def get_session_state(conversation_id: str) -> dict:
    """Lima data sesi dari tabel yang sudah ada. ``previous_value`` preferensi (untuk Undo) tidak disimpan server: lihat laporan L1.2."""
    if await asyncio.to_thread(chat_data.get_conversation, conversation_id) is None:
        raise api_error(404, "conversation_not_found", "Conversation not found.")
    return await asyncio.to_thread(_collect, conversation_id)
