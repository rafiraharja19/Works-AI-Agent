"""Pemakaian model untuk pane Usage (Fase 15.3-f): `GET /api/usage`."""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

import key_pool
import learning_quota
import provider_router
import style_stats
import tool_compression
from api_errors import api_error
from providers.common import format_utc_iso
from store import activity_stats, audit, db, rate_limits, usage_calls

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


@router.get("/api/usage/activity")
async def get_usage_activity(days: int = Query(default=30)) -> dict:
    """Activity insights (36.5): hitungan 7, 30, atau 90 hari (hari dan jam lokal mesin). Tanpa isi pesan atau judul; tidak tersedia dari web remote."""
    if days not in (7, 30, 90):
        raise api_error(422, "invalid_days", "days must be 7, 30 or 90")
    return await asyncio.to_thread(activity_stats.snapshot, days)


@router.get("/api/usage/calls")
async def get_usage_calls(conversation_id: str = Query(min_length=1), turn_no: int = Query(ge=1)) -> dict:
    """Rincian per panggilan satu giliran (14c-3), untuk tooltip usage."""
    return {"calls": await asyncio.to_thread(usage_calls.calls_for_turn, conversation_id, turn_no)}


@router.get("/api/usage/style")
async def get_usage_style(conversation_id: str | None = Query(default=None, min_length=1)) -> dict:
    """Statistik gaya (25.7): rata-rata token keluaran per giliran per level Answer dan Coding rules, untuk percakapan ini (bila diberi) dan 7 hari UTC. Hanya angka; hemat selalu `estimated`."""
    return await asyncio.to_thread(style_stats.stats, conversation_id)


