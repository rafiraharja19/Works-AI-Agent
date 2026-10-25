"""Proactive check (Fase 15.5-d): pengaturan, status, dan pemeriksaan manual."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import proactive
from store import audit

router = APIRouter()


class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    interval_minutes: Optional[int] = Field(default=None, ge=proactive.MIN_INTERVAL, le=proactive.MAX_INTERVAL)
    start_hour: Optional[int] = Field(default=None, ge=0, le=24)
    end_hour: Optional[int] = Field(default=None, ge=0, le=24)


def _audit(summary: str, **detail: Any) -> None:
    audit.record("proactive", "admin", "approved", summary=summary, detail=detail or None, actor="user")


@router.get("/api/proactive")
async def get_proactive() -> dict:
    return await asyncio.to_thread(proactive.overview)


@router.put("/api/proactive/settings")
async def put_proactive_settings(body: SettingsBody) -> dict:
    try:
        await asyncio.to_thread(lambda: proactive.set_settings(**body.model_dump(exclude_unset=True)))
    except proactive.ProactiveError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None
    await asyncio.to_thread(_audit, "ubah pengaturan proactive check", **body.model_dump(exclude_unset=True))
    return await asyncio.to_thread(proactive.overview)


@router.post("/api/proactive/run")
async def run_proactive() -> dict:
    """Periksa sekarang (mengabaikan jam aktif dan idle, tetap memakai jatah model)."""
    result = await asyncio.to_thread(lambda: proactive.run(manual=True))
    await asyncio.to_thread(_audit, "periksa proactive manual", result=result["result"])
    return result
