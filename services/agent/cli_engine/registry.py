"""Daftar adapter yang dikirim bersama Works (dalam kode, tidak pernah dari berkas pengguna). Semua mati secara bawaan."""

from __future__ import annotations

import json
import re

from cli_engine.base import PROTOCOLS, AgentEngine, EngineError, EngineSession
from store import db

_ENGINE_ID = re.compile(r"^[a-z][a-z0-9-]{1,39}$")
# flag kemampuan → (pemilik metode, nama metode). Flag tanpa metode (mis. usage_report) berupa data dan tidak dicek.
_CAPABILITY_METHODS = {
    "permission_callback": (EngineSession, "answer_permission"),
    "steer_native": (EngineSession, "steer"),
    "interrupt": (EngineSession, "interrupt"),
    "fork": (EngineSession, "fork"),
    "list_models": (AgentEngine, "list_models"),
}


class Registry:
    def __init__(self) -> None:
        self._engines: dict[str, AgentEngine] = {}

    def register(self, engine: AgentEngine) -> None:
        info = engine.info
        if not _ENGINE_ID.match(info.id) or info.protocol not in PROTOCOLS or info.id in self._engines:
            raise ValueError(f"invalid or duplicate engine: {info.id}")
        for flag, (base, method) in _CAPABILITY_METHODS.items():
            owner = engine.session_class if base is EngineSession else type(engine)
            implemented = getattr(owner, method) is not getattr(base, method)
            if implemented != bool(getattr(engine.capabilities, flag)):
                raise ValueError(f"engine {info.id}: capability {flag} does not match method {method}")
        self._engines[info.id] = engine

    def get(self, engine_id: str) -> AgentEngine:
        try:
            return self._engines[engine_id]
        except KeyError:
            raise EngineError("unknown_engine") from None

    def is_enabled(self, engine_id: str) -> bool:
        """Perlu ``engine.<id>.enabled`` = true DAN penangan izin di adapter (invarian 1)."""
        engine = self._engines.get(engine_id)
        if engine is None or not engine.capabilities.permission_callback:
            return False
        row = db.row("SELECT value FROM app_settings WHERE key = ?", (f"engine.{engine_id}.enabled",))
        if not row:
            return False
        try:
            return json.loads(row["value"]) is True
        except (TypeError, ValueError):
            return False

    def enabled(self) -> list[AgentEngine]:
        return [engine for engine_id, engine in self._engines.items() if self.is_enabled(engine_id)]


registry = Registry()
