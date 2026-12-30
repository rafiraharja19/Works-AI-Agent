"""Penyimpanan (36.12b): status dan kendali pemindai. Hanya membaca; klien tidak pernah mengirim path."""

import asyncio

from fastapi import APIRouter

import storage_scan

router = APIRouter()


@router.get("/api/storage")
async def get_storage() -> dict:
    return await asyncio.to_thread(storage_scan.view)


@router.post("/api/storage/scan")
async def start_scan() -> dict:
    return await asyncio.to_thread(storage_scan.start)


@router.post("/api/storage/scan/cancel")
async def cancel_scan() -> dict:
    return await asyncio.to_thread(storage_scan.cancel)
