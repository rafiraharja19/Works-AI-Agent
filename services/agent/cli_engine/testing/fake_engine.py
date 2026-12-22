"""``FakeEngine``: adapter contoh di atas ``fake_cli.py``. Pola yang diikuti adapter nyata mulai 37.2."""

from __future__ import annotations

import asyncio
import subprocess
import sys
from pathlib import Path
from typing import AsyncIterator, Optional

from cli_engine import auth_env
from cli_engine.base import AgentEngine, Availability, EngineCapabilities, EngineError, EngineInfo, EngineSession, ModelInfo, SessionSpec
from cli_engine.events import EngineEvent
from cli_engine.transport.jsonrpc_stdio import JsonRpcPeer
from cli_engine.transport.stdio import LineProcess

FAKE_CLI = Path(__file__).with_name("fake_cli.py")


class FakeSession(EngineSession):
    def __init__(self, peer: JsonRpcPeer) -> None:
        self.peer = peer
        self._pending: dict[str, int] = {}

    async def send(self, text: str) -> None:
        await self.peer.request("turn", {"text": text})

    async def events(self) -> AsyncIterator[EngineEvent]:
        while True:
            message = await self.peer.receive()
            if message is None:
                return
            method, params = message.get("method"), message.get("params") or {}
            if method == "event":
                event = EngineEvent(params.get("type"), params.get("data"))
                yield event
                if event.type == "turn_done":
                    return
            elif method == "permission":
                self._pending[params.get("request_id")] = message["id"]
                yield EngineEvent("permission_request", params)

    async def answer_permission(self, request_id: str, decision: str) -> None:
        await self.peer.respond(self._pending.pop(request_id), {"decision": decision})

    async def interrupt(self) -> None:
        await self.peer.notify("interrupt", {})

    async def close(self) -> None:
        await self.peer.process.close()


class FakeEngine(AgentEngine):
    info = EngineInfo(id="fake", label="Fake engine", protocol="app-server", min_version="1.0.0", policy_checked_on="2026-12-22")
    capabilities = EngineCapabilities(permission_callback=True, resume=True, interrupt=True, list_models=True)
    session_class = FakeSession

    def __init__(self, binary: Path = FAKE_CLI, version: str = "1.0.0") -> None:
        self.binary = binary
        self.version = version

    async def detect(self) -> Availability:
        if not self.binary.is_file():
            return Availability(reason="not_installed")
        argv = [sys.executable, str(self.binary), "--version", self.version]
        output = await asyncio.to_thread(subprocess.check_output, argv, env=auth_env.child_env(), text=True, timeout=10)
        version = output.strip()
        if tuple(map(int, version.split("."))) < tuple(map(int, self.info.min_version.split("."))):
            return Availability(installed=True, version=version, reason="version_too_old")
        return Availability(installed=True, version=version, signed_in=True)

    async def list_models(self) -> list[ModelInfo]:
        return [ModelInfo("fake-model", "Fake model", ("low", "high"))]

    async def start(self, spec: SessionSpec) -> EngineSession:
        if not self.binary.is_file():
            raise EngineError("not_installed")
        process = LineProcess([sys.executable, str(self.binary)], spec.cwd or str(self.binary.parent), auth_env.child_env())
        session = FakeSession(JsonRpcPeer(process, acp=False, server_requests=frozenset({"permission"})))
        try:
            await session.peer.request("initialize", {"mode": spec.mode, "read_only": spec.read_only, "resume_id": spec.resume_id})
            reply: Optional[dict] = await session.peer.receive()
            if reply is None:
                raise EngineError("engine_exited")
            session.session_id = reply["result"]["session_id"]
        except BaseException:
            await session.close()
            raise
        return session
