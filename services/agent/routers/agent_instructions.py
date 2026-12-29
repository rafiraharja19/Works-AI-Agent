"""Settings › Developer (31e.11c2): pilihan Classic/Lean dan daftar yang dikirim per jawaban. Hanya nama, model, waktu, jumlah, dan id percakapan buram (tombol Open chat)."""

import asyncio
import json
import re
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from agent_context import assembler
from store import app_settings, audit, db

assembler.saved_profile = app_settings.context_profile

router = APIRouter()

LIMIT = 20  # mockup: "Show all 20"
_NAME = re.compile(r"[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*")


class ProfileBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile: Literal["classic", "lean"]


def _names(value: Any) -> list[str]:
    return [name for name in value if isinstance(name, str) and len(name) <= 80 and _NAME.fullmatch(name)] if isinstance(value, list) else []


def _answers() -> list[dict[str, Any]]:
    # Hanya empat kolom ini yang dibaca: isi pesan dan judul tidak pernah diambil.
    rows = db.connection().execute(
        "SELECT created_at, model, conversation_id, context_log FROM messages WHERE role = 'assistant' AND context_log IS NOT NULL ORDER BY created_at DESC LIMIT ?",
        (LIMIT,),
    ).fetchall()
    out = []
    for created_at, model, conversation_id, raw in rows:
        try:
            log = json.loads(raw)
        except (ValueError, TypeError):
            continue
        if not isinstance(log, dict):
            continue
        out.append(
            {
                "created_at": created_at,
                "model": model,
                "conversation_id": conversation_id,
                "profile": "lean" if log.get("profile") == "lean" else "classic",
                "rules": _names(log.get("rules")),
                "tools": _names(log.get("tools")),
            }
        )
    return out


def _view() -> dict[str, Any]:
    return {"profile": assembler.context_profile(), "env_locked": assembler.env_profile() is not None, "answers": _answers()}


@router.get("/api/agent-instructions")
async def get_agent_instructions() -> dict[str, Any]:
    return await asyncio.to_thread(_view)


@router.put("/api/agent-instructions")
async def put_agent_instructions(body: ProfileBody) -> dict[str, Any]:
    await asyncio.to_thread(app_settings.set_context_profile, body.profile)
    await asyncio.to_thread(audit.record, "agent_instructions", "admin", "approved", summary=f"instruction set {body.profile}", actor="user")
    return await asyncio.to_thread(_view)
