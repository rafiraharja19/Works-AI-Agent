"""Feed aktivitas terpadu (15.11-c): satu daftar untuk semua pekerjaan agent dengan enam status baku, dan penanda sudah dibaca."""

import asyncio
from typing import Any, Literal, Optional

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

import process_manager
from api_errors import api_error
from store import activity

router = APIRouter()

Source = Literal["task", "job_run", "subagent_run", "background_run", "workflow_run", "agent_run"]


class ActivityRef(BaseModel):
    source: Source
    id: str = Field(min_length=1, max_length=120)


class ActivityReadBody(BaseModel):
    items: list[ActivityRef] = Field(max_length=200)


def _processes() -> list[dict[str, Any]]:
    """Proses latar hidup di memori. ``label`` (nama program) menggantikan teks perintah, yang bisa memuat rahasia."""
    found = []
    for view in process_manager.list_processes():
        info = process_manager.get(view["id"])
        if getattr(info, "kind", "") == "agent":  # run agent tampil lewat barisnya sendiri (agent_runs)
            continue
        found.append({**view, "command": "", "label": getattr(info, "label", None)})
    return found


@router.get("/api/activity")
async def list_activity(
    status: Optional[Literal["running", "waiting", "paused", "done", "failed", "cancelled"]] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict:
    return await asyncio.to_thread(lambda: activity.collect(status, limit, processes=_processes()))


@router.post("/api/activity/read")
async def mark_activity_read(body: ActivityReadBody) -> dict:
    if not body.items:
        raise api_error(400, "activity_empty", "Nothing to mark as read.")
    changed = await asyncio.to_thread(activity.mark_seen, [item.model_dump() for item in body.items])
    return {"changed": changed}
