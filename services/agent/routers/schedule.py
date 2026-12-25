"""Tugas terjadwal dan notifikasi (Fase 5): semua diatur pengguna lewat API/UI, tidak ada jadwal yang tertanam di kode."""

import asyncio
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Header, HTTPException, Query
from api_errors import api_error
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import job_envelope
import schedule
import scheduler as scheduler_module
from run_manager import manager as run_manager
from store import jobs as job_store

router = APIRouter()

SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"}
NOTIFY_POLL_SECONDS = 2.0
NOTIFY_KEEPALIVE_SECONDS = 15.0


class JobCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    instruction: str = Field(min_length=1, max_length=8000)
    schedule_kind: Literal["once", "interval", "daily", "weekly", "cron"]
    schedule_spec: dict[str, Any]
    catch_up: Literal["skip", "run_once"] = "run_once"
    max_seconds: int = Field(default=600, ge=10, le=3600)
    max_steps: int = Field(default=4, ge=1, le=50)
    notify: Optional[dict[str, Any]] = None
    mode: Optional[Literal["manual", "plan", "auto", "full_access"]] = None  # kosong = mode Bot (tanpa Bot: manual). Fase 18.5: Plan = meneliti lalu menyimpan rencana; Auto hanya dari desktop (pemilik membuat/mengubah job)
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


class JobUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    instruction: Optional[str] = Field(default=None, min_length=1, max_length=8000)
    schedule_kind: Optional[Literal["once", "interval", "daily", "weekly", "cron"]] = None
    schedule_spec: Optional[dict[str, Any]] = None
    catch_up: Optional[Literal["skip", "run_once"]] = None
    max_seconds: Optional[int] = Field(default=None, ge=10, le=3600)
    max_steps: Optional[int] = Field(default=None, ge=1, le=50)
    notify: Optional[dict[str, Any]] = None
    mode: Optional[Literal["manual", "plan", "auto", "full_access"]] = None
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


class PreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schedule_kind: Literal["once", "interval", "daily", "weekly", "cron"]
    schedule_spec: dict[str, Any]
    count: int = Field(default=5, ge=1, le=20)


class ReadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Optional[int] = None  # kosong = tandai semua dibaca


