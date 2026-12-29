"""Telemetry aman untuk lifecycle respons AI.

Modul ini hanya merekam metadata operasional. Isi prompt/jawaban, argumen atau
hasil tool, konten file, user ID, conversation ID, dan chain-of-thought tidak
pernah menjadi field telemetry.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Optional

from agent_context import assembler, loader
from request_context import current_request_id, provider_call_counts
from text_visual_check import measure_text_visuals

import logging

logger = logging.getLogger(__name__)

UNKNOWN = "unknown"

MAX_MODEL_SWITCHES = 8
MODEL_SWITCH_REASONS = frozenset({
    "quota",
    "transient",
    "model_unavailable",
    "auth",
    "circuit_open",
    "payload_too_large",
})
MODEL_SWITCH_DETAILS = {
    "quota": "Rate limit reached; switched to next available model.",
    "transient": "Temporarily unavailable; switched to next available model.",
    "model_unavailable": "Model unavailable; switched to next available model.",
    "auth": "Provider key issue; switched to next available model.",
    "circuit_open": "Circuit breaker open; skipped to next healthy model.",
    "payload_too_large": "Request too large for this model; switched to next available model.",
}


def sanitize_model_switch(payload: Any) -> Optional[dict[str, str]]:
    """Normalisasi satu entri ``model_switch`` untuk DB/telemetry (tanpa galat mentah atau kunci API)."""
    if not isinstance(payload, dict):
        return None
    from_model = str(payload.get("from_model") or "").strip()[:128]
    to_model = str(payload.get("to_model") or "").strip()[:128]
    if not from_model or not to_model:
        return None
    raw_reason = str(payload.get("reason") or "").strip().lower()
    reason = raw_reason if raw_reason in MODEL_SWITCH_REASONS else "transient"
    from_provider = str(payload.get("from_provider") or UNKNOWN).strip()[:64] or UNKNOWN
    to_provider = str(payload.get("to_provider") or UNKNOWN).strip()[:64] or UNKNOWN
    at = str(payload.get("at") or "").strip()[:40]
    return {
        "from_model": from_model,
        "from_provider": from_provider,
        "to_model": to_model,
        "to_provider": to_provider,
        "reason": reason,
        "detail": MODEL_SWITCH_DETAILS[reason],
        "at": at,
    }


def sanitize_model_switch_frame(payload: Any) -> Optional[dict[str, Any]]:
    """Bentuk frame SSE ``model_switch`` aman (menyertakan ``type`` dan ``attempt``)."""
    clean = sanitize_model_switch(payload)
    if clean is None:
        return None
    attempt = _safe_int(payload.get("attempt")) if isinstance(payload, dict) else None
    return {"type": "model_switch", **clean, "attempt": max(1, attempt or 2)}


class ResponseLifecycleStatus(str, Enum):
    """Status terminal/non-terminal satu request respons AI."""

    IN_PROGRESS = "in_progress"
    PAUSED = "paused"
    FINAL = "final"
    INTERRUPTED = "interrupted"
    CANCELLED = "cancelled"
    ERROR = "error"


class ResponseTerminationCause(str, Enum):
    """Penyebab penghentian yang dinormalisasi untuk telemetry."""

    UNKNOWN = "unknown"
    NATURAL_STOP = "natural_stop"
    OUTPUT_LIMIT = "output_limit"
    SAFETY = "safety"
    TOOL_CALL = "tool_call"
    APPLICATION_STOP = "application_stop"
    NETWORK_DISCONNECT = "network_disconnect"
    CANCEL = "cancel"
    PARSER_FAILURE = "parser_failure"
    EXCEPTION = "exception"

_SENSITIVE_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+\-/]+=*"), "Bearer [REDACTED]"),
    (
        re.compile(
            r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"
        ),
        "[REDACTED_JWT]",
    ),
    (
        re.compile(
            r"(?i)\b(?:api[_ -]?key|secret|token|password)\s*[:=]\s*[^\s,;]+"
        ),
        "credential=[REDACTED]",
    ),
    (
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        "[REDACTED_EMAIL]",
    ),
)

_USAGE_FIELDS = {
    "input_tokens": "prompt_token_count",
    "output_tokens": "candidates_token_count",
    "total_tokens": "total_token_count",
    "thought_tokens": "thoughts_token_count",
    "cached_tokens": "cached_content_token_count",
    "tool_prompt_tokens": "tool_use_prompt_token_count",
}

_SAFETY_FINISH_REASONS = {
    "SAFETY",
    "BLOCKLIST",
    "PROHIBITED_CONTENT",
    "SPII",
    "IMAGE_SAFETY",
    "IMAGE_PROHIBITED_CONTENT",
}


def telemetry_enabled() -> bool:
    """Feature flag rollback; default aktif untuk observability Phase 2."""

    value = os.getenv("AI_RESPONSE_TELEMETRY_ENABLED", "true").strip().lower()
    return value not in {"0", "false", "no", "off"}


def _enum_text(value: Any) -> str:
    if value is None:
        return UNKNOWN
    raw = getattr(value, "value", None) or getattr(value, "name", None) or value
    text = str(raw).strip()
    if "." in text:
        text = text.rsplit(".", 1)[-1]
    return text.upper() if text else UNKNOWN


def normalize_finish_reason(value: Any) -> tuple[str, ResponseTerminationCause]:
    """Kembalikan finish reason provider dan kategori produk yang stabil."""

    reason = _enum_text(value)
    if reason == "STOP":
        return reason, ResponseTerminationCause.NATURAL_STOP
    if reason in {"MAX_TOKENS", "MAX_OUTPUT_TOKENS"}:
        return reason, ResponseTerminationCause.OUTPUT_LIMIT
    if reason in _SAFETY_FINISH_REASONS:
        return reason, ResponseTerminationCause.SAFETY
    return reason, ResponseTerminationCause.UNKNOWN


def _safe_int(value: Any) -> Optional[int]:
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _redact_string(value: str) -> str:
    sanitized = value
    for pattern, replacement in _SENSITIVE_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized[:200]


def sanitize_metadata(value: Any) -> Any:
    """Defense-in-depth untuk payload yang seharusnya sudah metadata-only."""

    if isinstance(value, str):
        return _redact_string(value)
    if isinstance(value, dict):
        return {
            _redact_string(str(key)): sanitize_metadata(item)
            for key, item in value.items()
        }
    if isinstance(value, (list, tuple, set)):
        return [sanitize_metadata(item) for item in value]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    return _redact_string(type(value).__name__)


def _text_chars(value: Any) -> int:
    """Hitung ukuran teks rekursif tanpa mempertahankan isi teksnya."""

    if isinstance(value, str):
        return len(value)
    if isinstance(value, dict):
        return sum(_text_chars(item) for item in value.values())
    if isinstance(value, (list, tuple)):
        return sum(_text_chars(item) for item in value)
    return 0


@dataclass
class GenerationAttempt:
    index: int
    requested_model: str
    actual_model: str
    mode: str
    fallback: bool
    started_at: float = field(default_factory=time.perf_counter)
    duration_ms: Optional[int] = None
    status: str = "in_progress"
    finish_reason: str = UNKNOWN
    termination_cause: str = ResponseTerminationCause.UNKNOWN.value
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
    total_tokens: Optional[int] = None
    thought_tokens: Optional[int] = None
    cached_tokens: Optional[int] = None
    tool_prompt_tokens: Optional[int] = None
    output_chars: int = 0
    error_type: Optional[str] = None

    def finish(self) -> None:
        if self.duration_ms is None:
            self.duration_ms = max(0, round((time.perf_counter() - self.started_at) * 1000))

    def as_dict(self) -> dict[str, Any]:
        return {
            "index": self.index,
            "requested_model": self.requested_model,
            "actual_model": self.actual_model or UNKNOWN,
            "mode": self.mode,
            "fallback": self.fallback,
            "duration_ms": self.duration_ms if self.duration_ms is not None else UNKNOWN,
            "status": self.status,
            "finish_reason": self.finish_reason,
            "termination_cause": self.termination_cause,
            "input_tokens": self.input_tokens if self.input_tokens is not None else UNKNOWN,
            "output_tokens": self.output_tokens if self.output_tokens is not None else UNKNOWN,
            "total_tokens": self.total_tokens if self.total_tokens is not None else UNKNOWN,
            "thought_tokens": self.thought_tokens if self.thought_tokens is not None else UNKNOWN,
            "cached_tokens": self.cached_tokens if self.cached_tokens is not None else UNKNOWN,
            "tool_prompt_tokens": (
                self.tool_prompt_tokens if self.tool_prompt_tokens is not None else UNKNOWN
            ),
            "output_chars": self.output_chars,
            "error_type": self.error_type or UNKNOWN,
        }


class ResponseTelemetry:
    """Mutable collector yang diisi pipeline tanpa membawa konten sensitif."""

    schema_version = "1.0.0"

    def __init__(self, *, enabled: Optional[bool] = None, request_id: Optional[str] = None):
        self.enabled = telemetry_enabled() if enabled is None else enabled
        self.request_id = request_id or current_request_id() or str(uuid.uuid4())
        self.started_at = time.perf_counter()
        self.route = UNKNOWN
        self.complexity = UNKNOWN
        self.task_kind = UNKNOWN
        self.requested_model = UNKNOWN
        self.routing: dict[str, Any] = {}
        self.quality_gate: dict[str, Any] = {}
        self.rollout: dict[str, Any] = {}
        self.segments: dict[str, Any] = {}
        # Phase 206: hitungan pelanggaran visual teks pada jawaban akhir (tanpa isi).
        self.text_visuals: dict[str, Any] = {}
        self.system_instruction_sha256 = UNKNOWN
        self.context_turns = 0
        self.context_chars = 0
        self.summary_chars = 0
        self.system_instruction_chars = 0
        self.prompt_content_chars = 0
        self.prompt_turns = 0
        self.file_count = 0
        self.tree: dict[str, Any] = {"mode": False, "operation": "none", "path_len": 0}
        self.attempts: list[GenerationAttempt] = []
        self.model_switches: list[dict[str, str]] = []
        self.tool_calls: list[str] = []
        self.context_log: dict[str, Any] = {}  # 31e.7b: nama saja, tanpa isi pesan atau ingatan
        self.tool_results = 0
        self.artifact_parse = {
            "status": "not_run",
            "raw_tag_count": 0,
            "valid_count": 0,
        }
        self.lifecycle_status = ResponseLifecycleStatus.IN_PROGRESS
        self.termination_cause = ResponseTerminationCause.UNKNOWN
        self.output_chars = 0
        self.interrupted = False
        self.error_type: Optional[str] = None
        self._emitted = False

    def record_route(self, route: Any) -> None:
        self.route = str(getattr(route, "intent", UNKNOWN) or UNKNOWN)
        self.complexity = str(getattr(route, "complexity", UNKNOWN) or UNKNOWN)
        self.task_kind = str(getattr(route, "task_kind", UNKNOWN) or UNKNOWN)
        self.requested_model = str(getattr(route, "model", UNKNOWN) or UNKNOWN)
        self.routing = {
            "mode": str(getattr(route, "routing_mode", UNKNOWN) or UNKNOWN),
            "task_class": str(getattr(route, "task_class", UNKNOWN) or UNKNOWN),
            "reason": str(getattr(route, "route_reason", "") or ""),
            "status": str(getattr(route, "route_status", "") or ""),
            "response_profile": str(getattr(route, "response_profile", UNKNOWN) or UNKNOWN),
            "max_output_tokens": getattr(route, "max_output_tokens", None),
            "fallback_model": getattr(route, "fallback_model", None),
            "fallback_models": list(getattr(route, "fallback_models", ()) or ()),
            "fallback_verified": bool(getattr(route, "fallback_verified", False)),
        }

    def record_route_values(
        self,
        *,
        route: str,
        model: Optional[str],
        complexity: str = UNKNOWN,
        task_kind: str = UNKNOWN,
    ) -> None:
        self.route = route or UNKNOWN
        self.complexity = complexity or UNKNOWN
        self.task_kind = task_kind or UNKNOWN
        self.requested_model = model or UNKNOWN

    def record_context(self, context: Any) -> None:
        history = getattr(context, "recent_history", None) or []
        self.context_turns = len(history)
        self.context_chars = _text_chars(history)
        self.summary_chars = _text_chars(getattr(context, "summary", None))

    def record_rollout(self, cohort: str, protocol_version: int) -> None:
        """Kohort rollout (canary/legacy) dan versi protokol respons; dipakai membandingkan kohort di laporan observability."""

        self.rollout = {"cohort": str(cohort), "protocol_version": int(protocol_version)}

    def record_segments(self, segments: list[dict[str, Any]]) -> None:
        """Ringkasan segmen respons v2 tanpa isi: jumlah per tipe, jumlah fallback, dan kode peringatan."""

        types: dict[str, int] = {}
        warnings: dict[str, int] = {}
        fallback = 0
        for segment in segments or []:
            kind = str(segment.get("type", UNKNOWN))
            types[kind] = types.get(kind, 0) + 1
            if segment.get("status") == "fallback":
                fallback += 1
            for code in segment.get("warnings") or []:
                warnings[str(code)] = warnings.get(str(code), 0) + 1
        self.segments = {"total": len(segments or []), "fallback": fallback, "types": types, "warnings": warnings}

    def record_quality_gate(self, report: dict[str, Any]) -> None:
        """Hasil gate tanpa isi jawaban: level, outcome, repair, status verifikasi, kode pemeriksaan."""

        self.quality_gate = {
            "level": str(report.get("level", UNKNOWN)),
            "outcome": str(report.get("outcome", UNKNOWN)),
            "repaired": bool(report.get("repaired", False)),
            "verification": str(report.get("verification", UNKNOWN)),
            "first_failed": [str(c) for c in report.get("first_failed", [])],
            "final_failed": [str(c) for c in report.get("final_failed", [])],
            "buffered_ms": int(report.get("buffered_ms", 0) or 0),
        }
        file_block = report.get("file")
        depth = report.get("depth_shortfall")
        if isinstance(depth, dict):
            # Only known identifiers; never copy arbitrary response/contract text.
            from quality_gate import DEPTH_REQUIREMENT_IDS

            raw_missing = depth.get("missing")
            missing = sorted({
                key for key in (raw_missing if isinstance(raw_missing, (list, tuple)) else [])
                if isinstance(key, str) and key in DEPTH_REQUIREMENT_IDS
            })
            self.quality_gate["depth_shortfall"] = {
                "checked": bool(depth.get("checked", False)),
                "shortfall": bool(missing),
                "missing": missing,
                "missing_count": len(missing),
            }
        if isinstance(file_block, dict):
            self.quality_gate["file"] = {
                "files": int(file_block.get("files", 0) or 0),
                "resolution": str(file_block.get("resolution") or UNKNOWN),
                "extraction": dict(file_block.get("extraction") or {}),
                "with_source": int(file_block.get("with_source", 0) or 0),
            }
        web = report.get("web")
        if isinstance(web, dict):
            # Audit sumber (domain/tier/tanggal terlihat/nomor yang dikutip); tanpa isi artikel atau jawaban.
            self.quality_gate["web"] = {
                "calls": int(web.get("calls", 0) or 0),
                "results": int(web.get("results", 0) or 0),
                "cited": [int(n) for n in web.get("cited", []) if isinstance(n, int)],
                "sources": [
                    {k: (src.get(k) if isinstance(src, dict) else None) for k in ("n", "domain", "tier", "date_hint", "cited")}
                    for src in (web.get("sources") or [])[:12]
                ],
                "policy": dict(web.get("policy") or {}),
            }

    def record_prompt(self, system_instruction: Optional[str], contents: Any) -> None:
        self.system_instruction_chars = len(system_instruction or "")
        self.system_instruction_sha256 = (
            hashlib.sha256((system_instruction or "").encode("utf-8")).hexdigest()[:16]
            if system_instruction
            else UNKNOWN
        )
        self.prompt_content_chars = _text_chars(contents)
        lean = assembler.is_lean()
        rules = loader.sent_in(system_instruction or "", lean=lean)
        self.context_log.update(profile="lean" if lean else "classic", rules=rules)
        if lean:
            self.context_log["prepared"] = [
                name.removeprefix("guides/") for name in rules if name.startswith("guides/") and name != "guides/artifact"
            ]
        self.prompt_turns = len(contents) if isinstance(contents, list) else 0

    def record_prompt_modules(self, modules: Any) -> None:
        """Phase 286: modul instruksi dinamis yang dikirim (kosong = teks utuh)."""
        self.prompt_modules = [str(module) for module in (modules or ())]

    def record_tools(self, names: Any) -> None:
        """31e.7b: nama tool yang dikirim ke model pada giliran ini."""
        self.context_log["tools"] = [str(name)[:80] for name in names]

    def record_capability_repair(self, report: dict[str, Any]) -> None:
        """Phase 288: celah kapabilitas terhadap rencana + hasil perbaikan terarah."""
        self.capability_repair = dict(report or {})

    def record_calc_model(self, report: dict[str, Any]) -> None:
        """Phase 304: status model kalkulasi rumus interaktif pada jawaban akhir (hanya bila ada blok/token)."""
        if report and (report.get("status") != "absent" or report.get("orphan_tokens") or report.get("tool_calls")):
            self.calc_model = dict(report)

    def record_ascii_repair(self, report: dict[str, Any]) -> None:
        """Phase 290: perbaikan deterministik blok ```text (perubahan + metrik sebelum/sesudah)."""
        if report:
            self.ascii_repair = dict(report)

    def record_render_failure(self, tool_name: str) -> None:
        """Phase 287: argumen tool render ditolak validasi."""
        self.render_failures = getattr(self, "render_failures", []) + [str(tool_name)]

    def record_files(self, count: int) -> None:
        self.file_count = max(0, int(count))

    def record_tree(self, *, mode: bool, operation: str, path_len: int) -> None:
        """Metadata pohon tanpa ID, teks, atau struktur pesan mentah."""

        self.tree = {
            "mode": bool(mode),
            "operation": operation if operation in {"none", "regenerate", "edit"} else "none",
            "path_len": max(0, int(path_len)),
        }

    def start_generation_attempt(
        self,
        *,
        model: str,
        mode: str,
        fallback: bool = False,
    ) -> int:
        attempt = GenerationAttempt(
            index=len(self.attempts) + 1,
            requested_model=model,
            actual_model=model,
            mode=mode,
            fallback=fallback,
        )
        self.attempts.append(attempt)
        return attempt.index

    def _attempt(self, attempt_id: int) -> GenerationAttempt:
        if attempt_id < 1 or attempt_id > len(self.attempts):
            raise IndexError(f"attempt_id di luar rentang: {attempt_id}")
        return self.attempts[attempt_id - 1]

    def observe_generation_chunk(
        self,
        attempt_id: int,
        chunk: Any,
        *,
        text: Optional[str] = None,
    ) -> None:
        attempt = self._attempt(attempt_id)
        attempt.output_chars += len(text or "")

        actual_model = getattr(chunk, "model_version", None)
        if actual_model:
            attempt.actual_model = str(actual_model)

        usage = getattr(chunk, "usage_metadata", None)
        if usage is not None:
            for target, source in _USAGE_FIELDS.items():
                value = _safe_int(getattr(usage, source, None))
                if value is not None:
                    setattr(attempt, target, value)

        candidates = getattr(chunk, "candidates", None) or []
        if candidates:
            finish_reason = getattr(candidates[0], "finish_reason", None)
            if finish_reason is not None:
                reason, cause = normalize_finish_reason(finish_reason)
                attempt.finish_reason = reason
                attempt.termination_cause = cause.value

    def finish_generation_attempt(
        self,
        attempt_id: int,
        *,
        cause: Optional[ResponseTerminationCause] = None,
    ) -> None:
        attempt = self._attempt(attempt_id)
        if attempt.status != "in_progress":
            return
        attempt.status = "completed"
        if cause is not None:
            attempt.termination_cause = cause.value
        attempt.finish()

    def fail_generation_attempt(
        self,
        attempt_id: int,
        exc: BaseException,
        *,
        partial_output: bool = False,
    ) -> None:
        attempt = self._attempt(attempt_id)
        if attempt.status != "in_progress":
            return
        attempt.status = "interrupted" if partial_output else "error"
        attempt.termination_cause = ResponseTerminationCause.EXCEPTION.value
        attempt.error_type = type(exc).__name__
        attempt.finish()

    def record_model_switch(self, payload: Any) -> Optional[dict[str, str]]:
        """Catat satu peralihan model (metadata-only, maks ``MAX_MODEL_SWITCHES`` item)."""
        clean = sanitize_model_switch(payload)
        if clean is None or len(self.model_switches) >= MAX_MODEL_SWITCHES:
            return None
        self.model_switches.append(clean)
        return clean

    def record_tool_call(self, name: str, args: Any = None) -> None:
        feature = args.get("name") if name == "open" and isinstance(args, dict) else None
        if isinstance(feature, str) and f"guides/{feature}" in loader.RULES:  # nama karangan model tidak disimpan
            self.context_log.setdefault("opened", []).append(feature)
        safe_name = re.sub(r"[^A-Za-z0-9_.-]", "_", str(name))[:80]
        self.tool_calls.append(safe_name or UNKNOWN)

    def record_tool_result(self) -> None:
        self.tool_results += 1

    def record_artifact_parse(self, raw_text: str, artifacts: list[Any]) -> None:
        raw_count = raw_text.count("<artifact")
        valid_count = len(artifacts)
        if raw_count == 0:
            status = "none"
        elif valid_count == raw_count:
            status = "success"
        elif valid_count > 0:
            status = "partial_failure"
        else:
            status = "failure"
        self.artifact_parse = {
            "status": status,
            "raw_tag_count": raw_count,
            "valid_count": valid_count,
        }

    def record_parser_failure(self, exc: BaseException) -> None:
        self.artifact_parse = {
            "status": "exception",
            "raw_tag_count": UNKNOWN,
            "valid_count": UNKNOWN,
        }
        self.error_type = type(exc).__name__
        self.termination_cause = ResponseTerminationCause.PARSER_FAILURE

    def mark_paused(self) -> None:
        self.lifecycle_status = ResponseLifecycleStatus.PAUSED
        self.termination_cause = ResponseTerminationCause.TOOL_CALL

    def mark_application_stop(self) -> None:
        self.interrupted = True
        self.termination_cause = ResponseTerminationCause.APPLICATION_STOP
        for attempt in self.attempts:
            if attempt.status == "in_progress":
                attempt.status = "interrupted"
                attempt.termination_cause = ResponseTerminationCause.APPLICATION_STOP.value
                attempt.finish()

    def mark_final(self, output: str) -> None:
        self.lifecycle_status = ResponseLifecycleStatus.FINAL
        self.output_chars = len(output)
        try:
            self.text_visuals = measure_text_visuals(output)
        except Exception:  # telemetri tidak boleh menggagalkan respons
            self.text_visuals = {"error": True}
        # Penyebab application-level (mis. artifact terminal atau batas tool loop)
        # sudah lebih spesifik daripada finish reason attempt terakhir dan tidak
        # boleh tertimpa ketika response final dikirim ke client.
        if self.attempts and self.termination_cause == ResponseTerminationCause.UNKNOWN:
            last_cause = self.attempts[-1].termination_cause
            try:
                self.termination_cause = ResponseTerminationCause(last_cause)
            except ValueError:
                self.termination_cause = ResponseTerminationCause.UNKNOWN

    def mark_error(self, exc: BaseException) -> None:
        self.lifecycle_status = ResponseLifecycleStatus.ERROR
        if self.termination_cause != ResponseTerminationCause.PARSER_FAILURE:
            self.termination_cause = ResponseTerminationCause.EXCEPTION
        self.error_type = type(exc).__name__
        self._interrupt_active_attempts(ResponseTerminationCause.EXCEPTION, "error")

    def mark_cancelled(self) -> None:
        self.lifecycle_status = ResponseLifecycleStatus.CANCELLED
        self.termination_cause = ResponseTerminationCause.CANCEL
        self.interrupted = True
        self._interrupt_active_attempts(ResponseTerminationCause.CANCEL, "interrupted")

    def mark_disconnected(self) -> None:
        self.lifecycle_status = ResponseLifecycleStatus.INTERRUPTED
        self.termination_cause = ResponseTerminationCause.NETWORK_DISCONNECT
        self.interrupted = True
        self._interrupt_active_attempts(
            ResponseTerminationCause.NETWORK_DISCONNECT,
            "interrupted",
        )

    def _interrupt_active_attempts(
        self,
        cause: ResponseTerminationCause,
        status: str,
    ) -> None:
        for attempt in self.attempts:
            if attempt.status == "in_progress":
                attempt.status = status
                attempt.termination_cause = cause.value
                attempt.finish()

    @staticmethod
    def _sum_known(attempts: list[GenerationAttempt], field_name: str) -> int | str:
        values = [getattr(attempt, field_name) for attempt in attempts]
        known = [value for value in values if value is not None]
        return sum(known) if known else UNKNOWN

    def message_usage(self) -> dict[str, Any]:
        """Pemakaian giliran untuk disimpan bersama pesan (14b.B3g). Nilai yang tidak dilaporkan provider = ``None``."""
        input_tokens = self._sum_known(self.attempts, "input_tokens")
        output_tokens = self._sum_known(self.attempts, "output_tokens")
        durations = [attempt.duration_ms for attempt in self.attempts if attempt.duration_ms is not None]
        last = self.attempts[-1] if self.attempts else None
        switches = list(self.model_switches[:MAX_MODEL_SWITCHES])
        first = self.attempts[0] if self.attempts else None
        if switches:
            fallback_from = switches[0]["from_model"]
        elif last is not None and first is not None and last.fallback and first.requested_model not in (UNKNOWN, "", last.actual_model):
            fallback_from = first.requested_model  # model yang diminta sebelum jatuh ke cadangan
        else:
            fallback_from = None
        return {
            **({"context_log": dict(self.context_log)} if self.context_log else {}),
            "input_tokens": input_tokens if isinstance(input_tokens, int) else None,
            "output_tokens": output_tokens if isinstance(output_tokens, int) else None,
            "duration_ms": sum(durations) if durations else None,
            "fallback_from": fallback_from,
            "actual_model": last.actual_model if last is not None and last.actual_model != UNKNOWN else None,
            "model_switches": switches or None,
        }

    def turn_tokens(self) -> int:
        """Token giliran ini: total yang dilaporkan provider, atau perkiraan dari panjang teks (~4 karakter per token) bila tidak dilaporkan."""
        known = self._sum_known(self.attempts, "total_tokens")
        if isinstance(known, int):
            return known
        return (self.system_instruction_chars + self.prompt_content_chars + self.output_chars) // 4

    def to_payload(self) -> dict[str, Any]:
        for attempt in self.attempts:
            if attempt.status == "in_progress":
                attempt.finish()

        actual_model = self.attempts[-1].actual_model if self.attempts else UNKNOWN
        finish_reason = self.attempts[-1].finish_reason if self.attempts else UNKNOWN
        payload = {
            "schema_version": self.schema_version,
            "request_id": self.request_id,
            "route": self.route,
            "complexity": self.complexity,
            "task_kind": self.task_kind,
            "requested_model": self.requested_model,
            "actual_model": actual_model or UNKNOWN,
            "fallback_used": any(attempt.fallback for attempt in self.attempts),
            "routing": self.routing,
            "quality_gate": self.quality_gate,
            "rollout": self.rollout,
            "segments": self.segments,
            "tree": self.tree,
            "text_visuals": self.text_visuals,
            "prompt": {
                "system_instruction_sha256": self.system_instruction_sha256,
                "system_instruction_chars": self.system_instruction_chars,
                "content_chars": self.prompt_content_chars,
                "turns": self.prompt_turns,
                "context_turns": self.context_turns,
                "context_chars": self.context_chars,
                "summary_chars": self.summary_chars,
                "file_count": self.file_count,
            },
            "usage": {
                "input_tokens": self._sum_known(self.attempts, "input_tokens"),
                "output_tokens": self._sum_known(self.attempts, "output_tokens"),
                "total_tokens": self._sum_known(self.attempts, "total_tokens"),
            },
            "finish_reason": finish_reason,
            "tool_calls": {
                "count": len(self.tool_calls),
                "names": self.tool_calls,
                "result_count": self.tool_results,
            },
            "artifact_parse": self.artifact_parse,
            "attempts": [attempt.as_dict() for attempt in self.attempts],
            "model_switches": list(self.model_switches[:MAX_MODEL_SWITCHES]),
            "duration_ms": max(0, round((time.perf_counter() - self.started_at) * 1000)),
            "output_chars": self.output_chars,
            "interrupted": self.interrupted,
            "status": self.lifecycle_status.value,
            "termination_cause": self.termination_cause.value,
            "error_type": self.error_type or UNKNOWN,
        }
        if getattr(self, "capability_repair", None):
            payload["capability_repair"] = self.capability_repair
        if getattr(self, "calc_model", None):
            payload["calc_model"] = self.calc_model
        if getattr(self, "ascii_repair", None):
            payload["ascii_repair"] = self.ascii_repair
        if getattr(self, "render_failures", None):
            payload["render_failures"] = self.render_failures
        if getattr(self, "prompt_modules", None):
            payload["prompt"]["modules"] = self.prompt_modules
        # Phase 284 M2: hanya ada bila hitungan dimulai untuk giliran ini (begin_provider_call_count).
        calls = provider_call_counts()
        if calls is not None:
            payload["provider_calls"] = calls
        return sanitize_metadata(payload)

    def emit(self) -> Optional[dict[str, Any]]:
        """Cetak satu JSON line per request; idempotent dan feature-flagged."""

        if self._emitted:
            return None
        self._emitted = True
        payload = self.to_payload()
        if self.enabled:
            logger.info("[response_telemetry] %s", json.dumps(payload, ensure_ascii=False, sort_keys=True))
        return payload
