"""Katalog sumber skill (15.8-d): repo git yang dipercaya pemilik. Seperti ``/api/catalog``: hanya token sesi desktop, tidak ada di akses jarak jauh, tidak ada tool agent."""

import asyncio
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import skill_sources
from api_errors import api_error

router = APIRouter()


class SourceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=2048)
    subdir: Optional[str] = Field(default=None, max_length=256)
    label: Optional[str] = Field(default=None, max_length=200)


@router.get("/api/skill-sources")
async def list_sources() -> dict:
    return {"sources": await asyncio.to_thread(skill_sources.list_sources), "limit": skill_sources.MAX_SOURCES}


@router.post("/api/skill-sources", status_code=201)
async def add_source(body: SourceBody) -> dict:
    try:
        return await asyncio.to_thread(skill_sources.add, body.url, body.subdir, body.label)
    except skill_sources.SourceError as exc:
        raise api_error(400, "bad_source", str(exc)) from None


@router.delete("/api/skill-sources/{source_id}")
async def remove_source(source_id: str) -> dict:
    if not await asyncio.to_thread(skill_sources.remove, source_id):
        raise api_error(404, "source_not_found", "That source is not in the list.")
    return {"removed": True}


@router.post("/api/skill-sources/{source_id}/refresh", status_code=202)
async def refresh_source(source_id: str) -> dict:
    try:
        return await asyncio.to_thread(skill_sources.refresh, source_id)
    except skill_sources.SourceNotFound:
        raise api_error(404, "source_not_found", "That source is not in the list.") from None
    except skill_sources.SourceError as exc:
        raise api_error(409, "scan_failed", str(exc)) from None
