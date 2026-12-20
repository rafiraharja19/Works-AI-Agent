"""Bagian bersama adapter HTTP (OpenAI-compatible, Anthropic): klien httpx, SSE, pemetaan galat, bentuk telemetri, skema terstruktur."""

from __future__ import annotations

import email.utils
import json
import logging
import math
import re
import threading
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any, Callable, Iterator, Mapping, Optional

import httpx

from providers.errors import ProviderError
from providers.messages import Message

logger = logging.getLogger(__name__)

DEFAULT_TIMEOUT_SECONDS = 120.0
RETRY_AFTER_MIN_SECONDS = 1.0
RETRY_AFTER_MAX_SECONDS = 86400.0

_DURATION_FULL_RE = re.compile(r"^(?:\d+(?:\.\d+)?(?:ms|us|µs|ns|d|h|m|s))+$")
_DURATION_PART_RE = re.compile(r"(\d+(?:\.\d+)?)(ms|us|µs|ns|d|h|m|s)")
_DURATION_UNITS = {
    "d": 86400.0,
    "h": 3600.0,
    "m": 60.0,
    "s": 1.0,
    "ms": 0.001,
    "us": 1e-6,
    "µs": 1e-6,
    "ns": 1e-9,
}

# finish_reason provider -> nama gaya Gemini yang dipahami ``ResponseTelemetry``.
_FINISH_MAP = {
    "stop": "STOP", "tool_calls": "STOP", "end_turn": "STOP", "tool_use": "STOP", "stop_sequence": "STOP", "pause_turn": "STOP",
    "length": "MAX_TOKENS", "max_tokens": "MAX_TOKENS",
    "content_filter": "SAFETY", "refusal": "SAFETY",
}


# Penanda akhir awalan prompt yang stabil antar-giliran (15.3-a/b). Disisipkan build_prompt; adapter yang mendukung caching memecah di sini,
# adapter lain menghapusnya sehingga model tidak pernah melihatnya.
CACHE_BOUNDARY = "<<WORKS_CACHE_BOUNDARY>>"


def split_cache_boundary(system: Optional[str]) -> tuple[Optional[str], str]:
    """(awalan stabil, sisa). Awalan None bila tidak ada penanda atau awalannya kosong."""
    if not system:
        return None, ""
    if CACHE_BOUNDARY not in system:
        return None, system
    stable, rest = system.split(CACHE_BOUNDARY, 1)
    return (stable if stable.strip() else None), rest


def strip_cache_boundary(system: Optional[str]) -> Optional[str]:
    return system.replace(CACHE_BOUNDARY, "") if system else system


def prompt_cache_enabled() -> bool:
    """``AI_PROMPT_CACHE=off`` mematikan penanda cache (rollback)."""
    import os

    return os.getenv("AI_PROMPT_CACHE", "on").strip().lower() not in {"0", "off", "false", "no"}


def telemetry_chunk(
    model: Optional[str] = None,
    input_tokens: Optional[int] = None,
    output_tokens: Optional[int] = None,
    finish_reason: Optional[str] = None,
    cached_tokens: Optional[int] = None,
    cache_write_tokens: Optional[int] = None,
) -> SimpleNamespace:
    """Objek berbentuk potongan Gemini (``usage_metadata``, ``candidates``) agar telemetri tidak perlu tahu provider."""
    usage = None
    if input_tokens is not None or output_tokens is not None:
        total = (input_tokens or 0) + (output_tokens or 0)
        usage = SimpleNamespace(
            prompt_token_count=input_tokens, candidates_token_count=output_tokens, total_token_count=total,
            cached_content_token_count=cached_tokens, cache_write_token_count=cache_write_tokens,
        )
    candidates = []
    if finish_reason:
        candidates = [SimpleNamespace(finish_reason=_FINISH_MAP.get(finish_reason, finish_reason.upper()))]
    return SimpleNamespace(model_version=model, usage_metadata=usage, candidates=candidates)


