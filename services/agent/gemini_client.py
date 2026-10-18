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
import os
import re
import time
import wave
from typing import Any, Optional

from google import genai
from google.genai import types

from ask_user_args import sanitize_ask_args, validate_ask_args
from request_context import record_provider_call
from artifact_tools import RENDER_TOOL_NAMES, validate_call as validate_render_call
from config import GEMINI_API_KEY
from response_telemetry import ResponseTelemetry, ResponseTerminationCause

import logging

logger = logging.getLogger(__name__)


# ============================================================
# CLIENT
# ============================================================

def _env_positive_int(name: str, default: int) -> int:
    try:
        value: int = int(os.getenv(name, default))
    except ValueError:
        return default
    return value if value > 0 else default


AI_GEMINI_HTTP_TIMEOUT_MS: int = _env_positive_int("AI_GEMINI_HTTP_TIMEOUT_MS", 120000)


def build_client() -> genai.Client:
    """Buat klien Gemini dengan timeout HTTP dalam milidetik."""
    return genai.Client(
        api_key=GEMINI_API_KEY,
        http_options={"timeout": AI_GEMINI_HTTP_TIMEOUT_MS},
    )


client = build_client()


# ============================================================
# FALLBACK MODELS
# ============================================================

FALLBACK_MODELS = [
    "gemini-3.5-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
]

MAX_TOOL_ITERATIONS = 4
# Phase 287: giliran yang hanya memanggil tool render valid setelah menulis sebanyak ini dianggap selesai (tanpa lanjutan).
RENDER_FINAL_MIN_CHARS = 400

TOOL_BUDGET_APOLOGY = (
    "Maaf, permintaan ini butuh beberapa langkah dan belum selesai "
    "diproses. Coba ajukan lagi dengan lebih spesifik."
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
) -> list:
    """Convert plain multi-turn payloads into Gemini SDK contents."""

    sdk_contents = [
        types.Content(
            role=turn.get("role", "user"),
            parts=[types.Part.from_text(text=turn.get("text", ""))],
        )
        for turn in contents
    ]

    if file_refs and sdk_contents:
        file_parts = [
            types.Part.from_uri(
                file_uri=file_ref.uri,
                mime_type=getattr(file_ref, "mime_type", None),
            )
            for file_ref in file_refs
        ]
        sdk_contents[-1].parts[0:0] = file_parts

    return sdk_contents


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

    sdk_contents = _build_contents(
        contents=contents,
        file_refs=file_refs,
    )

    config_kwargs = {
        "system_instruction": system_instruction,
        "temperature": temperature,
    }
    if max_output_tokens is not None:
        config_kwargs["max_output_tokens"] = max_output_tokens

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
        response = client.models.generate_content(
            model=model,
            contents=sdk_contents,
            config=types.GenerateContentConfig(**config_kwargs),
        )
        text = getattr(response, "text", None)
        if telemetry and attempt_id is not None:
            telemetry.observe_generation_chunk(attempt_id, response, text=text)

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
    tool: "types.Tool",
    function_names: list[str],
    system_instruction: Optional[str] = None,
    temperature: float = 0.3,
) -> list[tuple[str, dict]]:
    """Phase 288: satu panggilan non-stream dengan function calling WAJIB (mode ANY) terbatas pada `function_names`.

    Mengembalikan [(nama, args)] dari function_call yang dihasilkan model (kosong bila tidak ada). Tidak ada fallback/retry:
    pemanggil (perbaikan terarah) bersifat best-effort.
    """

    sdk_contents = _build_contents(contents=contents, file_refs=None)
    record_provider_call("generate")
    response = client.models.generate_content(
        model=model,
        contents=sdk_contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=temperature,
            tools=[tool],
            # Pipeline hanya membutuhkan payload function_call. AFC SDK tidak
            # mempunyai fungsi Python render_* untuk dijalankan dan sebelumnya
            # mencoba remote call tambahan sampai timeout.
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            tool_config=types.ToolConfig(
                function_calling_config=types.FunctionCallingConfig(
                    mode="ANY", allowed_function_names=list(function_names)
                )
            ),
        ),
    )
    calls: list[tuple[str, dict]] = []
    for candidate in getattr(response, "candidates", None) or []:
        content = getattr(candidate, "content", None)
        for part in getattr(content, "parts", None) or []:
            call = getattr(part, "function_call", None)
            if call is not None and call.name in function_names:
                calls.append((call.name, dict(call.args or {})))
    return calls


