"""Sanitasi + validasi argumen tool ask_user_question sebelum dikirim ke klien (Phase 151).

Argumen function_call dari model TIDAK bisa dipercaya: uji live menunjukkan model kadang mengisi ``questions`` dengan
objek berbentuk opsi (tanpa ``question``/``options``) atau daftar kosong. Klien lalu menampilkan kartu kosong atau crash.
Modul ini murni (tanpa jaringan) agar mudah dites.
"""

from __future__ import annotations

import re
from typing import Any, Optional

from pydantic import ValidationError

import approval_card
from schemas import AskUserQuestionArgs

HEADER_MAX = 12
MIN_QUESTION_CHARS = 3
OPTIONS_MAX = 4
# Opsi "pakai asumsi wajar / lewati" (Phase 280A) harus selamat saat opsi dipangkas ke OPTIONS_MAX.
_ASSUMPTION_RE = re.compile(r"\b(?:asumsi|lewati|skip|assumption)\b", re.IGNORECASE)


def _trim_options(options: list) -> list:
    """Pangkas ke OPTIONS_MAX; opsi asumsi/lewati dipertahankan di posisi terakhir bila ada."""

    if len(options) <= OPTIONS_MAX:
        return options
    assumption = next(
        (o for o in options if isinstance(o, dict) and isinstance(o.get("label"), str) and _ASSUMPTION_RE.search(o["label"])),
        None,
    )
    if assumption is None:
        return options[:OPTIONS_MAX]
    others = [o for o in options if o is not assumption][: OPTIONS_MAX - 1]
    return others + [assumption]

CORRECT_SHAPE = (
    'Bentuk yang benar: {"questions": [{"question": "<teks pertanyaan lengkap>", "header": "<maks 12 karakter>", '
    '"multiSelect": false, "options": [{"label": "...", "description": "..."}, {"label": "...", "description": "..."}]}]}. '
    'Untuk jawaban bebas pakai "input_type" ("text" | "number" | "date") tanpa "options". Tiap elemen "questions" adalah SATU '
    'PERTANYAAN yang berisi "question" dan "options"; jangan menaruh opsi langsung di dalam "questions".'
)


def sanitize_ask_args(args: Any) -> dict:
    """Salinan args: header dipotong ke 12 karakter, teks pertanyaan di-strip, opsi dipangkas ke 4 (opsi asumsi dipertahankan)."""

    if not isinstance(args, dict):
        return {}
    cleaned = dict(args)
    questions = args.get("questions")
    if isinstance(questions, list):
        fixed = []
        for item in questions:
            if isinstance(item, dict):
                item = dict(item)
                if isinstance(item.get("header"), str):
                    item["header"] = item["header"].strip()[:HEADER_MAX]
                if isinstance(item.get("question"), str):
                    item["question"] = item["question"].strip()
                if isinstance(item.get("options"), list):
                    item["options"] = _trim_options(item["options"])
            fixed.append(item)
        cleaned["questions"] = fixed
    return cleaned


# Field yang hanya boleh diisi sistem (kartu izin/rencana); isian model dibuang agar pertanyaan model tidak bisa menyamar sebagai kartu izin.
_SYSTEM_ITEM_KEYS = ("kind", "summary", "tool", "target", "reason", "expires_at", "detail", "diff", "url", "connect", "tainted_by", "desktop_only")


def sanitize_model_ask_args(args: Any) -> dict:
    """``sanitize_ask_args`` untuk argumen dari MODEL: field sistem dibuang, ``kind`` = ``question``, tiap opsi diberi ``id`` unik."""
    cleaned = sanitize_ask_args(args)
    questions = cleaned.get("questions")
    if isinstance(questions, list):
        fixed = []
        for item in questions:
            if isinstance(item, dict):
                item = {key: value for key, value in item.items() if key not in _SYSTEM_ITEM_KEYS}
                item["kind"] = approval_card.KIND_QUESTION
                if isinstance(item.get("options"), list):
                    item["options"] = [
                        {key: value for key, value in option.items() if key != "tone" or value in approval_card.TONES} if isinstance(option, dict) else option
                        for option in approval_card.with_option_ids(item["options"])
                    ]
            fixed.append(item)
        cleaned["questions"] = fixed
    return cleaned


def validate_ask_args(args: Any) -> Optional[str]:
    """Pesan galat (untuk dikirim balik ke model) bila args tidak layak ditampilkan; None bila valid."""

    if not isinstance(args, dict) or not isinstance(args.get("questions"), list) or not args["questions"]:
        return "Argumen 'questions' kosong atau bukan daftar. " + CORRECT_SHAPE
    try:
        parsed = AskUserQuestionArgs.model_validate(args)
    except ValidationError as exc:
        first = exc.errors()[0]
        location = ".".join(str(part) for part in first.get("loc", ()))
        return f"Argumen tidak valid di '{location}': {first.get('msg')}. " + CORRECT_SHAPE
    for index, item in enumerate(parsed.questions, start=1):
        if len(item.question.strip()) < MIN_QUESTION_CHARS:
            return f"Pertanyaan ke-{index} tidak punya teks 'question'. " + CORRECT_SHAPE
        if item.input_type is None and any(not option.label.strip() for option in item.options):
            return f"Pertanyaan ke-{index} punya opsi tanpa 'label'. " + CORRECT_SHAPE
    return None
