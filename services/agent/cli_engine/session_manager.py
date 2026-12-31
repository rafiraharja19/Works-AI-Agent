"""Satu sesi mesin per percakapan: batas konkurensi, diam → berhenti, resume, batal, dan penegakan izin.

Semua yang keluar dari sini sudah dibatasi dan disensor. Kegagalan apa pun menutup sesi (mematikan pohon prosesnya).
"""

from __future__ import annotations

import asyncio
import logging
import sqlite3
import time
from contextlib import suppress
from dataclasses import dataclass, field, replace
from typing import Any, AsyncIterator, Callable, Optional

from agent_context import delivery
from cli_engine import auth_env, permissions, project_hooks, works_mcp
from cli_engine.base import EngineError, EngineSession, SessionSpec
from cli_engine.events import EngineEvent
from cli_engine.registry import Registry, registry as default_registry
from secret_redaction import redact_secrets, redact_values
from store import audit, engine_sessions

logger = logging.getLogger(__name__)

MAX_SESSIONS = 4
MAX_EVENTS_PER_TURN = 20_000
MAX_FIELD_CHARS = 200_000
MAX_DEPTH = 16
MAX_ITEMS = 500
READ_KINDS = ("read", "search")  # satu-satunya jenis izin yang masih diteruskan ke penangan pada giliran hanya-baca


@dataclass(frozen=True)
class Limits:
    start_seconds: float = 60.0
    turn_seconds: float = 1800.0  # tidak menghitung waktu menunggu keputusan izin
    permission_seconds: float = 300.0
    idle_seconds: float = 600.0
    stop_seconds: float = 3.0


@dataclass
class _Entry:
    key: tuple
    session: Optional[EngineSession] = None
    busy: bool = True
    trusted: bool = False  # sesi ini memuat isi folder tepercaya: tidak boleh di-resume sesudah percaya hilang
    used_at: float = field(default_factory=time.monotonic)
    cancelled: asyncio.Event = field(default_factory=asyncio.Event)
    idle_timer: Optional[asyncio.TimerHandle] = None
    grant: Optional[works_mcp.Grant] = None


def _clean(value: Any, secrets: list[str], depth: int = 0) -> Any:
    if isinstance(value, str):
        return redact_values(redact_secrets(value), secrets)[:MAX_FIELD_CHARS]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if depth >= MAX_DEPTH:
        return None
    if isinstance(value, dict):
        return {str(key)[:100]: _clean(item, secrets, depth + 1) for key, item in list(value.items())[:MAX_ITEMS]}
    if isinstance(value, (list, tuple)):
        return [_clean(item, secrets, depth + 1) for item in value[:MAX_ITEMS]]
    return None


def folder_state(cwd: str) -> Optional[str]:
    """Sidik settings proyek bila boleh dimuat (bersih atau dipercaya), selain itu ``None``."""
    return project_hooks.find(cwd)[1] if project_hooks.blocked(cwd) is None else None


async def _next_event(stream, left: Callable[[], float]) -> EngineEvent:
    """``__anext__`` dengan sisa waktu yang bisa bertambah selagi ditunggu; habis = dibatalkan dan ``TimeoutError``."""
    step = asyncio.ensure_future(stream.__anext__())
    try:
        while not (await asyncio.wait({step}, timeout=max(left(), 0.001)))[0]:
            if left() <= 0:
                raise asyncio.TimeoutError
        return step.result()
    finally:
        if not step.done():
            step.cancel()
            await asyncio.gather(step, return_exceptions=True)  # generator harus lepas sebelum ditutup