# ============================================================
# MAIN GENERATION
# ============================================================

class GeminiUnavailableError(RuntimeError):
    """Semua percobaan model gagal dan pemanggil meminta exception (raise_on_failure=True), bukan teks maaf."""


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

    try:

        return _generate_once(
            contents=contents,
            model=model,
            system_instruction=system_instruction,
            file_refs=file_refs,
            temperature=temperature,
            telemetry=telemetry,
            max_output_tokens=max_output_tokens,
        )

    except Exception as exc:

        logger.warning(f"Primary model failed ({model}): {type(exc).__name__}")

        return generate_with_fallback(
            contents=contents,
            failed_model=model,
            system_instruction=system_instruction,
            file_refs=file_refs,
            temperature=temperature,
            telemetry=telemetry,
            max_output_tokens=max_output_tokens,
            fallback_models=fallback_models,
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
) -> str:
    """
    Try fallback Gemini models.

    The failed model is skipped. ``fallback_models`` (Phase 5: satu model alternatif dari
    registry) menggantikan daftar lama ``FALLBACK_MODELS``; ``[]`` berarti tanpa fallback.
    """

    candidates = FALLBACK_MODELS if fallback_models is None else fallback_models

    for fallback_model in candidates:

        if fallback_model == failed_model:
            continue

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
                max_output_tokens=max_output_tokens,
            )

        except Exception as exc:

            logger.warning(f"Fallback failed ({fallback_model}): {type(exc).__name__}")

    if raise_on_failure:
        raise GeminiUnavailableError("Semua percobaan model Gemini gagal.")

    return (
        "Maaf, saya sedang mengalami kendala "
        "saat memproses permintaan tersebut."
    )


def generate_stream(
    contents: list,
    model: str,
    system_instruction: Optional[str] = None,
    file_ref: Optional[Any] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
):
    """Yield potongan teks Gemini sambil fallback sebelum teks pertama."""

    if not contents:
        return

    models_to_try = [model] + [
        candidate
        for candidate in FALLBACK_MODELS
        if candidate != model
    ]

    for candidate in models_to_try:
        sdk_contents = _build_contents(
            contents=contents,
            file_refs=[file_ref] if file_ref is not None else None,
        )
        yielded_any = False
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
            stream = client.models.generate_content_stream(
                model=candidate,
                contents=sdk_contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                ),
            )

            for chunk in stream:
                text = getattr(chunk, "text", None)

                if telemetry and attempt_id is not None:
                    telemetry.observe_generation_chunk(attempt_id, chunk, text=text)

                if text:
                    yielded_any = True
                    yield text

            if telemetry and attempt_id is not None:
                telemetry.finish_generation_attempt(attempt_id)
            return

        except Exception as exc:
            if telemetry and attempt_id is not None:
                telemetry.fail_generation_attempt(
                    attempt_id,
                    exc,
                    partial_output=yielded_any,
                )
            logger.warning(f"{candidate} gagal: {type(exc).__name__}")

            if yielded_any:
                raise

    raise RuntimeError("Semua model Gemini gagal merespons (stream).")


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
_TRANSIENT_STATUS = {500, 502, 503, 504}
_QUOTA_STATUS = {429}
_TRANSIENT_MARKERS = (
    "internal", "unavailable", "deadline", "timeout", "timed out", "connection", "overloaded",
)


