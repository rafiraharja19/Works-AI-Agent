"""Listener MCP per sesi mesin CLI (37.4): loopback, port acak, satu token per sesi di ``/mcp/<grant_id>``.

Tool berefek selalu menunggu kartu pemilik (pilihan A): ``requiring_card`` di gerbang, lalu kartu hidup di run giliran ini.

Terpisah dari server read-only 15.8-a (``mcp_serve``): listener ini hidup saat pertama dibutuhkan, tokennya hanya di memori dan
env anak, dan dicabut bersama sesinya. Token menentukan percakapan; argumen tool tidak pernah menentukan konteks.
"""

from __future__ import annotations

import asyncio
import contextlib
import contextvars
import hmac
import json
import logging
import secrets
import socket
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Coroutine, Iterator, Optional

import uvicorn

import approval_card
import approval_policy
import run_context
import tool_registry
import tools_local
import tools_memory
from cli_engine import live_cards
from mcp_serve import Gate, _QuietServer
from secret_redaction import redact_secrets

logger = logging.getLogger(__name__)

_REFUSALS = {
    "no_running_turn": "Works tools only run while a turn is running.",
    "turn_ended": "The turn ended before this call finished.",
    "tool_unavailable": "This tool is not available in this conversation.",
    "approval_unavailable": "This action needs an approval card, and no card can be shown for this turn.",
    "approval_timeout": "The approval card expired, so the action was not run.",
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
    taint: Optional[Callable] = field(default=None, repr=False)  # pembaca isi luar milik penangan izin giliran ini
    _waiting: int = 0
    _since: float = 0.0
    _waited: float = 0.0

    def paused(self) -> float:
        """Total detik menunggu kartu pemilik, termasuk yang sedang berjalan; tidak dihitung ke ``turn_seconds``."""
        return self._waited + (time.monotonic() - self._since if self._waiting else 0.0)

    @contextlib.contextmanager
    def card_wait(self) -> Iterator[None]:
        if not self._waiting:
            self._since = time.monotonic()
        self._waiting += 1
        try:
            yield
        finally:
            self._waiting -= 1
            if not self._waiting:
                self._waited += time.monotonic() - self._since

    def bind(self, message: str, taint: Optional[Callable] = None) -> None:
        from chat_pipeline.helpers import _make_agentic_dispatcher

        self.context = contextvars.copy_context()
        self.taint = taint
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


def _memory_on_card(approval: dict) -> Optional[dict]:
    """Argumen ``memory_save`` bila kartu menampilkannya utuh (tidak dipotong ``_preview``); selain itu None."""
    args = approval.get("args") or {}
    if approval.get("tool") != "tool_gate" or args.get("tool") != "memory_save":
        return None
    inner = args.get("args")
    return inner if str(approval.get("preview", "")).endswith(f"Arguments: {inner}") else None


async def _card(grant: Grant, approval: dict) -> tuple[bool, Any]:
    """Tunggu jawaban pemilik, lalu jalankan persis argumen di kartu. Selain "boleh" yang sah = tidak jalan."""
    tool = approval["tool"]
    item = approval["question"]["questions"][0]
    if tool != "outside_access":  # izin sesi tidak berlaku untuk tool dari mesin CLI, jadi tidak ditawarkan
        item["options"] = [option for option in item["options"] if option["id"] != approval_card.SESSION_ID]
    approval["confirm_on_run"] = True  # konfirmasi desktop dipakai habis oleh ``run_approval``, bukan saat menjawab
    try:
        with grant.card_wait():
            answers = await asyncio.wait_for(live_cards.ask(approval), approval_policy.timeout_seconds())
    except asyncio.TimeoutError:
        tools_local.audit_event(tool, "denied", "denied: timeout, the approval card expired", None, actor="system")
        return True, "approval_timeout"
    except asyncio.CancelledError:
        tools_local.audit_event(tool, "denied", "denied: the turn was cancelled", None, actor="system")
        raise
    except Exception as exc:  # noqa: BLE001 - kartu gagal tampil = tolak
        tools_local.audit_event(tool, "denied", f"denied: the approval card failed: {type(exc).__name__}", None, actor="system")
        return True, "approval_unavailable"
    choice = tools_local.approval_choice(answers)
    if choice == "session" and tool != "outside_access":
        choice = "deny"
    context = run_context.current()
    if context.cancel_event.is_set() or context.hard_stop.is_set():  # Stop yang datang bersama jawaban
        return True, "turn_ended"
    with tools_memory.owner_saw(_memory_on_card(approval)):  # ditolak = ``run_approval`` tidak menjalankan apa pun
        response = await asyncio.to_thread(tools_local.run_approval, approval, choice != "deny", remember_for_session=choice == "session")
    return "error" in response, response


async def _execute(grant: Grant, dispatch: Callable, name: str, args: dict) -> tuple[bool, Any]:
    if name not in {decl.name for decl in await asyncio.to_thread(_declarations)}:
        return True, "tool_unavailable"
    gate = contextlib.nullcontext() if name in tool_registry.READ_ONLY else tools_local.requiring_card(grant.taint)
    with gate:  # ``to_thread`` menyalin konteks, jadi gerbang di thread ikut melihatnya
        response, _staged = await asyncio.to_thread(dispatch, name, args)
    failed = False
    if isinstance(response, dict) and "__approval__" in response:  # juga baca yang berkartu: berkas rahasia, di luar folder, hook "ask"
        failed, response = await _card(grant, response["__approval__"])
    if isinstance(response, dict):
        response = {key: value for key, value in response.items() if key not in ("__images__", "__artifact__")}
    return failed, response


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
            done = await grant.run(lambda: _execute(grant, dispatch, params.name, dict(params.arguments or {})))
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
