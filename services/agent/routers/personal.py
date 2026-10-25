"""Dokumen pribadi (Fase 15.4-e): About me dan Persona, riwayat dengan selisih, dan pengembalian versi."""

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import personal
from store import audit

router = APIRouter()

Key = Literal["about_me", "persona"]


class ContentBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(max_length=10_000)


class RevertBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version_id: int = Field(ge=1)


def _audit(summary: str, **detail: Any) -> None:
    audit.record("personal", "admin", "approved", summary=summary, detail=detail or None, actor="user")


async def _call(func, *args):
    try:
        return await asyncio.to_thread(func, *args)
    except personal.PersonalError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None


@router.get("/api/personal")
async def get_personal() -> dict:
    return await asyncio.to_thread(personal.get_all)


@router.put("/api/personal/{key}")
async def put_personal(key: Key, body: ContentBody) -> dict:
    document = await _call(lambda: personal.set_content(key, body.content, by="user"))
    await asyncio.to_thread(_audit, "ubah dokumen pribadi", key=key, chars=len(document["content"]))
    return document


@router.get("/api/personal/{key}/history")
async def get_history(key: Key, limit: int = Query(default=personal.HISTORY_LIMIT, ge=1, le=personal.KEEP_VERSIONS)) -> dict:
    return {"versions": await _call(personal.history, key, limit)}


@router.post("/api/personal/{key}/revert")
async def revert_personal(key: Key, body: RevertBody) -> dict:
    document = await _call(personal.revert, key, body.version_id)
    await asyncio.to_thread(_audit, "kembalikan dokumen pribadi", key=key, version=body.version_id)
    return document
