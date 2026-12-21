"""Anggaran token per tugas (Fase 8-API-2) dan batas USD per bulan (8.2c, ditegakkan 22.6-d): `GET|PUT /api/settings/budget`. 0 = tanpa batas.

Dihitung dari telemetri provider (jumlah token yang dilaporkan); provider yang tidak melaporkan token tidak terhitung."""

import asyncio

from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import budget_guard
from store import app_settings, audit

router = APIRouter()


class BudgetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_tokens_per_task: Optional[int] = Field(default=None, ge=0, le=50_000_000)
    max_usd_per_month: Optional[float] = Field(default=None, ge=0, le=app_settings.MAX_USD_PER_MONTH)  # null atau 0 = tanpa batas


@router.get("/api/settings/budget")
async def get_budget() -> dict:
    return await asyncio.to_thread(app_settings.get_settings)


@router.get("/api/settings/budget/status")
async def get_budget_status(team_id: Optional[str] = Query(default=None)) -> dict:
    """Belanja bulan ini (UTC, dari ``usage_calls``) terhadap batas global atau per Team: ``state`` = none | under | near | over."""
    if team_id:
        return await asyncio.to_thread(budget_guard.team_status, team_id)
    return await asyncio.to_thread(budget_guard.status)


@router.put("/api/settings/budget")
async def put_budget(body: BudgetBody) -> dict:
    try:
        settings = await asyncio.to_thread(app_settings.update_settings, body.model_dump(exclude_unset=True))  # hanya kolom yang dikirim; max_usd_per_month=null = tanpa batas
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(budget_guard.check_thresholds)  # batas diturunkan: peringatan 80%/100% langsung terkirim bila sudah terlewati
    await asyncio.to_thread(audit.record, "settings", "admin", "approved", summary="ubah anggaran token per tugas", detail=settings, actor="user")
    return settings