def _parse_iso_utc(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _unknown_window(window_kind: str, observed_at: Optional[str] = None) -> dict[str, Any]:
    return {
        "window": window_kind,
        "status": "unknown",
        "limit": None,
        "remaining": None,
        "used_pct": None,
        "reset_at": None,
        "stale": False,
        "warning_80": False,
        "source": "unknown",
        "observed_at": observed_at,
    }


def _format_rate_limit_window(row: dict[str, Any], now_dt: datetime) -> dict[str, Any]:
    if row.get("status") != "known":
        return _unknown_window(str(row.get("window_kind") or "requests_window"), row.get("observed_at"))
    limit = row.get("limit_value")
    remaining = row.get("remaining_value")
    reset_at = row.get("reset_at")
    reset_dt = _parse_iso_utc(reset_at)
    stale = bool(reset_dt is not None and reset_dt <= now_dt)
    if isinstance(limit, int) and not isinstance(limit, bool) and limit > 0 and isinstance(remaining, int) and not isinstance(remaining, bool):
        used = max(0, limit - remaining)
        used_pct: Optional[float] = round(min(100.0, (used / limit) * 100.0), 1)
    else:
        used_pct = None
    warning_80 = bool(used_pct is not None and used_pct >= 80.0 and not stale)
    return {
        "window": row["window_kind"],
        "status": "known",
        "limit": limit,
        "remaining": remaining,
        "used_pct": used_pct,
        "reset_at": reset_at,
        "stale": stale,
        "warning_80": warning_80,
        "source": row.get("source") or "header",
        "observed_at": row.get("observed_at"),
    }


def _local_daily_window(limit: int, used: int, now_dt: datetime) -> dict[str, Any]:
    remaining = max(0, limit - used)
    used_pct = round(min(100.0, (used / limit) * 100.0), 1)
    next_midnight = datetime(now_dt.year, now_dt.month, now_dt.day, tzinfo=timezone.utc) + timedelta(days=1)
    return {
        "window": "local_daily",
        "status": "known",
        "limit": limit,
        "remaining": remaining,
        "used_pct": used_pct,
        "reset_at": format_utc_iso(next_midnight),
        "stale": False,
        "warning_80": used_pct >= 80.0,
        "source": "local_daily",
        "observed_at": format_utc_iso(now_dt),
    }


def _window_sort_rank(win: dict[str, Any]) -> tuple[int, int, float, str]:
    is_known = 0 if win["status"] == "known" else 1
    is_fresh = 0 if not win["stale"] else 1
    used = -(win["used_pct"] if isinstance(win["used_pct"], (int, float)) else -1.0)
    reset = str(win.get("reset_at") or "9999")
    return (is_known, is_fresh, used, reset)


def _aggregate_provider_windows(keys: list[dict[str, Any]], local_daily: Optional[dict[str, Any]]) -> list[dict[str, Any]]:
    by_kind: dict[str, list[dict[str, Any]]] = {}
    for key in keys:
        for win in key["windows"]:
            by_kind.setdefault(win["window"], []).append(win)
    summary = [min(items, key=_window_sort_rank) for _, items in sorted(by_kind.items())]
    if local_daily is not None:
        summary.append(local_daily)
    return summary


def limits_snapshot(now: Optional[datetime] = None) -> dict[str, Any]:
    """Snapshot pemakaian rate-limit & cooldown per provider aktif + per kunci (tanpa nilai kunci mentah)."""
    now_dt = (
        datetime.now(timezone.utc)
        if now is None
        else (now.replace(tzinfo=timezone.utc) if now.tzinfo is None else now.astimezone(timezone.utc))
    )
    day_str = now_dt.strftime("%Y-%m-%d")
    providers_out: list[dict[str, Any]] = []
    for row in db.rows("SELECT * FROM providers WHERE enabled = 1 ORDER BY created_at, id"):
        provider_id = row["id"]
        default_kind = "requests_rpm" if row["kind"] in ("gemini", "anthropic") else "requests_window"
        usage_row = db.row(
            "SELECT requests, input_tokens, output_tokens FROM provider_usage WHERE provider_id = ? AND day = ?",
            (provider_id, day_str),
        )
        usage = (
            {"requests": 0, "input_tokens": 0, "output_tokens": 0}
            if usage_row is None
            else {k: int(usage_row[k]) for k in ("requests", "input_tokens", "output_tokens")}
        )
        stored_by_ref: dict[str, list[dict[str, Any]]] = {}
        for item in rate_limits.list_rate_limits(provider_id):
            stored_by_ref.setdefault(item["key_ref"], []).append(item)

        pub_keys = key_pool.public_keys(row, provider_router.resolve_secret)
        keys_out: list[dict[str, Any]] = []
        if pub_keys:
            for pk in pub_keys:
                raw_windows = stored_by_ref.get(pk["ref"], [])
                windows = (
                    [_format_rate_limit_window(w, now_dt) for w in raw_windows]
                    if raw_windows
                    else [_unknown_window(default_kind)]
                )
                keys_out.append({
                    "ref": pk["ref"],
                    "hint": pk["hint"],
                    "primary": pk["primary"],
                    "key_state": pk["state"],
                    "cooldown_until": pk["cooldown_until"],
                    "cooldown_seconds": pk["cooldown_seconds"],
                    "has_key": pk["has_key"],
                    "reason": pk["reason"],
                    "windows": windows,
                })
        else:
            raw_windows = stored_by_ref.get(rate_limits.DEFAULT_KEY_REF, [])
            windows = (
                [_format_rate_limit_window(w, now_dt) for w in raw_windows]
                if raw_windows
                else [_unknown_window("requests_window")]
            )
            keys_out.append({
                "ref": rate_limits.DEFAULT_KEY_REF,
                "hint": None,
                "primary": True,
                "key_state": "active",
                "cooldown_until": None,
                "cooldown_seconds": 0,
                "has_key": False,
                "reason": None,
                "windows": windows,
            })

        daily_limit = row.get("daily_request_limit")
        local_daily = (
            _local_daily_window(daily_limit, usage["requests"], now_dt)
            if isinstance(daily_limit, int) and not isinstance(daily_limit, bool) and daily_limit > 0
            else None
        )
        providers_out.append({
            "id": provider_id,
            "name": row["name"],
            "kind": row["kind"],
            "daily_request_limit": daily_limit,
            "usage_today": usage,
            "windows": _aggregate_provider_windows(keys_out, local_daily),
            "keys": keys_out,
        })

    return {"observed_at": format_utc_iso(now_dt), "providers": providers_out}


@router.get("/api/usage/limits")
async def get_usage_limits() -> dict:
    """Pemakaian jendela rate-limit, waktu reset, dan status cooldown/kunci per provider aktif (Fase 31b.5)."""
    return await asyncio.to_thread(limits_snapshot)
