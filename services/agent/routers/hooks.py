"""Webhook masuk (Fase 15.5-e): pengelolaan hook (token sesi) dan pemicu ``POST /api/hooks/{id}`` (token hook)."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

import webhooks
from store import audit

router = APIRouter()

_UNAUTHORIZED = {"code": "invalid_hook_token", "message": "Missing or invalid webhook token."}


class HookCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    instruction: str = Field(min_length=1, max_length=4000)
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


class HookUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    instruction: Optional[str] = Field(default=None, min_length=1, max_length=4000)
    enabled: Optional[bool] = None
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


def _audit(summary: str, **detail: Any) -> None:
    audit.record("webhook", "admin", "approved", summary=summary, detail=detail or None, actor="user")


def _error(exc: webhooks.HookError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


async def _call(func, *args):
    try:
        return await asyncio.to_thread(func, *args)
    except webhooks.HookError as exc:
        raise _error(exc) from None


@router.get("/api/hooks")
async def list_hooks(
    team_id: Optional[str] = Query(default=None),
    bot_id: Optional[str] = Query(default=None),
) -> dict:
    return {"hooks": await asyncio.to_thread(lambda: webhooks.list_hooks(team_id=team_id, bot_id=bot_id)), "rate_limit_per_minute": webhooks.RATE_LIMIT_PER_MINUTE}


@router.post("/api/hooks", status_code=201)
async def create_hook(body: HookCreate) -> dict:
    try:
        hook = await asyncio.to_thread(webhooks.create, body.name, body.instruction, team_id=body.team_id, bot_id=body.bot_id)
    except webhooks.HookError as exc:
        raise _error(exc) from None
    await asyncio.to_thread(_audit, "buat webhook", hook=hook["id"], name=hook["name"], team_id=hook["team_id"], bot_id=hook["bot_id"])
    return hook


@router.patch("/api/hooks/{hook_id}")
async def update_hook(hook_id: str, body: HookUpdate) -> dict:
    changes = body.model_dump(exclude_unset=True)
    hook = await _call(webhooks.update, hook_id, changes)
    await asyncio.to_thread(_audit, "ubah webhook", hook=hook_id, fields=sorted(changes))
    return hook


@router.post("/api/hooks/{hook_id}/rotate")
async def rotate_hook(hook_id: str) -> dict:
    hook = await _call(webhooks.rotate, hook_id)
    await asyncio.to_thread(_audit, "putar token webhook", hook=hook_id)
    return hook


@router.delete("/api/hooks/{hook_id}")
async def delete_hook(hook_id: str) -> dict:
    removed = await asyncio.to_thread(webhooks.delete, hook_id)
    if not removed:
        raise HTTPException(status_code=404, detail={"code": "hook_not_found", "message": "Webhook not found."})
    await asyncio.to_thread(_audit, "hapus webhook", hook=hook_id)
    return {"removed": True}


def _source(request: Request) -> str:
    scope = request.scope
    raw = str(scope.get("works_source") or (request.client.host if request.client else "local"))
    return "".join(ch for ch in raw if ch.isalnum() or ch in ".:-_")[:64] or "local"


def _bearer(request: Request) -> str:
    scheme, _, supplied = request.headers.get("authorization", "").partition(" ")
    return supplied.strip() if scheme.lower() == "bearer" else ""


@router.post("/api/hooks/{hook_id}", status_code=202)
async def fire_hook(hook_id: str, request: Request):
    """Dipicu sistem luar. Auth = token hook (``Authorization: Bearer``); token sesi aplikasi tidak dipakai di sini."""
    source = _source(request)
    if webhooks.failure_limiter.locked(source):
        return JSONResponse({"detail": {"code": "too_many_attempts", "message": "Too many failed attempts. Try again in a minute."}}, status_code=429, headers={"Retry-After": "60"})
    row = await asyncio.to_thread(webhooks.authenticate, hook_id, _bearer(request))
    if row is None:
        webhooks.failure_limiter.record(source)
        raise HTTPException(status_code=401, detail=_UNAUTHORIZED)
    if webhooks.rate_limiter.locked(row["id"]):
        return JSONResponse({"detail": {"code": "rate_limited", "message": f"At most {webhooks.RATE_LIMIT_PER_MINUTE} requests per minute for this webhook."}}, status_code=429, headers={"Retry-After": "60"})
    webhooks.rate_limiter.record(row["id"])
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > webhooks.MAX_BODY_BYTES:
        raise HTTPException(status_code=413, detail={"code": "body_too_large", "message": f"The request body can be at most {webhooks.MAX_BODY_BYTES} bytes."})
    body = b""
    async for chunk in request.stream():
        body += chunk
        if len(body) > webhooks.MAX_BODY_BYTES:
            raise HTTPException(status_code=413, detail={"code": "body_too_large", "message": f"The request body can be at most {webhooks.MAX_BODY_BYTES} bytes."})
    try:
        run_id = await webhooks.fire(row, body)
    except webhooks.HookError as exc:
        raise _error(exc) from None
    await asyncio.to_thread(audit.record, "webhook", "admin", "approved", summary=f"webhook dipicu: {row['name']}", detail={"hook": row["id"], "bytes": len(body)}, channel="webhook", actor="system")
    return {"run_id": run_id}
