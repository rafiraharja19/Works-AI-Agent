"""Pemakaian model untuk pane Usage (Fase 15.3-f): `GET /api/usage`."""

import asyncio
from datetime import datetime, timedelta

from fastapi import APIRouter, Query

import learning_quota
import provider_router
from store import db

router = APIRouter()

COLUMNS = ("requests", "input_tokens", "output_tokens", "cached_tokens", "cache_write_tokens")


def snapshot(days: int) -> dict:
    today = provider_router.today()
    first = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    stored = db.rows(
        "SELECT u.day, u.provider_id, u.model_id, u.requests, u.input_tokens, u.output_tokens, u.cached_tokens, u.cache_write_tokens, u.cost_usd, u.unpriced_tokens "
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
    return {"days": days, "from": first, "to": today, "rows": rows, "totals": totals, "learning": learning_quota.status()}


@router.get("/api/usage")
async def get_usage(days: int = Query(default=7, ge=1, le=90)) -> dict:
    """Pemakaian per hari dan model selama ``days`` hari terakhir (hari UTC): permintaan, token, cache, dan biaya daftar-harga."""
    return await asyncio.to_thread(snapshot, days)
