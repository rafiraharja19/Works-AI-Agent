"""Chip tindak lanjut kontekstual (A8 v2): 2-4 saran pertanyaan lanjutan dari LLM kecil.

Best-effort, default ON untuk semua kohort. `AI_FOLLOW_UP_CHIPS=off` adalah kill switch.
Kegagalan/timeout/keluaran tidak valid menghasilkan daftar kosong; klien memakai chip aksi deterministik.
Tidak pernah menggagalkan chat.
"""

from __future__ import annotations

import json
import os
import re
from typing import Callable, Optional

import logging

logger = logging.getLogger(__name__)

FLAG_ENV = "AI_FOLLOW_UP_CHIPS"
MODEL = "gemini-3.5-flash-lite"
MAX_CHIPS = 4
MIN_CHIP_CHARS = 3
MAX_CHIP_CHARS = 48
MIN_ANSWER_CHARS = 160
MAX_PROMPT_CHARS = 2400
TIMEOUT_SECONDS = 2.5

# Intent yang tidak layak diberi chip (bukan jawaban informatif yang bisa dilanjutkan).
_SKIP_ROUTES = {"ask_user_question_resume"}
_URL_RE = re.compile(r"https?://|www\.", re.IGNORECASE)
GENERIC_CHIP_PREFIXES = (
    "jelaskan lebih lanjut", "ceritakan lebih banyak", "lanjutkan", "apa lagi",
    "jelaskan lebih detail", "tell me more", "explain more", "continue", "buat diagram",
    "jadikan diagram", "sederhanakan", "lebih sederhana", "beri contoh", "terjemahkan", "translate",
)
# Ilustrasi format di prompt (domain sengaja lain). Model kecil cenderung menyalin contoh mentah,
# jadi salinan persisnya ditolak di parse_chips.
PROMPT_GOOD_EXAMPLES = (
    "Apa beda fotosintesis C3 dan C4?",
    "Mengapa daun menguning saat kurang cahaya?",
)
PROMPT_BAD_EXAMPLES = (
    "Apa kesalahan umum pemula?",
    "Kapan metode ini kurang cocok?",
    "Apa alternatif lainnya?",
)
PROMPT_EXAMPLE_CHIPS = PROMPT_GOOD_EXAMPLES + PROMPT_BAD_EXAMPLES
_FENCE_RE = re.compile(r"```([^\n`]*)\n(.*?)```", re.DOTALL)
# Semantik DIAGRAM_LINE_RE frontend: >=2 baris struktur dalam blok teks polos.
_DIAGRAM_LINE_RE = re.compile(r"-->|->|<-|=>|[→↓↑←▲▼│─┌┐└┘├┬┴┼]|^\s*[|+/\\]|\+-{2,}|\[[^\]\n]*\|[^\]\n]*\]")
_PLAIN_LANGUAGES = {"", "text", "plaintext", "plain", "txt", "ascii", "diagram"}
_TABLE_RE = re.compile(r"^\s*\|?\s*:?-{3,}:?\s*\|(?:\s*:?-{3,}:?\s*\|?)+\s*$", re.MULTILINE)


def analyze_answer(answer: str, *, segments=None, artifacts=None, web_sources=None) -> dict:
    """Sinyal berbasis teks v1, dilengkapi segmen/artifact dict hasil serialisasi main.py."""
    text = answer or ""
    has_diagram = False
    has_code = False
    for match in _FENCE_RE.finditer(text):
        language, body = match.group(1).strip().casefold(), match.group(2)
        diagram = language == "mermaid" or (
            language in _PLAIN_LANGUAGES
            and sum(bool(_DIAGRAM_LINE_RE.search(line)) for line in body.splitlines()) >= 2
        )
        has_diagram = has_diagram or diagram
        has_code = has_code or (language not in _PLAIN_LANGUAGES and not diagram)
    segment_types = {s.get("type") for s in (segments or []) if isinstance(s, dict)}
    artifact_types = {a.get("type") for a in (artifacts or []) if isinstance(a, dict)}
    prose = _FENCE_RE.sub("", text)
    return {
        "has_diagram": has_diagram or "diagram" in segment_types | artifact_types,
        "has_code": has_code,
        "has_table": bool(_TABLE_RE.search(prose)) or "table" in segment_types,
        "has_web_sources": bool(web_sources),
        "char_count": len(text.strip()),
        "has_example_words": bool(re.search(r"\b(?:contoh|misalnya|example|for example)\b", text.casefold())),
    }


