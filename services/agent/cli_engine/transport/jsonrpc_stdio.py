"""JSON-RPC per baris: ``codex app-server`` (tanpa field ``jsonrpc``) dan ACP (dengan field itu).

Permintaan dari mesin dengan metode yang tidak didaftarkan adapter dijawab galat, lalu proses dihentikan.
"""

from __future__ import annotations

import itertools
import json
from typing import Any, Optional

from cli_engine.base import EngineProtocolError
from cli_engine.transport.stdio import LineProcess, parse_message

METHOD_NOT_FOUND = -32601


class JsonRpcPeer:
    def __init__(self, process: LineProcess, *, acp: bool, server_requests: frozenset[str] = frozenset()) -> None:
        self.process = process
        self._envelope = {"jsonrpc": "2.0"} if acp else {}
        self._server_requests = server_requests
        self._ids = itertools.count(1)

    async def _write(self, message: dict[str, Any]) -> None:
        await self.process.write_line(json.dumps({**self._envelope, **message}, ensure_ascii=False).encode("utf-8"))

    async def request(self, method: str, params: dict[str, Any]) -> int:
        request_id = next(self._ids)
        await self._write({"id": request_id, "method": method, "params": params})
        return request_id

    async def notify(self, method: str, params: dict[str, Any]) -> None:
        await self._write({"method": method, "params": params})

    async def respond(self, request_id: Any, result: dict[str, Any]) -> None:
        await self._write({"id": request_id, "result": result})

    async def receive(self) -> Optional[dict[str, Any]]:
        """Pesan berikutnya (balasan, notifikasi, atau permintaan yang dikenal); ``None`` bila proses selesai."""
        line = await self.process.read_line()
        if line is None:
            return None
        try:
            message = parse_message(line)
            method = message.get("method")
            if method is not None and not isinstance(method, str):
                raise EngineProtocolError("invalid_message")
            if method is not None and "id" in message and method not in self._server_requests:
                await self._write({"id": message["id"], "error": {"code": METHOD_NOT_FOUND, "message": "Method not found"}})
                raise EngineProtocolError("unknown_method")
        except EngineProtocolError:
            await self.process.close()
            raise
        return message