def classify_error(exc: BaseException) -> str:
    """'quota' | 'transient' | 'permanent'. Kuota (429) tidak diulang pada model yang
    sama (kuota harian tidak pulih dalam detik) tetapi boleh pindah model."""

    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    text = str(exc).lower()
    if code in _QUOTA_STATUS or "resource_exhausted" in text or "429" in text:
        return "quota"
    if code in _TRANSIENT_STATUS or isinstance(exc, (TimeoutError, ConnectionError)):
        return "transient"
    if any(marker in text for marker in _TRANSIENT_MARKERS):
        return "transient"
    return "permanent"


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
        fallback_model: Optional[str],
        transient_retries: int,
        patient_window_seconds: float = 0.0,
        patient_interval_seconds: Optional[float] = None,
    ) -> None:
        self.model = model
        self.primary_model = model
        self.fallback_model = fallback_model if fallback_model and fallback_model != model else None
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

    def new_call(self) -> None:
        self.retries_left = self.transient_retries
        self.patient_deadline = None
        self.patient_failures = 0
        self.patient_attempts = 0


def _stream_with_recovery(
    state: RecoveryState,
    sdk_contents: list,
    config_factory,
    telemetry: Optional[ResponseTelemetry],
    mode: str,
    sleep=time.sleep,
):
    """Yield chunk stream; pulih hanya SEBELUM chunk pertama diserahkan ke pemanggil."""

    while True:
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
        try:
            record_provider_call("agentic_stream")
            stream = client.models.generate_content_stream(
                model=state.model,
                contents=sdk_contents,
                config=config_factory(),
            )
            for chunk in stream:
                delivered = True
                yield chunk
            return
        except Exception as exc:
            if telemetry and state.attempt_id is not None:
                telemetry.fail_generation_attempt(state.attempt_id, exc, partial_output=delivered)
            if delivered:
                raise
            kind = classify_error(exc)
            if kind == "transient" and state.patient_window > 0:
                now = time.monotonic()
                if state.patient_deadline is None:
                    state.patient_deadline = now + state.patient_window
                state.patient_failures += 1
                if (
                    state.fallback_model
                    and not state.fallback_used
                    and state.patient_failures >= PATIENT_FALLBACK_AFTER
                ):
                    logger.warning(f"{state.model} gagal berturut-turut ({type(exc).__name__}); pindah ke {state.fallback_model}")
                    state.model = state.fallback_model
                    state.fallback_used = True
                    state.patient_failures = 0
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
            if state.fallback_model and not state.fallback_used and kind in {"transient", "quota"}:
                logger.warning(f"{state.model} gagal ({kind}); pindah ke {state.fallback_model}")
                state.model = state.fallback_model
                state.fallback_used = True
                continue
            raise


PAUSE_TOOL_NAMES = {"ask_user_question"}

MAX_ASK_ROUNDS = 2


_NON_TEXT_PART_FIELDS = (
    "function_call",
    "function_response",
    "inline_data",
    "file_data",
    "executable_code",
    "code_execution_result",
    "thought_signature",
)


def _is_empty_text_part(part) -> bool:
    """True untuk part yang hanya berisi text kosong (chunk penutup stream
    Gemini). Part seperti ini tidak boleh dikirim balik sebagai riwayat, dan
    tidak boleh menimpa part function_call yang datang lebih awal."""

    if getattr(part, "text", None) != "":
        return False

    return not any(
        getattr(part, field, None) for field in _NON_TEXT_PART_FIELDS
    )


