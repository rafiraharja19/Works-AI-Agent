"""
gemini_client.py

Responsible for communication with Gemini.

This module handles:
- text generation
- file-aware generation
- fallback models

This module does NOT:
- classify intent
- manage conversation history
- query the database
- build application context
"""


import io
import json
import os
import re
import time
import uuid
import wave
from datetime import datetime, timezone
from typing import Any, Optional, Sequence

from google import genai
from google.genai import types

from ask_user_args import sanitize_ask_args, sanitize_model_ask_args, validate_ask_args
from providers.base import TOOL_MODE_ANY, TOOL_MODE_NONE, TurnRequest
from providers.errors import classify_error, context_overflow, model_unfit
from providers.gemini import is_empty_text_part as _is_empty_text_part, legacy_contents_to_neutral
from providers.messages import Message, from_turns, message, text_part, tool_result_part
from providers.tools import Tool, declaration_names
import provider_router
import tool_compression
import run_context
import steer_inbox
import tool_output
from request_context import record_provider_call
from compaction import prune_tool_results
from agent_context import lookup
from artifact_tools import RENDER_TOOL_NAMES, build_tool_artifacts, validate_call as validate_render_call
from config import GEMINI_API_KEY
from response_telemetry import (
    MODEL_SWITCH_DETAILS,
    MODEL_SWITCH_REASONS,
    ResponseTelemetry,
    ResponseTerminationCause,
)

import logging

logger = logging.getLogger(__name__)


# ============================================================
# CLIENT
# ============================================================

def max_tool_iterations() -> int:
    """Anggaran langkah tool per giliran: anggaran tugas (``RunContext.max_steps``, mis. tugas terjadwal), lalu env ``AGENT_MAX_TOOL_STEPS`` (1-50), lalu ``MAX_TOOL_ITERATIONS``."""
    import run_context

    task_steps = run_context.current().max_steps
    if isinstance(task_steps, int) and not isinstance(task_steps, bool):
        return min(max(task_steps, 1), 50)
    try:
        value = int(os.getenv("AGENT_MAX_TOOL_STEPS", ""))
    except ValueError:
        return MAX_TOOL_ITERATIONS
    return min(max(value, 1), 50)


TOKEN_BUDGET_NOTICE = "\n\n_The token limit for this task was reached, so I stopped here. You can change it in Settings._"


def token_budget_exceeded(telemetry: Any) -> bool:
    """Anggaran token per tugas (Pengaturan, 0 = tanpa batas) dibandingkan dengan token yang dilaporkan provider sejauh ini."""
    if telemetry is None:
        return False
    from store import app_settings

    budget = app_settings.max_tokens_per_task()
    if not budget:
        return False
    from subagents import tokens_used

    return tokens_used(telemetry) >= budget


def _env_positive_int(name: str, default: int) -> int:
    try:
        value: int = int(os.getenv(name, default))
    except ValueError:
        return default
    return value if value > 0 else default


AI_GEMINI_HTTP_TIMEOUT_MS: int = _env_positive_int("AI_GEMINI_HTTP_TIMEOUT_MS", 120000)


def build_client() -> genai.Client:
    """Buat klien Gemini dengan timeout HTTP dalam milidetik. Kunci: GUI (secret_store) menang atas .env."""
    import secret_store

    key = secret_store.resolve_env("GEMINI_API_KEY") or (GEMINI_API_KEY or "").strip() or "kunci-gemini-belum-diisi"
    # attempts=1: resource baru SDK 3.x (decisions) mengulang 429/5xx sendiri dan menunda rotasi kunci; jalur lama memang tidak mengulang.
    # api_version: SDK 3.x memindahkan bawaan Gemini API dari v1beta ke v1; kunci v1beta seperti SDK 2.x.
    http_options: dict[str, Any] = {"timeout": AI_GEMINI_HTTP_TIMEOUT_MS, "api_version": "v1beta", "retry_options": {"attempts": 1}}
    base_url = (os.getenv("GEMINI_BASE_URL") or "").strip().rstrip("/")
    if base_url:
        http_options["base_url"] = base_url
    return genai.Client(
        api_key=key,
        http_options=http_options,
    )


class LiveClient:
    """Penunjuk ke klien Gemini yang berlaku. ``rebuild()`` dipanggil saat kunci diganti di GUI sehingga semua modul yang
    sudah mengimpor ``client`` langsung memakai kunci baru tanpa restart."""

    def __init__(self) -> None:
        # Dibuat saat pertama dipakai: membaca kunci membuka database (dan menjalankan migrasi), yang tidak boleh terjadi saat impor.
        self._real = None

    def rebuild(self) -> None:
        self._real = build_client()

    def __getattr__(self, name: str):
        if self._real is None:
            self.rebuild()
        return getattr(self._real, name)


client = LiveClient()


def refresh_client(secret_name: str = "gemini_api_key") -> None:
    """Bangun ulang klien Gemini bila yang berubah adalah kuncinya (pemanggil balik ``secret_store.on_change``)."""
    if secret_name != "gemini_api_key":
        return
    live = client
    if isinstance(live, LiveClient):
        live.rebuild()


def _register_secret_listener() -> None:
    import secret_store

    secret_store.on_change(refresh_client)


_register_secret_listener()


# ============================================================
# FALLBACK MODELS
# ============================================================

from model_registry import FALLBACK_CHAIN as _FALLBACK_CHAIN

FALLBACK_MODELS = list(_FALLBACK_CHAIN)  # sumber: model_registry (21.7-3b, AB-04-05)

MAX_TOOL_ITERATIONS = 8  # default anggaran langkah; ditimpa env AGENT_MAX_TOOL_STEPS lewat max_tool_iterations()
# Phase 287: giliran yang hanya memanggil tool render valid setelah menulis sebanyak ini dianggap selesai (tanpa lanjutan).
RENDER_FINAL_MIN_CHARS = 400

TOOL_BUDGET_APOLOGY = (
    "Sorry, this request needs several steps and was not finished. "
    "Try asking again with more detail."
)

FORCED_FINAL_MAX_ATTEMPTS = 2

FORCED_FINAL_ANSWER_NUDGE = (
    "Batas penggunaan tool untuk permintaan ini sudah tercapai. Berikan jawaban "
    "akhir SEKARANG dalam teks biasa berdasarkan informasi yang sudah kamu "
    "kumpulkan; jangan memanggil tool lagi. Jika informasinya belum cukup, "
    "sampaikan apa yang sudah diketahui dan apa yang belum."
)


# ============================================================
# CONTENT BUILDER
# ============================================================

def _build_contents(
    contents: list,
    file_refs: Optional[list] = None,
) -> list[Message]:
    """Giliran polos dari prompt_builder -> pesan netral (rujukan file ditempel di giliran terakhir)."""

    return from_turns(contents, file_refs)


EMBED_DIMENSIONS = 768


def embed_model() -> str:
    return (os.getenv("WORKS_EMBED_MODEL") or "gemini-embedding-001").strip()


def embed_texts(texts: list[str], model: Optional[str] = None) -> list[list[float]]:
    """Embedding ``EMBED_DIMENSIONS`` dimensi lewat provider model embedding (``WORKS_EMBED_MODEL``). Melempar bila provider gagal."""
    name = model or embed_model()
    record_provider_call("embed")
    vectors = _adapter(name).embed(name, texts, EMBED_DIMENSIONS)
    if len(vectors) != len(texts) or any(len(v) != EMBED_DIMENSIONS for v in vectors):
        raise RuntimeError("embedding does not have dimensions " + str(EMBED_DIMENSIONS))
    return vectors


def generate_once(
    model: str,
    messages: list[Message],
    system_instruction: Optional[str] = None,
    temperature: Optional[float] = None,
    max_output_tokens: Optional[int] = None,
    response_schema: Any = None,
):
    """Satu panggilan non-stream tanpa fallback/telemetri; mengembalikan ``GenerateResult``. Dipakai pemanggil one-shot internal."""

    return _adapter(model).generate(
        TurnRequest(
            model=model,
            messages=messages,
            system_instruction=system_instruction,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            response_schema=response_schema,
        )
    )


def _adapter(model: str = ""):
    """Adapter provider untuk ``model`` (tabel ``provider_models``; model tak terdaftar = Gemini bawaan)."""
    # Getter menunjuk ke global modul ini supaya test yang mengganti ``gemini_client.client`` tetap berlaku.
    return provider_router.adapter_for_model(model, lambda: client)


# ============================================================
# SINGLE GENERATION
# ============================================================

def _generate_once(
    contents: list,
    model: str,
    system_instruction: Optional[str] = None,
    file_refs: Optional[list] = None,
    temperature: float = 0.7,
    max_output_tokens: Optional[int] = None,
    telemetry: Optional[ResponseTelemetry] = None,
    fallback: bool = False,
) -> str:
    """
    Execute one Gemini generation request.

    No fallback is performed here.
    """

    request = TurnRequest(
        model=model,
        messages=_build_contents(contents=contents, file_refs=file_refs),
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )

    attempt_id = (
        telemetry.start_generation_attempt(
            model=model,
            mode="non_stream",
            fallback=fallback,
        )
        if telemetry
        else None
    )

    try:
        record_provider_call("generate")
        result = _adapter(model).generate(request)
        text = result.text or None
        if telemetry and attempt_id is not None:
            telemetry.observe_generation_chunk(attempt_id, result.raw, text=text)

        if not text:
            raise RuntimeError("Gemini returned an empty response.")

        if telemetry and attempt_id is not None:
            telemetry.finish_generation_attempt(attempt_id)
        return text.strip()
    except Exception as exc:
        if telemetry and attempt_id is not None:
            telemetry.fail_generation_attempt(attempt_id, exc)
        raise


