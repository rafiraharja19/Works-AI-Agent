"""Listener MCP per sesi mesin CLI (37.4): loopback, port acak, satu token per sesi di ``/mcp/<grant_id>``.

Terpisah dari server read-only 15.8-a (``mcp_serve``): listener ini hidup saat pertama dibutuhkan, tokennya hanya di memori dan
env anak, dan dicabut bersama sesinya. Token menentukan percakapan; argumen tool tidak pernah menentukan konteks.
"""

from __future__ import annotations

import asyncio
import contextvars
import hmac
import json
import logging
import secrets
import socket
from dataclasses import dataclass, field
from typing import Any, Callable, Coroutine, Optional

import uvicorn

import run_context
import tool_registry
from mcp_serve import Gate, _QuietServer
from secret_redaction import redact_secrets

logger = logging.getLogger(__name__)

_REFUSALS = {
    "no_running_turn": "Works tools only run while a turn is running.",
    "turn_ended": "The turn ended before this call finished.",
    "tool_unavailable": "This tool is not available in this conversation.",
    "approval_unavailable": "This action needs an approval card, which Works tools cannot open from this engine yet.",
    "tool_failed": "The tool failed.",
}


@dataclass(eq=False)
class Grant:
    conversation_id: str
    id: str = field(default_factory=lambda: secrets.token_hex(8))
    token: str = field(default_factory=lambda: secrets.token_urlsafe(32), repr=False)
    context: Optional[contextvars.Context] = field(default=None, repr=False)  # salinan konteks giliran yang sedang jalan
    dispatch: Optional[Callable] = field(default=None, repr=False)
    calls: set = field(default_factory=set, repr=False)

    def bind(self, message: str) -> None:
        from chat_pipeline.helpers import _make_agentic_dispatcher

        self.context = contextvars.copy_context()
        self.dispatch = _make_agentic_dispatcher(message)  # satu per giliran, seperti chat (batas web_search ikut)

    def unbind(self) -> None:
        self.context = self.dispatch = None
        for task in self.calls:
            task.cancel()

    async def run(self, job: Callable[[], Coroutine]) -> Any:
        """``job()`` di salinan konteks giliran; ``None`` bila tidak ada giliran atau ikatannya dilepas sebelum selesai."""
        if self.context is None:
            return None
        task = asyncio.get_running_loop().create_task(job(), context=self.context.copy())
        self.calls.add(task)
        try:
            await asyncio.wait({task})
        finally:
            self.calls.discard(task)
            task.cancel()  # tanpa efek bila sudah selesai
        return None if task.cancelled() else task.result()


def _declarations() -> list:
    """Tool yang ditawarkan ke percakapan ini, disaring seperti chat. Dipanggil di dalam konteks giliran."""
    import bot_policy
    import capabilities
    import plan_mode
    from tools_calculator import CALCULATOR_TOOL
    from tools_web_search import WEB_SEARCH_TOOL

    policy = bot_policy.active_policy()
    offered = capabilities.gather("", True, bot_policy=policy).tools() + [WEB_SEARCH_TOOL, CALCULATOR_TOOL]
    offered = plan_mode.filter_tools(offered, run_context.current().conversation_id)
    if policy is not None:
        offered = bot_policy.filter_tool_objects(offered, policy)
    selectable = tool_registry.names(tool_registry.SELECTABLE)
    return list({decl.name: decl for tool in offered for decl in tool.function_declarations if decl.name in selectable}.values())


def _redact(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, dict):
        return {str(key): _redact(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_redact(item) for item in value]
    return redact_secrets(str(value))


async def _execute(dispatch: Callable, name: str, args: dict) -> tuple[bool, Any]:
    if name not in {decl.name for decl in await asyncio.to_thread(_declarations)}:
        return True, "tool_unavailable"
    if name not in tool_registry.READ_ONLY:
        return True, "approval_unavailable"
    response, _staged = await asyncio.to_thread(dispatch, name, args)
    if isinstance(response, dict):
        if "__approval__" in response:  # berkas rahasia, di luar folder, atau hook "ask": kartunya belum ada di jalur ini
            return True, "approval_unavailable"
        response = {key: value for key, value in response.items() if key not in ("__images__", "__artifact__")}
    return False, response


def build_server():
    from mcp import types
    from mcp.server.lowlevel import Server

    async def list_tools(ctx: Any, params: Any) -> types.ListToolsResult:
        grant = ctx.request.scope["works_grant"]
        declarations = await grant.run(lambda: asyncio.to_thread(_declarations))
        return types.ListToolsResult(tools=[types.Tool(name=decl.name, description=decl.description, input_schema=decl.json_schema)
                                            for decl in declarations or []])

    async def call_tool(ctx: Any, params: Any) -> types.CallToolResult:
        grant = ctx.request.scope["works_grant"]
        dispatch = grant.dispatch
        try:
            done = await grant.run(lambda: _execute(dispatch, params.name, dict(params.arguments or {})))
        except Exception as exc:  # noqa: BLE001 - isi galat bisa memuat jalur atau rahasia: hanya jenisnya yang dicatat
            logger.warning("tool Works %s gagal: %s", params.name, type(exc).__name__)
            done = True, "tool_failed"
        if done is None:
            done = True, "no_running_turn" if dispatch is None else "turn_ended"
        failed, response = done
        if isinstance(response, str) and response in _REFUSALS:
            response = {"error": response, "message": _REFUSALS[response]}
        text = json.dumps(_redact(response), ensure_ascii=False)
        return types.CallToolResult(content=[types.TextContent(type="text", text=text)], is_error=failed)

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
        grant.unbind()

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
