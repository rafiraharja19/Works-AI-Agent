"""Retensi data (Fase 12.3): `GET|PUT /api/settings/retention` dan `POST /api/maintenance/prune` (bersihkan sekarang)."""

import asyncio

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from routers.supervisor import prune_tool_versions
from store import audit, retention

router = APIRouter()


class RetentionBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    log_days: int | None = Field(default=None, ge=7, le=3650)
    audit_days: int | None = Field(default=None, ge=30, le=3650)
    backups_keep: int | None = Field(default=None, ge=1, le=100)
    tool_versions_keep: int | None = Field(default=None, ge=0, le=20)


@router.get("/api/settings/retention")
async def get_retention() -> dict:
    return await asyncio.to_thread(retention.get_settings)


@router.put("/api/settings/retention")
async def put_retention(body: RetentionBody) -> dict:
    changes = body.model_dump(exclude_none=True)
    try:
        settings = await asyncio.to_thread(retention.update_settings, changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_retention", "message": str(exc)}) from None
    await asyncio.to_thread(audit.record_quietly, "settings:retention", "admin", "approved", summary="ubah batas retensi data", detail=changes, actor="user")
    return settings


@router.post("/api/maintenance/prune")
async def prune_now() -> dict:
    report = await asyncio.to_thread(retention.run_all, prune_tool_versions)
    await asyncio.to_thread(audit.record_quietly, "maintenance:prune", "admin", "executed", summary="bersihkan data lama", detail={k: v for k, v in report.items() if k != "settings"}, actor="user")
    return report
