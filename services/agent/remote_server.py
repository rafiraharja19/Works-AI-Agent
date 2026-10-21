"""Siklus hidup listener remote (Fase 10): server uvicorn kedua di ``127.0.0.1:WORKS_REMOTE_PORT`` yang menjalankan ``RemoteGateway``.

Listener tidak pernah bind selain loopback; dari luar mesin ia hanya terjangkau lewat ``tailscale serve`` (dijalankan pemilik,
tanpa Funnel). Menyala/mati mengikuti pengaturan ``remote_enabled`` tanpa memulai ulang backend.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
from pathlib import Path
from typing import Any, Optional

import uvicorn
from starlette.types import ASGIApp

from remote_access import RemoteGateway
from store import remote

logger = logging.getLogger(__name__)

DEFAULT_PORT = 8765


def listen_port() -> int:
    try:
        value = int(os.getenv("WORKS_REMOTE_PORT", str(DEFAULT_PORT)))
    except ValueError:
        return DEFAULT_PORT
    return value if 1024 <= value <= 65535 else DEFAULT_PORT


def ui_directory() -> Optional[Path]:
    """Folder UI statis: ``WORKS_UI_DIR`` (aplikasi terpasang), lalu build repo (pengembangan)."""
    candidates = [os.getenv("WORKS_UI_DIR"), str(Path(__file__).resolve().parents[2] / "apps" / "ui" / "dist")]
    for candidate in candidates:
        if candidate and (Path(candidate) / "index.html").is_file():
            return Path(candidate)
    return None


class _QuietServer(uvicorn.Server):
    """Tanpa penangan sinyal: sinyal proses milik server utama, bukan listener ini."""

    @contextlib.contextmanager
    def capture_signals(self):  # type: ignore[override]
        yield


class RemoteListener:
    def __init__(self, inner: ASGIApp) -> None:
        self.inner = inner
        self.server: Optional[_QuietServer] = None
        self.task: Optional[asyncio.Task] = None
        self.port = listen_port()
        self.error: Optional[str] = None

    @property
    def running(self) -> bool:
        return self.task is not None and not self.task.done() and self.server is not None and self.server.started

    def status(self) -> dict[str, Any]:
        return {"running": self.running, "port": self.port, "error": self.error, "ui_available": ui_directory() is not None}

    async def apply(self) -> dict[str, Any]:
        """Samakan keadaan listener dengan pengaturan: nyalakan bila aktif dan belum jalan, matikan bila tidak aktif."""
        enabled = bool((await asyncio.to_thread(remote.get_settings))["remote_enabled"])
        if enabled and not self.running:
            await self.start()
        elif not enabled and self.task is not None:
            await self.stop()
        return self.status()

    async def start(self) -> None:
        await self.stop()
        self.error = None
        gateway = RemoteGateway(self.inner, ui_dir=ui_directory(), listen_port=self.port)
        config = uvicorn.Config(gateway, host="127.0.0.1", port=self.port, lifespan="off", log_level="warning", access_log=False, server_header=False)
        self.server = _QuietServer(config)
        self.task = asyncio.create_task(self._serve(self.server))
        for _ in range(100):  # sampai siap (atau gagal bind) maksimal ±5 dtk
            if self.server.started or self.task.done():
                break
            await asyncio.sleep(0.05)
        if not self.server.started:
            self.error = self.error or "listener remote gagal dimulai (port dipakai?)"
            logger.warning("listener remote tidak menyala: %s", self.error)

    async def _serve(self, server: _QuietServer) -> None:
        try:
            await server.serve()
        except SystemExit:  # uvicorn memanggil sys.exit(1) bila bind gagal
            self.error = f"port {self.port} tidak dapat dipakai"
        except Exception as exc:  # noqa: BLE001
            self.error = type(exc).__name__

    async def stop(self) -> None:
        server, task = self.server, self.task
        self.server = self.task = None
        if server is not None:
            server.should_exit = True
        if task is not None:
            try:
                await asyncio.wait_for(task, 5)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