def generate_forced_tool_calls(
    contents: list,
    model: str,
    tool: Tool,
    function_names: list[str],
    system_instruction: Optional[str] = None,
    temperature: float = 0.3,
) -> list[tuple[str, dict]]:
    """Phase 288: satu panggilan non-stream dengan function calling WAJIB (mode ANY) terbatas pada `function_names`.

    Mengembalikan [(nama, args)] dari function_call yang dihasilkan model (kosong bila tidak ada). Tidak ada fallback/retry:
    pemanggil (perbaikan terarah) bersifat best-effort.
    """

    record_provider_call("generate")
    result = _adapter(model).generate(
        TurnRequest(
            model=model,
            messages=_build_contents(contents=contents, file_refs=None),
            system_instruction=system_instruction,
            temperature=temperature,
            tools=[tool],
            tool_mode=TOOL_MODE_ANY,
            allowed_tools=list(function_names),
        )
    )
    return [(call["name"], dict(call["args"])) for call in result.tool_calls if call["name"] in function_names]


# ============================================================
# MAIN GENERATION
# ============================================================

class GeminiUnavailableError(RuntimeError):
    """Semua percobaan model gagal dan pemanggil meminta exception (raise_on_failure=True), bukan teks maaf."""


def _clamp_max_output_tokens(model_name: str, max_output_tokens: Optional[int]) -> Optional[int]:
    """Jepit ulang ``max_output_tokens`` ke batas model aktif agar hop lintas provider tidak ditolak HTTP 400."""
    if not isinstance(max_output_tokens, int) or isinstance(max_output_tokens, bool):
        return max_output_tokens
    cap = provider_router.model_capabilities(model_name).get("max_output_tokens")
    if not isinstance(cap, int) or isinstance(cap, bool) or cap <= 0:
        import model_registry

        spec = model_registry.MODELS.get(model_name)
        cap = spec.max_output_tokens if spec is not None else None
    if isinstance(cap, int) and not isinstance(cap, bool) and cap > 0 and max_output_tokens > cap:
        return cap
    return max_output_tokens


def _default_fallback_models(model: str, explicit: Optional[Sequence[str]], *, routing_mode: Optional[str] = None) -> list[str]:
    """Pakai ``FALLBACK_MODELS`` Gemini hanya pada jalur legacy atau pemanggil Gemini bawaan tanpa ``role_routes``."""
    if explicit is not None:
        return list(explicit)
    if routing_mode == "legacy":
        return list(FALLBACK_MODELS)
    if routing_mode is not None:
        return []
    if provider_router.models_for_role(provider_router.AGENT_STEP_ROLE):
        return []
    row = provider_router.db.row(
        "SELECT p.kind FROM provider_models m JOIN providers p ON p.id = m.provider_id WHERE m.model_id = ?",
        (model,),
    )
    if row is not None and row["kind"] != "gemini":
        return []
    return list(FALLBACK_MODELS)


def _model_keys_exhausted_info(model_id: str) -> tuple[Optional[str], Optional[float]]:
    """Kembalikan ``(reason, wait_seconds)`` bila seluruh kunci provider model nonaktif/cooldown; ``(None, None)`` bila siap."""
    try:
        row = provider_router.db.row("SELECT provider_id FROM provider_models WHERE model_id = ?", (model_id,))
        if row is None:
            return None, None
        prov = provider_router.db.row("SELECT * FROM providers WHERE id = ?", (row["provider_id"],))
        if prov is None or not prov.get("enabled", 1):
            return None, None
        import key_pool

        refs = key_pool.refs_for(prov)
        if not refs:
            return None, None
        ordered, wait, all_disabled = key_pool.candidates(
            prov["id"], refs, key_pool.strategy_of(prov), model_id=model_id
        )
        if ordered:
            return None, None
        return ("auth" if all_disabled else "quota"), (float(wait) if wait is not None else None)
    except Exception:  # noqa: BLE001
        return None, None


def _model_keys_exhausted_reason(model_id: str) -> Optional[str]:
    """Kembalikan ``"auth"``/``"quota"`` bila seluruh kunci provider model nonaktif/cooldown; ``None`` bila masih ada kunci siap."""
    return _model_keys_exhausted_info(model_id)[0]


def _rate_limit_wait_seconds(provider_id: Optional[str]) -> Optional[float]:
    """Ambil ``wait_seconds`` positif paling awal dari ``provider_rate_limits`` (status ``known``) bila ada."""
    if not provider_id:
        return None
    try:
        from store import rate_limits

        now = datetime.now(timezone.utc)
        waits: list[float] = []
        for row in rate_limits.list_rate_limits(provider_id):
            if row.get("status") != "known" or not row.get("reset_at"):
                continue
            raw = str(row["reset_at"]).strip().replace("Z", "+00:00")
            try:
                reset_dt = datetime.fromisoformat(raw)
            except ValueError:
                continue
            if reset_dt.tzinfo is None:
                reset_dt = reset_dt.replace(tzinfo=timezone.utc)
            delta = (reset_dt.astimezone(timezone.utc) - now).total_seconds()
            if delta > 0:
                waits.append(delta)
        return min(waits) if waits else None
    except Exception:  # noqa: BLE001
        return None


def _model_keys_exhausted(model_id: str) -> bool:
    """True bila provider terdaftar untuk ``model_id`` punya kunci namun seluruhnya cooldown/nonaktif."""
    return _model_keys_exhausted_reason(model_id) is not None


def _ordered_healthy_candidates(candidates: list[str]) -> list[str]:
    """Lewati model dengan circuit breaker ``open`` bila ada cadangan sehat; bila semua ``open``, pertahankan urutan awal."""
    import model_health

    unique = list(dict.fromkeys(c for c in candidates if c))
    healthy = [c for c in unique if not model_health.is_open(c)]
    return healthy or unique


def generate(
    contents: list,
    model: str,
    system_instruction: Optional[str] = None,
    file_refs: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_models: Optional[list] = None,
    raise_on_failure: bool = False,
    routing_mode: Optional[str] = None,
) -> str:
    """
    Generate a Gemini response.

    ``raise_on_failure=True`` (pemanggil internal: judul, chip) melempar ``GeminiUnavailableError``
    bila semua percobaan gagal, alih-alih mengembalikan teks maaf yang bisa tersimpan sebagai hasil sah.

    Parameters
    ----------
    contents:
        Plain multi-turn payload produced by prompt_builder.py.

    model:
        Model selected by router.py.

    file_refs:
        Optional Gemini uploaded file references.

    temperature:
        Generation temperature.
    """

    if not contents:
        return ""

    import model_health

    fallback_list = _default_fallback_models(model, fallback_models, routing_mode=routing_mode)
    healthy_fallbacks = [c for c in fallback_list if c != model and not model_health.is_open(c)]
    if model_health.is_open(model) and healthy_fallbacks:
        logger.warning(f"Primary model circuit breaker open ({model}); skipping to healthy fallback")
        return generate_with_fallback(
            contents=contents,
            failed_model=model,
            system_instruction=system_instruction,
            file_refs=file_refs,
            temperature=temperature,
            telemetry=telemetry,
            max_output_tokens=max_output_tokens,
            fallback_models=healthy_fallbacks,
            raise_on_failure=raise_on_failure,
        )

    allowed, is_probe = model_health.try_acquire(model)
    try:
        return _generate_once(
            contents=contents,
            model=model,
            system_instruction=system_instruction,
            file_refs=file_refs,
            temperature=temperature,
            telemetry=telemetry,
            max_output_tokens=_clamp_max_output_tokens(model, max_output_tokens),
        )
    except Exception as exc:
        if is_probe:
            model_health.release_probe(model)
        logger.warning(f"Primary model failed ({model}): {type(exc).__name__}")

        return generate_with_fallback(
            contents=contents,
            failed_model=model,
            system_instruction=system_instruction,
            file_refs=file_refs,
            temperature=temperature,
            telemetry=telemetry,
            max_output_tokens=max_output_tokens,
            fallback_models=fallback_list,
            raise_on_failure=raise_on_failure,
        )


# ============================================================
# FALLBACK
# ============================================================

def generate_with_fallback(
    contents: list,
    failed_model: Optional[str] = None,
    system_instruction: Optional[str] = None,
    file_refs: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_models: Optional[list] = None,
    raise_on_failure: bool = False,
    routing_mode: Optional[str] = None,
) -> str:
    """
    Try fallback Gemini models.

    The failed model is skipped. ``fallback_models`` (Phase 5: satu model alternatif dari
    registry) menggantikan daftar lama ``FALLBACK_MODELS``; ``[]`` berarti tanpa fallback.
    """

    source = _default_fallback_models(failed_model or "", fallback_models, routing_mode=routing_mode)
    candidates = _ordered_healthy_candidates([
        candidate
        for candidate in source
        if candidate != failed_model
    ])

    import model_health

    for fallback_model in candidates:

        _, is_probe = model_health.try_acquire(fallback_model)
        try:

            logger.info(f"Trying fallback model: {fallback_model}")

            return _generate_once(
                contents=contents,
                model=fallback_model,
                system_instruction=system_instruction,
                file_refs=file_refs,
                temperature=temperature,
                telemetry=telemetry,
                fallback=True,
                max_output_tokens=_clamp_max_output_tokens(fallback_model, max_output_tokens),
            )

        except Exception as exc:
            if is_probe:
                model_health.release_probe(fallback_model)
            logger.warning(f"Fallback failed ({fallback_model}): {type(exc).__name__}")

    if raise_on_failure:
        raise GeminiUnavailableError("All Gemini model attempts failed.")

    return (
        "Sorry, I ran into a problem "
        "while handling that request."
    )


