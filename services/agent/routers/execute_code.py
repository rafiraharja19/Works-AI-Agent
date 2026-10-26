"""Sakelar tool ``execute_code`` (15.8-c): mati bawaan; status Docker dan batas ditampilkan."""

import asyncio
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

import tools_execute_code
from store import audit

router = APIRouter()


class ExecuteCodeSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


@router.get("/api/execute-code")
async def get_execute_code() -> dict[str, Any]:
    return await asyncio.to_thread(tools_execute_code.status)


@router.put("/api/execute-code")
async def put_execute_code(body: ExecuteCodeSettings) -> dict[str, Any]:
    await asyncio.to_thread(tools_execute_code.set_enabled, body.enabled)
    try:
        await asyncio.to_thread(audit.record, "execute_code_settings", "write", "approved", summary="nyalakan execute_code" if body.enabled else "matikan execute_code", actor="user")
    except Exception:  # noqa: BLE001
        pass
    return await asyncio.to_thread(tools_execute_code.status)
