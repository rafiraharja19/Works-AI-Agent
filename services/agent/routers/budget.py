"""Anggaran token per tugas (Fase 8-API-2): `GET|PUT /api/settings/budget`. 0 = tanpa batas.

Dihitung dari telemetri provider (jumlah token yang dilaporkan); provider yang tidak melaporkan token tidak terhitung."""

import asyncio

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from store import app_settings, audit

router = APIRouter()


class BudgetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_tokens_per_task: int = Field(ge=0, le=50_000_000)


@router.get("/api/settings/budget")
async def get_budget() -> dict:
    return await asyncio.to_thread(app_settings.get_settings)


@router.put("/api/settings/budget")
async def put_budget(body: BudgetBody) -> dict:
    try:
        settings = await asyncio.to_thread(app_settings.update_settings, body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(audit.record, "settings", "admin", "approved", summary="ubah anggaran token per tugas", detail=settings, actor="user")
    return settings