def generate_stream(
    contents: list,
    model: str,
    system_instruction: Optional[str] = None,
    file_ref: Optional[Any] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    fallback_models: Optional[Sequence[str]] = None,
    routing_mode: Optional[str] = None,
):
    """Yield potongan teks Gemini sambil fallback sebelum teks pertama."""

    if not contents:
        return

    fallback_list = _default_fallback_models(model, fallback_models, routing_mode=routing_mode)
    models_to_try = _ordered_healthy_candidates([model] + [
        candidate
        for candidate in fallback_list
        if candidate != model
    ])

    import model_health

    for candidate in models_to_try:
        messages = _build_contents(
            contents=contents,
            file_refs=[file_ref] if file_ref is not None else None,
        )
        yielded_any = False
        _, is_probe = model_health.try_acquire(candidate)
        attempt_id = (
            telemetry.start_generation_attempt(
                model=candidate,
                mode="stream",
                fallback=candidate != model,
            )
            if telemetry
            else None
        )

        try:
            record_provider_call("stream")
            adapter = _adapter(candidate)
            stream = adapter.stream(
                TurnRequest(model=candidate, messages=messages, system_instruction=system_instruction, temperature=temperature)
            )

            for delta in stream:
                text = delta.text

                if telemetry and attempt_id is not None:
                    telemetry.observe_generation_chunk(attempt_id, delta.raw, text=text)

                if text:
                    yielded_any = True
                    yield text

            if telemetry and attempt_id is not None:
                telemetry.finish_generation_attempt(attempt_id)
            return

        except Exception as exc:
            if is_probe:
                model_health.release_probe(candidate)
            if telemetry and attempt_id is not None:
                telemetry.fail_generation_attempt(
                    attempt_id,
                    exc,
                    partial_output=yielded_any,
                )
            logger.warning(f"{candidate} gagal: {type(exc).__name__}")

            if yielded_any:
                raise

    raise RuntimeError("All Gemini models failed to respond (stream).")


# ============================================================
# RECOVERY (Phase 5): batas attempt yang dapat dijelaskan
# ============================================================
#
# Aturan: satu primary; satu retry model yang SAMA hanya untuk error transien
# SEBELUM ada keluaran (chunk pertama); lalu paling banyak SATU model alternatif.
# Setelah ada keluaran (teks/function_call) tidak ada retry/fallback: error
# dilempar agar pemanggil menandai interrupted (retry = versi baru). Tool berefek
# samping tidak pernah diulang di sini: recovery hanya mengulang PANGGILAN MODEL,
# dan tool baru dieksekusi setelah stream selesai tanpa error.

TRANSIENT_RETRIES_DEFAULT = 1
TRANSIENT_RETRY_DELAY_SECONDS = 0.5


def _env_float(name: str, default: float) -> float:
    try:
        return max(float(os.getenv(name, default)), 0.0)
    except ValueError:
        return default


# Retry sabar: error transien (mis. 503 "high demand") SEBELUM ada keluaran diulang berkala sampai jendela habis;
# pengguna hanya melihat penghitung waktu berjalan, bukan error. 0 = mati (perilaku lama).
PATIENT_RETRY_WINDOW_SECONDS = _env_float("AI_GEMINI_PATIENT_WINDOW_SECONDS", 60.0)
PATIENT_RETRY_INTERVAL_SECONDS = _env_float("AI_GEMINI_PATIENT_INTERVAL_SECONDS", 5.0)
# Setelah sekian kegagalan berturut-turut pada model utama, pindah ke model alternatif (bila ada).
PATIENT_FALLBACK_AFTER = 2


class RetryWait:
    """Penanda dari `_stream_with_recovery`: pemanggil diminta menunggu `delay` detik sebelum attempt berikutnya."""

    def __init__(self, delay: float, attempt: int) -> None:
        self.delay = delay
        self.attempt = attempt


class RecoveryState:
    """Status recovery satu permintaan (dibagi lintas iterasi tool)."""

    def __init__(
        self,
        model: str,
        fallback_model: Optional[str] = None,
        transient_retries: int = 0,
        patient_window_seconds: float = 0.0,
        patient_interval_seconds: Optional[float] = None,
        fallback_models: Sequence[str] = (),
        primary_role_model: Optional[str] = None,
    ) -> None:
        self.model = model
        self.primary_model = model
        self.primary_role_model = primary_role_model
        raw_fallbacks: list[str] = []
        if fallback_models:
            raw_fallbacks.extend(m for m in fallback_models if isinstance(m, str) and m)
        elif fallback_model:
            raw_fallbacks.append(fallback_model)
        self._chain: list[str] = list(dict.fromkeys([model, *raw_fallbacks]))
        self._index = 0
        self._tried: set[str] = set()
        self._all_open_forced = False
        self.unavailable_default_retried = False
        self.switch_count = 0
        self.transient_retries = max(0, int(transient_retries))
        self.retries_left = self.transient_retries
        self.fallback_used = False
        self.attempt_id = None
        self.patient_window = max(0.0, float(patient_window_seconds))
        interval = PATIENT_RETRY_INTERVAL_SECONDS if patient_interval_seconds is None else patient_interval_seconds
        self.patient_interval = max(0.0, float(interval))
        self.patient_deadline: Optional[float] = None
        self.patient_failures = 0
        self.patient_attempts = 0
        self.attempt_errors: list[dict[str, Any]] = []
        self.last_delivered = False

    def record_attempt_error(self, model_id: str, kind: str, retry_after: Optional[float] = None) -> None:
        provider_id = provider_router.provider_id_for_model(model_id)
        wait: Optional[float] = None
        if isinstance(retry_after, (int, float)) and not isinstance(retry_after, bool) and retry_after > 0:
            wait = float(retry_after)
        elif kind == "quota":
            wait = _rate_limit_wait_seconds(provider_id)
        self.attempt_errors.append({
            "model": model_id,
            "provider_id": provider_id,
            "kind": kind,
            "retry_after": wait,
        })

    def all_failed_quota(self) -> bool:
        return bool(self.attempt_errors) and all(entry["kind"] == "quota" for entry in self.attempt_errors)

    def earliest_quota_wait(self) -> tuple[Optional[float], Optional[str], Optional[str]]:
        """Kembalikan ``(wait_seconds, provider_id, model_id)`` terpendek dari percobaan ``quota``."""
        with_wait = [entry for entry in self.attempt_errors if entry["kind"] == "quota" and entry.get("retry_after") is not None]
        if with_wait:
            best = min(with_wait, key=lambda entry: float(entry["retry_after"]))
            return float(best["retry_after"]), best.get("provider_id"), best.get("model")
        quota_entries = [entry for entry in self.attempt_errors if entry["kind"] == "quota"]
        if quota_entries:
            last = quota_entries[-1]
            return None, last.get("provider_id"), last.get("model")
        return None, None, None

    def remaining_fallbacks(self) -> tuple[str, ...]:
        """Sisa kandidat cadangan sesudah model aktif saat ini."""
        return tuple(m for m in self._chain[self._index + 1:] if m != self.model and m not in self._tried)

    @property
    def fallback_model(self) -> Optional[str]:
        rem = self.remaining_fallbacks()
        return rem[0] if rem else None

    @property
    def fallback_models(self) -> tuple[str, ...]:
        return self.remaining_fallbacks()

    def advance_to(self, next_model: str) -> None:
        """Pindah ke ``next_model`` pada rantai dan reset penghitung retry untuk hop baru."""
        self._tried.add(self.model)
        if next_model not in self._chain:
            self._chain.insert(self._index + 1, next_model)
        self._index = self._chain.index(next_model)
        self.model = next_model
        self.switch_count += 1
        self.fallback_used = self.model != self.primary_model
        self.retries_left = self.transient_retries
        self.patient_deadline = None
        self.patient_failures = 0
        self.patient_attempts = 0

    def try_queue_primary_role_model(self) -> Optional[str]:
        """Sisipkan ``primary_role_model`` tepat sekali di depan antrean saat ``model_unavailable`` (pola Orca)."""
        import model_health

        candidate = self.primary_role_model
        if (
            not candidate
            or self.unavailable_default_retried
            or candidate == self.model
            or candidate in self._tried
            or model_health.is_open(candidate)
            or _model_keys_exhausted(candidate)
        ):
            return None
        self.unavailable_default_retried = True
        if candidate in self._chain:
            idx = self._chain.index(candidate)
            if idx > self._index + 1:
                self._chain.pop(idx)
                self._chain.insert(self._index + 1, candidate)
        else:
            self._chain.insert(self._index + 1, candidate)
        return candidate

    def new_call(self) -> None:
        self.retries_left = self.transient_retries
        self.patient_deadline = None
        self.patient_failures = 0
        self.patient_attempts = 0
        self.attempt_errors.clear()
        self.last_delivered = False


def _next_healthy_candidate(state: RecoveryState) -> Optional[str]:
    import model_health

    for candidate in state.remaining_fallbacks():
        if not model_health.is_open(candidate) and not _model_keys_exhausted(candidate):
            return candidate
    return None


