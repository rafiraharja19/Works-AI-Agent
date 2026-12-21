"""Id request untuk korelasi log (Phase 272).

`RequestIdMiddleware` (ASGI murni, paling luar) memberi tiap request satu id, menyimpannya di `ContextVar` (ikut terbawa ke `asyncio.to_thread`
dan generator SSE), dan mengembalikannya di header `X-Request-ID`. `install_log_record_factory` menambahkan atribut `request_id` ke setiap
`LogRecord` sehingga format log dapat memuat `%(request_id)s` tanpa risiko KeyError. Id yang sama dipakai `ResponseTelemetry.request_id`, jadi satu
request dapat ditelusuri dari log aplikasi sampai baris telemetri. Id TIDAK pernah berisi isi pesan atau data pengguna.
"""

import logging
import re
import uuid
from collections import Counter
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Iterator, Optional

from starlette.types import ASGIApp, Message, Receive, Scope, Send

HEADER_NAME = "x-request-id"
NO_REQUEST = "-"
# Id dari klien/proxy hanya diterima bila aman dicetak di satu baris log (tanpa spasi/CRLF) dan berukuran wajar.
_VALID_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}\Z")

_request_id: ContextVar[Optional[str]] = ContextVar("request_id", default=None)
_factory_installed = False

# Phase 284 M2 (AUD-006): penghitung panggilan provider (Gemini) per giliran. Counter dibagikan lewat referensi sehingga
# panggilan di `asyncio.to_thread`/`aiter_in_thread` (yang menyalin context) ikut terhitung. Hanya observasi, bukan pembatas.
_provider_calls: ContextVar[Optional[Counter]] = ContextVar("provider_calls", default=None)
_call_purpose: ContextVar[Optional[str]] = ContextVar("provider_call_purpose", default=None)


def begin_provider_call_count() -> Counter:
    """Mulai hitungan baru untuk request/giliran ini."""
    counter: Counter = Counter()
    _provider_calls.set(counter)
    return counter


def record_provider_call(kind: str) -> None:
    """Catat satu panggilan provider; label = tujuan aktif (bila ada) atau `kind` dari lokasi panggilan."""
    counter = _provider_calls.get()
    if counter is not None:
        counter[_call_purpose.get() or kind] += 1


def provider_call_counts() -> Optional[dict]:
    """Hitungan per label + total, atau None bila hitungan belum dimulai di context ini."""
    counter = _provider_calls.get()
    if counter is None:
        return None
    return {"total": sum(counter.values()), **dict(sorted(counter.items()))}


@contextmanager
def provider_call_purpose(purpose: str) -> Iterator[None]:
    """Beri label tujuan (mis. title, summary) pada panggilan provider di dalam blok ini."""
    token = _call_purpose.set(purpose)
    try:
        yield
    finally:
        _call_purpose.reset(token)


def current_request_id() -> Optional[str]:
    return _request_id.get()


def resolve_request_id(candidate: Optional[str]) -> str:
    if candidate and _VALID_ID.match(candidate):
        return candidate
    return str(uuid.uuid4())


def install_log_record_factory() -> None:
    """Tambahkan `record.request_id` (id request aktif atau "-") ke setiap LogRecord. Idempoten."""
    global _factory_installed
    if _factory_installed:
        return
    previous = logging.getLogRecordFactory()

    def factory(*args, **kwargs):
        record = previous(*args, **kwargs)
        record.request_id = _request_id.get() or NO_REQUEST
        return record

    logging.setLogRecordFactory(factory)
    _factory_installed = True


class RequestIdMiddleware:
    """Middleware ASGI murni (aman untuk SSE): set id request, teruskan, dan tambahkan header respons."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = next((value.decode("latin-1") for name, value in scope.get("headers", []) if name == HEADER_NAME.encode()), None)
        request_id = resolve_request_id(incoming)
        token = _request_id.set(request_id)

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = [(name, value) for name, value in message.get("headers", []) if name.lower() != HEADER_NAME.encode()]
                headers.append((HEADER_NAME.encode(), request_id.encode("latin-1")))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            _request_id.reset(token)


# 14c-3: konteks pencatatan biaya per panggilan provider (origin, run, percakapan, urutan panggilan). Dibagikan lewat referensi dict
# seperti `_provider_calls`, jadi panggilan di thread pekerja ikut terhitung.
_usage_ctx: ContextVar[Optional[dict]] = ContextVar("usage_ctx", default=None)


def begin_usage_context(
    origin: str,
    conversation_id: Optional[str] = None,
    run_id: Optional[str] = None,
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> None:
    """Mulai konteks biaya untuk giliran/run ini; ``call_no`` mulai dari 1."""
    _usage_ctx.set({
        "origin": origin,
        "conversation_id": conversation_id,
        "run_id": run_id or current_request_id(),
        "call_no": 0,
        "team_id": team_id,
        "bot_id": bot_id,
    })


def set_usage_scope(team_id: Optional[str] = None, bot_id: Optional[str] = None) -> None:
    """Perbarui ``team_id``/``bot_id`` pada konteks biaya aktif (Fase 35.4)."""
    ctx = _usage_ctx.get()
    if ctx is not None:
        if team_id is not None:
            ctx["team_id"] = team_id
        if bot_id is not None:
            ctx["bot_id"] = bot_id


def set_usage_style(style: dict) -> None:
    """25.7: level gaya giliran ini; ikut ke semua panggilan berikutnya di konteks yang sama. Tanpa konteks tidak berbuat apa-apa."""
    ctx = _usage_ctx.get()
    if ctx is not None:
        ctx["style"] = style


def next_usage_call() -> dict:
    """Konteks untuk panggilan berikut (call_no naik). Tanpa konteks: origin 'lainnya'."""
    import run_context

    rc = run_context.current()
    ctx = _usage_ctx.get()
    if ctx is None:
        return {
            "origin": _call_purpose.get() or "lainnya",
            "conversation_id": rc.conversation_id,
            "run_id": current_request_id(),
            "call_no": 1,
            "team_id": rc.team_id,
            "bot_id": rc.bot_id,
        }
    ctx["call_no"] += 1
    return {
        **ctx,
        "origin": _call_purpose.get() or ctx["origin"],
        "team_id": ctx.get("team_id") if ctx.get("team_id") is not None else rc.team_id,
        "bot_id": ctx.get("bot_id") if ctx.get("bot_id") is not None else rc.bot_id,
    }
