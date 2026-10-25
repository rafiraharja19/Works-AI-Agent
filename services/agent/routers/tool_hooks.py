"""Hooks pre/post tool (Fase 15.5-h): daftar, sakelar global, buat, setujui, matikan, uji, hapus. Hanya token sesi lokal; tidak ada di daftar putih remote."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import tool_hooks
from store import audit

router = APIRouter()


class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


class HookCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    event: str
    argv: list[str] = Field(min_length=1, max_length=tool_hooks.MAX_ARGV)
    tools: Optional[list[str]] = Field(default=None, max_length=20)
    timeout: int = Field(default=tool_hooks.DEFAULT_TIMEOUT, ge=1, le=tool_hooks.MAX_TIMEOUT)


class HookPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    argv: Optional[list[str]] = Field(default=None, min_length=1, max_length=tool_hooks.MAX_ARGV)
    tools: Optional[list[str]] = Field(default=None, max_length=20)
    timeout: Optional[int] = Field(default=None, ge=1, le=tool_hooks.MAX_TIMEOUT)


class TestBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tool: str = Field(default="run_shell", max_length=64)


def _audit(summary: str, **detail: Any) -> None:
    audit.record("tool_hook", "admin", "approved", summary=summary, detail=detail or None, actor="user")


async def _call(func, *args, **kwargs):
    try:
        return await asyncio.to_thread(lambda: func(*args, **kwargs))
    except tool_hooks.HookError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None


@router.get("/api/tool-hooks")
async def list_hooks() -> dict:
    return {"enabled": await asyncio.to_thread(tool_hooks.enabled), "hooks": await asyncio.to_thread(tool_hooks.list_hooks), "max_hooks": tool_hooks.MAX_HOOKS}


@router.put("/api/tool-hooks/settings")
async def put_settings(body: SettingsBody) -> dict:
    await asyncio.to_thread(tool_hooks.set_enabled, body.enabled)
    await asyncio.to_thread(_audit, "nyalakan hooks tool" if body.enabled else "matikan hooks tool")
    return {"enabled": body.enabled}


@router.post("/api/tool-hooks", status_code=201)
async def create_hook(body: HookCreate) -> dict:
    hook = await _call(tool_hooks.create, body.name, body.event, body.argv, body.tools, body.timeout)
    await asyncio.to_thread(_audit, "buat hook tool (belum disetujui)", hook=hook["id"], event=hook["event"])
    return hook


@router.patch("/api/tool-hooks/{hook_id}")
async def patch_hook(hook_id: str, body: HookPatch) -> dict:
    changes = body.model_dump(exclude_unset=True)
    hook = await _call(tool_hooks.update, hook_id, changes)
    await asyncio.to_thread(_audit, "ubah hook tool", hook=hook_id, fields=sorted(changes))
    return hook


@router.post("/api/tool-hooks/{hook_id}/approve")
async def approve_hook(hook_id: str) -> dict:
    hook = await _call(tool_hooks.approve, hook_id)
    await asyncio.to_thread(_audit, "setujui hook tool", hook=hook_id, argv=hook["argv"], hashes=hook["script_hashes"])
    return hook


@router.post("/api/tool-hooks/{hook_id}/disable")
async def disable_hook(hook_id: str) -> dict:
    hook = await _call(tool_hooks.disable, hook_id)
    await asyncio.to_thread(_audit, "matikan hook tool", hook=hook_id)
    return hook


@router.post("/api/tool-hooks/{hook_id}/test")
async def test_hook(hook_id: str, body: TestBody) -> dict:
    return await _call(tool_hooks.test_run, hook_id, body.tool)


@router.delete("/api/tool-hooks/{hook_id}")
async def delete_hook(hook_id: str) -> dict:
    if not await asyncio.to_thread(tool_hooks.delete, hook_id):
        raise HTTPException(status_code=404, detail={"code": "hook_not_found", "message": "Hook not found."})
    await asyncio.to_thread(_audit, "hapus hook tool", hook=hook_id)
    return {"removed": True}