class SessionManager:
    def __init__(self, registry: Registry = default_registry, limits: Limits = Limits()) -> None:
        self.registry = registry
        self.limits = limits
        self._entries: dict[str, _Entry] = {}
        self._closing: set[asyncio.Task] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self.works = works_mcp.Listener()

    async def run_turn(self, conversation_id: str, engine_id: str, spec: SessionSpec, text: str,
                       handler: Optional[permissions.PermissionHandler]) -> AsyncIterator[EngineEvent]:
        """Event satu giliran, selalu diakhiri ``turn_done``. ``EngineError`` bila giliran tidak bisa dimulai."""
        if not self.registry.is_enabled(engine_id):
            raise EngineError("engine_disabled")
        spec = replace(spec, builtin_tools=handler is not None)  # tanpa penangan tidak ada yang memvonis tool
        entry = await self._claim(conversation_id, engine_id, spec)
        finished = False
        lost = False  # CLI tidak lagi mengenal sesi yang di-resume
        failure: Optional[str] = None
        try:
            session = entry.session
            if session is None:
                session = await self._start(conversation_id, engine_id, spec, entry, text, handler)
            elif entry.grant:
                entry.grant.bind(text, getattr(handler, "outside", None))
            if entry.grant:
                handler.grant = entry.grant  # 37.4: hanya sesi bertoken yang meloloskan ``mcp__works__*``
            paused = entry.grant.paused if entry.grant else (lambda: 0.0)
            base = paused()  # 37.4: menunggu kartu tool Works juga tidak dihitung
            deadline = time.monotonic() + self.limits.turn_seconds
            await asyncio.wait_for(session.send(text), self.limits.turn_seconds)
            stream = session.events().__aiter__()
            secrets = auth_env.secret_values() + ([entry.grant.token] if entry.grant else [])
            count = 0
            while not finished and failure is None:
                try:
                    event = await _next_event(stream, lambda: deadline + paused() - base - time.monotonic())
                except StopAsyncIteration:
                    failure = "engine_exited"
                    break
                count += 1
                if count > MAX_EVENTS_PER_TURN:
                    failure = "too_many_events"
                    break
                if not isinstance(event, EngineEvent):
                    failure = "invalid_event"
                    break
                data = _clean(event.data, secrets)
                if event.type == "error":
                    data = {"code": str(data.get("code") or "engine_error")[:60]}  # detail mentah tidak diteruskan
                    lost = lost or data["code"] == "session_not_found"
                event = EngineEvent(event.type, data)
                finished = event.type == "turn_done"
                if event.type == "tool_started" and (observe := getattr(handler, "observe", None)):
                    observe(event)  # alat yang diizinkan CLI sendiri tidak pernah sampai ke penangan
                yield event
                if event.type == "permission_request":
                    waited = time.monotonic()
                    failure = await self._permission(entry, event, handler, spec.read_only)
                    deadline += time.monotonic() - waited
        except asyncio.TimeoutError:
            failure = "turn_timeout"
        except EngineError as exc:
            failure = exc.code
        except Exception as exc:  # noqa: BLE001 - adapter rusak tidak boleh menjatuhkan backend
            logger.warning("giliran mesin %s gagal: %s", engine_id, type(exc).__name__)
            failure = "engine_error"
        finally:
            if entry.grant:
                entry.grant.unbind()  # sesudah giliran tidak ada konteks: panggilan tool ditolak, yang masih jalan dibatalkan
            lost = lost or failure == "session_not_found"
            changed = entry.key[-1] != folder_state(spec.cwd)  # temuan muncul selagi giliran jalan: tutup sesi
            if finished and failure is None and not lost and not changed and not entry.cancelled.is_set():
                self._release(conversation_id, entry)
            else:  # galat, batal, atau pemanggil berhenti membaca
                await self._discard(conversation_id, entry)
            if lost:  # sesudah _discard, yang menyimpan id sesi itu lagi
                engine_sessions.forget(conversation_id, engine_id)
        if entry.cancelled.is_set() and not finished:
            yield EngineEvent("turn_done", {"reason": "interrupted"})
        elif failure is not None:
            yield EngineEvent("error", {"code": failure})
            if not finished:
                yield EngineEvent("turn_done", {"reason": "error"})

    async def _claim(self, conversation_id: str, engine_id: str, spec: SessionSpec) -> _Entry:
        self._loop = asyncio.get_running_loop()
        key = (engine_id, spec.mode, spec.read_only, spec.cwd, spec.model, spec.mcp_endpoint, spec.append_instructions, spec.builtin_tools,
               folder_state(spec.cwd))  # status atau isi settings folder berubah = sesi baru; harus tetap di akhir
        entry = self._entries.get(conversation_id)
        if entry is not None:
            if entry.busy:
                raise EngineError("busy")
            if entry.key == key:
                entry.busy = True
                if entry.idle_timer:
                    entry.idle_timer.cancel()
                return entry
            stale = entry
        else:
            stale = None
            if len(self._entries) >= MAX_SESSIONS:
                idle = [(item.used_at, name) for name, item in self._entries.items() if not item.busy]
                if not idle:
                    raise EngineError("too_many_sessions")
                stale = self._entries.pop(min(idle)[1])
        fresh = _Entry(key=key)
        self._entries[conversation_id] = fresh  # dipesan sebelum await pertama
        if stale is not None:
            await self._close_session(stale)
        return fresh

    async def _start(self, conversation_id: str, engine_id: str, spec: SessionSpec, entry: _Entry, text: str,
                     handler: Optional[permissions.PermissionHandler] = None) -> EngineSession:
        engine = self.registry.get(engine_id)
        entry.trusted = project_hooks.loads_trusted(spec.cwd)
        resume_id = spec.resume_id or engine_sessions.load(conversation_id, engine_id, spec.cwd, entry.trusted)
        if resume_id and engine.capabilities.resume:
            spec = replace(spec, resume_id=resume_id)
        if engine.capabilities.mcp_tools and spec.builtin_tools:  # tanpa penangan tidak ada tool, termasuk tool Works
            entry.grant = self.works.issue(conversation_id)  # sinkron: Hard Stop selagi start harus sudah melihatnya
            entry.grant.bind(text, getattr(handler, "outside", None))  # sebelum start: CLI mengambil daftar tool saat menyambung
            spec = replace(spec, mcp_endpoint=await self.works.url(entry.grant), mcp_token=entry.grant.token)
        if engine.capabilities.append_instructions:
            # Giliran hanya-baca menolak semua tool ``mcp``, jadi tidak disebut. Resume juga diberi blok: CLI memakai rekaman system
            # prompt sesi itu dan baru membaca teks ini sesudah pemadatan.
            offered = None if spec.read_only or entry.grant is None else await entry.grant.run(lambda: asyncio.to_thread(works_mcp.declarations))
            spec = replace(spec, append_instructions=delivery.engine_rules([decl.name for decl in offered or []]))
        session = await asyncio.wait_for(engine.start(spec), self.limits.start_seconds)
        entry.session = session
        if self._entries.get(conversation_id) is not entry:  # dibatalkan atau aplikasi ditutup selagi start
            entry.cancelled.set()
            raise EngineError("cancelled")
        return session

    async def _permission(self, entry: _Entry, event: EngineEvent, handler: Optional[permissions.PermissionHandler], read_only: bool) -> Optional[str]:
        request_id = event.data.get("request_id")
        if not isinstance(request_id, str) or not request_id:
            return "invalid_permission_request"
        if read_only and event.data.get("kind") not in READ_KINDS:
            decision, failure = permissions.DENY, None  # ditolak tanpa kartu; giliran tetap jalan
        else:
            own = getattr(handler, "timeout_seconds", None)  # penangan berkartu menentukan sendiri batas tunggunya
            decision, failure = await permissions.decide(handler, event, own() if own else self.limits.permission_seconds, entry.cancelled)
        assert entry.session is not None
        try:
            await asyncio.wait_for(entry.session.answer_permission(request_id, decision), self.limits.stop_seconds)
        except Exception as exc:  # noqa: BLE001
            logger.warning("balasan izin ke mesin gagal: %s", type(exc).__name__)
            return failure or "permission_reply_failed"
        return failure

    def _release(self, conversation_id: str, entry: _Entry) -> None:
        if self._entries.get(conversation_id) is not entry:
            return
        entry.busy = False
        entry.used_at = time.monotonic()
        self._remember(conversation_id, entry)
        entry.idle_timer = asyncio.get_running_loop().call_later(self.limits.idle_seconds, self._expire, conversation_id, entry)

    def _expire(self, conversation_id: str, entry: _Entry) -> None:
        if self._entries.get(conversation_id) is entry and not entry.busy:
            task = asyncio.ensure_future(self._discard(conversation_id, entry))
            self._closing.add(task)
            task.add_done_callback(self._closing.discard)

    async def _discard(self, conversation_id: str, entry: _Entry) -> None:
        if self._entries.get(conversation_id) is entry:
            del self._entries[conversation_id]
        self._remember(conversation_id, entry)
        await self._close_session(entry)

    def _remember(self, conversation_id: str, entry: _Entry) -> None:
        session = entry.session
        if session and session.session_id:
            engine_id, cwd = entry.key[0], entry.key[3]
            try:
                engine_sessions.save(conversation_id, engine_id, session.session_id, cwd, getattr(session, "engine_version", None),
                                     entry.trusted)
            except sqlite3.Error as exc:  # resume hilang lebih baik daripada sesi yang tidak tertutup
                logger.warning("id sesi mesin tidak tersimpan: %s", type(exc).__name__)

    def _revoke(self, entry: _Entry) -> None:
        if entry.grant is not None:
            self.works.revoke(entry.grant)

    async def _close_session(self, entry: _Entry) -> None:
        self._revoke(entry)
        if entry.idle_timer:
            entry.idle_timer.cancel()
        if entry.session is None:
            return
        trusted = entry.key[-1]  # sidik settings yang dimuat sesi ini
        revoked = trusted is not None
        with suppress(Exception):  # ragu = matikan
            revoked = revoked and trusted != folder_state(entry.key[3])
        try:
            close = entry.session.kill if revoked else entry.session.close
            await asyncio.shield(close())  # pembatalan pemanggil tidak boleh menyisakan proses
        except Exception as exc:  # noqa: BLE001
            logger.warning("sesi mesin gagal ditutup: %s", type(exc).__name__)

    async def cancel(self, conversation_id: str) -> None:
        """Stop: minta ``interrupt``, lalu SELALU tutup sesi (perintah anak bisa tetap hidup sesudah interrupt)."""
        entry = self._entries.get(conversation_id)
        if entry is None:
            return
        entry.cancelled.set()
        self._revoke(entry)  # sebelum interrupt: panggilan tool berhenti diterima saat itu juga
        if entry.session is not None:
            try:
                await asyncio.wait_for(entry.session.interrupt(), self.limits.stop_seconds)
            except Exception as exc:  # noqa: BLE001
                logger.info("interrupt mesin tidak berhasil: %s", type(exc).__name__)
        await self._discard(conversation_id, entry)

    async def close_folder(self, folder: str) -> None:
        """Percaya dicabut: sesi menganggur di folder itu ditutup sekarang; yang sibuk ditutup di akhir gilirannya."""
        wanted = audit.normalize(folder)
        for conversation_id, entry in list(self._entries.items()):
            if self._entries.get(conversation_id) is entry and not entry.busy and entry.key[3] and audit.normalize(entry.key[3]) == wanted:
                await self._discard(conversation_id, entry)

    def stop_full_access(self) -> None:
        """Hard Stop: anak yang dilepas ``&`` hanya mati bersama sesi CLI (Job Object). Sesi bertoken tool Works ikut ditutup, mode
        apa pun. Aman dari thread lain."""
        if self._loop is None or self._loop.is_closed():
            return

        def close() -> None:
            for conversation_id, entry in list(self._entries.items()):
                if entry.grant is not None or entry.key[1] == "full_access":  # kunci = mode saat giliran; alat tanpa kartu hanya jalan di giliran Full access
                    task = asyncio.ensure_future(self.cancel(conversation_id))
                    self._closing.add(task)
                    task.add_done_callback(self._closing.discard)

        self._loop.call_soon_threadsafe(close)

    async def stop_all(self) -> None:
        """Penutupan aplikasi: semua sesi, termasuk yang sedang start (``_start`` menutupnya sendiri)."""
        entries, self._entries = list(self._entries.values()), {}
        for entry in entries:
            entry.cancelled.set()
        await asyncio.gather(*(self._close_session(entry) for entry in entries), *self._closing, return_exceptions=True)
        await self.works.stop()


sessions = SessionManager()
