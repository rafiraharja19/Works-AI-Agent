"""Pemakaian model untuk pane Usage (Fase 15.3-f): `GET /api/usage`."""

import asyncio
from datetime import datetime, timedelta

from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

import learning_quota
import provider_router
import style_stats
import tool_compression
from store import audit, db, usage_calls

router = APIRouter()

COLUMNS = ("requests", "input_tokens", "output_tokens", "cached_tokens", "cache_write_tokens", "saved_tokens")


def snapshot(days: int) -> dict:
    today = provider_router.today()
    first = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    stored = db.rows(
        "SELECT u.day, u.provider_id, u.model_id, u.requests, u.input_tokens, u.output_tokens, u.cached_tokens, u.cache_write_tokens, u.saved_tokens, u.cost_usd, u.unpriced_tokens "
        "FROM model_usage u WHERE u.day >= ? AND u.day <= ? ORDER BY u.day DESC, u.provider_id, u.model_id",
        (first, today),
    )
    rows = []
    for row in stored:
        priced = int(row["unpriced_tokens"]) == 0
        rows.append({
            "day": row["day"],
            "provider_id": row["provider_id"],
            "model_id": row["model_id"],
            **{key: int(row[key]) for key in COLUMNS},
            "cost_usd": round(float(row["cost_usd"]), 6) if priced else None,
            "priced": priced,
            "cache_hit_ratio": round(int(row["cached_tokens"]) / int(row["input_tokens"]), 4) if int(row["input_tokens"]) else 0,
        })
    totals = {key: sum(item[key] for item in rows) for key in COLUMNS}
    totals["cost_usd"] = round(sum(float(row["cost_usd"]) for row in stored), 6)  # biaya model berharga; model tanpa harga tidak ikut
    totals["cost_complete"] = all(item["priced"] for item in rows)
    totals["cache_hit_ratio"] = round(totals["cached_tokens"] / totals["input_tokens"], 4) if totals["input_tokens"] else 0
    return {"days": days, "from": first, "to": today, "rows": rows, "totals": totals, "learning": learning_quota.status(), "compression": tool_compression.snapshot(first, today)}


@router.get("/api/usage")
async def get_usage(days: int = Query(default=7, ge=1, le=90)) -> dict:
    """Pemakaian per hari dan model selama ``days`` hari terakhir (hari UTC): permintaan, token, cache, dan biaya daftar-harga."""
    return await asyncio.to_thread(snapshot, days)


class CompressionMode(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["off", "shadow", "on"]


@router.get("/api/usage/compression")
async def get_compression(days: int = Query(default=7, ge=1, le=90)) -> dict:
    """Mode kompresi hasil tool (``off`` / ``shadow``) dan angka bayangan: berapa token yang akan dihemat tanpa mengubah apa pun yang dilihat model (15.10-b)."""
    today = provider_router.today()
    first = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    return await asyncio.to_thread(tool_compression.snapshot, first, today)


@router.put("/api/usage/compression")
async def put_compression(body: CompressionMode) -> dict:
    """Pilih ``off`` atau ``shadow``. ``on`` ditolak (400) sampai pemilik memutuskan setelah meninjau angka bayangan."""
    try:
        mode = await asyncio.to_thread(tool_compression.set_mode, body.mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(audit.record, "tool_compression", "admin", "approved", summary=f"mode kompresi hasil tool: {mode}", detail={"mode": mode}, actor="user")
    return {"mode": mode}


def _first_day(days: int) -> str:
    return (datetime.strptime(provider_router.today(), "%Y-%m-%d") - timedelta(days=days - 1)).strftime("%Y-%m-%d")


@router.get("/api/usage/tools")
async def get_usage_tools(days: int = Query(default=7, ge=1, le=90)) -> dict:
    """Biaya per tool (14c-3): panggilan, token, biaya. ``tool`` null = jawaban tanpa tool. Panggilan tanpa harga dihitung di ``unpriced``."""
    return {"days": days, "rows": await asyncio.to_thread(usage_calls.by_tool, _first_day(days), provider_router.today())}


@router.get("/api/usage/calls")
async def get_usage_calls(conversation_id: str = Query(min_length=1), turn_no: int = Query(ge=1)) -> dict:
    """Rincian per panggilan satu giliran (14c-3), untuk tooltip usage."""
    return {"calls": await asyncio.to_thread(usage_calls.calls_for_turn, conversation_id, turn_no)}


@router.get("/api/usage/style")
async def get_usage_style(conversation_id: str | None = Query(default=None, min_length=1)) -> dict:
    """Statistik gaya (25.7): rata-rata token keluaran per giliran per level Answer dan Coding rules, untuk percakapan ini (bila diberi) dan 7 hari UTC. Hanya angka; hemat selalu `estimated`."""
    return await asyncio.to_thread(style_stats.stats, conversation_id)
