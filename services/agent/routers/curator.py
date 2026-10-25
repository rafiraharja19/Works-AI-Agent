"""Curator memori (Fase 15.4-c): ringkasan, putaran manual, pemulihan, dan usulan gabung duplikat."""

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

import memory_curator as curator
from store import audit

router = APIRouter()


class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


def _audit(summary: str, **detail: Any) -> None:
    audit.record("curator", "admin", "approved", summary=summary, detail=detail or None, actor="user")


async def _call(func, *args):
    try:
        return await asyncio.to_thread(func, *args)
    except curator.CuratorError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None


@router.get("/api/curator")
async def get_curator() -> dict:
    return await asyncio.to_thread(curator.overview)


@router.put("/api/curator/settings")
async def put_curator_settings(body: SettingsBody) -> dict:
    await asyncio.to_thread(curator.set_enabled, body.enabled)
    await asyncio.to_thread(_audit, "ubah pengaturan curator memori", enabled=body.enabled)
    return await asyncio.to_thread(curator.overview)


@router.post("/api/curator/run")
async def run_curator() -> dict:
    result = await asyncio.to_thread(lambda: curator.run(manual=True))
    await asyncio.to_thread(_audit, "putaran curator manual", **result)
    return result


@router.post("/api/curator/runs/{run_id}/restore")
async def restore_run(run_id: int) -> dict:
    result = await _call(curator.restore, run_id)
    await asyncio.to_thread(_audit, "pulihkan putaran curator", **result)
    return result


@router.get("/api/curator/merges")
async def list_merges(status: Literal["pending", "approved", "rejected"] = Query(default="pending")) -> dict:
    return {"merges": await asyncio.to_thread(curator.list_merges, status)}


@router.post("/api/curator/merges/{merge_id}/approve")
async def approve_merge(merge_id: int) -> dict:
    merge = await _call(curator.approve_merge, merge_id)
    await asyncio.to_thread(_audit, "setujui gabung memori", merge=merge_id, keep=merge["keep_id"], dropped=merge["drop_id"])
    return {"merge": merge}


@router.post("/api/curator/merges/{merge_id}/reject")
async def reject_merge(merge_id: int) -> dict:
    merge = await _call(curator.reject_merge, merge_id)
    await asyncio.to_thread(_audit, "tolak gabung memori", merge=merge_id)
    return {"merge": merge}
