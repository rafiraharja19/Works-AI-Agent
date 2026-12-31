"""``/goal`` (Fase 15.5-b): tujuan lintas giliran per percakapan."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import goal as goals
import tools_skills
from store import audit

router = APIRouter()


class GoalBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=goals.MAX_TEXT)
    max_steps: Optional[int] = Field(default=None, ge=1, le=goals.MAX_STEPS_LIMIT)
    max_tokens: Optional[int] = Field(default=None, ge=goals.MIN_TOKENS, le=goals.MAX_TOKENS_LIMIT)
    skills: list[str] = Field(default_factory=list)  # 38.1b: untuk giliran pertama tujuan saja
    plugins: list[str] = Field(default_factory=list)  # 38.2o: sama


def _public(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    return {key: row[key] for key in ("text", "phase", "steps", "tokens", "max_steps", "max_tokens", "reason", "updated_at")}


def _audit(summary: str, conversation_id: str) -> None:
    audit.record("goal", "admin", "approved", summary=summary, conversation_id=conversation_id, actor="user")


@router.get("/api/conversations/{conversation_id}/goal")
async def get_goal(conversation_id: str) -> dict:
    return {"goal": _public(await asyncio.to_thread(goals.get, conversation_id))}


@router.put("/api/conversations/{conversation_id}/goal")
async def put_goal(conversation_id: str, body: GoalBody) -> dict:
    # ditolak sebelum tujuan ditetapkan
    chosen = await asyncio.to_thread(tools_skills.check_chosen, body.skills, conversation_id) if body.skills else []
    chosen_plugins = await asyncio.to_thread(tools_skills.check_plugins, body.plugins, conversation_id) if body.plugins else []
    try:
        row = await asyncio.to_thread(goals.set_goal, conversation_id, body.text, max_steps=body.max_steps, max_tokens=body.max_tokens)
    except goals.GoalError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None
    for kind, names in (("skills", chosen), ("plugins", chosen_plugins)):
        if names:
            await asyncio.to_thread(goals.set_choice, conversation_id, kind, names)
    await asyncio.to_thread(_audit, "tetapkan tujuan", conversation_id)
    return {"goal": _public(row)}


@router.delete("/api/conversations/{conversation_id}/goal")
async def delete_goal(conversation_id: str) -> dict:
    removed = await asyncio.to_thread(goals.clear, conversation_id)
    if removed:
        await asyncio.to_thread(_audit, "hapus tujuan", conversation_id)
    return {"removed": removed}
