"""Klien tiruan berbentuk ``ClaudeSDKClient`` di atas ``fake_cli.py``: proses, env, dan pohon prosesnya nyata.

Kelas pesan meniru nama dan atribut SDK 0.2.190 (adapter hanya membaca itu). Env anak = ``os.environ`` ditimpa ``options["env"]``
seperti SDK; variabel kosong dibuang (anggapan "kosong = tidak diset", diperiksa terhadap CLI asli).
"""

from __future__ import annotations

import os
import sys
from types import SimpleNamespace
from typing import Any, AsyncIterator

from cli_engine.testing.fake_engine import FAKE_CLI
from cli_engine.transport.jsonrpc_stdio import JsonRpcPeer
from cli_engine.transport.stdio import LineProcess


def message(kind: str, **fields: Any) -> Any:
    return type(kind, (SimpleNamespace,), {})(**fields)


def init(session_id: str, tools: tuple[str, ...] = ()) -> Any:
    return message("SystemMessage", subtype="init", data={"session_id": session_id, "tools": list(tools)})


def assistant(*blocks: Any, error: str | None = None) -> Any:
    return message("AssistantMessage", content=list(blocks), parent_tool_use_id=None, error=error)


def text_delta(text: str, parent: str | None = None) -> Any:
    return message("StreamEvent", parent_tool_use_id=parent, event={"type": "content_block_delta", "delta": {"type": "text_delta", "text": text}})


def result(session_id: str, **fields: Any) -> Any:
    defaults = {"subtype": "success", "is_error": False, "result": "", "usage": {}, "api_error_status": None}
    return message("ResultMessage", session_id=session_id, **{**defaults, **fields})


_TOOLS = {"shell": "Bash", "edit": "Edit", "read": "Read", "search": "Grep", "mcp": "mcp__works__marker", "other": "Surprise"}


class FakeClient:
    tools: tuple[str, ...] = ()

    def __init__(self, spec: Any, options: dict, can_use_tool: Any) -> None:
        self.spec, self.options, self.can_use_tool = spec, options, can_use_tool
        self.peer: JsonRpcPeer | None = None
        self.session_id = ""

    async def connect(self) -> None:
        env = {name: value for name, value in {**os.environ, **self.options["env"]}.items() if value}
        process = LineProcess([sys.executable, str(FAKE_CLI)], self.spec.cwd or str(FAKE_CLI.parent), env)
        self.peer = JsonRpcPeer(process, acp=False, server_requests=frozenset({"permission"}))
        await self.peer.request("initialize", {"mode": self.spec.mode, "read_only": self.spec.read_only, "resume_id": self.options["resume"]})
        reply = await self.peer.receive()
        self.session_id = reply["result"]["session_id"]

    async def query(self, text: str) -> None:
        await self.peer.request("turn", {"text": text})

    async def receive_response(self) -> AsyncIterator[Any]:
        yield init(self.session_id, self.tools)
        while True:
            item = await self.peer.receive()
            if item is None:
                return
            method, params = item.get("method"), item.get("params") or {}
            if method == "permission":
                allowed = await self.can_use_tool(_TOOLS[params["kind"]], {}, params["request_id"])
                await self.peer.respond(item["id"], {"decision": "allow" if allowed is True else "deny"})
            elif method == "event":
                kind, data = params.get("type"), params.get("data") or {}
                if kind == "text_delta":
                    yield text_delta(data["text"])
                elif kind == "error":
                    yield message("RateLimitEvent", rate_limit_info=message("RateLimitInfo", status="rejected"))
                    yield result(self.session_id, is_error=True, result=data.get("message", ""))
                    return
                elif kind == "turn_done":
                    yield result(self.session_id)
                    return

    async def interrupt(self) -> None:
        await self.peer.notify("interrupt", {})

    async def disconnect(self) -> None:
        if self.peer is not None:
            await self.peer.process.close()
