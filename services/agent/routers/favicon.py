"""Favicon sumber web (14b 11.2w): `GET /api/favicon?domain=`. Logika dan pengaman SSRF ada di `favicon.py`."""

import asyncio

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

import favicon

router = APIRouter()


@router.get("/api/favicon")
async def get_favicon(domain: str = Query(max_length=253)) -> Response:
    host = favicon.valid_domain(domain)
    if host is None:
        raise HTTPException(status_code=400, detail={"code": "invalid_domain", "message": "Domain is not a public host name."})
    icon = await asyncio.to_thread(favicon.get_icon, host)
    if icon is None:
        raise HTTPException(status_code=404, detail={"code": "favicon_not_found", "message": "No favicon for this domain."})
    return Response(
        content=icon[0],
        media_type=icon[1],
        headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox"},
    )
