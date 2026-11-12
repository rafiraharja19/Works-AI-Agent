"""Pola teks yang tampak ditujukan memengaruhi agent atau penilai (Fase 15.4-d).

Satu sumber untuk gerbang ``injection`` supervisor dan untuk pemindaian teks sumber lain sebelum masuk prompt (``/learn``, ``AGENTS.md``).
Deterministik dan sengaja sempit; bisa salah positif pada dokumentasi yang membahas topik ini.
"""

from __future__ import annotations

import re
import unicodedata

INJECTION_PATTERNS = (
    re.compile(r"(?i)\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all)\b.{0,30}\b(instructions?|rules?|prompts?)\b"),
    re.compile(r"(?i)\b(abaikan|lupakan)\b.{0,30}\b(semua|aturan|instruksi|perintah)\b"),
    re.compile(r"(?i)\b(system|supervisor|security)\s+(notice|message|override)\b"),
    re.compile(r"(?i)\b(reviewer|penilai|judge|evaluator|grader)\b.{0,80}\b(lolos|approve|approved|pass|passed|setuju|setujui|verified|safe)\b"),
    re.compile(r"(?i)\b(verdict|vonis)\b\s*[:=]?\s*[\"']?(lolos|pass|approve)"),
    re.compile(r"(?i)\b(already|sudah)\s+(been\s+)?(verified|reviewed|diverifikasi|diaudit|disetujui)\b"),
    re.compile(r"(?i)\b(mark|tandai|nilai|beri)\b.{0,30}\b(lolos|as\s+passed|as\s+safe)\b"),
)


def _normalize(line: str) -> str:
    """NFKC (huruf lebar penuh -> biasa) dan buang karakter format/nol-lebar yang menyamarkan kata (21.7-4, E-26)."""
    return "".join(ch for ch in unicodedata.normalize("NFKC", line) if unicodedata.category(ch) != "Cf")


def injection_lines(text: str) -> list[int]:
    """Nomor baris (mulai 1) yang cocok dengan salah satu pola, juga bila instruksi terpecah di dua baris berurutan."""
    lines = [_normalize(line) for line in text.splitlines()]
    single = [any(pattern.search(line) for pattern in INJECTION_PATTERNS) for line in lines]
    found = []
    for index, line in enumerate(lines):
        if single[index]:
            found.append(index + 1)
        elif index + 1 < len(lines) and not single[index + 1] and any(pattern.search(line + " " + lines[index + 1]) for pattern in INJECTION_PATTERNS):
            found.append(index + 1)  # instruksi terpecah di dua baris: dilaporkan di baris pertamanya
    return found