def _earliest_open_candidate(state: RecoveryState) -> Optional[str]:
    import model_health

    candidates = [m for m in state._chain if m not in state._tried]
    if not candidates:
        return None

    def key(model_id: str) -> tuple[float, int]:
        epoch = model_health.open_until_epoch(model_id)
        return (epoch if epoch is not None else float("inf"), state._chain.index(model_id))

    return min(candidates, key=key)


def _switch_reason_for_error(exc: BaseException, kind: str) -> str:
    if kind in {"quota", "transient", "model_unavailable", "auth"}:
        return kind
    code = getattr(exc, "status_code", None)
    if code is None:
        code = getattr(exc, "code", None)
    text = str(exc).lower()
    if code == 413 or "request too large" in text or "payload too large" in text or context_overflow(exc):
        return "payload_too_large"
    if model_unfit(exc):
        return "model_unavailable"
    return "transient"


def _build_model_switch_payload(
    from_model: str,
    to_model: str,
    reason: str,
    attempt: int,
) -> dict[str, Any]:
    safe_reason = reason if reason in MODEL_SWITCH_REASONS else "transient"
    return {
        "type": "model_switch",
        "from_model": from_model,
        "from_provider": provider_router.provider_id_for_model(from_model),
        "to_model": to_model,
        "to_provider": provider_router.provider_id_for_model(to_model),
        "reason": safe_reason,
        "detail": MODEL_SWITCH_DETAILS[safe_reason],
        "attempt": max(1, int(attempt)),
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def _stream_with_recovery(
    state: RecoveryState,
    request_factory,
    telemetry: Optional[ResponseTelemetry],
    mode: str,
    sleep=time.sleep,
):
    """Yield Delta provider; pulih hanya SEBELUM delta pertama diserahkan ke pemanggil.

    ``request_factory(model)`` membangun ``TurnRequest`` untuk model yang sedang dipakai (berubah saat fallback)."""

    import model_health

    while True:
        keys_reason = _model_keys_exhausted_reason(state.model)
        if keys_reason is not None:
            next_healthy = _next_healthy_candidate(state)
            if next_healthy is not None:
                from_model = state.model
                keys_wait = _model_keys_exhausted_info(from_model)[1] if keys_reason == "quota" else None
                state.record_attempt_error(from_model, keys_reason, keys_wait)
                logger.warning(f"{from_model} semua kunci cooldown/nonaktif; pindah ke {next_healthy}")
                state.advance_to(next_healthy)
                yield ("__model_switch__", _build_model_switch_payload(from_model, next_healthy, keys_reason, state.switch_count + 1))
                continue
        allowed, is_probe = model_health.try_acquire(state.model)
        if not allowed and not state._all_open_forced:
            next_healthy = _next_healthy_candidate(state)
            if next_healthy is not None:
                from_model = state.model
                state.record_attempt_error(from_model, "circuit_open")
                logger.warning(f"{from_model} circuit breaker terbuka; pindah ke {next_healthy}")
                state.advance_to(next_healthy)
                yield ("__model_switch__", _build_model_switch_payload(from_model, next_healthy, "circuit_open", state.switch_count + 1))
                continue
            if not state._tried:
                earliest = _earliest_open_candidate(state)
                if earliest is not None:
                    logger.warning(f"Semua circuit breaker dalam rantai terbuka; mencoba 1x kandidat tercepat {earliest}")
                    state._all_open_forced = True
                    if earliest != state.model:
                        from_model = state.model
                        state.record_attempt_error(from_model, "circuit_open")
                        state.advance_to(earliest)
                        yield ("__model_switch__", _build_model_switch_payload(from_model, earliest, "circuit_open", state.switch_count + 1))
                    allowed = True
        state.attempt_id = (
            telemetry.start_generation_attempt(
                model=state.model,
                mode=mode,
                fallback=state.fallback_used,
            )
            if telemetry
            else None
        )
        delivered = False
        state.last_delivered = False
        completed = False
        failed = False
        current_model = state.model
        adapter = _adapter(current_model)
        handled_by_quota = isinstance(adapter, provider_router.QuotaGuardedAdapter)
        try:
            record_provider_call("agentic_stream")
            for delta in adapter.stream(request_factory(current_model)):
                delivered = True
                state.last_delivered = True
                yield delta
            completed = True
            if not handled_by_quota:
                model_health.record_success(current_model)
            return
        except Exception as exc:
            failed = True
            if not handled_by_quota:
                model_health.record_failure(current_model, exc)
            if telemetry and state.attempt_id is not None:
                telemetry.fail_generation_attempt(state.attempt_id, exc, partial_output=delivered)
            # INVARIAN WAJIB: setelah delta pertama (teks/thought/tool_call) diserahkan, dilarang keras retry/fallback.
            if delivered:
                raise
            kind = classify_error(exc)
            state.record_attempt_error(current_model, kind, getattr(exc, "retry_after", None))
            if state._all_open_forced:
                raise
            if kind == "transient" and state.patient_window > 0:
                now = time.monotonic()
                if state.patient_deadline is None:
                    state.patient_deadline = now + state.patient_window
                state.patient_failures += 1
                next_healthy = _next_healthy_candidate(state)
                if next_healthy is not None and state.patient_failures >= PATIENT_FALLBACK_AFTER:
                    from_model = state.model
                    logger.warning(f"{from_model} gagal berturut-turut ({type(exc).__name__}); pindah ke {next_healthy}")
                    state.advance_to(next_healthy)
                    yield ("__model_switch__", _build_model_switch_payload(from_model, next_healthy, "transient", state.switch_count + 1))
                    continue
                if now + state.patient_interval < state.patient_deadline:
                    state.patient_attempts += 1
                    logger.warning(f"{state.model} transien ({type(exc).__name__}); ulangi dalam {state.patient_interval:g}s (percobaan {state.patient_attempts})")
                    not_before = now + state.patient_interval
                    yield RetryWait(state.patient_interval, state.patient_attempts)
                    # Pemanggil yang tidak menunggu (mis. tes/benchmark) tidak boleh membuat Gemini dibanjiri retry.
                    remaining = not_before - time.monotonic()
                    if remaining > 0:
                        sleep(remaining)
                    continue
                raise
            if kind == "transient" and state.retries_left > 0:
                state.retries_left -= 1
                logger.warning(f"{state.model} transien ({type(exc).__name__}); ulangi sekali")
                sleep(TRANSIENT_RETRY_DELAY_SECONDS)
                continue
            if kind == "model_unavailable":
                default_retry = state.try_queue_primary_role_model()
                if default_retry is not None:
                    from_model = state.model
                    logger.warning(f"{from_model} tidak tersedia; ulangi 1x di model utama peran {default_retry}")
                    state.advance_to(default_retry)
                    yield ("__model_switch__", _build_model_switch_payload(from_model, default_retry, "model_unavailable", state.switch_count + 1))
                    continue
            if kind in {"transient", "quota", "model_unavailable", "auth"} or model_unfit(exc):
                next_healthy = _next_healthy_candidate(state)
                if next_healthy is not None:
                    reason = _switch_reason_for_error(exc, kind)
                    from_model = state.model
                    logger.warning(f"{from_model} gagal ({reason}); pindah ke {next_healthy}")
                    state.advance_to(next_healthy)
                    yield ("__model_switch__", _build_model_switch_payload(from_model, next_healthy, reason, state.switch_count + 1))
                    continue
            raise
        finally:
            if is_probe and not completed:
                model_health.release_probe(current_model)


PAUSE_TOOL_NAMES = {"ask_user_question"}

MAX_ASK_ROUNDS = 2


def reasoning_enabled() -> bool:
    """Minta ringkasan pikiran dari provider yang mendukung (14b.B4c); ``WORKS_REASONING=0`` mematikannya."""
    return os.environ.get("WORKS_REASONING", "1").strip().lower() not in ("0", "false", "off", "no")


def _json_safe(value: Any) -> Any:
    """Salinan JSON murni (state pause disimpan di DB sebagai JSON)."""

    return json.loads(json.dumps(value, default=str))


def _forced_final_answer(
    messages: list[Message],
    model: str,
    tools,
    system_instruction: Optional[str],
    temperature: float,
    telemetry: Optional[ResponseTelemetry],
    max_output_tokens: Optional[int],
):
    """Panggilan tambahan (maks. FORCED_FINAL_MAX_ATTEMPTS bila kosong/gagal) dengan
    tool DILARANG setelah batas iterasi.

    Tool tetap dideklarasikan (mode NONE, bukan dihapus) supaya riwayat
    function_call/function_response tetap valid. Yield potongan teks; nilai
    return generator = True bila ada teks non-kosong yang dihasilkan.
    """

    request = TurnRequest(
        model=model,
        messages=list(messages) + [message("user", [text_part(FORCED_FINAL_ANSWER_NUDGE)])],
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=_clamp_max_output_tokens(model, max_output_tokens),
        tools=tools or None,
        tool_mode=TOOL_MODE_NONE if tools else "auto",
    )
    for _try in range(FORCED_FINAL_MAX_ATTEMPTS):
        attempt_id = (
            telemetry.start_generation_attempt(
                model=model,
                mode="agentic_stream_forced_final",
                fallback=False,
            )
            if telemetry
            else None
        )
        produced = False

        try:
            record_provider_call("forced_final")
            for delta in _adapter(model).stream(request):
                text = delta.text
                if telemetry and attempt_id is not None:
                    telemetry.observe_generation_chunk(attempt_id, delta.raw, text=text)
                if text:
                    if text.strip():
                        produced = True
                    yield text
        except Exception as exc:
            if telemetry and attempt_id is not None:
                telemetry.fail_generation_attempt(attempt_id, exc, partial_output=produced)
            if produced:
                raise
            logger.warning(f"jawaban akhir paksa gagal: {type(exc).__name__}")
            continue

        if telemetry and attempt_id is not None:
            telemetry.finish_generation_attempt(attempt_id)
        if produced:
            return True
        # STOP dengan keluaran kosong (terobservasi pada model kecil): ulangi sekali.
        logger.warning("jawaban akhir paksa kosong")

    return False


STEER_PREFIX = "[Note from the user, added while you were working. Take it into account from now on]: "


def _run_agentic_loop(
    messages: list[Message],
    model: str,
    tools,
    tool_dispatcher,
    system_instruction: Optional[str],
    temperature: float,
    staged_operations: list,
    ask_round: int = 0,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_model: Optional[str] = None,
    transient_retries: int = 0,
    patient_window_seconds: float = 0.0,
    force_first_tool: Optional[str] = None,
    fallback_models: Optional[Sequence[str]] = None,
    primary_role_model: Optional[str] = None,
    checkpoint_sink: Optional[dict[str, Any]] = None,
    start_iteration: int = 0,
):
    """Loop bersama dipakai `generate_agentic_stream` (mulai baru) dan
    `resume_agentic_stream` (lanjut dari state tersimpan). Mutasi
    `messages`/`staged_operations` in-place (pesan netral, lihat
    `providers/messages.py`), yield item dengan konvensi yang sama seperti
    sebelumnya, DITAMBAH satu kemungkinan baru: untuk tool di
    `PAUSE_TOOL_NAMES`, TIDAK di-dispatch dan TIDAK yield
    `__tool_call__`/`__tool_result__` -- sebagai gantinya yield SATU item
    `("__paused__", tool_name, args, resumable_state)` lalu generator
    BERHENTI TOTAL (return, tidak lanjut iterasi, tidak panggil model lagi).

    Keterbatasan yang disengaja: kalau model memanggil tool di
    `PAUSE_TOOL_NAMES` BERSAMAAN dengan tool lain dalam giliran yang
    sama, tool lain itu TIDAK di-dispatch sama sekali (diam-diam
    diabaikan) -- prompt tool ini sudah eksplisit menyuruh model
    memanggilnya SENDIRIAN, jadi kasus ini seharusnya tidak terjadi;
    kalau ternyata terjadi (mis. model yang lebih lemah tidak patuh),
    ini kemungkinan penyebab bug harus dicek dulu di sini sebelum
    tempat lain.

    `ask_round` adalah jumlah kali tool di `PAUSE_TOOL_NAMES` SUDAH
    di-pause sebelumnya untuk rangkaian tool-call ini -- dipakai untuk
    menyimpan `resumable_state["ask_round"]` berikutnya, penegakan batas
    `MAX_ASK_ROUNDS` sendiri terjadi di `resume_agentic_stream` (bukan di
    sini) lewat penyaringan `tools` sebelum loop ini dipanggil.
    """

    recovery = RecoveryState(
        model,
        fallback_model,
        transient_retries,
        patient_window_seconds,
        fallback_models=fallback_models or (),
        primary_role_model=primary_role_model,
    )
    render_failures: dict[str, int] = {}
    tools_executed = 0

    for iteration in range(start_iteration, max_tool_iterations()):
        if iteration > 0 and token_budget_exceeded(telemetry):
            logger.info("anggaran token per tugas tercapai; loop tool dihentikan")
            yield TOKEN_BUDGET_NOTICE
            yield ("__staged__", staged_operations)
            return
        _ctx = run_context.current()
        if not _ctx.is_side_chat and not _ctx.side_chat_id:
            for note in steer_inbox.drain(_ctx.conversation_id):
                # 14c-6: arahan pengguna disisipkan di pesan user terakhir (hasil tool, atau pesan awal/lanjutan) sebelum panggilan model berikutnya.
                if messages and messages[-1]["role"] == "user":
                    messages[-1]["parts"].append(text_part(STEER_PREFIX + note["text"]))
                else:
                    messages.append(message("user", [text_part(STEER_PREFIX + note["text"])]))
                yield ("__steer__", note["id"], note["text"])
        recovery.new_call()
        function_calls: list[dict] = []
        model_parts: list[dict] = []
        turn_text_chars = 0

        def request_factory(model_name: str, _iteration: int = iteration) -> TurnRequest:
            # Calc v2: panggilan tool pertama dipaksa (mis. define_calculation) hanya pada iterasi awal.
            forced = bool(force_first_tool) and _iteration == 0
            return TurnRequest(
                model=model_name,
                messages=messages,
                system_instruction=system_instruction,
                temperature=temperature,
                tools=tools,
                max_output_tokens=_clamp_max_output_tokens(model_name, max_output_tokens),
                tool_mode=TOOL_MODE_ANY if forced else "auto",
                allowed_tools=[force_first_tool] if forced else None,
                include_thoughts=reasoning_enabled(),
            )

        # Kegagalan di tengah keluaran tetap dilempar (interrupted); recovery hanya
        # sebelum delta pertama (lihat `_stream_with_recovery`).
        try:
            for delta in _stream_with_recovery(recovery, request_factory, telemetry, "agentic_stream"):
                if isinstance(delta, RetryWait):
                    # Pemanggil (async) menunggu tanpa memblokir event loop, lalu stream dilanjutkan.
                    yield ("__retry_wait__", delta.delay, delta.attempt)
                    continue
                if isinstance(delta, tuple) and delta[0] == "__model_switch__":
                    yield delta
                    continue
                attempt_id = recovery.attempt_id
                text = delta.text

                if telemetry and attempt_id is not None:
                    telemetry.observe_generation_chunk(attempt_id, delta.raw, text=text)

                if getattr(delta, "thought", None):
                    yield ("__reasoning__", delta.thought)  # 14b.B4c

                if text:
                    turn_text_chars += len(text)
                    yield text

                for part in delta.parts:
                    model_parts.append(part)
                    if part.get("type") == "tool_call":
                        function_calls.append(part)
        except Exception:
            if checkpoint_sink is not None:
                all_quota = (not recovery.last_delivered) and recovery.all_failed_quota()
                raw_wait, q_provider, q_model = recovery.earliest_quota_wait()
                checkpoint_sink.clear()
                checkpoint_sink.update({
                    "all_quota": all_quota,
                    "delivered": bool(recovery.last_delivered),
                    "iteration": iteration,
                    "tools_executed": tools_executed,
                    "raw_wait_seconds": raw_wait,
                    "provider_id": q_provider or provider_router.provider_id_for_model(recovery.model),
                    "model_id": q_model or recovery.model,
                })
                if all_quota and not recovery.last_delivered and (tools_executed > 0 or start_iteration > 0):
                    checkpoint_sink["resume_state"] = _json_safe({
                        "tool_name": "auto_continue",
                        "contents": messages,
                        "model": recovery.primary_model,
                        "system_instruction": system_instruction,
                        "ask_round": ask_round,
                        "max_output_tokens": max_output_tokens,
                        "fallback_models": list(recovery._chain[1:]) if len(recovery._chain) > 1 else [],
                        "fallback_model": recovery._chain[1] if len(recovery._chain) > 1 else None,
                        "iteration": iteration,
                    })
            raise

        model = recovery.model
        attempt_id = recovery.attempt_id

        # 31e.8c1: ``use_tool`` diurai sebelum telemetri, event, kartu, dan dispatch. ``model_parts`` tetap apa adanya (riwayat model).
        allowed = [*run_context.current().offered, *(tools or [])]  # 31e.8c2: yang boleh dipakai, plus yang ditambahkan sesudah ``bind``
        declared = declaration_names(tools)
        function_calls = [lookup.as_open(call, allowed, declared) for call in function_calls]  # 31e.7d: nama fitur = ``open``
        if "use_tool" in declaration_names(tools):
            function_calls = [lookup.unwrap(call, allowed) for call in function_calls]

        if telemetry and attempt_id is not None:
            telemetry.finish_generation_attempt(
                attempt_id,
                cause=(ResponseTerminationCause.TOOL_CALL if function_calls else None),
            )
            for function_call in function_calls:
                telemetry.record_tool_call(function_call["name"], function_call.get("args"))

        if not function_calls:
            yield ("__staged__", staged_operations)
            return

        # Kumpulkan SEMUA part dari SEMUA delta, bukan hanya yang terakhir:
        # Gemini mengirim function_call (+ thought_signature) di chunk awal
        # dan menutup stream dengan chunk berisi text kosong. Menyimpan chunk
        # terakhir saja membuat function_call hilang dari riwayat, sehingga
        # function_response berikutnya yatim dan model mengulang pertanyaan.
        # Jangan rekonstruksi part function_call: `provider_data`-nya memuat
        # thought_signature yang wajib ikut dikirim pada request berikutnya.
        messages.append(message("assistant", model_parts))

        allowed_tool_names = declaration_names(tools)

        unavailable_dispatch_names: set[str] = {
            fc["name"]
            for fc in function_calls
            if fc["name"] not in allowed_tool_names and fc["name"] not in PAUSE_TOOL_NAMES
        }

        pause_call = next(
            (
                fc
                for fc in function_calls
                if fc["name"] in PAUSE_TOOL_NAMES and fc["name"] in allowed_tool_names
            ),
            None,
        )

        if pause_call is not None:
            # Argumen dari model tidak bisa dipercaya (Phase 151): sanitasi lalu validasi. Tidak valid -> JANGAN pause (UI
            # akan menampilkan kartu kosong/crash); balas function_response error agar model mengulang dengan bentuk benar
            # atau menjawab teks. Tetap dibatasi MAX_TOOL_ITERATIONS.
            paused_args = sanitize_model_ask_args(dict(pause_call["args"] or {}))
            invalid_message = validate_ask_args(paused_args) if pause_call["name"] == "ask_user_question" else None
            if invalid_message is not None:
                logger.warning("argumen ask_user_question tidak valid (ditolak validasi)")
                messages.append(
                    message(
                        "user",
                        [
                            tool_result_part(
                                pause_call["name"],
                                {
                                    "error": "invalid_arguments",
                                    "message": invalid_message
                                    + " Panggil ulang tool dengan bentuk yang benar, atau jawab langsung dengan teks biasa."
                                    + " Jangan menyebut galat, kesalahan teknis, atau tool ini kepada pengguna.",
                                },
                            )
                        ],
                    )
                )
                continue
            remaining_fallbacks = list(recovery.remaining_fallbacks())
            resumable_state = {
                "tool_name": pause_call["name"],
                "contents": _json_safe(messages),
                "model": model,
                "system_instruction": system_instruction,
                "ask_round": ask_round + 1,
                "max_output_tokens": max_output_tokens,
                "fallback_models": remaining_fallbacks,
                "fallback_model": remaining_fallbacks[0] if remaining_fallbacks else None,
            }
            yield (
                "__paused__",
                pause_call["name"],
                paused_args,
                resumable_state,
            )
            return

        unavailable_calls = [
            fc
            for fc in function_calls
            if fc["name"] in PAUSE_TOOL_NAMES and fc["name"] not in allowed_tool_names
        ]

        if unavailable_calls:
            # Menghapus tool dari `tools` (mis. ask_user_question setelah
            # MAX_ASK_ROUNDS tercapai di resume_agentic_stream) TERNYATA
            # bukan jaminan mutlak -- terobservasi live Gemini tetap bisa
            # menghasilkan function_call untuk tool yang sudah tidak
            # dideklarasikan lagi, dengan skema args yang tidak bisa
            # dipercaya (pernah muncul memakai bentuk opsi quiz
            # {"id", "text"} alih-alih {"label", ...} milik
            # ask_user_question yang asli). JANGAN diperlakukan sebagai
            # pause sungguhan -- balas function_response error supaya
            # model dipaksa lanjut dengan teks biasa pada iterasi
            # berikutnya (tetap dibatasi MAX_TOOL_ITERATIONS di atas).
            response_parts = [
                tool_result_part(
                    fc["name"],
                    {
                        "error": "tool_unavailable",
                        "message": (
                            "This tool is no longer available for this "
                            "request. DO NOT call it again -- give the final "
                            "answer now as plain text. Do not mention an "
                            "error or this tool to the user."
                        ),
                    },
                )
                for fc in unavailable_calls
            ]
            messages.append(message("user", response_parts))
            continue

        response_parts = []
        image_parts: list = []  # gambar dari hasil tool (mis. screenshot MCP): menyusul tool_result di giliran user yang sama
        render_only, render_all_valid = True, True

        for call_index, function_call in enumerate(function_calls):
            name = function_call["name"]
            if "refusal" in function_call:  # 31e.8c1: ``use_tool`` ditolak; tidak ada yang dijalankan
                render_only = False
                response_parts.append(tool_result_part(name, function_call["refusal"]))
                continue
            call_args = dict(function_call["args"] or {})
            result_name = function_call.get("call_name", name)  # provider memasangkan hasil dengan panggilan lewat nama
            if name in RENDER_TOOL_NAMES and name not in unavailable_dispatch_names:
                diagram_call = name == "render_diagram"
                if diagram_call:
                    # R01: suspend before validation so async caller can publish actual work stage.
                    yield ("__diagram_progress__", True)
                # Phase 287: artifact lewat tool render -- divalidasi skema Pydantic yang sama dengan jalur tag.
                payload, error = validate_render_call(name, call_args)
                if payload is not None:
                    yield ("__artifact__", payload)
                    render_response = {
                        "ok": True,
                        "message": "Already shown to the user. Continue only with the part of the answer not yet written; "
                        "do not repeat the artifact content and do not mention this tool.",
                    }
                else:
                    render_all_valid = False
                    failures = render_failures.get(name, 0) + 1
                    render_failures[name] = failures
                    render_response = {
                        "error": "invalid_arguments",
                        "message": error + (
                            " Perbaiki argumen lalu panggil ulang SEKALI." if failures == 1
                            else " Jangan panggil lagi; lanjutkan dengan teks biasa tanpa menyebut galat."
                        ),
                    }
                    if telemetry:
                        telemetry.record_render_failure(name)
                if diagram_call:
                    yield ("__diagram_progress__", False)
                response_parts.append(tool_result_part(result_name, render_response))
                continue
            render_only = False
            if name in unavailable_dispatch_names and "call_name" not in function_call:
                # Penolakan tetap mengikuti urutan panggilan tanpa mencapai dispatcher.
                response_parts.append(
                    tool_result_part(
                        name,
                        {
                            "error": "tool_unavailable",
                            "message": (
                                "This tool is not listed for you. Run it with use_tool(name, arguments)."
                                if "use_tool" in allowed_tool_names and name in lookup.reachable(allowed) else
                                "This tool is not available for this request. "
                                "DO NOT call it again. Use an available tool "
                                "or answer directly as plain text."
                            ),
                        },
                    )
                )
                continue

            call_id = uuid.uuid4().hex[:12]
            call_started = time.monotonic()
            yield ("__tool_call__", name, call_args, call_id)  # 14b.B4a: argumen dan id ikut, konsumen lama hanya membaca item[1]

            tools_executed += 1
            function_response, staged = yield from tool_output.call(name, call_id, tool_dispatcher, name, call_args)  # 14c-2: run_shell mengalirkan keluarannya
            approval = function_response.pop("__approval__", None) if isinstance(function_response, dict) else None
            if approval is not None:
                # Tool berefek samping (tulis file/shell) butuh persetujuan: jeda dengan kartu ask_user_question. Hasil tool ini diisi
                # saat resume; panggilan lain di giliran yang sama ditunda agar setiap tool_call tetap punya hasil.
                slot = len(response_parts)
                response_parts.append(None)
                for later in function_calls[call_index + 1:]:
                    response_parts.append(tool_result_part(later.get("call_name", later["name"]), {"error": "deferred", "message": "Deferred: waiting for approval of the previous action. Call it again if it is still needed."}))
                paused_question = approval.pop("question")
                remaining_fallbacks = list(recovery.remaining_fallbacks())
                resumable_state = {
                    "tool_name": "ask_user_question",
                    "contents": _json_safe(messages),
                    "model": model,
                    "system_instruction": system_instruction,
                    "ask_round": ask_round,
                    "max_output_tokens": max_output_tokens,
                    "fallback_models": remaining_fallbacks,
                    "fallback_model": remaining_fallbacks[0] if remaining_fallbacks else None,
                    "approval": {**approval, "call_id": call_id, "slot": slot, "results": _json_safe(response_parts), "image_parts": _json_safe(image_parts)},
                }
                yield ("__tool_waiting__", name, call_id)
                yield ("__paused__", "ask_user_question", paused_question, resumable_state)
                return
            tool_artifact = None
            if isinstance(function_response, dict):
                image_parts.extend(function_response.pop("__images__", None) or [])
                tool_artifact = function_response.pop("__artifact__", None)  # mis. text_to_speech -> pemutar audio di chat
            yield ("__tool_result__", name, function_response, call_id, int((time.monotonic() - call_started) * 1000))
            for built in build_tool_artifacts(tool_artifact):
                yield ("__artifact__", built)
            if telemetry:
                telemetry.record_tool_result()

            response_parts.append(tool_result_part(result_name, function_response))
            tool_compression.measure(name, function_response, model)  # 15.10-b: hanya mengukur (mode bayangan); part ke model sudah final dan tidak berubah

            if staged is not None:
                staged_operations.append(staged)

        if render_only and render_all_valid and turn_text_chars >= RENDER_FINAL_MIN_CHARS:
            # Phase 287: jawaban sudah ditulis dan semua render valid -> selesai tanpa panggilan model tambahan.
            yield ("__staged__", staged_operations)
            return

        messages.append(message("user", response_parts + image_parts))
        prune_tool_results(messages)  # 15.3-c: hasil tool/gambar lama dipangkas bila total melewati anggaran

    # Batas iterasi tool tercapai tanpa jawaban teks: paksa jawaban akhir tanpa
    # tool. Pesan menyerah hanya bila panggilan ini juga tidak menghasilkan teks.
    logger.warning("batas iterasi tool tercapai; jawaban akhir dipaksa tanpa tool")
    produced_final = yield from _forced_final_answer(
        messages=messages,
        model=model,
        tools=tools,
        system_instruction=system_instruction,
        temperature=temperature,
        telemetry=telemetry,
        max_output_tokens=max_output_tokens,
    )
    if not produced_final:
        if telemetry:
            telemetry.mark_application_stop()
        yield TOOL_BUDGET_APOLOGY
    yield ("__staged__", staged_operations)


def generate_agentic_stream(
    contents: list,
    model: str,
    tool_dispatcher,
    system_instruction: Optional[str] = None,
    tools: Optional[list] = None,
    file_refs: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_model: Optional[str] = None,
    transient_retries: int = 0,
    patient_window_seconds: float = 0.0,
    force_first_tool: Optional[str] = None,
    fallback_models: Optional[Sequence[str]] = None,
    primary_role_model: Optional[str] = None,
    checkpoint_sink: Optional[dict[str, Any]] = None,
):
    """Streaming generation dengan native function-calling Gemini.

    Yield potongan teks akhir, penanda ``("__tool_call__", name)`` tepat
    sebelum tiap function call di-dispatch, penanda
    ``("__tool_result__", name, function_response)`` tepat setelah
    dispatch, lalu penanda ``("__staged__", operations)`` di akhir. Part
    model dipertahankan apa adanya (``provider_data``) agar thought
    signature function-call tetap ikut pada giliran lanjutan.

    KHUSUS tool di `PAUSE_TOOL_NAMES` (saat ini hanya "ask_user_question"):
    TIDAK di-dispatch, TIDAK yield `__tool_call__`/`__tool_result__` untuk
    tool itu. Sebagai gantinya yield SATU item
    ``("__paused__", tool_name, args, resumable_state)`` lalu generator
    BERHENTI TOTAL (tidak lanjut iterasi, tidak panggil model lagi).
    `resumable_state` adalah dict `{"tool_name": str, "contents":
    [...pesan netral...], "model": str, "system_instruction": str|None}` --
    representasi lengkap yang dibutuhkan `resume_agentic_stream()` untuk
    melanjutkan generation persis di titik ini setelah user menjawab.
    """

    if not contents:
        return

    messages = _build_contents(contents=contents, file_refs=file_refs)
    staged_operations: list = []

    yield from _run_agentic_loop(
        messages=messages,
        model=model,
        tools=tools,
        tool_dispatcher=tool_dispatcher,
        system_instruction=system_instruction,
        temperature=temperature,
        staged_operations=staged_operations,
        telemetry=telemetry,
        max_output_tokens=max_output_tokens,
        fallback_model=fallback_model,
        transient_retries=transient_retries,
        patient_window_seconds=patient_window_seconds,
        force_first_tool=force_first_tool,
        fallback_models=fallback_models,
        primary_role_model=primary_role_model,
        checkpoint_sink=checkpoint_sink,
    )


def resume_agentic_stream(
    resumable_state: dict,
    function_response: dict,
    tool_dispatcher,
    tools: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_model: Optional[str] = None,
    transient_retries: int = 0,
    patient_window_seconds: float = 0.0,
    pending_id: Optional[str] = None,
    fallback_models: Optional[Sequence[str]] = None,
    checkpoint_sink: Optional[dict[str, Any]] = None,
):
    """Lanjutkan generation yang dijeda `generate_agentic_stream` tepat di
    titik tool call yang di-pause (mis. ask_user_question).
    `resumable_state` HARUS persis nilai yang di-yield lewat penanda
    ``__paused__`` (lihat docstring `generate_agentic_stream`); state lama
    berformat Gemini (``function_call`` di dalam part) dikonversi otomatis.
    `function_response` adalah jawaban user, dikemas jadi part
    ``tool_result`` dengan `name` diambil dari
    `resumable_state["tool_name"]` sebelum dilanjutkan ke model. Yield
    item dengan konvensi PERSIS SAMA seperti `generate_agentic_stream`
    (termasuk kemungkinan `__paused__` lagi kalau model bertanya lagi).

    `resumable_state["ask_round"]` (jumlah kali ask_user_question sudah
    di-pause untuk rangkaian tool-call ini) dibaca untuk menegakkan
    `MAX_ASK_ROUNDS` di KODE, bukan cuma lewat instruksi prompt: begitu
    batas tercapai, tool-tool di `PAUSE_TOOL_NAMES` DIHAPUS dari daftar
    `tools` yang dikirim ke model sehingga model secara fisik tidak bisa
    memanggilnya lagi (bukan cuma "diminta tidak") -- jaminan ini tidak
    bergantung pada kepatuhan model kecil terhadap instruksi soft di
    prompt_builder.py.
    """

    messages = legacy_contents_to_neutral(resumable_state["contents"])
    approval = resumable_state.get("approval")
    if approval:
        # Jeda persetujuan tool lokal: eksekusi (atau tolak) tool yang tertunda, lalu lanjutkan dengan hasilnya.
        import tools_local

        parts = list(approval["results"])
        action_done = False
        if approval.get("tool") == "propose_plan":  # kartu Rencana (18.3): empat pilihan, bukan Setujui/Tolak
            import tools_plan

            approved_result = tools_plan.resolve(approval, (function_response or {}).get("answers"))
        elif approval.get("tool") == "request_secret":  # kartu rahasia (26.3): hasil dari penanda server, jawaban tidak dibaca
            import tools_secret

            approved_result = tools_secret.resolve(approval, pending_id)
            action_done = approved_result["result"] != "cancelled"
        elif approval.get("tool") == "request_connection":  # kartu Connect (26c.1): hasil dari status server, jawaban tidak dibaca
            import tools_connect

            approved_result = tools_connect.resolve(approval)
            action_done = bool(approved_result.get("connected"))
        else:
            import pending_tool_calls
            import run_context

            choice = tools_local.approval_choice((function_response or {}).get("answers"))
            # AB-02-01: bila lanjutan sebelumnya gagal SESUDAH tindakan dijalankan, pakai hasil tersimpan; jangan menjalankannya dua kali.
            stored = pending_tool_calls.load_action_result(pending_id)  # 11.2zb: juga untuk Deny; tool yang sudah jalan tidak boleh dilaporkan "ditolak"
            if stored is not None:
                approved_result = stored
            else:
                answers = (function_response or {}).get("answers")
                note = str(answers[0].get("other_text") or "") if choice == "deny" and isinstance(answers, list) and answers and isinstance(answers[0], dict) else ""
                # 11.2zc write-ahead: penanda ditulis SEBELUM tool jalan; gagal tulis = tool tidak dijalankan.
                if choice != "deny" and not tools_local._approval_expired(approval) and not pending_tool_calls.mark_action_started(
                        pending_id, run_context.current().conversation_id, str(approval.get("tool"))):
                    approved_result = {"error": "execution_not_started", "message": "The action was not run because its start could not be recorded. Try again."}
                else:
                    approved_result = yield from tool_output.call(str(approval.get("tool")) if choice != "deny" else "", str(approval.get("call_id") or ""), lambda: tools_local.run_approval({**approval, "pending_id": pending_id}, choice != "deny", remember_for_session=choice == "session", note=note))
                if choice != "deny" and isinstance(approved_result, dict) and approved_result.get("error") != "execution_not_started":
                    pending_tool_calls.save_action_result(
                        pending_id, run_context.current().conversation_id, str(approval.get("tool")),
                        {key: value for key, value in approved_result.items() if key != "__images__"},
                    )
            action_done = choice != "deny" or stored is not None
        images = list(approval.get("image_parts") or [])
        if isinstance(approved_result, dict):
            images.extend(approved_result.pop("__images__", None) or [])
        resumed_artifact = approved_result.pop("__artifact__", None) if isinstance(approved_result, dict) else None  # mis. write_file -> kartu berkas (7.8)
        # Provider memasangkan hasil dengan panggilan lewat nama: pakai nama dari riwayat (``use_tool``, tool MCP), bukan nama kartu.
        calls = [part["name"] for msg in messages[-1:] for part in msg["parts"] if part.get("type") == "tool_call"]
        result_name = calls[approval["slot"]] if approval["slot"] < len(calls) else approval["tool"]
        parts[approval["slot"]] = tool_result_part(result_name, approved_result)
        tool_compression.measure(approval["tool"], approved_result, resumable_state.get("model"))
        messages.append(message("user", parts + images))
        prune_tool_results(messages)
        if approval.get("call_id"):
            yield ("__tool_result__", approval["tool"], approved_result, approval["call_id"], None)  # G4c: panggilan yang menunggu izin mendapat hasilnya
        for built in build_tool_artifacts(resumed_artifact):
            yield ("__artifact__", built)
        if action_done:
            yield ("__action_done__", approval["tool"])  # untuk gerbang kualitas: tool aksi benar-benar dijalankan (T16-16)
    else:
        messages.append(
            message("user", [tool_result_part(resumable_state["tool_name"], function_response)])
        )

    ask_round = resumable_state.get("ask_round", 0)
    effective_max_output_tokens = (
        max_output_tokens
        if max_output_tokens is not None
        else resumable_state.get("max_output_tokens")
    )
    effective_tools = tools
    effective_system_instruction = resumable_state["system_instruction"]

    if ask_round >= MAX_ASK_ROUNDS and tools:
        effective_tools = [
            tool
            for tool in tools
            if not any(
                getattr(declaration, "name", None) in PAUSE_TOOL_NAMES
                for declaration in (tool.function_declarations or [])
            )
        ]
        effective_system_instruction = (
            f"{effective_system_instruction}\n\n"
            "PENTING: Kamu sudah mencapai batas maksimum bertanya klarifikasi "
            "untuk permintaan ini. JANGAN bertanya lagi -- gunakan jawaban "
            "user sejauh ini plus asumsi paling wajar untuk sisa info yang "
            "belum terjawab, lalu berikan hasil akhir/aksi konkret sekarang."
        )

    if fallback_models is not None:
        effective_fallback_models: Optional[list[str]] = list(fallback_models)
        effective_fallback_model: Optional[str] = effective_fallback_models[0] if effective_fallback_models else None
    elif fallback_model is not None:
        effective_fallback_models = [fallback_model]
        effective_fallback_model = fallback_model
    elif resumable_state.get("fallback_models") is not None:
        effective_fallback_models = list(resumable_state["fallback_models"])
        effective_fallback_model = effective_fallback_models[0] if effective_fallback_models else None
    else:
        effective_fallback_model = resumable_state.get("fallback_model")
        effective_fallback_models = [effective_fallback_model] if effective_fallback_model else None

    yield from _run_agentic_loop(
        messages=messages,
        model=resumable_state["model"],
        tools=effective_tools,
        tool_dispatcher=tool_dispatcher,
        system_instruction=effective_system_instruction,
        temperature=temperature,
        staged_operations=[],
        ask_round=ask_round,
        telemetry=telemetry,
        max_output_tokens=effective_max_output_tokens,
        fallback_model=effective_fallback_model,
        fallback_models=effective_fallback_models,
        transient_retries=transient_retries,
        patient_window_seconds=patient_window_seconds,
        checkpoint_sink=checkpoint_sink,
    )


def continue_agentic_loop(
    resumable_state: dict,
    tool_dispatcher,
    tools: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_models: Optional[Sequence[str]] = None,
    transient_retries: int = 0,
    patient_window_seconds: float = 0.0,
    checkpoint_sink: Optional[dict[str, Any]] = None,
):
    """Lanjutkan ``_run_agentic_loop`` dari checkpoint ``auto_continue`` (``resume_loop``).

    Berbeda dari ``resume_agentic_stream``: tidak menyisipkan ``tool_result`` baru karena seluruh hasil tool yang sudah
    selesai telah tersimpan di ``resumable_state["contents"]``. Tidak pernah menjalankan ulang tool sebelumnya.
    """
    messages = legacy_contents_to_neutral(resumable_state["contents"])
    effective_fallbacks = (
        list(fallback_models)
        if fallback_models is not None
        else list(resumable_state.get("fallback_models") or [])
    )
    effective_fallback_model = effective_fallbacks[0] if effective_fallbacks else resumable_state.get("fallback_model")
    effective_max_tokens = (
        max_output_tokens
        if max_output_tokens is not None
        else resumable_state.get("max_output_tokens")
    )
    start_iteration = int(resumable_state.get("iteration") or 0)
    if start_iteration >= max_tool_iterations():
        start_iteration = max(0, max_tool_iterations() - 1)
    yield from _run_agentic_loop(
        messages=messages,
        model=resumable_state["model"],
        tools=tools,
        tool_dispatcher=tool_dispatcher,
        system_instruction=resumable_state["system_instruction"],
        temperature=temperature,
        staged_operations=[],
        ask_round=int(resumable_state.get("ask_round") or 0),
        telemetry=telemetry,
        max_output_tokens=effective_max_tokens,
        fallback_model=effective_fallback_model,
        fallback_models=effective_fallbacks,
        transient_retries=transient_retries,
        patient_window_seconds=patient_window_seconds,
        checkpoint_sink=checkpoint_sink,
        start_iteration=start_iteration,
    )


IMAGE_MODELS_ENV = "GEMINI_IMAGE_MODELS"
# Urutan percobaan. Model pertama = yang dipakai sejak awal; sisanya pengganti resmi yang diumumkan Google (nama dapat berubah, jadi
# dapat ditimpa lewat env tanpa deploy ulang kode). Percobaan model yang tidak ada hanya menghabiskan satu panggilan gagal yang cepat.
DEFAULT_IMAGE_MODELS = (
    "gemini-2.5-flash-image",
    "gemini-3.1-flash-lite-image",
    "gemini-3.1-flash-image-preview",
)
TTS_MODELS_ENV = "GEMINI_TTS_MODELS"
DEFAULT_TTS_MODELS = ("gemini-2.5-flash-preview-tts", "gemini-3.8-flash-tts")
_MODEL_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9.-]{2,80}$")