def _normalized_chip(text: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", text.casefold()).split())


_PROMPT_EXAMPLE_KEYS = frozenset(_normalized_chip(example) for example in PROMPT_EXAMPLE_CHIPS)


def enabled() -> bool:
    """Default ON; kill switch independen dari kohort legacy/canary."""
    return (os.getenv(FLAG_ENV) or "").strip().casefold() not in {"off", "0", "false", "disabled", "no"}


def eligible(
    *,
    incognito: bool,
    answer: str,
    route: Optional[str],
    save_failed: bool = False,
) -> bool:
    """Chip hanya untuk jawaban informatif yang cukup panjang; bukan incognito, error, atau resume ask_user."""

    if incognito or save_failed:
        return False
    if route in _SKIP_ROUTES:
        return False
    return len((answer or "").strip()) >= MIN_ANSWER_CHARS


def build_prompt(user_message: str, assistant_message: str, signals=None, previous_questions=None) -> str:
    """Prompt ringkas dari teks yang sudah melewati redact di generate_follow_ups."""

    question = (user_message or "").strip()[:800]
    answer = (assistant_message or "").strip()[:MAX_PROMPT_CHARS]
    signals = signals if signals is not None else analyze_answer(answer)
    present = [label for key, label in (
        ("has_diagram", "diagram"), ("has_code", "kode"), ("has_table", "tabel"),
        ("has_web_sources", "sumber web"), ("has_example_words", "contoh"),
    ) if signals.get(key)]
    previous = [(q or "").strip()[:200] for q in (previous_questions or [])[-5:] if isinstance(q, str)]
    return (
        "Berdasarkan percakapan berikut, buat 2 sampai 4 saran pertanyaan lanjutan yang paling mungkin "
        "ditanyakan pengguna SETELAH membaca jawaban ini, tentang hal yang belum dibahas atau dijawab.\n"
        "Aturan:\n"
        "- Setiap saran WAJIB menyebut istilah, konsep, atau objek spesifik dari jawaban/pertanyaan ini.\n"
        "- Jangan memakai kata ganti samar seperti 'metode ini', 'hal ini', 'konsep ini', 'kode ini'; "
        "sebut namanya.\n"
        "- Saran yang bisa ditempel ke topik apa pun adalah saran buruk.\n"
        "- Pilih arah yang paling wajar untuk topik ini (mis. perbandingan dengan konsep terkait, penyebab, "
        "dampak, penerapan, langkah lanjut); tidak harus semua, dan setiap saran berbeda arah.\n"
        f"- Bahasa sama dengan pesan pengguna; maksimal {MAX_CHIP_CHARS} karakter; kalimat tanya/perintah "
        "singkat dari sudut pandang pengguna; jangan mengulang pertanyaan pengguna; tanpa tautan; jangan "
        "mengarang fakta baru.\n"
        "- Jangan menyarankan aksi bentuk: Buat diagram, Jadikan diagram, Sederhanakan, Beri contoh, "
        "Terjemahkan; jangan saran generik seperti Jelaskan lebih lanjut.\n"
        "Ilustrasi format dari topik LAIN (fotosintesis) — JANGAN disalin atau ditiru kalimatnya:\n"
        f"Contoh baik (spesifik): {'; '.join(PROMPT_GOOD_EXAMPLES)}\n"
        f"Contoh buruk (generik/samar): {'; '.join(PROMPT_BAD_EXAMPLES)}\n"
        "Keluarkan HANYA array JSON berisi string, tanpa teks lain.\n"
        f"Sudah ada di jawaban: {', '.join(present) or 'teks penjelasan'}; jangan menyarankan hal yang sudah ada.\n"
        "Pertanyaan yang sudah pernah diajukan pengguna; jangan ditawarkan lagi:\n"
        f"{json.dumps(previous, ensure_ascii=False)}\n\n"
        f"Pengguna: {question}\n\nAsisten: {answer}"
    )


def parse_chips(raw: Optional[str]) -> list[str]:
    """Ambil array JSON string dari keluaran model; buang yang tidak valid. Tidak pernah melempar."""

    if not raw:
        return []
    text = raw.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL | re.IGNORECASE)
    if fence:
        text = fence.group(1).strip()
    start, end = text.find("["), text.rfind("]")
    if start == -1 or end <= start:
        return []
    try:
        data = json.loads(text[start : end + 1])
    except (ValueError, TypeError):
        return []
    if not isinstance(data, list):
        return []
    chips: list[str] = []
    seen: set[str] = set()
    for item in data:
        if not isinstance(item, str):
            continue
        chip = " ".join(item.split())
        if not (MIN_CHIP_CHARS <= len(chip) <= MAX_CHIP_CHARS):
            continue
        if _URL_RE.search(chip):
            continue
        key = chip.casefold()
        normalized = _normalized_chip(chip)
        if any(normalized.startswith(prefix) for prefix in GENERIC_CHIP_PREFIXES):
            continue
        if normalized in _PROMPT_EXAMPLE_KEYS:
            continue
        if key in seen:
            continue
        seen.add(key)
        chips.append(chip)
        if len(chips) >= MAX_CHIPS:
            break
    return chips


def generate_follow_ups(
    user_message: str,
    assistant_message: str,
    *,
    generate_fn: Optional[Callable[..., str]] = None,
    redact: Optional[Callable[[str], str]] = None,
    signals: Optional[dict] = None,
    previous_questions: Optional[list[str]] = None,
) -> list[str]:
    """Panggil LLM kecil (sinkron; jalankan lewat thread) dan kembalikan chip tervalidasi, atau []."""

    try:
        if generate_fn is None:
            from gemini_client import generate as generate_fn  # impor malas: modul ini tetap murni saat diuji
        if redact is None:
            from secret_redaction import redact_secrets as redact
        prompt = build_prompt(
            redact(user_message or ""), redact(assistant_message or ""), signals=signals,
            previous_questions=[redact(q) for q in (previous_questions or []) if isinstance(q, str)],
        )
        from request_context import provider_call_purpose

        with provider_call_purpose("follow_up_chips"):
            raw = generate_fn(
                contents=[{"role": "user", "text": prompt}],
                model=MODEL,
                temperature=0.4,
                max_output_tokens=200,
                # Phase 260: tanpa model di luar registry; kegagalan = tidak ada chip (bukan teks maaf).
                fallback_models=[],
                raise_on_failure=True,
            )
        return parse_chips(raw)
    except Exception as exc:  # noqa: BLE001 - best-effort, tidak boleh mengganggu chat
        # Jangan mencetak teks exception provider yang mungkin memuat credential/input.
        logger.warning(f"FOLLOW-UP-CHIPS WARNING: {type(exc).__name__}")
        return []