def parse_retry_after(
    value: Any,
    *,
    now: Optional[datetime] = None,
    clamp: bool = True,
) -> Optional[float]:
    """Parse ``Retry-After`` / ``retryDelay`` dari 3 format: angka detik, Go/protobuf duration (``6m0s``, ``42s``, ``500ms``),
    atau HTTP-date RFC 7231. Nilai negatif, nol, atau tak terbaca -> ``None``. Bila ``clamp=True``, dijepit ke ``[1s, 86400s]``."""
    if value is None or isinstance(value, bool):
        return None
    seconds: Optional[float] = None
    if isinstance(value, (int, float)):
        seconds = float(value) if math.isfinite(value) else None
    elif isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        try:
            parsed = float(raw)
        except ValueError:
            parsed = None
        if parsed is not None:
            seconds = parsed if math.isfinite(parsed) else None
        else:
            lower = raw.lower()
            if _DURATION_FULL_RE.fullmatch(lower):
                total = sum(float(num) * _DURATION_UNITS[unit] for num, unit in _DURATION_PART_RE.findall(lower))
                seconds = total if math.isfinite(total) else None
            else:
                try:
                    dt = email.utils.parsedate_to_datetime(raw)
                except (TypeError, ValueError, OverflowError):
                    dt = None
                if dt is not None:
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    ref_now = now if now is not None else datetime.now(timezone.utc)
                    seconds = (dt - ref_now).total_seconds()
    if seconds is None or not math.isfinite(seconds) or seconds <= 0:
        return None
    if clamp:
        return min(max(seconds, RETRY_AFTER_MIN_SECONDS), RETRY_AFTER_MAX_SECONDS)
    return seconds


@dataclass(frozen=True)
class RateLimitWindow:
    """Satu jendela rate-limit yang dinormalisasi lintas provider (Fase 31b.5).

    Bila ``status == "unknown"``, seluruh angka wajib ``None`` (bukan ``0``).
    """

    window: str
    status: str = "unknown"
    limit: Optional[int] = None
    remaining: Optional[int] = None
    reset_at: Optional[str] = None
    source: str = "unknown"


@dataclass(frozen=True)
class RateLimitSnapshot:
    """Kumpulan jendela rate-limit dari satu respons atau galat provider."""

    windows: tuple[RateLimitWindow, ...] = ()
    source: str = "unknown"


RateLimitCallback = Callable[[RateLimitSnapshot], None]


def unknown_rate_limit_snapshot(window: str = "requests_window") -> RateLimitSnapshot:
    return RateLimitSnapshot(
        windows=(RateLimitWindow(window=window, status="unknown", limit=None, remaining=None, reset_at=None, source="unknown"),),
        source="unknown",
    )


def format_utc_iso(dt: datetime) -> str:
    """Format UTC ISO-8601 mikrodetik tetap agar urutan leksikal == urutan waktu."""
    aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return aware.strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def _parse_nonneg_int(value: Any) -> Optional[int]:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        try:
            parsed = int(raw)
        except ValueError:
            return None
        return parsed if parsed >= 0 else None
    return None