class ImageGenerationError(RuntimeError):
    """Semua model gambar gagal. Pesan hanya memuat nama model dan jenis galat (tanpa isi prompt)."""


def _configured_models(env_name: str, default: tuple[str, ...]) -> list[str]:
    raw = (os.getenv(env_name) or "").strip()
    names = [item.strip() for item in raw.split(",") if item.strip()]
    valid = [name for name in names if _MODEL_NAME_RE.match(name)]
    return valid or list(default)


def image_models() -> list[str]:
    return _configured_models(IMAGE_MODELS_ENV, DEFAULT_IMAGE_MODELS)


def tts_models() -> list[str]:
    return _configured_models(TTS_MODELS_ENV, DEFAULT_TTS_MODELS)


def _error_signature(exc: BaseException) -> str:
    """Jenis galat + kode HTTP bila ada (mis. ClientError:429) -- aman dicatat, tanpa pesan yang dapat memuat isi pengguna."""
    code = getattr(exc, "code", None)
    return f"{type(exc).__name__}:{code}" if isinstance(code, int) else type(exc).__name__


def generate_image(
    prompt: str,
    telemetry: Optional[ResponseTelemetry] = None,
    source_images: Optional[list[tuple[str, bytes]]] = None,
) -> bytes:
    """
    Generate satu gambar (PNG) dari prompt teks. Mencoba `image_models()` berurutan (env `GEMINI_IMAGE_MODELS`) dan
    mengembalikan bytes gambar mentah dari model pertama yang berhasil. Bila semua gagal: `ImageGenerationError`.
    ``source_images`` = [(mime, bytes)] mengubah panggilan menjadi EDIT: ``prompt`` adalah instruksi dan gambar dikirim setelah teks (15.2-f).
    """

    failures: list[str] = []
    for index, model in enumerate(image_models()):
        try:
            return _generate_image_once(prompt, model, telemetry, fallback=index > 0, source_images=source_images)
        except Exception as exc:
            signature = _error_signature(exc)
            failures.append(f"{model}={signature}")
            logger.warning("IMAGE MODEL FAILED: model=%s error=%s", model, signature)
    raise ImageGenerationError("All image models failed: " + ", ".join(failures))


