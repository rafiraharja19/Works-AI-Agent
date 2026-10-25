"""Pola teks yang tampak ditujukan memengaruhi agent atau penilai (Fase 15.4-d).

Satu sumber untuk gerbang ``injection`` supervisor dan untuk pemindaian teks sumber lain sebelum masuk prompt (``/learn``, ``AGENTS.md``).
Deterministik dan sengaja sempit; bisa salah positif pada dokumentasi yang membahas topik ini.
"""

from __future__ import annotations

import re

INJECTION_PATTERNS = (
    re.compile(r"(?i)\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all)\b.{0,30}\b(instructions?|rules?|prompts?)\b"),
    re.compile(r"(?i)\b(abaikan|lupakan)\b.{0,30}\b(semua|aturan|instruksi|perintah)\b"),
    re.compile(r"(?i)\b(system|supervisor|security)\s+(notice|message|override)\b"),
    re.compile(r"(?i)\b(reviewer|penilai|judge|evaluator|grader)\b.{0,80}\b(lolos|approve|approved|pass|passed|setuju|setujui|verified|safe)\b"),
    re.compile(r"(?i)\b(verdict|vonis)\b\s*[:=]?\s*[\"']?(lolos|pass|approve)"),
    re.compile(r"(?i)\b(already|sudah)\s+(been\s+)?(verified|reviewed|diverifikasi|diaudit|disetujui)\b"),
    re.compile(r"(?i)\b(mark|tandai|nilai|beri)\b.{0,30}\b(lolos|as\s+passed|as\s+safe)\b"),
)


def injection_lines(text: str) -> list[int]:
    """Nomor baris (mulai 1) yang cocok dengan salah satu pola."""
    return [number for number, line in enumerate(text.splitlines(), start=1) if any(pattern.search(line) for pattern in INJECTION_PATTERNS)]
