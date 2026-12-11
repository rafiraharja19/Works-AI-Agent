"""Gambar web hasil pencarian (31.11 B): `GET /api/web-images?u=`. Logika dan pengaman ada di `web_images.py`."""

import asyncio

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

import web_images

router = APIRouter()


@router.get("/api/web-images")
async def get_web_image(u: str = Query(max_length=web_images.MAX_URL_LENGTH)) -> Response:
    private = await asyncio.to_thread(web_images.is_known, u)
    if private is None:
        raise HTTPException(status_code=404, detail={"code": "web_image_unknown", "message": "This image URL did not come from a search result."})
    image = await asyncio.to_thread(web_images.get_image, u, private)
    if image is None:
        raise HTTPException(status_code=404, detail={"code": "web_image_unavailable", "message": "The image could not be fetched."})
    return Response(
        content=image[0],
        media_type=image[1],
        headers={"Cache-Control": "private, max-age=3600" if not private else "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox"},
    )