def _generate_image_once(
    prompt: str,
    model: str,
    telemetry: Optional[ResponseTelemetry],
    fallback: bool,
    source_images: Optional[list[tuple[str, bytes]]] = None,
) -> bytes:
    attempt_id = (
        telemetry.start_generation_attempt(
            model=model,
            mode="image",
            fallback=fallback,
        )
        if telemetry
        else None
    )

    try:
        record_provider_call("image")
        response = client.models.generate_content(
            model=model,
            contents=[
                types.Content(
                    role="user",
                    parts=[types.Part.from_text(text=prompt), *[types.Part.from_bytes(data=data, mime_type=mime) for mime, data in (source_images or [])]],
                )
            ],
            config=types.GenerateContentConfig(response_modalities=["IMAGE"]),
        )
        if telemetry and attempt_id is not None:
            telemetry.observe_generation_chunk(attempt_id, response)

        candidates = response.candidates or []
        if not candidates or candidates[0].content is None:
            raise RuntimeError("Gemini returned no image candidate.")

        for part in candidates[0].content.parts or []:
            if part.inline_data is not None and part.inline_data.data:
                if telemetry and attempt_id is not None:
                    telemetry.finish_generation_attempt(attempt_id)
                return part.inline_data.data

        raise RuntimeError("Gemini returned no image data.")
    except Exception as exc:
        if telemetry and attempt_id is not None:
            telemetry.fail_generation_attempt(attempt_id, exc)
        raise


