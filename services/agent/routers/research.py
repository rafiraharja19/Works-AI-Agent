"""Endpoint job Riset Mendalam; semua rute tersembunyi saat flag off."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import AsyncIterator

from auth import get_current_user
from config import AI_DEEP_RESEARCH
from conversations import advance_active_leaf, get_active_path, get_or_create_conversation, get_owned_message, insert_message, touch_conversation
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from research.jobs import ResearchJobsRepository
from schemas import ResearchCreateRequest
from usage import check_and_increment
from tree_mode import enabled as tree_enabled

router = APIRouter()
repository = ResearchJobsRepository()
_SNAPSHOT_FIELDS = ("id", "conversation_id", "request_message_id", "query", "status", "progress", "checkpoint", "error", "cancel_requested", "budget", "result_message_id", "created_at", "updated_at", "completed_at")


def _snapshot(job: dict) -> dict:
    return {key: job.get(key) for key in _SNAPSHOT_FIELDS}


def _ui_checkpoint(raw: object) -> dict:
    """SSE tidak mengirim kutipan halaman, claims, atau laporan panjang."""
    checkpoint = raw if isinstance(raw, dict) else {}
    material = checkpoint.get("material") or {}
    material = material if isinstance(material, dict) else {}
    plan = material.get("plan") or {}
    plan = plan if isinstance(plan, dict) else {}
    questions = plan.get("subquestions") or []
    notes = material.get("notes") or {}
    sources = ("url", "title", "domain", "favicon", "n", "included", "reason", "error", "published_at", "retrieved_at", "subquestion_id")
    return {
        "completed_stages": checkpoint.get("completed_stages") or [],
        "material": {
            "plan": {"subquestions": [{key: item.get(key) for key in ("id", "question")} for item in questions if isinstance(item, dict)]},
            "notes": {key: {field: note.get(field) for field in ("state", "reason")} for key, note in notes.items() if isinstance(note, dict)} if isinstance(notes, dict) else {},
            "read_sources": [{key: item.get(key) for key in sources} for item in material.get("read_sources") or [] if isinstance(item, dict)],
            "search_candidates": [{key: item.get(key) for key in sources} for item in material.get("search_candidates") or [] if isinstance(item, dict)],
            "partial_reasons": material.get("partial_reasons") or [],
        },
    }


def _enabled() -> bool:
    return AI_DEEP_RESEARCH


def _unavailable() -> None:
    # 404 sengaja, agar flag off tidak mengekspos API/fitur parsial.
    if not _enabled():
        raise HTTPException(status_code=404, detail={"code": "research_disabled", "message": "Mode riset mendalam belum aktif."})


def _owned_or_404(job_id: str, user_id: str) -> dict:
    try:
        job = repository.get_owned(job_id, user_id)
    except Exception as exc:
        raise HTTPException(status_code=503, detail={"code": "research_unavailable", "message": "Penyimpanan riset belum siap."}) from exc
    if not job:
        raise HTTPException(status_code=404, detail={"code": "research_not_found", "message": "Job riset tidak ditemukan."})
    return job


@router.post("/api/research", status_code=202)
async def create_research_job(body: ResearchCreateRequest, current_user: dict = Depends(get_current_user)) -> dict:
    _unavailable()
    # Incognito tidak dapat memenuhi conversation_id; helper ini juga menyaring owner.
    conversation = await asyncio.to_thread(get_or_create_conversation, body.conversation_id, current_user["user_id"])
    try:
        existing = await asyncio.to_thread(repository.get_existing, current_user["user_id"], body.idempotency_key)
    except Exception as exc:
        raise HTTPException(status_code=503, detail={"code": "research_unavailable", "message": "Penyimpanan riset belum siap."}) from exc
    if existing:
        return {"job_id": existing["id"], "idempotent": True}
    if not await asyncio.to_thread(check_and_increment, current_user["user_id"], "research_jobs"):
        raise HTTPException(status_code=429, detail={"code": "research_daily_limit", "message": "Batas riset harian sudah tercapai."})
    request_message_id = body.request_message_id
    if request_message_id:
        request_message = await asyncio.to_thread(get_owned_message, body.conversation_id, request_message_id, current_user["user_id"])
        if request_message.get("role") != "user":
            raise HTTPException(status_code=422, detail={"code": "research_request_message_invalid", "message": "Pesan permintaan riset harus berupa pesan pengguna."})
    else:
        parent_id = None
        if tree_enabled():
            path = await asyncio.to_thread(get_active_path, body.conversation_id)
            parent_id = str(path[-1]["id"]) if path else None
        request = await asyncio.to_thread(
            insert_message, body.conversation_id, "user", body.query.strip(), parent_id=parent_id,
        )
        request_message_id = str(request["id"])
        if tree_enabled():
            await asyncio.to_thread(advance_active_leaf, body.conversation_id, parent_id, request_message_id)
    try:
        job = await asyncio.to_thread(repository.create, {
            "user_id": current_user["user_id"], "conversation_id": body.conversation_id,
            "request_message_id": request_message_id, "idempotency_key": body.idempotency_key,
            "status": "queued", "query": body.query.strip(), "options": body.options,
            "checkpoint": {}, "progress": {"stage": "queued", "completed": 0, "total": 8},
            "budget": {},
        })
    except Exception as exc:
        # DB unik adalah arbiter saat dua request dengan key sama tiba bersamaan.
        try:
            existing = await asyncio.to_thread(repository.get_existing, current_user["user_id"], body.idempotency_key)
        except Exception:
            existing = None
        if existing:
            return {"job_id": existing["id"], "idempotent": True}
        raise HTTPException(status_code=503, detail={"code": "research_unavailable", "message": "Job riset tidak dapat dibuat."}) from exc
    try:
        await asyncio.to_thread(touch_conversation, body.conversation_id)
    except Exception as exc:
        # Job sudah durable; metadata best-effort tidak boleh mengubah penerimaan POST.
        logging.getLogger(__name__).warning("metadata percakapan riset gagal: %s", type(exc).__name__)
    return {"job_id": job["id"]}


@router.get("/api/research")
async def list_research_jobs(conversation_id: str = Query(min_length=1, max_length=200), current_user: dict = Depends(get_current_user)) -> dict:
    _unavailable()
    try:
        await asyncio.to_thread(get_or_create_conversation, conversation_id, current_user["user_id"])
        jobs = await asyncio.to_thread(repository.list_owned, conversation_id, current_user["user_id"])
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail={"code": "research_unavailable", "message": "Penyimpanan riset belum siap."}) from exc
    return {"jobs": [_snapshot(job) for job in jobs]}


@router.get("/api/research/{job_id}")
async def get_research_job(job_id: str, current_user: dict = Depends(get_current_user)) -> dict:
    _unavailable()
    job = await asyncio.to_thread(_owned_or_404, job_id, current_user["user_id"])
    return _snapshot(job)


async def _events(job_id: str, user_id: str, last_event_id: str | None) -> AsyncIterator[str]:
    last = last_event_id or ""
    while True:
        job = await asyncio.to_thread(_owned_or_404, job_id, user_id)
        marker = f"{job.get('updated_at') or ''}:{job.get('status') or ''}"
        if marker != last:
            last = marker
            payload = _snapshot(job)
            payload["checkpoint"] = _ui_checkpoint(job.get("checkpoint"))
            yield f"id: {marker}\nevent: progress\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
        if job.get("status") in ("done", "failed", "cancelled"):
            return
        yield ": keepalive\n\n"
        await asyncio.sleep(2)


@router.get("/api/research/{job_id}/events")
async def research_events(job_id: str, last_event_id: str | None = Header(default=None), current_user: dict = Depends(get_current_user)) -> StreamingResponse:
    _unavailable()
    await asyncio.to_thread(_owned_or_404, job_id, current_user["user_id"])
    return StreamingResponse(_events(job_id, current_user["user_id"], last_event_id), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


@router.post("/api/research/{job_id}/cancel")
async def cancel_research_job(job_id: str, current_user: dict = Depends(get_current_user)) -> dict:
    _unavailable()
    await asyncio.to_thread(_owned_or_404, job_id, current_user["user_id"])
    try:
        cancelled = await asyncio.to_thread(repository.request_cancel, job_id, current_user["user_id"])
    except Exception as exc:
        raise HTTPException(status_code=503, detail={"code": "research_unavailable", "message": "Pembatalan tidak dapat disimpan."}) from exc
    if not cancelled:
        raise HTTPException(status_code=404, detail={"code": "research_not_found", "message": "Job riset tidak ditemukan."})
    return {"job_id": job_id, "cancel_requested": True}