def _forced_final_answer(
    sdk_contents: list,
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

    config_kwargs = {
        "system_instruction": system_instruction,
        "temperature": temperature,
        "max_output_tokens": max_output_tokens,
    }
    if tools:
        config_kwargs["tools"] = tools
        config_kwargs["tool_config"] = types.ToolConfig(
            function_calling_config=types.FunctionCallingConfig(mode="NONE"),
        )

    forced_contents = list(sdk_contents) + [
        types.Content(
            role="user",
            parts=[types.Part.from_text(text=FORCED_FINAL_ANSWER_NUDGE)],
        )
    ]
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
            stream = client.models.generate_content_stream(
                model=model,
                contents=forced_contents,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            for chunk in stream:
                text = getattr(chunk, "text", None)
                if telemetry and attempt_id is not None:
                    telemetry.observe_generation_chunk(attempt_id, chunk, text=text)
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


def _run_agentic_loop(
    sdk_contents: list,
    model: str,
    tools,
    tool_dispatcher,
    user_id: str,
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
):
    """Loop bersama dipakai `generate_agentic_stream` (mulai baru) dan
    `resume_agentic_stream` (lanjut dari state tersimpan). Mutasi
    `sdk_contents`/`staged_operations` in-place, yield item dengan
    konvensi yang sama seperti sebelumnya, DITAMBAH satu kemungkinan
    baru: untuk tool di `PAUSE_TOOL_NAMES`, TIDAK di-dispatch dan TIDAK
    yield `__tool_call__`/`__tool_result__` -- sebagai gantinya yield
    SATU item `("__paused__", tool_name, args, resumable_state)` lalu
    generator BERHENTI TOTAL (return, tidak lanjut iterasi, tidak
    panggil Gemini lagi).

    Keterbatasan yang disengaja: kalau Gemini memanggil tool di
    `PAUSE_TOOL_NAMES` BERSAMAAN dengan tool lain dalam giliran yang
    sama, tool lain itu TIDAK di-dispatch sama sekali (diam-diam
    diabaikan) -- prompt tool ini sudah eksplisit menyuruh Gemini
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

    recovery = RecoveryState(model, fallback_model, transient_retries, patient_window_seconds)
    render_failures: dict[str, int] = {}

    for iteration in range(MAX_TOOL_ITERATIONS):
        recovery.new_call()
        function_calls = []
        model_parts = []
        turn_text_chars = 0

        # Kegagalan di tengah keluaran tetap dilempar (interrupted); recovery hanya
        # sebelum chunk pertama (lihat `_stream_with_recovery`).
        for chunk in _stream_with_recovery(
            recovery,
            sdk_contents,
            lambda: types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=temperature,
                tools=tools,
                max_output_tokens=max_output_tokens,
                # Calc v2: panggilan tool pertama dipaksa (mis. define_calculation) hanya pada iterasi awal.
                **(
                    {
                        "tool_config": types.ToolConfig(
                            function_calling_config=types.FunctionCallingConfig(
                                mode="ANY", allowed_function_names=[force_first_tool]
                            )
                        )
                    }
                    if force_first_tool and iteration == 0
                    else {}
                ),
            ),
            telemetry,
            "agentic_stream",
        ):
            if isinstance(chunk, RetryWait):
                # Pemanggil (async) menunggu tanpa memblokir event loop, lalu stream dilanjutkan.
                yield ("__retry_wait__", chunk.delay, chunk.attempt)
                continue
            attempt_id = recovery.attempt_id
            text = getattr(chunk, "text", None)

            if telemetry and attempt_id is not None:
                telemetry.observe_generation_chunk(attempt_id, chunk, text=text)

            if text:
                turn_text_chars += len(text)
                yield text

            candidates = getattr(chunk, "candidates", None)

            if candidates and candidates[0].content:
                content = candidates[0].content

                for part in content.parts or []:
                    if _is_empty_text_part(part):
                        continue

                    model_parts.append(part)

                    function_call = getattr(part, "function_call", None)
                    if function_call:
                        function_calls.append(function_call)

        model = recovery.model
        attempt_id = recovery.attempt_id

        if telemetry and attempt_id is not None:
            telemetry.finish_generation_attempt(
                attempt_id,
                cause=(ResponseTerminationCause.TOOL_CALL if function_calls else None),
            )
            for function_call in function_calls:
                telemetry.record_tool_call(function_call.name)

        if not function_calls:
            yield ("__staged__", staged_operations)
            return

        # Kumpulkan SEMUA part dari SEMUA chunk, bukan hanya chunk terakhir:
        # Gemini mengirim function_call (+ thought_signature) di chunk awal
        # dan menutup stream dengan chunk berisi text kosong. Menyimpan chunk
        # terakhir saja membuat function_call hilang dari riwayat, sehingga
        # function_response berikutnya yatim dan model mengulang pertanyaan.
        # Jangan rekonstruksi part function_call: Gemini mewajibkan
        # thought_signature-nya ikut dikirim pada request berikutnya.
        model_content = types.Content(role="model", parts=model_parts)
        sdk_contents.append(model_content)

        allowed_tool_names = {
            declaration.name
            for tool in (tools or [])
            for declaration in (tool.function_declarations or [])
        }

        unavailable_dispatch_names: set[str] = {
            fc.name
            for fc in function_calls
            if fc.name not in allowed_tool_names and fc.name not in PAUSE_TOOL_NAMES
        }

        pause_call = next(
            (
                fc
                for fc in function_calls
                if fc.name in PAUSE_TOOL_NAMES and fc.name in allowed_tool_names
            ),
            None,
        )

        if pause_call is not None:
            # Argumen dari model tidak bisa dipercaya (Phase 151): sanitasi lalu validasi. Tidak valid -> JANGAN pause (UI
            # akan menampilkan kartu kosong/crash); balas function_response error agar model mengulang dengan bentuk benar
            # atau menjawab teks. Tetap dibatasi MAX_TOOL_ITERATIONS.
            paused_args = sanitize_ask_args(dict(pause_call.args or {}))
            invalid_message = validate_ask_args(paused_args) if pause_call.name == "ask_user_question" else None
            if invalid_message is not None:
                logger.warning("argumen ask_user_question tidak valid (ditolak validasi)")
                sdk_contents.append(
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_function_response(
                                name=pause_call.name,
                                response={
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
            resumable_state = {
                "tool_name": pause_call.name,
                "contents": [c.model_dump(mode="json") for c in sdk_contents],
                "model": model,
                "system_instruction": system_instruction,
                "ask_round": ask_round + 1,
                "max_output_tokens": max_output_tokens,
                "fallback_model": recovery.fallback_model if not recovery.fallback_used else None,
            }
            yield (
                "__paused__",
                pause_call.name,
                paused_args,
                resumable_state,
            )
            return

        unavailable_calls = [
            fc
            for fc in function_calls
            if fc.name in PAUSE_TOOL_NAMES and fc.name not in allowed_tool_names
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
                types.Part.from_function_response(
                    name=fc.name,
                    response={
                        "error": "tool_unavailable",
                        "message": (
                            "Tool ini sudah tidak tersedia untuk permintaan "
                            "ini. JANGAN panggil lagi -- berikan jawaban "
                            "akhir sekarang dalam bentuk teks biasa. Jangan "
                            "menyebut galat atau tool ini kepada pengguna."
                        ),
                    },
                )
                for fc in unavailable_calls
            ]
            sdk_contents.append(types.Content(role="user", parts=response_parts))
            continue

        response_parts = []
        render_only, render_all_valid = True, True

        for function_call in function_calls:
            if function_call.name in RENDER_TOOL_NAMES and function_call.name not in unavailable_dispatch_names:
                diagram_call = function_call.name == "render_diagram"
                if diagram_call:
                    # R01: suspend before validation so async caller can publish actual work stage.
                    yield ("__diagram_progress__", True)
                # Phase 287: artifact lewat tool render -- divalidasi skema Pydantic yang sama dengan jalur tag.
                payload, error = validate_render_call(function_call.name, dict(function_call.args or {}))
                if payload is not None:
                    yield ("__artifact__", payload)
                    render_response = {
                        "ok": True,
                        "message": "Sudah ditampilkan ke pengguna. Lanjutkan hanya bagian jawaban yang belum ditulis; "
                        "jangan mengulang isi artifact dan jangan menyebut tool ini.",
                    }
                else:
                    render_all_valid = False
                    failures = render_failures.get(function_call.name, 0) + 1
                    render_failures[function_call.name] = failures
                    render_response = {
                        "error": "invalid_arguments",
                        "message": error + (
                            " Perbaiki argumen lalu panggil ulang SEKALI." if failures == 1
                            else " Jangan panggil lagi; lanjutkan dengan teks biasa tanpa menyebut galat."
                        ),
                    }
                    if telemetry:
                        telemetry.record_render_failure(function_call.name)
                if diagram_call:
                    yield ("__diagram_progress__", False)
                response_parts.append(
                    types.Part.from_function_response(name=function_call.name, response=render_response)
                )
                continue
            render_only = False
            if function_call.name in unavailable_dispatch_names:
                # Penolakan tetap mengikuti urutan panggilan tanpa mencapai dispatcher.
                response_parts.append(
                    types.Part.from_function_response(
                        name=function_call.name,
                        response={
                            "error": "tool_unavailable",
                            "message": (
                                "Tool ini tidak tersedia untuk permintaan ini. "
                                "JANGAN panggil lagi. Gunakan tool yang tersedia "
                                "atau jawab langsung dengan teks biasa."
                            ),
                        },
                    )
                )
                continue

            yield ("__tool_call__", function_call.name)

            function_response, staged = tool_dispatcher(
                user_id,
                function_call.name,
                dict(function_call.args or {}),
            )
            yield ("__tool_result__", function_call.name, function_response)
            if telemetry:
                telemetry.record_tool_result()

            response_parts.append(
                types.Part.from_function_response(
                    name=function_call.name,
                    response=function_response,
                )
            )

            if staged is not None:
                staged_operations.append(staged)

        if render_only and render_all_valid and turn_text_chars >= RENDER_FINAL_MIN_CHARS:
            # Phase 287: jawaban sudah ditulis dan semua render valid -> selesai tanpa panggilan model tambahan.
            yield ("__staged__", staged_operations)
            return

        sdk_contents.append(types.Content(role="user", parts=response_parts))

    # Batas iterasi tool tercapai tanpa jawaban teks: paksa jawaban akhir tanpa
    # tool. Pesan menyerah hanya bila panggilan ini juga tidak menghasilkan teks.
    logger.warning("batas iterasi tool tercapai; jawaban akhir dipaksa tanpa tool")
    produced_final = yield from _forced_final_answer(
        sdk_contents=sdk_contents,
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
    user_id: str,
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
):
    """Streaming generation dengan native function-calling Gemini.

    Yield potongan teks akhir, penanda ``("__tool_call__", name)`` tepat
    sebelum tiap function call di-dispatch, penanda
    ``("__tool_result__", name, function_response)`` tepat setelah
    dispatch, lalu penanda ``("__staged__", operations)`` di akhir. Model
    content dipertahankan apa adanya agar thought signature function-call
    tetap ikut pada giliran lanjutan.

    KHUSUS tool di `PAUSE_TOOL_NAMES` (saat ini hanya "ask_user_question"):
    TIDAK di-dispatch, TIDAK yield `__tool_call__`/`__tool_result__` untuk
    tool itu. Sebagai gantinya yield SATU item
    ``("__paused__", tool_name, args, resumable_state)`` lalu generator
    BERHENTI TOTAL (tidak lanjut iterasi, tidak panggil Gemini lagi).
    `resumable_state` adalah dict `{"tool_name": str, "contents":
    [...dict...], "model": str, "system_instruction": str|None}` --
    representasi lengkap yang dibutuhkan `resume_agentic_stream()` untuk
    melanjutkan generation persis di titik ini setelah user menjawab.
    """

    if not contents:
        return

    sdk_contents = _build_contents(contents=contents, file_refs=file_refs)
    staged_operations: list = []

    yield from _run_agentic_loop(
        sdk_contents=sdk_contents,
        model=model,
        tools=tools,
        tool_dispatcher=tool_dispatcher,
        user_id=user_id,
        system_instruction=system_instruction,
        temperature=temperature,
        staged_operations=staged_operations,
        telemetry=telemetry,
        max_output_tokens=max_output_tokens,
        fallback_model=fallback_model,
        transient_retries=transient_retries,
        patient_window_seconds=patient_window_seconds,
        force_first_tool=force_first_tool,
    )


def resume_agentic_stream(
    resumable_state: dict,
    function_response: dict,
    tool_dispatcher,
    user_id: str,
    tools: Optional[list] = None,
    temperature: float = 0.7,
    telemetry: Optional[ResponseTelemetry] = None,
    max_output_tokens: Optional[int] = None,
    fallback_model: Optional[str] = None,
    transient_retries: int = 0,
    patient_window_seconds: float = 0.0,
):
    """Lanjutkan generation yang dijeda `generate_agentic_stream` tepat di
    titik tool call yang di-pause (mis. ask_user_question).
    `resumable_state` HARUS persis nilai yang di-yield lewat penanda
    ``__paused__`` (lihat docstring `generate_agentic_stream`).
    `function_response` adalah jawaban user, dikemas jadi
    `Part.from_function_response` dengan `name` diambil dari
    `resumable_state["tool_name"]` sebelum dilanjutkan ke Gemini. Yield
    item dengan konvensi PERSIS SAMA seperti `generate_agentic_stream`
    (termasuk kemungkinan `__paused__` lagi kalau model bertanya lagi).

    `resumable_state["ask_round"]` (jumlah kali ask_user_question sudah
    di-pause untuk rangkaian tool-call ini) dibaca untuk menegakkan
    `MAX_ASK_ROUNDS` di KODE, bukan cuma lewat instruksi prompt: begitu
    batas tercapai, tool-tool di `PAUSE_TOOL_NAMES` DIHAPUS dari daftar
    `tools` yang dikirim ke Gemini sehingga model secara fisik tidak bisa
    memanggilnya lagi (bukan cuma "diminta tidak") -- jaminan ini tidak
    bergantung pada kepatuhan model kecil terhadap instruksi soft di
    prompt_builder.py.
    """

    sdk_contents = [
        types.Content.model_validate(item)
        for item in resumable_state["contents"]
    ]
    sdk_contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_function_response(
                    name=resumable_state["tool_name"],
                    response=function_response,
                )
            ],
        )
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

    yield from _run_agentic_loop(
        sdk_contents=sdk_contents,
        model=resumable_state["model"],
        tools=effective_tools,
        tool_dispatcher=tool_dispatcher,
        user_id=user_id,
        system_instruction=effective_system_instruction,
        temperature=temperature,
        staged_operations=[],
        ask_round=ask_round,
        telemetry=telemetry,
        max_output_tokens=effective_max_output_tokens,
        fallback_model=(
            fallback_model if fallback_model is not None else resumable_state.get("fallback_model")
        ),
        transient_retries=transient_retries,
        patient_window_seconds=patient_window_seconds,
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
) -> bytes:
    """
    Generate satu gambar (PNG) dari prompt teks. Mencoba `image_models()` berurutan (env `GEMINI_IMAGE_MODELS`) dan
    mengembalikan bytes gambar mentah dari model pertama yang berhasil. Bila semua gagal: `ImageGenerationError`.
    """

    failures: list[str] = []
    for index, model in enumerate(image_models()):
        try:
            return _generate_image_once(prompt, model, telemetry, fallback=index > 0)
        except Exception as exc:
            signature = _error_signature(exc)
            failures.append(f"{model}={signature}")
            logger.warning("IMAGE MODEL FAILED: model=%s error=%s", model, signature)
    raise ImageGenerationError("Semua model gambar gagal: " + ", ".join(failures))


def _generate_image_once(
    prompt: str,
    model: str,
    telemetry: Optional[ResponseTelemetry],
    fallback: bool,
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
                    parts=[types.Part.from_text(text=prompt)],
                )
            ],
            config=types.GenerateContentConfig(response_modalities=["IMAGE"]),
        )
        if telemetry and attempt_id is not None:
            telemetry.observe_generation_chunk(attempt_id, response)

        candidates = response.candidates or []
        if not candidates or candidates[0].content is None:
            raise RuntimeError("Gemini tidak mengembalikan kandidat gambar.")

        for part in candidates[0].content.parts or []:
            if part.inline_data is not None and part.inline_data.data:
                if telemetry and attempt_id is not None:
                    telemetry.finish_generation_attempt(attempt_id)
                return part.inline_data.data

        raise RuntimeError("Gemini tidak mengembalikan data gambar.")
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
        raise RuntimeError("Gemini tidak mengembalikan kandidat audio.")

    for part in candidates[0].content.parts or []:
        if part.inline_data is not None and part.inline_data.data:
            return _wrap_pcm_as_wav(part.inline_data.data)

    raise RuntimeError("Gemini tidak mengembalikan data audio.")
