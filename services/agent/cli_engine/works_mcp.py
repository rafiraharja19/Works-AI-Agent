"""Listener MCP per sesi mesin CLI (37.4): loopback, port acak, satu token per sesi di ``/mcp/<grant_id>``.

Terpisah dari server read-only 15.8-a (``mcp_serve``): listener ini hidup saat pertama dibutuhkan, tokennya hanya di memori dan
env anak, dan dicabut bersama sesinya. Token menentukan percakapan; argumen tool tidak pernah menentukan konteks.
"""

from __future__ import annotations

import asyncio
import hmac
import secrets
import socket
from dataclasses import dataclass, field
from typing import Any, Optional

import uvicorn

from mcp_serve import Gate, _QuietServer


@dataclass(eq=False)
class Grant:
    conversation_id: str
    id: str = field(default_factory=lambda: secrets.token_hex(8))
    token: str = field(default_factory=lambda: secrets.token_urlsafe(32), repr=False)


def build_server():
    from mcp import types
    from mcp.server.lowlevel import Server

    async def list_tools(ctx: Any, params: Any) -> types.ListToolsResult:
        return types.ListToolsResult(tools=[])

    async def call_tool(ctx: Any, params: Any) -> types.CallToolResult:
        return types.CallToolResult(content=[types.TextContent(type="text", text="tool_unavailable")], is_error=True)

    return Server("works", on_list_tools=list_tools, on_call_tool=call_tool)


class Listener:
    def __init__(self) -> None:
        self.grants: dict[str, Grant] = {}
        self._server: Optional[_QuietServer] = None
        self._task: Optional[asyncio.Task] = None
        self._port = 0
        self._lock: Optional[asyncio.Lock] = None

    def issue(self, conversation_id: str) -> Grant:
        grant = Grant(conversation_id)
        self.grants[grant.id] = grant
        return grant

    def revoke(self, grant: Grant) -> None:
        self.grants.pop(grant.id, None)

    async def url(self, grant: Grant) -> str:
        self._lock = self._lock or asyncio.Lock()
        async with self._lock:
            if self._task is None or self._task.done():
                await self._start()
        return f"http://127.0.0.1:{self._port}/mcp/{grant.id}"

    def _check(self, scope: dict, supplied: str) -> bool:
        prefix, _, grant_id = str(scope.get("path", "")).rpartition("/")
        grant = self.grants.get(grant_id) if prefix == "/mcp" else None
        if grant is None or not hmac.compare_digest(supplied.encode("latin-1"), grant.token.encode()):
            return False
        scope.update(path="/mcp", raw_path=b"/mcp", works_grant=grant)
        return True

    async def _start(self) -> None:
        from mcp.server.transport_security import TransportSecuritySettings

        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("127.0.0.1", 0))
        self._port = sock.getsockname()[1]
        security = TransportSecuritySettings(enable_dns_rebinding_protection=True, allowed_hosts=[f"127.0.0.1:{self._port}"], allowed_origins=[])
        # SSE (bukan json_response): header terkirim langsung selagi panggilan menunggu kartu.
        inner = build_server().streamable_http_app(streamable_http_path="/mcp", stateless_http=True, transport_security=security)
        config = uvicorn.Config(Gate(inner, self._check), lifespan="on", log_level="warning", access_log=False, server_header=False,
                                timeout_graceful_shutdown=1)
        self._server = _QuietServer(config)
        self._task = asyncio.create_task(self._server.serve(sockets=[sock]))
        for _ in range(100):
            if self._server.started or self._task.done():
                break
            await asyncio.sleep(0.05)
        if not self._server.started:
            self._task.cancel()
            sock.close()
            raise RuntimeError("works MCP listener did not start")

    async def stop(self) -> None:
        for grant in list(self.grants.values()):
            self.revoke(grant)
        server, task = self._server, self._task
        self._server = self._task = self._lock = None
        if server is not None:
            server.should_exit = True
        if task is not None:
            try:
                await asyncio.wait_for(task, 5)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