def parse_reset_time(value: Any, *, now: Optional[datetime] = None) -> Optional[str]:
    """Parse waktu reset rate-limit ke UTC ISO-8601 tanpa menjepit ke 24 jam (dipakai juga oleh cek <= 24 jam 31b.6).

    Mendukung: Unix epoch ms (``> 1e12``), Unix epoch detik (``> 1e9``), angka detik relatif (``<= 1e9``),
    ISO-8601 RFC 3339, Go/protobuf duration (``6m0s``, ``42s``, ``500ms``), dan HTTP-date RFC 7231.
    """
    if value is None or isinstance(value, bool):
        return None
    ref_now = now if now is not None else datetime.now(timezone.utc)
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=timezone.utc)

    def _from_numeric(num: float) -> Optional[str]:
        if not math.isfinite(num) or num <= 0:
            return None
        try:
            if num > 1e12:
                return format_utc_iso(datetime.fromtimestamp(num / 1000.0, tz=timezone.utc))
            if num > 1e9:
                return format_utc_iso(datetime.fromtimestamp(num, tz=timezone.utc))
            return format_utc_iso(ref_now + timedelta(seconds=num))
        except (OSError, OverflowError, ValueError):
            return None

    if isinstance(value, (int, float)):
        return _from_numeric(float(value))
    if not isinstance(value, str):
        return None
    raw = value.strip()
    if not raw:
        return None

    try:
        numeric = float(raw)
    except ValueError:
        numeric = None
    if numeric is not None:
        return _from_numeric(numeric)

    lower = raw.lower()
    if _DURATION_FULL_RE.fullmatch(lower):
        total = sum(float(num) * _DURATION_UNITS[unit] for num, unit in _DURATION_PART_RE.findall(lower))
        if not math.isfinite(total) or total <= 0:
            return None
        try:
            return format_utc_iso(ref_now + timedelta(seconds=total))
        except (OverflowError, ValueError):
            return None

    if "T" in raw or (len(raw) >= 10 and raw[4] == "-" and raw[7] == "-"):
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00").replace("z", "+00:00"))
        except ValueError:
            dt = None
        if dt is not None:
            return format_utc_iso(dt)

    try:
        dt = email.utils.parsedate_to_datetime(raw)
    except (TypeError, ValueError, OverflowError):
        dt = None
    if dt is not None:
        return format_utc_iso(dt)
    return None


def _lower_headers(headers: Any) -> dict[str, str]:
    if not headers:
        return {}
    if isinstance(headers, Mapping):
        return {str(k).lower(): str(v) for k, v in headers.items() if v is not None}
    items = getattr(headers, "items", None)
    if callable(items):
        return {str(k).lower(): str(v) for k, v in items() if v is not None}
    return {}


def _build_header_window(
    window_kind: str,
    limit_raw: Any,
    remaining_raw: Any,
    reset_raw: Any,
    *,
    now: Optional[datetime] = None,
    fallback_reset: Optional[str] = None,
) -> Optional[RateLimitWindow]:
    limit = _parse_nonneg_int(limit_raw)
    remaining = _parse_nonneg_int(remaining_raw)
    reset_at = parse_reset_time(reset_raw, now=now) if reset_raw is not None else None
    if limit is None and remaining is None and reset_at is None:
        return None
    if reset_at is None and fallback_reset is not None:
        reset_at = fallback_reset
    return RateLimitWindow(
        window=window_kind,
        status="known",
        limit=limit,
        remaining=remaining,
        reset_at=reset_at,
        source="header",
    )


