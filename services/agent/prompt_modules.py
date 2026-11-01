"""Phase 286: perakitan prompt dinamis -- hanya aturan yang relevan untuk giliran ini.

Instruksi dinamis `rich` (±37.700 karakter, 68% di antaranya katalog 20 tipe artifact) sebelumnya dikirim utuh di setiap giliran.
Modul ini memecah teks yang SAMA (tanpa salinan kedua; satu sumber kebenaran di `prompt_builder.RICH_DYNAMIC_SYSTEM_INSTRUCTION`)
menjadi modul bernama, lalu memilih modul inti + modul yang dipicu `ResponsePlan` dan permintaan eksplisit pengguna. Pemecahan
bersifat lossless: gabungan semua modul sama persis dengan teks aslinya (diuji). `AI_PROMPT_ASSEMBLY=static` mengembalikan
perilaku lama (seluruh teks).
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from functools import lru_cache

ASSEMBLY_ENV = "AI_PROMPT_ASSEMBLY"

# Modul yang selalu dikirim: aturan umum artifact, larangan keselamatan, dan panduan callout (kecil).
CORE_MODULES = ("artifact.preamble", "artifact.action", "artifact.closing", "text.callout")

_SECTION_HEADS = (
    ("code.blocks", r"^CODE BLOCKS\n"),
    ("visual.physical", r"^PHYSICAL ILLUSTRATIONS\n"),
    ("visual.explanation", r"^VISUAL EXPLANATION"),
    ("artifact.preamble", r"^ARTIFACT PROTOCOLS\n"),
)
_ENTRY_RE = re.compile(r"(?m)^\d{1,2}\. ([A-Z][A-Z_-]+) --")
_CLOSING_RE = re.compile(r"(?m)^Kalau tidak ada tipe yang cocok dengan permintaan pengguna")
_CALLOUT_RE = re.compile(r"(?m)^CALLOUT DALAM TEKS JAWABAN")

# Permintaan eksplisit pengguna -> tipe artifact (selain artifact_hint dari planner).
_EXPLICIT_ARTIFACT_PATTERNS: tuple[tuple[str, str], ...] = (
    ("table", r"\btabel\b|(?<!create )(?<!alter )(?<!drop )(?<!from )\btable\b"),  # "create table" = SQL, bukan permintaan tabel (21.7-5b, D3-06)
    ("chart", r"\bgrafik\b|\bchart\b|\bdiagram batang\b|\bpie (?:chart|diagram)\b|\bdiagram pie\b|\b(?:bar|line|pie) graph\b|\bvisualisasi data\b"),
    ("parametric-chart", r"\bgrafik fungsi\b|\bkurva\b|\bplot\b(?! (?:twist|hole|armor|device))|\by\s*=|\bf\(x\)"),
    ("diagram", r"\bdiagram\b|\bmermaid\b|\bflowchart\b|\bmind ?map\b|\bpohon keputusan\b|\bdecision tree\b"),
    ("document", r"\bdokumen\b|\bdocx\b|\bword\b|\bpdf\b|\bunduh\b|\bdownload\b"),
    ("web-app", r"\bkalkulator\b|\bcalculator\b|\bsimulasi\b|\bsimulation\b|\bwidget\b|\binteraktif\b|\binteractive\b|\bgame\b|\btimer\b"),
    ("quiz", r"\bkuis\b|\bquiz\b|\blatihan soal\b|\bsoal latihan\b|\btes pemahaman\b"),
    ("recipe", r"\bresep\b|\brecipe\b|\bmasak\w*\b"),
    ("carousel", r"\bcarousel\b|\blangkah demi langkah\b|\btutorial\b|\bpanduan\b"),
    ("featured-card", r"\brekomendasi\w*\b|\bsarankan\b|\bpilihkan\b|\bterbaik\b"),
    ("recommendation-carousel", r"\brekomendasi\w*\b"),
    ("comparison-card", r"\bbandingkan\b|\bperbandingan\b|\bcompare\b|\bcomparison\b|\bversus\b|\bvs\.?\b"),
    ("options-card", r"\bpilihan\b|\bopsi\b|\bpendekatan\b|\balternatif\b"),
    ("kpi-card", r"\bkpi\b|\bmetrik\b|\bringkasan angka\b"),
    ("progress", r"\bprogres\w*\b|\bprogress\b"),
    ("status", r"(?<!git )\bstatus\b"),
)
_EXPLICIT_VISUAL_RE = re.compile(r"\bascii\b|\bdiagram\b|\balur\b|\bflow\b|\bskema\b|\bgambarkan\b|\bvisual\w*\b", re.I)
_CODE_SIGNAL_RE = re.compile(r"```|\bkode\b|\bcode\b|\bscript\b|\bskrip\b|\bfungsi\b|\bfunction\b|\berror\b", re.I)


@dataclass(frozen=True)
class AssembledInstruction:
    text: str
    modules: tuple[str, ...]


def assembly_mode() -> str:
    value = os.getenv(ASSEMBLY_ENV, "dynamic").strip().lower()
    return "static" if value == "static" else "dynamic"


def _artifact_key(name: str) -> str:
    return "artifact." + name.lower().replace("_", "-")


@lru_cache(maxsize=4)
def split_modules(text: str) -> tuple[tuple[str, str], ...]:
    """Pecah instruksi dinamis menjadi (kunci, teks) berurutan; penggabungan semua teks == `text`."""

    cuts: list[tuple[int, str]] = []
    for key, pattern in _SECTION_HEADS:
        match = re.search(pattern, text, re.M)
        if match is None:
            raise ValueError(f"bagian prompt tidak ditemukan: {key}")
        cuts.append((match.start(), key))
    artifact_start = dict((key, pos) for pos, key in cuts)["artifact.preamble"]
    artifact_text = text[artifact_start:]
    for match in _ENTRY_RE.finditer(artifact_text):
        cuts.append((artifact_start + match.start(), _artifact_key(match.group(1))))
    for key, pattern in (("artifact.closing", _CLOSING_RE), ("text.callout", _CALLOUT_RE)):
        match = pattern.search(artifact_text)
        if match is None:
            raise ValueError(f"bagian prompt tidak ditemukan: {key}")
        cuts.append((artifact_start + match.start(), key))
    cuts.sort()
    if cuts[0][0] != 0:
        cuts.insert(0, (0, "prefix"))
    parts = []
    for index, (position, key) in enumerate(cuts):
        end = cuts[index + 1][0] if index + 1 < len(cuts) else len(text)
        parts.append((key, text[position:end]))
    return tuple(parts)


def tool_artifact_kinds(plan, message: str) -> list[str]:
    """Phase 287: tipe artifact yang dipicu plan atau diminta eksplisit (urutan stabil) -- petunjuk prompt (21.4: bukan lagi gerbang tool)."""

    hints = [str(item) for item in (getattr(plan, "artifact_hint", None) or ())]
    return list(dict.fromkeys(hints + sorted(_explicit_artifacts(message))))


def render_tool_kinds(plan, message: str) -> list[str]:
    """21.4 (AB-03-08): tipe yang ditawarkan sebagai tool render. Semua tipe yang didukung (tool bersifat non-destruktif;
    modelnya yang memutuskan dari maksud), petunjuk plan/permintaan di depan. Giliran singkat atau santai tidak mendapat tool."""

    from artifact_tools import TOOL_BY_TYPE

    if getattr(plan, "length_profile", "") == "brief" or getattr(plan, "response_intent", "") == "casual":
        return []
    return list(dict.fromkeys([*tool_artifact_kinds(plan, message), *TOOL_BY_TYPE]))


def _explicit_artifacts(message: str) -> set[str]:
    from response_planner import strip_code_payload

    lowered = strip_code_payload(message or "").lower()  # blok kode tidak ikut dipindai (21.7-5b, D3-06)
    return {kind for kind, pattern in _EXPLICIT_ARTIFACT_PATTERNS if re.search(pattern, lowered)}


def select_modules(
    plan,
    message: str,
    *,
    has_file: bool = False,
    physical_aid: bool = False,
) -> set[str]:
    """Kunci modul untuk giliran ini. Lebih baik sedikit berlebih daripada aturan kunci hilang."""

    selected = set(CORE_MODULES)
    hints = {str(item) for item in (getattr(plan, "artifact_hint", None) or ())}
    for kind in hints | _explicit_artifacts(message):
        selected.add(_artifact_key(kind))
    if has_file and not (message or "").strip():
        selected.add("artifact.suggestions")
    if getattr(plan, "clarify_policy", "never") == "ask_first":
        selected.add("artifact.ask-user-question")

    length = getattr(plan, "length_profile", None) or getattr(plan, "detail_profile", "standard")
    if (
        getattr(plan, "visual_aid", "none") == "required"
        or length in {"detailed", "exhaustive"}
        or _EXPLICIT_VISUAL_RE.search(message or "")
        or "diagram" in hints
    ):
        selected.add("visual.explanation")
    if physical_aid:
        selected.update({"visual.physical", "visual.explanation"})
    if (
        getattr(plan, "code_example", "none") not in {"none", "", None}
        or getattr(plan, "response_intent", "") in {"code", "debugging"}
        or _CODE_SIGNAL_RE.search(message or "")
        or "web-app" in hints
    ):
        selected.add("code.blocks")
    return selected


def turn_plan_block(plan, *, ask_user_available: bool = True) -> str:
    """Perintah positif bernomor dari rencana planner, diletakkan paling depan agar menonjol."""

    items: list[str] = []
    if getattr(plan, "clarify_policy", "") == "ask_first":
        if ask_user_available:
            items.append("Tanyakan parameter yang kurang lewat tool ask_user_question (maksimal 4 opsi per pertanyaan, salah satunya "
                         "'Pakai asumsi wajar / lewati'), lalu berhenti tanpa menulis jawaban.")
        else:
            # AB-03-11: tool tidak tersedia -> jangan menyuruh memanggilnya; pakai pertanyaan teks.
            items.append("Tool ask_user_question TIDAK tersedia giliran ini. Ajukan satu atau dua pertanyaan singkat sebagai teks untuk "
                         "parameter yang kurang dan tawarkan asumsi wajar sebagai bawaan, lalu berhenti tanpa menulis jawaban penuh.")
    else:
        if getattr(plan, "visual_aid", "none") == "required":
            items.append("Sertakan satu diagram ASCII dalam blok ```text untuk alur/hubungan utama, dekat penjelasannya.")
        elif "diagram" in {str(item) for item in (getattr(plan, "artifact_hint", None) or ())}:
            items.append("Sertakan satu diagram untuk alur/hubungan utama, dekat penjelasannya.")
        language = getattr(plan, "code_example", "none")
        if language and language != "none":
            items.append(f"Sertakan contoh yang bisa disalin dalam code block berlabel `{language}`.")
        from artifact_tools import TOOL_BY_TYPE, enabled as artifact_tools_enabled

        tools_on = artifact_tools_enabled()
        for kind in getattr(plan, "artifact_hint", None) or ():
            if tools_on and kind in TOOL_BY_TYPE:
                items.append(f"Sertakan artifact `{kind}` dengan memanggil tool `{TOOL_BY_TYPE[kind]}`.")
            else:
                items.append(f"Sertakan artifact `{kind}` sesuai spesifikasinya di ARTIFACT PROTOCOLS.")
    if not items:
        return ""
    numbered = "\n".join(f"{index}. {item}" for index, item in enumerate(items, start=1))
    return "RENCANA GILIRAN INI (wajib dipenuhi; detail di RESPONSE INSTRUCTIONS)\n\n" + numbered + "\n\n"


def assemble(
    full_text: str,
    plan,
    message: str,
    *,
    has_file: bool = False,
    physical_aid: bool = False,
    ask_user_available: bool = True,
) -> AssembledInstruction:
    """Instruksi dinamis untuk giliran ini. Mode `static` atau tanpa plan -> teks utuh (perilaku lama)."""

    if plan is None or assembly_mode() == "static":
        return AssembledInstruction(full_text, ())
    wanted = select_modules(plan, message, has_file=has_file, physical_aid=physical_aid)
    parts = split_modules(full_text)
    chosen = [(key, body) for key, body in parts if key == "prefix" or key in wanted]
    from artifact_tools import TOOL_BY_TYPE, enabled as artifact_tools_enabled, short_module_text

    if artifact_tools_enabled():
        # Phase 287: spesifikasi tag untuk tipe yang ditoolkan diganti satu baris "panggil render_x" (skema ada di tool).
        chosen = [
            (key, short_module_text(key.split(".", 1)[1]) if key.split(".", 1)[-1] in TOOL_BY_TYPE and key.startswith("artifact.") else body)
            for key, body in chosen
        ]
    text = turn_plan_block(plan, ask_user_available=ask_user_available) + "".join(body for _, body in chosen)
    text += _omitted_catalog_line(parts, chosen)
    return AssembledInstruction(text, tuple(key for key, _ in chosen))


def _omitted_catalog_line(parts, chosen) -> str:
    """21.4 (AB-03-20): tipe artifact yang spesifikasinya tidak dimuat giliran ini tetap diketahui modelnya lewat satu baris katalog
    (skemanya ada di tool render). Hanya bila tool render aktif, karena tanpa tool tidak ada spesifikasi untuk dipakai."""

    from artifact_tools import TOOL_BY_TYPE, enabled as artifact_tools_enabled

    if not artifact_tools_enabled():
        return ""
    kept = {key for key, _ in chosen}
    omitted = [
        key.split(".", 1)[1]
        for key, _ in parts
        if key.startswith("artifact.") and key not in kept and key.split(".", 1)[1] in TOOL_BY_TYPE
    ]
    if not omitted:
        return ""
    return "\n\nOTHER ARTIFACT TYPES (call their render tool when the content fits; schema is in the tool): " + ", ".join(omitted) + "\n"


def module_sizes(full_text: str) -> dict[str, int]:
    return {key: len(body) for key, body in split_modules(full_text)}


__all__ = [
    "ASSEMBLY_ENV",
    "AssembledInstruction",
    "CORE_MODULES",
    "assemble",
    "assembly_mode",
    "module_sizes",
    "select_modules",
    "split_modules",
    "turn_plan_block",
]

