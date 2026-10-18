"""Phase 288: pemeriksa deterministik -- apakah jawaban memenuhi kapabilitas yang diminta rencana planner.

Fungsi murni tanpa model: membandingkan teks jawaban + artifact dengan `ResponsePlan` (visual_aid, code_example, artifact_hint,
response_intent) dan mengembalikan daftar `Gap`. Tidak menilai mutu prosa. Dipakai perbaikan terarah (`capability_repair.py`) dan
telemetry.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable, Optional

_FENCE_RE = re.compile(r"^(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*)\r?\n(?P<body>.*?)^(?P=fence)[ \t]*$", re.M | re.S)
_TEXT_LANGS = {"", "text", "txt", "ascii", "plaintext"}
_BOX_CHARS_RE = re.compile(r"[┌┐└┘├┤│─▼▲►◄→←↓↑]|-->|\+--|\|\s")
_MD_TABLE_RE = re.compile(r"^\s*\|.+\|\s*\n\s*\|[\s:|-]+\|\s*$", re.M)
_CHECKLIST_RE = re.compile(r"^\s*[-*] \[[ xX]\]\s", re.M)

# Tipe artifact yang boleh dipenuhi bentuk Markdown setara.
_MARKDOWN_EQUIVALENT = {"table": "markdown_table", "progress": "checklist"}
# Hanya tipe yang bisa ditambal oleh perbaikan terarah dengan aman.
REPAIRABLE_ARTIFACTS = frozenset({"table", "chart", "quiz", "diagram", "comparison-card", "options-card", "carousel"})


@dataclass(frozen=True)
class Gap:
    code: str
    detail: str = ""

    @property
    def artifact_type(self) -> Optional[str]:
        return self.detail if self.code == "missing_artifact" else None


def _fences(text: str) -> list[tuple[str, str]]:
    return [(m.group("info").strip().split()[0].lower() if m.group("info").strip() else "", m.group("body"))
            for m in _FENCE_RE.finditer(text or "")]


def has_ascii_diagram(text: str) -> bool:
    return any(lang in _TEXT_LANGS and _BOX_CHARS_RE.search(body) for lang, body in _fences(text))


def has_code_block(text: str, language: Optional[str] = None) -> bool:
    for lang, _ in _fences(text):
        if lang in _TEXT_LANGS or lang in {"mermaid", "output", "error"}:
            continue
        if language is None or language in {"text", "none"} or lang == language or language in lang:
            return True
    return False


def has_markdown_table(text: str) -> bool:
    return bool(_MD_TABLE_RE.search(text or ""))


def check_conformance(answer: str, artifact_types: Iterable[str], plan) -> list[Gap]:
    """Celah kapabilitas wajib. Kosong bila sesuai, bila plan None, atau bila profil tidak menuntut kapabilitas."""

    if plan is None:
        return []
    if getattr(plan, "length_profile", None) == "brief" or getattr(plan, "clarify_policy", "") == "ask_first":
        return []
    text = answer or ""
    present = {str(kind) for kind in artifact_types}
    gaps: list[Gap] = []

    if getattr(plan, "visual_aid", "none") == "required" and not has_ascii_diagram(text) and "diagram" not in present:
        gaps.append(Gap("missing_ascii_diagram"))

    language = getattr(plan, "code_example", "none") or "none"
    if language != "none" and not has_code_block(text, language):
        gaps.append(Gap("missing_code_block", language))

    for kind in getattr(plan, "artifact_hint", None) or ():
        kind = str(kind)
        if kind in present:
            continue
        equivalent = _MARKDOWN_EQUIVALENT.get(kind)
        if equivalent == "markdown_table" and has_markdown_table(text):
            continue
        if equivalent == "checklist" and _CHECKLIST_RE.search(text):
            continue
        gaps.append(Gap("missing_artifact", kind))

    if (
        getattr(plan, "response_intent", "") == "comparison"
        and not has_markdown_table(text)
        and not present & {"table", "comparison-card"}
        and not any(gap.detail == "table" for gap in gaps)
    ):
        gaps.append(Gap("missing_table"))
    return gaps


def summarize(gaps: Iterable[Gap]) -> list[str]:
    return [f"{gap.code}:{gap.detail}" if gap.detail else gap.code for gap in gaps]
