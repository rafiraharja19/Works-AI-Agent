"""TaskProfile dan profil respons (compact/standard/deep) untuk routing berbasis bukti.

Routing tidak lagi ditentukan panjang teks. Profil tugas dibentuk dari sinyal yang
sama dengan planner respons (risiko, currentness, kalkulasi, berkas, ambiguitas,
permintaan ringkas/rinci), lalu dipetakan ke salah satu kelas tugas Phase 4 dan
ke profil respons. Panjang teks hanya ikut memengaruhi profil respons (lewat
``complexity`` dari router) setelah sinyal lain menentukan kelas.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

from model_registry import PROFILE_COMPACT, PROFILE_DEEP, PROFILE_STANDARD
from response_planner import (
    _BRIEF_TERMS,
    _DETAILED_TERMS,
    _INTENT_PATTERNS,
    _UNDERSPECIFIED_REQUEST_RE,
    _RICH_DETAIL_RE,
    _ambiguity_strategy,
    _contains_any,
    _currentness,
    _output_mode,
    _requires_calculation,
    _risk_groups,
    _split_explicit_parts,
    rich_brief_requested,
)


# Sinyal konflik sumber/instruksi: dua dokumen, "konflik", instruksi baru yang menimpa, dsb.
_CONFLICT_CUE_RE = re.compile(
    r"\b(?:dua|kedua|2)\s+(?:dokumen|file|berkas|sumber)\b"
    r"|\b(?:konflik|bertentangan|berbeda|selisih)\b[^.?!\n]{0,40}\b(?:dokumen|file|sumber|versi|aturan)\b"
    r"|\botomatis\s+pakai\b|\bpakai\s+yang\s+terbaru\b"
    r"|\btadi\s+saya\s+minta\b|\buntuk\s+jawaban\s+ini\s+(?:saja|cukup)\b",
    re.IGNORECASE,
)
_LONG_OUTPUT_RE = re.compile(
    r"\b(?:sekitar\s+)?\d[\d.]*\s*kata\b|\b(?:analisis|laporan|esai|artikel)\s+(?:yang\s+)?panjang\b"
    r"|\bpanjang\s+(?:dan\s+)?(?:mendalam|lengkap)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class TaskProfile:
    task_class: str
    complexity: str
    risk: str
    currentness: str
    has_file: bool
    file_count: int
    calculation: bool
    output_mode: str
    ambiguity: str
    brevity: str  # brief | standard | detailed
    subquestions: int
    reasons: tuple[str, ...] = field(default_factory=tuple)


_COMPLEX_INTENTS = {"comparison", "analysis", "tutorial", "code", "recommendation", "planning"}


def _looks_complex(message: str) -> bool:
    """Tugas pendek tetap dianggap kompleks bila jenisnya membandingkan/menganalisis/dst.
    (panjang teks bukan satu-satunya sinyal)."""

    for name, patterns in _INTENT_PATTERNS:
        if name in _COMPLEX_INTENTS and any(re.search(p, message, re.IGNORECASE) for p in patterns):
            return True
    return False


def _brevity(message: str, complexity: str, subquestions: int, prefers_brief: bool = False, intent: str = "") -> str:
    if _contains_any(message, _BRIEF_TERMS):
        return "brief"
    if _contains_any(message, _DETAILED_TERMS) or _LONG_OUTPUT_RE.search(message):
        return "detailed"
    # Obrolan santai dan kebiasaan ringkas terpelajar (Phase 145) = singkat; selain itu default lengkap berlapis.
    if intent == "CASUAL_CHAT" or prefers_brief:
        return "brief"
    if complexity.upper() == "HIGH" or subquestions >= 3:
        return "detailed"
    return "standard"


def build_task_profile(
    message: str,
    intent: str,
    complexity: str,
    has_file: bool = False,
    file_count: int = 0,
    prefers_brief: bool = False,
) -> TaskProfile:
    text = message or ""
    groups = _risk_groups(text)
    subquestions = len(_split_explicit_parts(text)) if text.strip() else 1
    calc = _requires_calculation(text)
    mode = _output_mode(text)
    ambiguity = _ambiguity_strategy(text, mode)
    current = _currentness(text)
    risk = "high" if groups else ("medium" if calc or subquestions >= 2 else "low")
    brevity = _brevity(text, complexity, subquestions, prefers_brief, intent)

    reasons: list[str] = []
    if groups:
        task_class = "high_risk"
        reasons.append("risiko=" + ",".join(sorted(groups)))
    elif current == "current_required" and not has_file:
        # Dengan berkas, jawaban bersumber dari berkas itu; sinyal "aturan/kebijakan" tidak otomatis web.
        task_class = "current_web"
        reasons.append("butuh informasi terkini")
    elif (
        file_count >= 2
        or ambiguity != "state_material_assumption_if_needed"
        or bool(_UNDERSPECIFIED_REQUEST_RE.match(text))
        or bool(_CONFLICT_CUE_RE.search(text))
    ):
        task_class = "multi_source_ambiguity"
        if file_count >= 2:
            reasons.append(f"{file_count} berkas")
        if ambiguity != "state_material_assumption_if_needed":
            reasons.append(f"ambiguitas={ambiguity}")
        if _UNDERSPECIFIED_REQUEST_RE.match(text):
            reasons.append("permintaan kurang spesifik")
        if _CONFLICT_CUE_RE.search(text):
            reasons.append("sinyal konflik sumber/instruksi")
    elif calc:
        # Kalkulasi mengalahkan berkas: hanya 3.1 layak untuk calculation, dan 3.1 juga layak
        # untuk file_extraction, sehingga irisan kedua kelas adalah 3.1.
        task_class = "calculation"
        reasons.append("butuh kalkulasi" + (" atas berkas" if has_file else ""))
    elif has_file or intent == "FILE_ANALYSIS":
        task_class = "file_extraction"
        reasons.append("ada berkas")
    elif mode in {"document", "interactive_artifact"} or _LONG_OUTPUT_RE.search(text):
        task_class = "long_format_artifact"
        reasons.append(f"output={mode}" if mode != "chat" else "output panjang diminta")
    elif brevity == "detailed" or complexity.upper() == "HIGH" or subquestions >= 3 or _looks_complex(text):
        task_class = "complex_stable"
        reasons.append("kompleks/rinci")
    else:
        task_class = "simple_stable"
        reasons.append("sederhana")

    return TaskProfile(
        task_class=task_class,
        complexity=complexity,
        risk=risk,
        currentness=current,
        has_file=has_file,
        file_count=file_count,
        calculation=calc,
        output_mode=mode,
        ambiguity=ambiguity,
        brevity=brevity,
        subquestions=subquestions,
        reasons=tuple(reasons),
    )


def select_response_profile(profile: TaskProfile) -> str:
    """compact HANYA untuk brevity brief (permintaan ringkas eksplisit, chip penyederhanaan, obrolan santai,
    kebiasaan ringkas terpelajar); deep untuk kompleks, rinci eksplisit, multi-berkas, atau output panjang;
    sisanya standard (jawaban lengkap berlapis, Phase 144). Risiko tinggi tidak pernah compact."""

    if profile.risk == "high":
        return PROFILE_DEEP if profile.brevity == "detailed" else PROFILE_STANDARD
    if profile.brevity == "brief":
        return PROFILE_COMPACT
    if (
        profile.brevity == "detailed"
        or profile.file_count >= 2
        or profile.task_class in {"complex_stable", "long_format_artifact"}
    ):
        return PROFILE_DEEP
    return PROFILE_STANDARD


# 31c.4 (ADR 31c 2.4): gaya jawaban. Nilai = ``bot_teams.VALID_STYLES``: short (Ringkas), balanced (Seimbang), detailed (Lengkap).
_STYLE_BY_ACCOUNT_LENGTH = {"terse": "short", "brief": "short", "standard": "balanced", "detailed": "detailed"}


def account_length() -> Optional[str]:
    """Nilai Settings > Chat "Answer length"; ``None`` bila belum diisi, fitur preferensi mati, atau gagal dibaca."""

    try:
        from account_memory import AccountMemory, enabled

        return AccountMemory().active_values().get("response_length") if enabled() else None
    except Exception:  # noqa: BLE001 - preferensi tidak boleh menjatuhkan chat
        return None


def resolve_answer_style(
    message: str = "",
    *,
    bot_style: Optional[str] = None,
    team_style: Optional[str] = None,
    account_length: Optional[str] = None,
) -> str:
    """Satu resolver: permintaan di pesan ini > Bot > Team > "Answer length" > Seimbang.
    Team ``balanced`` adalah bawaan kolom, artinya "ikuti setelan saya" (K-7)."""

    if rich_brief_requested(message):
        return "short"
    if _RICH_DETAIL_RE.search(message):
        return "detailed"
    if bot_style:
        return bot_style
    if team_style and team_style != "balanced":
        return team_style
    return _STYLE_BY_ACCOUNT_LENGTH.get(account_length or "", "balanced")