def parse_rate_limit_headers(
    headers: Any,
    *,
    provider_hint: str = "",
    status_code: Optional[int] = None,
    now: Optional[datetime] = None,
) -> RateLimitSnapshot:
    """Normalisasi header rate-limit resmi OpenAI/compat, OpenRouter, Anthropic, dan fallback ``retry-after``."""
    lower = _lower_headers(headers)
    retry_reset = parse_reset_time(lower.get("retry-after"), now=now) if "retry-after" in lower else None
    windows: list[RateLimitWindow] = []

    has_anthropic = provider_hint == "anthropic" or any(k.startswith("anthropic-ratelimit-") for k in lower)
    if has_anthropic:
        req_win = _build_header_window(
            "requests_rpm",
            lower.get("anthropic-ratelimit-requests-limit"),
            lower.get("anthropic-ratelimit-requests-remaining"),
            lower.get("anthropic-ratelimit-requests-reset"),
            now=now,
            fallback_reset=retry_reset if status_code == 429 else None,
        )
        if req_win is not None:
            windows.append(req_win)
        tok_limit = lower.get("anthropic-ratelimit-tokens-limit")
        tok_rem = lower.get("anthropic-ratelimit-tokens-remaining")
        tok_reset = lower.get("anthropic-ratelimit-tokens-reset")
        if tok_limit is None and tok_rem is None and tok_reset is None:
            tok_limit = lower.get("anthropic-ratelimit-input-tokens-limit")
            tok_rem = lower.get("anthropic-ratelimit-input-tokens-remaining")
            tok_reset = lower.get("anthropic-ratelimit-input-tokens-reset")
        tok_win = _build_header_window("tokens_tpm", tok_limit, tok_rem, tok_reset, now=now)
        if tok_win is not None:
            windows.append(tok_win)

    if not windows:
        req_win = _build_header_window(
            "requests_rpm",
            lower.get("x-ratelimit-limit-requests"),
            lower.get("x-ratelimit-remaining-requests"),
            lower.get("x-ratelimit-reset-requests"),
            now=now,
            fallback_reset=retry_reset if status_code == 429 else None,
        )
        if req_win is not None:
            windows.append(req_win)
        tok_win = _build_header_window(
            "tokens_tpm",
            lower.get("x-ratelimit-limit-tokens"),
            lower.get("x-ratelimit-remaining-tokens"),
            lower.get("x-ratelimit-reset-tokens"),
            now=now,
        )
        if tok_win is not None:
            windows.append(tok_win)

    if not windows:
        # OpenRouter & generic x-ratelimit-* (reset sering ms epoch > 1e12 atau detik > 1e9).
        generic_win = _build_header_window(
            "requests_window",
            lower.get("x-ratelimit-limit"),
            lower.get("x-ratelimit-remaining"),
            lower.get("x-ratelimit-reset"),
            now=now,
            fallback_reset=retry_reset if status_code == 429 else None,
        )
        if generic_win is not None:
            windows.append(generic_win)

    default_kind = "requests_rpm" if provider_hint in ("gemini", "anthropic") else "requests_window"
    if not windows and status_code == 429 and retry_reset is not None:
        windows.append(
            RateLimitWindow(
                window=default_kind,
                status="known",
                limit=None,
                remaining=0,
                reset_at=retry_reset,
                source="header",
            )
        )

    if not windows:
        return unknown_rate_limit_snapshot(default_kind)
    return RateLimitSnapshot(windows=tuple(windows), source="header")


def emit_rate_limit(callback: Optional[RateLimitCallback], snapshot: Optional[RateLimitSnapshot]) -> None:
    """Panggil callback snapshot rate-limit secara fail-safe (tidak pernah memutus stream atau membocorkan rahasia)."""
    if callback is None or snapshot is None:
        return
    try:
        callback(snapshot)
    except Exception as exc:  # noqa: BLE001 - pencatatan metrik tidak boleh memutus respons provider
        logger.debug("rate_limit_callback_failed type=%s", type(exc).__name__)


def raise_for_status(
    response: httpx.Response,
    *,
    on_rate_limit: Optional[RateLimitCallback] = None,
    provider_hint: str = "",
) -> None:
    if response.status_code < 400:
        return
    if response.status_code == 429 and on_rate_limit is not None:
        emit_rate_limit(
            on_rate_limit,
            parse_rate_limit_headers(response.headers, provider_hint=provider_hint, status_code=429),
        )
    response.read()
    error_code: Optional[str] = None
    error_type: Optional[str] = None
    upstream_status: Optional[str] = None
    try:
        detail = response.json()
        detail = (detail.get("error") or detail) if isinstance(detail, dict) else detail
        if isinstance(detail, dict):
            message = detail.get("message") if detail.get("message") is not None else str(detail)
            if isinstance(detail.get("code"), str):
                error_code = detail["code"]
            if isinstance(detail.get("type"), str):
                error_type = detail["type"]
            if isinstance(detail.get("status"), str):
                upstream_status = detail["status"]
        else:
            message = str(detail)
    except ValueError:
        message = response.text
    retry_after = parse_retry_after(response.headers.get("retry-after"))
    raise ProviderError(
        f"HTTP {response.status_code}: {str(message)[:300]}",
        status=response.status_code,
        retry_after=retry_after,
        upstream_status=upstream_status,
        error_code=error_code,
        error_type=error_type,
    )


