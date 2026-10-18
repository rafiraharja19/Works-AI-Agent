"""Metrik murni untuk mengukur visual teks (fenced ```text / artifact diagram) pada jawaban AI (Phase 155).

Tidak memanggil API/DB sehingga bisa diuji unit. Dipakai `visual_probe.py`.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

FENCE_RE = re.compile(r"```([\w+-]*)[ \t]*\n(.*?)\n?```", re.S)
VISUAL_LANGS = {"", "text", "plaintext", "txt", "ascii", "diagram"}
# Penanda struktur: panah, kotak, garis pohon/konektor.
# Termasuk konektor pohon yang digambar dengan / \ | di awal baris dan label berbentuk [a | b].
GLYPH_RE = re.compile(
    r"-->|->|<-|=>|[→↓↑←▲▼│─┌┐└┘├┬┴┼]|^\s*[|+/\\]|\+-{2,}|\|\s*$|\[[^\]\n]*\|[^\]\n]*\]", re.M
)
EDGE_CHARS = "|│+┐┘┤║╗╝"
START_CHARS = "|│+┌└├║╔╚"
ALLOWED_GLYPHS = set("─│┌┐└┘├┤┬┴┼→↓↑←▲▼")
TABLE_SEPARATOR_RE = re.compile(r"^[-=+| ]{5,}$")
DIAGRAM_ARTIFACT_RE = re.compile(r'"(?:artifact_type|type)"\s*:\s*"diagram"')

# Maks visual (blok teks + artifact diagram) per jawaban sejak Phase 180 (dulu 2).
MAX_VISUALS_PER_ANSWER = 4

# Ambang gerbang (lihat .orchestration/phase-155.md; direvisi Phase 180)
THRESHOLDS = {
    "concept_visual_rate_min": 0.75,
    "exception_leak_max": 0,
    "code_extra_visual_max": 0,
    "concept_artifact_leak_max": 0,
    "explicit_artifact_rate_min": 0.66,
    "width_le_80_min": 0.90,
    "width_le_70_min": 0.70,
    "misaligned_max": 0.10,
    "answers_over_limit_max": 0,
    "lines_le_32_min": 0.90,
    "sections_over_1_share_max": 0.25,
    "not_at_end_min": 0.80,
    # Kualitas (ditambahkan setelah pembacaan manual Phase 155 attempt 1)
    "table_like_max": 0.05,
    "off_set_glyph_max": 0.10,
}


def display_width(text: str) -> int:
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in text)


@dataclass
class Block:
    lang: str
    lines: int
    max_width: int
    is_visual: bool
    misaligned: bool
    at_end: bool
    section: int
    table_like: bool = False
    off_set_glyphs: bool = False


@dataclass
class AnswerMetrics:
    blocks: list[Block] = field(default_factory=list)
    diagram_artifacts: int = 0

    @property
    def visual_blocks(self) -> list[Block]:
        return [b for b in self.blocks if b.is_visual]

    @property
    def visual_count(self) -> int:
        return len(self.visual_blocks) + self.diagram_artifacts

    @property
    def max_visuals_in_section(self) -> int:
        counts: dict[int, int] = {}
        for block in self.visual_blocks:
            counts[block.section] = counts.get(block.section, 0) + 1
        return max(counts.values(), default=0)


def is_table_like(lines: list[str]) -> bool:
    """Tabel nilai yang digambar di block teks (seharusnya tabel Markdown): baris pertama berkolom, baris kedua pemisah."""

    if len(lines) < 3:
        return False
    first, second = lines[0], lines[1].strip()
    # Konektor pohon/kotak diawali "+"; pemisah tabel diawali "-", "=" atau "|".
    return (
        "|" in first.strip()[1:]
        and not second.startswith("+")
        and TABLE_SEPARATOR_RE.match(second) is not None
    )


def has_off_set_glyphs(body: str) -> bool:
    return any(
        ord(ch) > 127 and ch not in ALLOWED_GLYPHS and not unicodedata.category(ch).startswith("L")
        for ch in body
    )


UNICODE_CORNERS = "┌┐└┘"
_EDGE_CONTINUES = set("│┤├┼┬┴")


def _unicode_edge_broken(lines: list[str], top: str, bottom: str) -> bool:
    """Kotak box-drawing: dari sudut atas (top) tepi harus lurus ke bawah sampai sudut bawah (bottom) pada kolom yang sama.

    Benar untuk kotak berdampingan (lebar baris boleh berbeda), salah bila tepi bergeser/putus.
    """

    for r, line in enumerate(lines):
        for c, ch in enumerate(line):
            if ch != top:
                continue
            for below in lines[r + 1 :]:
                cell = below[c] if c < len(below) else " "
                if cell == bottom:
                    break
                if cell not in _EDGE_CONTINUES:
                    return True
            else:
                return True
    return False


def has_misaligned_boxes(lines: list[str]) -> bool:
    """Box-drawing Unicode: tepi kiri/kanan tiap kotak lurus. ASCII (+ - |): grup baris berurutan yang diawali DAN
    diakhiri karakter tepi harus sama lebar."""

    if any(ch in UNICODE_CORNERS for line in lines for ch in line):
        return _unicode_edge_broken(lines, "┐", "┘") or _unicode_edge_broken(lines, "┌", "└")
    group: list[int] = []
    for raw in lines + [""]:
        line = raw.rstrip()
        stripped = line.lstrip()
        if stripped and stripped[0] in START_CHARS and stripped[-1] in EDGE_CHARS and len(stripped) > 2:
            group.append(display_width(line))
            continue
        if len(group) >= 2 and len(set(group)) > 1:
            return True
        group = []
    return False


def analyse_text(text: str, extra_frames_json: str = "") -> AnswerMetrics:
    metrics = AnswerMetrics()
    metrics.diagram_artifacts = len(DIAGRAM_ARTIFACT_RE.findall(extra_frames_json)) + len(
        re.findall(r'<artifact\s+type="diagram"', text)
    )
    section = 0
    cursor = 0
    for match in FENCE_RE.finditer(text):
        section += len(re.findall(r"^#{1,6}\s", text[cursor : match.start()], re.M))
        cursor = match.start()
        lang, body = match.group(1).lower(), match.group(2)
        lines = body.split("\n")
        is_visual = lang in VISUAL_LANGS and GLYPH_RE.search(body) is not None
        after = text[match.end() :].strip()
        metrics.blocks.append(
            Block(
                lang=lang or "(none)",
                lines=len(lines),
                max_width=max((display_width(line) for line in lines), default=0),
                is_visual=is_visual,
                misaligned=has_misaligned_boxes(lines) if is_visual else False,
                at_end=len(after) < 40,
                section=section,
                table_like=is_visual and is_table_like(lines),
                off_set_glyphs=is_visual and has_off_set_glyphs(body),
            )
        )
    return metrics


def _share(numerator: int, denominator: int) -> float:
    return numerator / denominator if denominator else 1.0


def evaluate(records: list[dict]) -> dict:
    """records: [{group, metrics: AnswerMetrics}] -> angka agregat + lulus/gagal per kriteria."""

    concept = [r for r in records if r["group"] == "concept"]
    exception = [r for r in records if r["group"] == "exception"]
    code = [r for r in records if r["group"] == "code"]
    explicit = [r for r in records if r["group"] == "explicit"]
    visual_blocks = [b for r in records for b in r["metrics"].visual_blocks]
    answers_with_visual = [r for r in records if r["metrics"].visual_count > 0]

    numbers = {
        "concept_runs": len(concept),
        "concept_visual_rate": _share(sum(1 for r in concept if r["metrics"].visual_count > 0), len(concept)),
        "explicit_artifact_rate": _share(sum(1 for r in explicit if r["metrics"].diagram_artifacts > 0), len(explicit)),
        "concept_artifact_leaks": sum(1 for r in concept if r["metrics"].diagram_artifacts > 0),
        "exception_runs": len(exception),
        "exception_leaks": sum(1 for r in exception if r["metrics"].visual_count > 0),
        "code_extra_visuals": sum(1 for r in code if r["metrics"].visual_count > 0),
        "visual_blocks": len(visual_blocks),
        "width_le_80": _share(sum(1 for b in visual_blocks if b.max_width <= 80), len(visual_blocks)),
        "width_le_70": _share(sum(1 for b in visual_blocks if b.max_width <= 70), len(visual_blocks)),
        "misaligned": _share(sum(1 for b in visual_blocks if b.misaligned), len(visual_blocks)) if visual_blocks else 0.0,
        "answers_over_limit": sum(1 for r in records if r["metrics"].visual_count > MAX_VISUALS_PER_ANSWER),
        "lines_le_32": _share(sum(1 for b in visual_blocks if b.lines <= 32), len(visual_blocks)),
        "sections_over_1_share": _share(
            sum(1 for r in answers_with_visual if r["metrics"].max_visuals_in_section > 1), len(answers_with_visual)
        )
        if answers_with_visual
        else 0.0,
        "not_at_end": _share(sum(1 for b in visual_blocks if not b.at_end), len(visual_blocks)),
        "table_like": _share(sum(1 for b in visual_blocks if b.table_like), len(visual_blocks)) if visual_blocks else 0.0,
        "off_set_glyphs": _share(sum(1 for b in visual_blocks if b.off_set_glyphs), len(visual_blocks)) if visual_blocks else 0.0,
    }
    t = THRESHOLDS
    checks = {
        "concept_visual_rate": numbers["concept_visual_rate"] >= t["concept_visual_rate_min"],
        "exception_leaks": numbers["exception_leaks"] <= t["exception_leak_max"],
        "explicit_artifact_rate": numbers["explicit_artifact_rate"] >= t["explicit_artifact_rate_min"],
        "concept_artifact_leaks": numbers["concept_artifact_leaks"] <= t["concept_artifact_leak_max"],
        "code_extra_visuals": numbers["code_extra_visuals"] <= t["code_extra_visual_max"],
        "width_le_80": numbers["width_le_80"] >= t["width_le_80_min"],
        "width_le_70": numbers["width_le_70"] >= t["width_le_70_min"],
        "misaligned": numbers["misaligned"] <= t["misaligned_max"],
        "answers_over_limit": numbers["answers_over_limit"] <= t["answers_over_limit_max"],
        "lines_le_32": numbers["lines_le_32"] >= t["lines_le_32_min"],
        "sections_over_1_share": numbers["sections_over_1_share"] <= t["sections_over_1_share_max"],
        "not_at_end": numbers["not_at_end"] >= t["not_at_end_min"],
        "table_like": numbers["table_like"] <= t["table_like_max"],
        "off_set_glyphs": numbers["off_set_glyphs"] <= t["off_set_glyph_max"],
    }
    return {"numbers": numbers, "checks": checks, "passed": all(checks.values())}
