"""Satu pintu keputusan izin mesin: apa pun selain jawaban "allow"/"deny" yang sah berarti tolak dan proses dihentikan.

Kerangka tidak punya jalur izinkan-otomatis: tool Works (``mcp``) dan subagen selalu sampai ke penangan, juga saat chat CLI kelak
berjalan tanpa kartu (keputusan pemilik 2026-12-22, sampai Fase 31d selesai)."""

from __future__ import annotations

import asyncio
import logging
from typing import Awaitable, Callable, Optional

from cli_engine.events import EngineEvent

logger = logging.getLogger(__name__)

ALLOW = "allow"
DENY = "deny"
PermissionHandler = Callable[[EngineEvent], Awaitable[str]]


async def decide(handler: Optional[PermissionHandler], event: EngineEvent, timeout: float, cancelled: asyncio.Event) -> tuple[str, Optional[str]]:
    """``(keputusan, kode_galat)``. ``kode_galat`` terisi = pemanggil wajib menghentikan proses."""
    if handler is None:
        return DENY, "permission_handler_missing"
    try:
        task = asyncio.ensure_future(handler(event))
    except Exception as exc:  # noqa: BLE001 - gagal tertutup
        logger.warning("penangan izin mesin gagal: %s", type(exc).__name__)
        return DENY, "permission_handler_error"
    stop = asyncio.ensure_future(cancelled.wait())
    try:
        done, _ = await asyncio.wait({task, stop}, timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
    finally:
        stop.cancel()
        if not task.done():
            task.cancel()
    if stop in done:
        return DENY, "cancelled"
    if task not in done:
        return DENY, "permission_timeout"
    if task.cancelled() or task.exception() is not None:
        return DENY, "permission_handler_error"
    result = task.result()
    if result not in (ALLOW, DENY):
        return DENY, "permission_handler_error"
    return result, None
