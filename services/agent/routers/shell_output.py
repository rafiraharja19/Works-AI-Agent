"""Output shell utuh yang diringkas (Fase 15.1-j): `GET /api/shell-output/{output_id}`."""

import asyncio

from fastapi import APIRouter, HTTPException, Query

import shell_output

router = APIRouter()


@router.get("/api/shell-output/{output_id}")
async def get_shell_output(output_id: str, offset: int = Query(default=0, ge=0), limit: int = Query(default=200000, ge=1, le=200000)) -> dict:
    found = await asyncio.to_thread(shell_output.read, output_id, offset, limit)
    if found is None:
        raise HTTPException(status_code=404, detail={"code": "output_not_found", "message": "Shell output not found."})
    return found
