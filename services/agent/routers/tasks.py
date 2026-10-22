"""Endpoint tugas agent (Run Manager, Fase 3): daftar, status, langganan event (`Last-Event-ID`), dan stop."""

import asyncio
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Query
from api_errors import api_error
from fastapi.responses import StreamingResponse

from run_manager import manager
from store import tasks as task_store

router = APIRouter()

SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"}


def _public(row: dict) -> dict:
    return {key: row.get(key) for key in ("id", "kind", "conversation_id", "channel", "status", "error", "last_seq", "created_at", "updated_at", "finished_at")}


def _live_or_stored(task_id: str) -> Optional[dict]:
    run = manager.get(task_id)
    if run is not None:
        return {
            "id": run.id, "kind": run.kind, "conversation_id": run.conversation_id, "channel": run.channel,
            "status": run.status, "error": None, "last_seq": len(run.events), "created_at": None, "updated_at": None, "finished_at": None,
        }
    return None


@router.get("/api/tasks")
async def list_tasks(conversation_id: Optional[str] = Query(default=None), limit: int = Query(default=50, ge=1, le=200)) -> dict:
    rows = await asyncio.to_thread(task_store.list_recent, limit, conversation_id)
    return {"tasks": [_public(row) for row in rows]}


@router.get("/api/tasks/{task_id}")
async def get_task(task_id: str) -> dict:
    row = await asyncio.to_thread(task_store.get, task_id)
    live = _live_or_stored(task_id)
    if row is None and live is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return _public(row) if live is None or row is not None else live


@router.get("/api/tasks/{task_id}/events")
async def task_events(
    task_id: str,
    last_event_id: Optional[str] = Header(default=None),
    after: int = Query(default=0, ge=0),
) -> StreamingResponse:
    """Langganan event. Sambung ulang dengan header ``Last-Event-ID`` (atau ``?after=``): hanya frame sesudah id itu yang dikirim."""
    if manager.get(task_id) is None and await asyncio.to_thread(task_store.get, task_id) is None:
        raise api_error(404, "task_not_found", "Task not found.")
    try:
        start = int(last_event_id) if last_event_id not in (None, "") else after
    except ValueError:
        start = after
    return StreamingResponse(manager.subscribe(task_id, max(start, 0)), media_type="text/event-stream", headers={**SSE_HEADERS, "X-Task-Id": task_id})


@router.post("/api/tasks/{task_id}/stop")
async def stop_task(task_id: str) -> dict:
    if manager.stop(task_id):
        return {"id": task_id, "stopping": True}
    if manager.get(task_id) is None and await asyncio.to_thread(task_store.get, task_id) is None:
        raise api_error(404, "task_not_found", "Task not found.")
    raise api_error(409, "task_not_running", "The task has already finished or is not running.")