def _bad(exc: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


def _job_or_404(job_id: str) -> dict[str, Any]:
    job = job_store.get_job(job_id)
    if job is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return job


def _with_bot_mode(job: dict[str, Any]) -> dict[str, Any]:
    """Formulir memberi tahu bila mode jadwal lebih longgar daripada mode Bot (yang berlaku tetap mode Bot)."""
    return {**job, "bot_mode": job_store.bot_mode(job.get("team_id"), job.get("bot_id"))}


@router.get("/api/schedule/jobs")
async def list_jobs(
    status: Optional[Literal["active", "paused", "done"]] = Query(default=None),
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> dict:
    return {"jobs": await asyncio.to_thread(lambda: [_with_bot_mode(job) for job in job_store.list_jobs(status, team_id=team_id, bot_id=bot_id)])}


@router.post("/api/schedule/jobs", status_code=201)
async def create_job(body: JobCreate) -> dict:
    try:
        return await asyncio.to_thread(
            job_store.create_job, body.name, body.instruction, body.schedule_kind, body.schedule_spec,
            catch_up=body.catch_up, max_seconds=body.max_seconds, max_steps=body.max_steps, notify=body.notify, mode=body.mode,
            team_id=body.team_id, bot_id=body.bot_id,
        )
    except job_store.JobError as exc:
        raise _bad(exc) from None


@router.get("/api/schedule/jobs/{job_id}")
async def get_job(job_id: str) -> dict:
    return await asyncio.to_thread(lambda: _with_bot_mode(_job_or_404(job_id)))


@router.patch("/api/schedule/jobs/{job_id}")
async def update_job(job_id: str, body: JobUpdate) -> dict:
    changes = body.model_dump(exclude_unset=True)
    try:
        job = await asyncio.to_thread(job_store.update_job, job_id, changes)
    except job_store.JobError as exc:
        raise _bad(exc) from None
    if job is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return job


class EnvelopeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    read_folders: list[str] = Field(default_factory=list, max_length=job_envelope.MAX_FOLDERS)
    write_folders: list[str] = Field(default_factory=list, max_length=job_envelope.MAX_FOLDERS)
    tools: list[str] = Field(default_factory=list, max_length=20)
    shell_patterns: list[str] = Field(default_factory=list, max_length=job_envelope.MAX_PATTERNS)
    max_actions: int = Field(default=job_envelope.DEFAULT_MAX_ACTIONS, ge=1, le=job_envelope.MAX_ACTIONS_LIMIT)


class EnvelopeApproveBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hash: str = Field(min_length=64, max_length=64)


def _envelope_or_404(job_id: str) -> dict:
    result = job_envelope.status(job_id)
    if result is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return result


@router.get("/api/schedule/jobs/{job_id}/envelope")
async def get_envelope(job_id: str) -> dict:
    """Amplop izin job (Fase 18.5b): isi, hash yang harus dilihat pemilik, ringkasan bahasa biasa, dan apakah sudah disetujui (hash cocok dengan isi job sekarang)."""
    return await asyncio.to_thread(_envelope_or_404, job_id)


@router.put("/api/schedule/jobs/{job_id}/envelope")
async def put_envelope(job_id: str, body: EnvelopeBody) -> dict:
    """Simpan amplop. BELUM berlaku sampai disetujui lewat ``/envelope/approve``; mengganti amplop mencabut persetujuan lama."""
    try:
        result = await asyncio.to_thread(job_envelope.set_envelope, job_id, body.model_dump())
    except job_envelope.EnvelopeError as exc:
        raise api_error(400, "invalid_envelope", str(exc)) from None
    if result is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return result


@router.post("/api/schedule/jobs/{job_id}/envelope/approve")
async def approve_envelope(job_id: str, body: EnvelopeApproveBody) -> dict:
    """Pemilik menyetujui amplop yang ia lihat (``hash`` dari GET/PUT). Job berubah sejak itu = 409."""
    try:
        result = await asyncio.to_thread(job_envelope.approve, job_id, body.hash)
    except job_envelope.EnvelopeError as exc:
        raise api_error(409, "envelope_changed", str(exc)) from None
    if result is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return result


@router.delete("/api/schedule/jobs/{job_id}/envelope")
async def delete_envelope(job_id: str) -> dict:
    if not await asyncio.to_thread(job_envelope.clear, job_id):
        raise api_error(404, "task_not_found", "Task not found.")
    return {"cleared": True}


@router.delete("/api/schedule/jobs/{job_id}")
async def delete_job(job_id: str) -> dict:
    if not await asyncio.to_thread(job_store.delete_job, job_id):
        raise api_error(404, "task_not_found", "Task not found.")
    return {"removed": True}


async def _set_status(job_id: str, status: str) -> dict:
    try:
        job = await asyncio.to_thread(job_store.set_status, job_id, status)
    except job_store.JobError as exc:
        raise _bad(exc) from None
    if job is None:
        raise api_error(404, "task_not_found", "Task not found.")
    return job


@router.post("/api/schedule/jobs/{job_id}/pause")
async def pause_job(job_id: str) -> dict:
    """Tahan jadwal (eksekusi yang sedang berjalan tidak dihentikan; pakai stop pada run-nya)."""
    return await _set_status(job_id, "paused")


@router.post("/api/schedule/jobs/{job_id}/resume")
async def resume_job(job_id: str) -> dict:
    return await _set_status(job_id, "active")


@router.post("/api/schedule/jobs/{job_id}/run-now", status_code=202)
async def run_job_now(job_id: str) -> dict:
    run_id = await scheduler_module.scheduler.run_now(job_id)
    if run_id is None:
        raise api_error(404, "task_not_found", "Task not found.")
    if run_id == "":
        raise api_error(409, "task_still_running", "This job is still running.")
    return {"run_id": run_id}


@router.get("/api/schedule/jobs/{job_id}/runs")
async def list_runs(job_id: str, limit: int = Query(default=50, ge=1, le=200)) -> dict:
    await asyncio.to_thread(_job_or_404, job_id)
    return {"runs": await asyncio.to_thread(job_store.list_runs, job_id, limit)}


@router.post("/api/schedule/runs/{run_id}/stop")
async def stop_run(run_id: str) -> dict:
    run = await asyncio.to_thread(job_store.get_run, run_id)
    if run is None:
        raise api_error(404, "run_not_found", "Run not found.")
    if run["status"] != "running" or not run.get("task_id") or not run_manager.stop(run["task_id"]):
        raise api_error(409, "run_not_running", "That run is not running.")
    return {"run_id": run_id, "stopping": True}


@router.post("/api/schedule/preview")
async def preview(body: PreviewRequest) -> dict:
    """Pratinjau waktu eksekusi berikutnya untuk formulir UI (tanpa menyimpan apa pun)."""
    try:
        spec = schedule.validate(body.schedule_kind, body.schedule_spec)
        times = schedule.preview(body.schedule_kind, spec, body.count)
    except schedule.ScheduleError as exc:
        raise _bad(exc) from None
    return {"schedule_spec": spec, "next": [schedule.iso(moment) for moment in times], "timezone": str(schedule.local_tz())}


# --- notifikasi ----------------------------------------------------------------------------------------------------


@router.get("/api/notifications/channels")
async def notification_channels() -> dict:
    return {
        "available": list(job_store.NOTIFY_CHANNELS_AVAILABLE),
        "planned": list(job_store.NOTIFY_CHANNELS_PLANNED),
        "events": list(job_store.NOTIFY_EVENTS),
    }


@router.get("/api/notifications")
async def list_notifications(
    channel: Optional[str] = Query(default=None),
    unread: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> dict:
    return {"notifications": await asyncio.to_thread(lambda: job_store.list_notifications(channel, unread, limit, team_id=team_id, bot_id=bot_id))}


@router.post("/api/notifications/read")
async def read_notifications(body: ReadRequest) -> dict:
    return {"updated": await asyncio.to_thread(job_store.mark_read, body.id)}


async def _notification_stream(after: int):
    """SSE untuk kanal ``desktop``: kirim baris baru (``id:`` = id notifikasi) dan tandai terkirim."""
    idle = 0.0
    while True:
        rows = await asyncio.to_thread(job_store.notifications_after, "desktop", after)
        for row in rows:
            after = row["id"]
            await asyncio.to_thread(job_store.mark_delivered, row["id"])
            payload = {k: row[k] for k in ("id", "created_at", "job_id", "run_id", "event", "title", "body")}
            import json

            yield f"id: {row['id']}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
            idle = 0.0
        await asyncio.sleep(NOTIFY_POLL_SECONDS)
        idle += NOTIFY_POLL_SECONDS
        if idle >= NOTIFY_KEEPALIVE_SECONDS:
            idle = 0.0
            yield ": keepalive\n\n"


@router.get("/api/notifications/stream")
async def stream_notifications(last_event_id: Optional[str] = Header(default=None), after: int = Query(default=0, ge=0)) -> StreamingResponse:
    """Notifikasi desktop (untuk notifikasi OS di Electron). Sambung ulang dengan ``Last-Event-ID``."""
    try:
        start = int(last_event_id) if last_event_id not in (None, "") else after
    except ValueError:
        start = after
    return StreamingResponse(_notification_stream(max(start, 0)), media_type="text/event-stream", headers=SSE_HEADERS)
