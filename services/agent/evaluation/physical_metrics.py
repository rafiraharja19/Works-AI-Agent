"""Metrik murni ilustrasi fisik Phase 204; tanpa API atau database."""

from __future__ import annotations

import re
import unicodedata
from collections import Counter


APPROVED_GLYPHS = "─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬█▓▒░▀▄■□○●•▲▼◄►→←↑↓↔↕╱╲·×⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋"
FENCE_RE = re.compile(
    r"^(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*)\r?\n"
    r"(?P<body>.*?)(?:\r?\n)?^(?P=fence)[ \t]*$",
    re.MULTILINE | re.DOTALL,
)
LEGEND_RE = re.compile(r"^\s*\S{1,3}\s*=\s*\S", re.MULTILINE)
LEGEND_REQUIRED_GLYPHS = "█▓▒░▀▄■□○●•"
VIEW_RE = re.compile(
    r"\b(?:penampang|tampak|potongan|view|section|diagram|ilustrasi|skema)\b",
    re.IGNORECASE,
)
SCALE_RE = re.compile(r"\b(?:tidak berskala|not to scale)\b", re.IGNORECASE)


def _display_width(line: str) -> int:
    """Lebar tampilan monospace; karakter CJK/lebar dihitung dua kolom."""

    width = 0
    for char in line:
        if char == "\t":
            width += 8 - width % 8
        elif unicodedata.combining(char):
            continue
        else:
            width += 2 if unicodedata.east_asian_width(char) in {"W", "F"} else 1
    return width


def analyse_physical_answer(text: str) -> dict:
    """Periksa semua fence berlabel text; klasifikasi fisik dilakukan oleh probe.

    Blok text jawaban fisik diperiksa secara konservatif tanpa menebak isi
    diagram, agar label pandangan/legenda yang hilang tetap terdeteksi.
    """

    blocks = []
    for match in FENCE_RE.finditer(text):
        info = match.group("info").strip().split()
        if not info or info[0].lower() != "text":
            continue
        body = match.group("body")
        lines = body.splitlines()
        first_line = next((line.strip() for line in lines if line.strip()), "")
        bad_glyphs = sorted({
            char for line in lines for char in line
            if not (32 <= ord(char) <= 126 or char in APPROVED_GLYPHS)
        })
        blocks.append({
            "max_cols": max((_display_width(line) for line in lines), default=0),
            "lines": len(lines),
            "bad_glyphs": bad_glyphs,
            "has_legend": bool(LEGEND_RE.search(body)),
            # Legenda wajib hanya untuk simbol isian/bentuk; garis kotak dan panah berlabel tidak butuh legenda.
            "needs_legend": any(char in body for char in LEGEND_REQUIRED_GLYPHS),
            "has_not_to_scale": bool(SCALE_RE.search(body)),
            "has_view_label": bool(VIEW_RE.search(first_line)),
            "uses_shading": any(char in body for char in "█▓▒░"),
            "first_line": first_line,
        })
    first_lines = Counter(block["first_line"] for block in blocks if block["first_line"])
    duplicate_views = {label: count for label, count in first_lines.items() if count > 1}
    return {
        "text_blocks": len(blocks),
        "blocks": blocks,
        "max_cols": max((block["max_cols"] for block in blocks), default=0),
        "max_lines": max((block["lines"] for block in blocks), default=0),
        "bad_glyphs": sorted({char for block in blocks for char in block["bad_glyphs"]}),
        "legend_blocks": sum(block["has_legend"] for block in blocks),
        "not_to_scale_blocks": sum(block["has_not_to_scale"] for block in blocks),
        "view_label_blocks": sum(block["has_view_label"] for block in blocks),
        "shaded_blocks": sum(block["uses_shading"] for block in blocks),
        "duplicate_view_blocks": sum(count - 1 for count in duplicate_views.values()),
        "duplicate_views": duplicate_views,
    }
