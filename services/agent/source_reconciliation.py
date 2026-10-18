"""Rekonsiliasi multi-file (Phase 8): tentukan file mana yang dipakai TANPA menebak.

Precedence (deterministik, hanya dari metadata nama file + pesan pengguna):

1. referensi eksplisit pengguna (nama file, "file pertama/kedua", "semua/keduanya", "versi 2");
2. version/tanggal yang DIPASTIKAN oleh pengguna dan cocok dengan tepat satu file;
3. selain itu -> perlu klarifikasi: SATU pertanyaan lalu berhenti.

Aturan tegas: "file terbaru" (waktu unggah/nama ``final``) tidak pernah otomatis benar. Nomor versi/tanggal di nama file
hanyalah petunjuk untuk mengenali kelompok varian; ia tidak memilih file. Konflik nilai di dalam isi file tidak dapat
dideteksi di sini; itu diserahkan ke kontrak prompt dan gate (``count_scenarios`` / ``is_single_question``).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Iterable, Optional

from currentness import classify_currentness
from source_policy import parse_dates

STATUS_NOT_APPLICABLE = "not_applicable"
STATUS_ALL = "use_all"
STATUS_EXPLICIT = "explicit"
STATUS_VERSION_CONFIRMED = "version_confirmed"
STATUS_NEEDS_CLARIFICATION = "needs_clarification"

_ORDINALS = {
    "pertama": 1, "satu": 1, "kesatu": 1, "1": 1, "first": 1,
    "kedua": 2, "dua": 2, "2": 2, "second": 2,
    "ketiga": 3, "tiga": 3, "3": 3, "third": 3,
    "keempat": 4, "empat": 4, "4": 4,
}
_ALL_RE = re.compile(
    r"\b(?:semua|seluruh|kedua(?:-?nya)?|dua-duanya|keduanya|ketiganya|bandingkan|banding|gabungkan|"
    r"both|all of them|compare)\b",
    re.IGNORECASE,
)
_ORDINAL_RE = re.compile(
    r"\b(?:file|berkas|dokumen|lampiran|attachment|yang)\s+(?:ke-?\s*)?(pertama|kedua|ketiga|keempat|satu|dua|tiga|empat|1|2|3|4|first|second|third)\b",
    re.IGNORECASE,
)
_VERSION_TOKEN_RE = re.compile(r"(?:^|[\s_\-.(])(?:v|ver|versi|version|rev|revisi)[\s_\-.]*(\d{1,3})(?=$|[\s_\-.)])", re.IGNORECASE)
_COPY_TOKEN_RE = re.compile(r"\((\d{1,2})\)\s*$|[\s_\-]copy(?:[\s_\-]?(\d+))?$", re.IGNORECASE)
_DATE_TOKEN_RE = re.compile(r"(20\d\d)[\s_\-.]?(0[1-9]|1[0-2])(?:[\s_\-.]?([0-3]\d))?")
_MONTHS = (
    "januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|"
    "january|february|march|june|july|august|october|december"
)
_MONTH_TOKEN_RE = re.compile(rf"\b({_MONTHS})\b", re.IGNORECASE)
_STATUS_WORDS_RE = re.compile(r"\b(?:final|draft|revisi|revised|terbaru|latest|lama|old|baru|new)\b", re.IGNORECASE)
_EXT_RE = re.compile(r"\.[A-Za-z0-9]{1,5}$")


@dataclass(frozen=True)
class FileInfo:
    name: str
    mime_type: Optional[str] = None
    index: int = 0  # urutan lampiran (1-based)

    @property
    def stem(self) -> str:
        return _EXT_RE.sub("", self.name or "").strip()


@dataclass
class Resolution:
    status: str
    chosen: list[int] = field(default_factory=list)  # index file (1-based)
    reason: str = ""
    question: str = ""
    groups: list[list[int]] = field(default_factory=list)  # kelompok varian

    @property
    def needs_clarification(self) -> bool:
        return self.status == STATUS_NEEDS_CLARIFICATION


def label(file: FileInfo) -> str:
    return f"{file.index}. {file.name}"


def version_hint(name: str) -> dict[str, str]:
    """Petunjuk versi/tanggal dari nama file (BUKAN konfirmasi)."""

    stem = _EXT_RE.sub("", name or "")
    hint: dict[str, str] = {}
    m = _VERSION_TOKEN_RE.search(stem)
    if m:
        hint["version"] = m.group(1).lstrip("0") or "0"
    m = _COPY_TOKEN_RE.search(stem)
    if m:
        hint["copy"] = m.group(1) or m.group(2) or "1"
    m = _DATE_TOKEN_RE.search(stem)
    if m:
        hint["date"] = "-".join(p for p in m.groups() if p)
    m = _MONTH_TOKEN_RE.search(stem)
    if m:
        hint["month"] = m.group(1).lower()
    if _STATUS_WORDS_RE.search(stem):
        hint["status_word"] = _STATUS_WORDS_RE.search(stem).group(0).lower()
    return hint


def _base_key(name: str) -> str:
    """Nama tanpa token versi/tanggal/status/salinan, untuk mengenali kelompok varian dokumen yang sama."""

    stem = _EXT_RE.sub("", name or "")
    stem = _VERSION_TOKEN_RE.sub(" ", stem)
    stem = _COPY_TOKEN_RE.sub("", stem)
    stem = _DATE_TOKEN_RE.sub(" ", stem)
    stem = _MONTH_TOKEN_RE.sub(" ", stem)
    stem = _STATUS_WORDS_RE.sub(" ", stem)
    return re.sub(r"[^a-z0-9]+", " ", stem.lower()).strip()


def variant_groups(files: Iterable[FileInfo]) -> list[list[int]]:
    """Kelompok file (>=2 anggota) yang tampak sebagai varian dokumen yang sama."""

    buckets: dict[str, list[int]] = {}
    for f in files:
        key = _base_key(f.name)
        if key:
            buckets.setdefault(key, []).append(f.index)
    return [idx for idx in buckets.values() if len(idx) >= 2]


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _explicit_matches(message: str, files: list[FileInfo]) -> list[int]:
    """File yang disebut pengguna: nama lengkap/stem, atau ordinal ("file kedua")."""

    text = _norm(message)
    chosen: list[int] = []
    for f in files:
        stem = _norm(f.stem)
        full = _norm(f.name)
        if (full and full in text) or (len(stem) >= 4 and stem in text):
            chosen.append(f.index)
    for m in _ORDINAL_RE.finditer(message or ""):
        n = _ORDINALS.get(m.group(1).lower())
        if n and any(f.index == n for f in files) and n not in chosen:
            chosen.append(n)
    return sorted(set(chosen))


def _confirmed_version_matches(message: str, files: list[FileInfo], candidates: list[int]) -> list[int]:
    """Versi/tanggal yang DISEBUT pengguna dan cocok dengan tepat satu kandidat."""

    text = message or ""
    wanted_versions = {(m.group(1).lstrip("0") or "0") for m in _VERSION_TOKEN_RE.finditer(" " + text)}
    wanted_months = {m.group(1).lower() for m in _MONTH_TOKEN_RE.finditer(text)}
    wanted_dates = {"-".join(p for p in m.groups() if p) for m in _DATE_TOKEN_RE.finditer(text)}
    if not (wanted_versions or wanted_months or wanted_dates):
        return []
    matches = []
    for f in files:
        if f.index not in candidates:
            continue
        hint = version_hint(f.name)
        if (
            (hint.get("version") and hint["version"] in wanted_versions)
            or (hint.get("month") and hint["month"] in wanted_months)
            or (hint.get("date") and hint["date"] in wanted_dates)
        ):
            matches.append(f.index)
    return matches


def clarification_question(files: list[FileInfo], group: list[int]) -> str:
    names = [label(f) for f in files if f.index in group]
    listing = "; ".join(names)
    return (
        f"Anda melampirkan beberapa versi dokumen yang tampak sama ({listing}). "
        "Versi mana yang harus saya pakai sebagai dasar jawaban (sebutkan nama atau nomornya), atau apakah saya perlu membandingkan semuanya?"
    )


def resolve(message: str, files: list[FileInfo]) -> Resolution:
    """Tentukan file dasar jawaban; hanya berhenti bertanya untuk kelompok varian tanpa referensi eksplisit."""

    if len(files) <= 1:
        return Resolution(STATUS_NOT_APPLICABLE, [f.index for f in files], "satu file atau tanpa file")

    everyone = [f.index for f in files]
    explicit = _explicit_matches(message, files)
    if explicit:
        return Resolution(STATUS_EXPLICIT, explicit, "pengguna menyebut file secara eksplisit")
    if _ALL_RE.search(message or ""):
        return Resolution(STATUS_ALL, everyone, "pengguna meminta semua/perbandingan")

    groups = variant_groups(files)
    if not groups:
        return Resolution(STATUS_ALL, everyone, "file berbeda jenis; semuanya dipakai", groups=[])

    for group in groups:
        confirmed = _confirmed_version_matches(message, files, group)
        if len(confirmed) == 1:
            rest = [i for i in everyone if i not in group]
            return Resolution(
                STATUS_VERSION_CONFIRMED, sorted(rest + confirmed), "versi/tanggal disebut pengguna", groups=groups
            )
    group = groups[0]
    return Resolution(
        STATUS_NEEDS_CLARIFICATION,
        [],
        "beberapa versi dokumen yang sama tanpa referensi eksplisit",
        clarification_question(files, group),
        groups=groups,
    )


# ------------------------------------------------------------------
# Pemeriksaan bentuk jawaban terhadap konflik/klarifikasi
# ------------------------------------------------------------------

_SCENARIO_RE = re.compile(r"(?im)^[\s>#*\-\d.)]*\**\s*(?:skenario|scenario|opsi|option|kemungkinan)\s*\**\s*([A-Za-z\d]{1,2})\b")
_QUESTION_SENT_RE = re.compile(r"[^.!?\n]*\?")


def count_scenarios(answer: str) -> int:
    """Jumlah skenario berlabel ("Skenario A/B", "Opsi 1/2") pada jawaban."""

    return len({m.group(1).upper() for m in _SCENARIO_RE.finditer(answer or "")})


def reconcile_research_sources(read_sources: list[dict], query: str) -> list[dict]:
    """Catat konflik angka dan sumber lebih lama tanpa memilih satu fakta sebagai benar.

    Ini khusus material Deep Research yang sudah dibaca; ia tidak mengubah
    kebijakan rekonsiliasi lampiran di atas.
    """

    conflicts: list[dict] = []
    dated: list[tuple[object, int]] = []
    for source in read_sources:
        dates = parse_dates(str(source.get("published_at") or ""))
        if dates and isinstance(source.get("n"), int):
            dated.append((max(dates), source["n"]))
    if classify_currentness(query).required and dated:
        newest = max(dated)[0]
        for seen, source_n in dated:
            if seen < newest:
                conflicts.append({"kind": "currentness", "source_n": source_n, "newest": newest.isoformat(), "seen": seen.isoformat()})
    values: dict[int, set[str]] = {}
    for source in read_sources:
        if not isinstance(source.get("n"), int):
            continue
        figures = set(re.findall(r"\b\d+(?:[.,]\d+)?%", str(source.get("excerpt") or "")))
        if figures:
            values[source["n"]] = figures
    keys = list(values)
    for left, right in zip(keys, keys[1:]):
        if values[left].isdisjoint(values[right]):
            conflicts.append({"kind": "possible_numeric_conflict", "sources": [left, right]})
    return conflicts


def is_single_question(answer: str) -> bool:
    """Tepat satu kalimat tanya, tanpa tabel/angka hasil hitung (klarifikasi murni lalu berhenti)."""

    text = (answer or "").strip()
    if not text or "|" in text:
        return False
    if len(_QUESTION_SENT_RE.findall(text)) != 1:
        return False
    if re.search(r"\d[\d.,]*\s*[+\-*/×÷=]\s*\d", text):
        return False
    return text.rstrip().endswith("?")
