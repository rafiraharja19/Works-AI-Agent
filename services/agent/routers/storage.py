"""Penyimpanan (36.12b/c): pemindai, pembersih, dan pemadatan basis data. Klien tidak pernah mengirim path, hanya id dari hasil pemindaian terakhir."""

import asyncio

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import storage_clean
import storage_compact
import storage_scan
from api_errors import api_error

router = APIRouter()


class CleanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ids: list[str] = Field(max_length=10_000)
    accept_loss: list[str] = Field(default_factory=list, max_length=10_000)


def _view() -> dict:
    return {**storage_scan.view(), "clean": storage_clean.view(), "compact": storage_compact.view()}


@router.get("/api/storage")
async def get_storage() -> dict:
    return await asyncio.to_thread(_view)


@router.post("/api/storage/scan")
async def start_scan() -> dict:
    try:
        return await asyncio.to_thread(storage_scan.start)
    except storage_scan.Busy:
        raise api_error(409, "clean_running", "Wait for the cleanup or compaction to finish.") from None


@router.post("/api/storage/scan/cancel")
async def cancel_scan() -> dict:
    return await asyncio.to_thread(storage_scan.cancel)


@router.post("/api/storage/clean")
async def start_clean(request: CleanRequest) -> dict:
    try:
        return await asyncio.to_thread(storage_clean.start, request.ids, request.accept_loss)
    except storage_clean.Rejected as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None


@router.post("/api/storage/clean/cancel")
async def cancel_clean() -> dict:
    return await asyncio.to_thread(storage_clean.cancel)


def _compact() -> dict:
    storage_compact.start()
    return _view()


@router.post("/api/storage/compact")
async def start_compact() -> dict:
    try:
        return await asyncio.to_thread(_compact)
    except storage_compact.Rejected as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None
