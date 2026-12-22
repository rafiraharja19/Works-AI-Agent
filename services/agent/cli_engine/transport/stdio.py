"""Proses CLI dengan protokol per baris. Keluaran tidak tepercaya: panjang baris dan kedalaman JSON dibatasi.

stderr dibuang (bisa memuat rahasia). Di Windows proses masuk Job Object ``process_manager`` sehingga mati bersama keturunannya,
juga bila backend mati mendadak.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import json
import subprocess
import sys
import threading
from typing import Any, Optional

import process_manager
from cli_engine.base import EngineError, EngineProtocolError

MAX_LINE_BYTES = 1024 * 1024
MAX_JSON_DEPTH = 32
QUEUE_LINES = 256
WRITE_SECONDS = 10.0


def parse_message(line: bytes) -> dict[str, Any]:
    try:
        value = json.loads(line.decode("utf-8"))
    except RecursionError:
        raise EngineProtocolError("json_too_deep") from None
    except ValueError:
        raise EngineProtocolError("invalid_json") from None
    if not isinstance(value, dict):
        raise EngineProtocolError("invalid_json")
    stack: list[tuple[Any, int]] = [(value, 1)]
    while stack:
        item, depth = stack.pop()
        if not isinstance(item, (dict, list)):
            continue
        if depth > MAX_JSON_DEPTH:
            raise EngineProtocolError("json_too_deep")
        stack.extend((child, depth + 1) for child in (item.values() if isinstance(item, dict) else item))
    return value


class LineProcess:
    """Harus dibuat di dalam event loop. ``env`` wajib (lihat ``auth_env.child_env``): lingkungan backend tidak pernah diwarisi."""

    def __init__(self, argv: list[str], cwd: str, env: dict[str, str], *, max_line: int = MAX_LINE_BYTES) -> None:
        self._loop = asyncio.get_running_loop()
        self._queue: asyncio.Queue = asyncio.Queue(maxsize=QUEUE_LINES)
        self._closed = threading.Event()
        self._max_line = max_line
        flags = (subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW) if sys.platform == "win32" else 0
        try:
            self.process = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=flags)
        except OSError:
            raise EngineError("not_installed") from None
        self._job = process_manager._make_job(self.process)
        self._reader = threading.Thread(target=self._read, name="cli-engine-reader", daemon=True)
        self._reader.start()

    def _read(self) -> None:
        while True:
            try:
                item: Any = self.process.stdout.readline(self._max_line + 1) or None  # type: ignore[union-attr]
            except (OSError, ValueError):
                item = None
            if item is not None and len(item) > self._max_line:
                item = EngineProtocolError("line_too_long")
            if not self._offer(item) or not isinstance(item, bytes):
                return

    def _offer(self, item: Any) -> bool:
        """Antrean penuh menahan pembaca (tekanan balik), bukan menumpuk di memori."""
        put = self._queue.put(item)
        try:
            future = asyncio.run_coroutine_threadsafe(put, self._loop)
        except RuntimeError:  # loop sudah ditutup
            put.close()
            return False
        while not self._closed.is_set():
            try:
                future.result(0.2)
                return True
            except concurrent.futures.TimeoutError:
                continue
            except concurrent.futures.CancelledError:
                return False
        future.cancel()
        return False

    async def read_line(self) -> Optional[bytes]:
        """``None`` = proses selesai atau ditutup. Batas waktu dipegang pemanggil."""
        if self._closed.is_set():
            return None
        item = await self._queue.get()
        if isinstance(item, Exception):
            await self.close()
            raise item
        return item

    def _write(self, data: bytes) -> None:
        self.process.stdin.write(data + b"\n")  # type: ignore[union-attr]
        self.process.stdin.flush()  # type: ignore[union-attr]

    async def write_line(self, data: bytes) -> None:
        try:
            await asyncio.wait_for(asyncio.to_thread(self._write, data), WRITE_SECONDS)
        except (OSError, ValueError, asyncio.TimeoutError):
            await self.close()
            raise EngineError("engine_exited") from None

    def kill(self) -> None:
        """Matikan pohon proses ini saja. Aman dipanggil berulang."""
        if self._closed.is_set():
            return
        self._closed.set()
        job, self._job = self._job, None
        process_manager.kill_tree(self.process, job, drain=False)
        self._reader.join(timeout=2)
        for pipe in (self.process.stdin, self.process.stdout):
            if pipe is self.process.stdout and self._reader.is_alive():
                continue  # menutup pipa yang sedang dibaca bisa memblokir
            try:
                pipe.close()  # type: ignore[union-attr]
            except (OSError, ValueError):
                pass

    async def close(self) -> None:
        await asyncio.to_thread(self.kill)
        while not self._queue.empty():
            self._queue.get_nowait()
        self._queue.put_nowait(None)  # membangunkan pembaca yang sedang menunggu
