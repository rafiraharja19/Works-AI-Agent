"""Pemeriksa visual teks pada jawaban akhir (Phase 206) — hanya hitungan, tanpa isi jawaban.

Dipakai `ResponseTelemetry.mark_final` agar pelanggaran batas visual teks (lebar > 80 kolom, > 32 baris, glyph di luar
daftar yang disetujui, simbol isian tanpa legenda) terlihat di log produksi dan bisa dipakai menala prompt. Tidak menulis
ulang jawaban: koreksi otomatis menambah biaya dan latensi.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

# Sama dengan daftar PHYSICAL ILLUSTRATIONS (prompt phase3-2.7.0) + laporan glyph frontend phase 203.
APPROVED_GLYPHS = frozenset(
    "─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬█▓▒░▀▄■□○●•▲▼◄►→←↑↓↔↕╱╲·×⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋"
)
LEGEND_REQUIRED_GLYPHS = frozenset("█▓▒░▀▄■□○●•")
MAX_COLUMNS = 80
MAX_LINES = 32

_FENCE_RE = re.compile(
    r"^(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*)\r?\n(?P<body>.*?)(?:\r?\n)?^(?P=fence)[ \t]*$",
    re.MULTILINE | re.DOTALL,
)
_LEGEND_RE = re.compile(r"^\s*\S{1,3}\s*=\s*\S", re.MULTILINE)


def display_width(line: str) -> int:
    """Lebar monospace: karakter lebar/fullwidth = 2 kolom, tab = sampai kelipatan 8, combining = 0."""

    width = 0
    for char in line:
        if char == "\t":
            width += 8 - width % 8
        elif unicodedata.combining(char):
            continue
        else:
            width += 2 if unicodedata.east_asian_width(char) in {"W", "F"} else 1
    return width


def measure_text_visuals(answer: str) -> dict[str, Any]:
    """Ringkasan blok ```text (tanpa label = bukan visual): jumlah, lebar/baris maks, dan hitungan pelanggaran."""

    blocks = 0
    max_columns = 0
    max_lines = 0
    over_columns = 0
    over_lines = 0
    bad_glyph_blocks = 0
    shaded_blocks = 0
    legend_missing = 0
    tab_blocks = 0
    for match in _FENCE_RE.finditer(answer or ""):
        info = match.group("info").strip().split()
        if not info or info[0].lower() != "text":
            continue
        body = match.group("body")
        lines = body.splitlines()
        columns = max((display_width(line) for line in lines), default=0)
        blocks += 1
        max_columns = max(max_columns, columns)
        max_lines = max(max_lines, len(lines))
        over_columns += columns > MAX_COLUMNS
        over_lines += len(lines) > MAX_LINES
        tab_blocks += "\t" in body
        bad = any(not (32 <= ord(char) <= 126 or char in APPROVED_GLYPHS) for char in body if char not in "\r\n\t")
        bad_glyph_blocks += bad
        needs_legend = any(char in LEGEND_REQUIRED_GLYPHS for char in body)
        shaded_blocks += needs_legend
        legend_missing += needs_legend and not _LEGEND_RE.search(body)
    return {
        "blocks": blocks,
        "max_columns": max_columns,
        "max_lines": max_lines,
        "over_80_columns": over_columns,
        "over_32_lines": over_lines,
        "bad_glyph_blocks": bad_glyph_blocks,
        "tab_blocks": tab_blocks,
        "shaded_blocks": shaded_blocks,
        "legend_missing": legend_missing,
    }
