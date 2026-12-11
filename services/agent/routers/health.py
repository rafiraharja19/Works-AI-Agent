"""Endpoint kesehatan: `/` dan `/health` (Phase 266)."""

import os
from fastapi import APIRouter, Request
import diagnostics
from file_uri_tokens import mode as file_uri_signing_mode

router = APIRouter()


@router.get("/")
async def root():
    return {
        "status": "ok",
        "service": "Works API",
        "version": "2.0.0",
    }


@router.get("/health")
async def health(request: Request):
    blocked = getattr(request.app.state, "db_blocked", None)
    if blocked:  # database lebih baru dari aplikasi: tetap 200 agar peluncur tahu backend hidup, tetapi status memberi tahu sebabnya
        return {"status": "blocked", **blocked}
    return {
        "status": "healthy",
        "build": {"commit": os.getenv("GIT_COMMIT") or os.getenv("SOURCE_VERSION") or None},
        # Phase 284 M4: mode saja (off/compat/enforced), tidak pernah secret.
        "file_uri_signing": file_uri_signing_mode(),
    }


@router.get("/api/diagnostics")
async def get_diagnostics(request: Request) -> dict:
    """Health checks hanya-baca (32.4, M-82). Tiap pemeriksaan punya batas waktu sendiri; tanpa rahasia; TIDAK ada di daftar putih remote."""
    return {"checks": await diagnostics.run_all(request.app.state)}
