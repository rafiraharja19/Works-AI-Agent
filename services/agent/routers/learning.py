"""Belajar sendiri (Fase 15.4-b): pengaturan tinjauan latar dan antrean usulan yang menunggu persetujuan."""

import asyncio
from typing import Any, Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import learn
import learning
import learning_quota
from store import audit

router = APIRouter()


class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    mode: Optional[Literal["off", "standar", "agresif"]] = None
    daily_limit: Optional[int] = Field(default=None, ge=learning_quota.UNLIMITED, le=learning_quota.MAX_LIMIT)  # -1 = tanpa batas


def _audit(summary: str, **detail: Any) -> None:
    audit.record("learning", "admin", "approved", summary=summary, detail=detail or None, actor="user")


def _overview() -> dict:
    return {"enabled": learning.enabled(), "mode": learning.mode(), "quota": learning_quota.status(), "pending": learning.pending_count()}


def _translate(exc: learning.LearningError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


@router.get("/api/learning")
async def get_learning() -> dict:
    return await asyncio.to_thread(_overview)


@router.put("/api/learning/settings")
async def put_learning_settings(body: SettingsBody) -> dict:
    def work() -> dict:
        if body.enabled is not None:
            learning.set_enabled(body.enabled)
        if body.mode is not None:
            learning.set_mode(body.mode)
        if body.daily_limit is not None:
            learning_quota.set_limit(body.daily_limit)
        return _overview()

    result = await asyncio.to_thread(work)
    await asyncio.to_thread(_audit, "ubah pengaturan belajar latar", enabled=body.enabled, mode=body.mode, daily_limit=body.daily_limit)
    return result


class LearnBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str = Field(min_length=1, max_length=2000)


@router.post("/api/learning/learn")
async def learn_source(body: LearnBody) -> dict:
    """`/learn <folder|URL>` (15.4-d): usul satu skill dari sumber itu; hanya masuk antrean persetujuan."""
    try:
        proposal = await asyncio.to_thread(learn.learn, body.source)
    except learning.LearningError as exc:
        raise _translate(exc) from None
    await asyncio.to_thread(_audit, "pelajari sumber", source=body.source[:200], proposal=proposal["id"])
    return {"proposal": proposal}


@router.get("/api/learning/proposals")
async def list_proposals(status: Literal["pending", "approved", "rejected"] = Query(default="pending")) -> dict:
    return {"proposals": await asyncio.to_thread(learning.list_proposals, status)}


async def _decide(proposal_id: int, action) -> dict:
    try:
        return await asyncio.to_thread(action, proposal_id)
    except learning.LearningError as exc:
        raise _translate(exc) from None


@router.post("/api/learning/proposals/{proposal_id}/approve")
async def approve_proposal(proposal_id: int) -> dict:
    proposal = await _decide(proposal_id, learning.approve)
    await asyncio.to_thread(_audit, "setujui usulan belajar", proposal=proposal_id, kind=proposal["kind"])
    return {"proposal": proposal, **(proposal.get("result") or {})}


@router.post("/api/learning/proposals/{proposal_id}/reject")
async def reject_proposal(proposal_id: int) -> dict:
    proposal = await _decide(proposal_id, learning.reject)
    await asyncio.to_thread(_audit, "tolak usulan belajar", proposal=proposal_id, kind=proposal["kind"])
    return {"proposal": proposal}
