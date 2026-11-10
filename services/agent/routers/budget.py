"""Anggaran token per tugas (Fase 8-API-2) dan batas USD per bulan (8.2c, belum ditegakkan): `GET|PUT /api/settings/budget`. 0 = tanpa batas.

Dihitung dari telemetri provider (jumlah token yang dilaporkan); provider yang tidak melaporkan token tidak terhitung."""

import asyncio

from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from store import app_settings, audit

router = APIRouter()


class BudgetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_tokens_per_task: Optional[int] = Field(default=None, ge=0, le=50_000_000)
    max_usd_per_month: Optional[float] = Field(default=None, ge=0, le=app_settings.MAX_USD_PER_MONTH)  # null = tanpa batas; belum ditegakkan


@router.get("/api/settings/budget")
async def get_budget() -> dict:
    return await asyncio.to_thread(app_settings.get_settings)


@router.put("/api/settings/budget")
async def put_budget(body: BudgetBody) -> dict:
    try:
        settings = await asyncio.to_thread(app_settings.update_settings, body.model_dump(exclude_unset=True))  # hanya kolom yang dikirim; max_usd_per_month=null = tanpa batas
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(audit.record, "settings", "admin", "approved", summary="ubah anggaran token per tugas", detail=settings, actor="user")
    return settings