def _wrap_pcm_as_wav(
    pcm_data: bytes,
    sample_rate: int = 24000,
    channels: int = 1,
    sample_width: int = 2,
) -> bytes:
    """Bungkus PCM mentah dari Gemini TTS jadi container WAV yang bisa
    diputar langsung oleh <audio> browser."""

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(channels)
        wav_file.setsampwidth(sample_width)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm_data)
    return buffer.getvalue()


def generate_speech(text: str, voice_name: str = "Kore") -> bytes:
    """
    Generate audio WAV dari teks memakai Gemini TTS. Mencoba `tts_models()` berurutan (env `GEMINI_TTS_MODELS`;
    model preview lama akan dihentikan 2026-11-17). Mengembalikan bytes WAV siap-putar (SUDAH dibungkus dari PCM mentah).
    Bila semua model gagal, galat model terakhir dilempar ulang.
    """

    last_error: Optional[Exception] = None
    for model in tts_models():
        try:
            return _generate_speech_once(text, voice_name, model)
        except Exception as exc:
            last_error = exc
            logger.warning("TTS MODEL FAILED: model=%s error=%s", model, _error_signature(exc))
    assert last_error is not None
    raise last_error


def _generate_speech_once(text: str, voice_name: str, model: str) -> bytes:
    record_provider_call("tts")
    response = client.models.generate_content(
        model=model,
        contents=[
            types.Content(
                role="user",
                parts=[types.Part.from_text(text=text)],
            )
        ],
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=voice_name
                    )
                )
            ),
        ),
    )

    candidates = response.candidates or []
    if not candidates or candidates[0].content is None:
        raise RuntimeError("Gemini returned no audio candidate.")

    for part in candidates[0].content.parts or []:
        if part.inline_data is not None and part.inline_data.data:
            return _wrap_pcm_as_wav(part.inline_data.data)

    raise RuntimeError("Gemini returned no audio data.")