def map_transport_error(exc: Exception) -> ProviderError:
    if isinstance(exc, httpx.TimeoutException):
        return ProviderError(f"timeout: {type(exc).__name__}", kind="transient")
    return ProviderError(f"connection: {type(exc).__name__}", kind="transient")


def iter_sse(response: httpx.Response) -> Iterator[tuple[Optional[str], str]]:
    """Hasilkan (event, data) dari respons ``text/event-stream``."""
    event: Optional[str] = None
    data: list[str] = []
    for line in response.iter_lines():
        if line == "":
            if data:
                yield event, "\n".join(data)
            event, data = None, []
        elif line.startswith("event:"):
            event = line[6:].strip()
        elif line.startswith("data:"):
            data.append(line[5:].lstrip())
    if data:
        yield event, "\n".join(data)


def schema_dict(schema: Any) -> dict[str, Any]:
    """Kelas Pydantic atau dict -> JSON Schema."""
    if hasattr(schema, "model_json_schema"):
        return schema.model_json_schema()
    return dict(schema)


def parse_structured(schema: Any, text: str) -> Any:
    """Teks JSON -> dict, atau instans Pydantic bila ``schema`` kelas Pydantic."""
    data = json.loads(text)
    if hasattr(schema, "model_validate"):
        return schema.model_validate(data)
    return data


_shared_clients: dict[float, httpx.Client] = {}
_shared_lock = threading.Lock()


def build_client(client: Optional[httpx.Client], timeout: float) -> httpx.Client:
    """Klien yang disuntikkan, atau SATU klien bersama per nilai timeout (koneksi dipakai ulang, tidak bocor satu per panggilan; 21.7-3b, AB-04-05)."""
    if client is not None:
        return client
    with _shared_lock:
        shared = _shared_clients.get(timeout)
        if shared is None or shared.is_closed:
            shared = _shared_clients[timeout] = httpx.Client(timeout=timeout)
        return shared


def call_id_for(counter: list[int]) -> str:
    counter[0] += 1
    return f"call_{counter[0]}"


def pair_tool_ids(messages: list[Message]) -> list[Message]:
    """Salinan pesan dengan ``id`` terisi di tiap tool_call/tool_result (FIFO per nama) agar format ber-ID bisa dibentuk."""
    counter = [0]
    pending: dict[str, list[str]] = {}
    answered: set[str] = set()
    out: list[Message] = []
    for msg in messages:
        parts = []
        for part in msg.get("parts", []):
            part = dict(part)
            if part.get("type") == "tool_call":
                part["id"] = part.get("id") or call_id_for(counter)
                pending.setdefault(part["name"], []).append(part["id"])
            elif part.get("type") == "tool_result":
                queue = pending.get(part["name"])
                part["id"] = part.get("id") or (queue.pop(0) if queue else call_id_for(counter))
                answered.add(part["id"])
            parts.append(part)
        out.append({"role": msg.get("role"), "parts": parts})
    return _close_orphan_calls(out, answered)


def _close_orphan_calls(messages: list[Message], answered: set[str]) -> list[Message]:
    """AB-04-02: tool_call tanpa tool_result (giliran terputus) membuat API OpenAI/Anthropic menolak seluruh permintaan.
    Tambalkan hasil sintetis tepat setelah pesan pemanggilnya (digabung ke pesan hasil berikutnya bila ada)."""
    out: list[Message] = []
    index = 0
    while index < len(messages):
        msg = messages[index]
        out.append(msg)
        orphans = [p for p in msg.get("parts", []) if p.get("type") == "tool_call" and p.get("id") not in answered]
        index += 1
        if not orphans:
            continue
        patches = [{"type": "tool_result", "name": p["name"], "response": {"error": "no result was recorded for this call"}, "id": p["id"]} for p in orphans]
        following = messages[index] if index < len(messages) else None
        if following is not None and any(p.get("type") == "tool_result" for p in following.get("parts", [])):
            out.append({"role": following.get("role"), "parts": [*patches, *following["parts"]]})
            index += 1
        else:
            out.append({"role": "user", "parts": patches})
    return out
