"""Kontrak ekstraksi berkas (Phase 8): apa yang dibaca harus terlihat, ambigu ditandai, tidak ada koreksi diam-diam.

Model diminta menuliskan tabel ekstraksi Markdown (kolom Data | Nilai | Status | Sumber [| Catatan]) sebelum/bersama
perhitungan. Modul ini mem-parse tabel itu menjadi ``ExtractionResult`` dan memeriksa kontraknya secara deterministik:

- status hanya ``confirmed | uncertain | unreadable``;
- setiap baris punya provenance (file/halaman/sel); baris tanpa sumber = ``source_missing``;
- nilai ``uncertain`` tidak boleh menjadi masukan tunggal perhitungan/kesimpulan; ``unreadable`` tidak boleh dihitung
  (``uncertain_used``);
- koreksi/normalisasi angka harus eksplisit dan dapat dibalik: nilai asli tercantum (``silent_correction``);
- masukan perhitungan dapat ditelusuri ke baris tabel (``trace_inputs``).

Ini pemeriksaan bentuk + konsistensi angka. Modul tidak membaca berkas dan tidak menilai kebenaran OCR.
"""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any, Iterable, Optional

from calculation_verifier import normalize_math_text, parse_number

logger = logging.getLogger(__name__)

FLAG_ENV = "AI_FILE_EXTRACTION"

STATUS_CONFIRMED = "confirmed"
STATUS_UNCERTAIN = "uncertain"
STATUS_UNREADABLE = "unreadable"
STATUSES = (STATUS_CONFIRMED, STATUS_UNCERTAIN, STATUS_UNREADABLE)

_STATUS_ALIASES = {
    STATUS_CONFIRMED: ("confirmed", "terkonfirmasi", "pasti", "jelas", "terbaca", "ok", "valid", "✓", "✅"),
    STATUS_UNCERTAIN: ("uncertain", "tidak pasti", "kurang jelas", "ragu", "buram", "low-confidence", "low confidence", "perlu konfirmasi", "?", "⚠"),
    STATUS_UNREADABLE: ("unreadable", "tidak terbaca", "tak terbaca", "tidak dapat dibaca", "tidak bisa dibaca", "terpotong", "hilang", "❌"),
}

_NEGATED_CONFIRMATION_RE = re.compile(
    r"(?<!\w)(?:un|non|not|no|tidak|tak|belum|kurang|sulit|bukan|never)[\s\-]*(?:confirmed|terkonfirmasi|clear|jelas|pasti|valid|terbaca|readable|ok)(?!\w)"
)

_HEADER_VALUE = ("nilai", "value", "isi", "angka")
_HEADER_STATUS = ("status", "keyakinan", "confidence")
_HEADER_SOURCE = ("sumber", "source", "lokasi", "asal")
_HEADER_NOTE = ("catatan", "note", "keterangan", "peringatan", "warning")
_HEADER_FIELD = ("data", "field", "item", "uraian", "label", "nama", "kolom", "akun", "baris")

_CORRECTION_RE = re.compile(r"\b(?:koreksi|dikoreksi|dinormalisasi|normalisasi|diperbaiki|dibulatkan|disesuaikan|corrected|normalized|rounded)\b", re.IGNORECASE)
_ORIGINAL_RE = re.compile(r"(?:asli|semula|tertulis|sebelumnya|original|as written|dari)\s*[:=]?\s*\S|→|->|=>", re.IGNORECASE)
_SOURCE_LOCATOR_RE = re.compile(
    r"\b(?:hal(?:aman)?|page|p|sheet|lembar|sel|cell|baris|row|kolom|column|slide|tabel|table|bagian|region|foto|gambar)(?:[\s.:]+|(?=\d))[\w.:\-]+"  # batas kata: "selesai"/"halo" bukan penunjuk lokasi (21.7-4b, E-05)
    r"|\b[A-Z]{1,3}\d{1,5}\b|\.(?:pdf|xlsx?|csv|docx?|png|jpe?g|txt)\b|\bfile\s*\d",
    re.IGNORECASE,
)


def enabled() -> bool:
    from rollout import is_legacy_request

    if is_legacy_request():
        return False
    return (os.getenv(FLAG_ENV) or "on").strip().lower() not in {"off", "0", "false", "disabled"}


@dataclass
class ExtractedField:
    id: str
    label: str
    value: str
    status: str
    source: str = ""
    note: str = ""
    number: Optional[Decimal] = None

    def as_dict(self) -> dict[str, Any]:
        return {"id": self.id, "label": self.label, "value": self.value, "status": self.status, "source": self.source, "note": self.note}


@dataclass
class ExtractionResult:
    fields: list[ExtractedField] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def present(self) -> bool:
        return bool(self.fields)

    def by_status(self, status: str) -> list[ExtractedField]:
        return [f for f in self.fields if f.status == status]

    def as_dict(self) -> dict[str, Any]:
        counts = {s: len(self.by_status(s)) for s in STATUSES}
        return {"fields": [f.as_dict() for f in self.fields], "counts": counts, "warnings": list(self.warnings)}


def normalize_status(raw: str) -> Optional[str]:
    text = (raw or "").strip().lower().strip("*_` ")
    if not text:
        return None
    # cek unreadable/uncertain dulu agar "tidak terbaca" tidak tertangkap sebagai "terbaca"
    for status in (STATUS_UNREADABLE, STATUS_UNCERTAIN):
        for alias in _STATUS_ALIASES[status]:
            if text == alias or (len(alias) > 3 and alias in text):
                return status
    # AB-14-01: kata konfirmasi yang dinegasikan ("tidak jelas", "not confirmed", "unconfirmed") bukan terkonfirmasi.
    if _NEGATED_CONFIRMATION_RE.search(text):
        return STATUS_UNCERTAIN
    for alias in _STATUS_ALIASES[STATUS_CONFIRMED]:
        if text == alias or (len(alias) > 3 and re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", text)):
            return STATUS_CONFIRMED
    return None


def _cells(line: str) -> list[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def _is_separator(line: str) -> bool:
    return bool(re.fullmatch(r"\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*", line))


def _column(headers: list[str], names: Iterable[str]) -> Optional[int]:
    for i, header in enumerate(headers):
        low = header.lower().strip("*_` ")
        if any(low == n or low.startswith(n) or re.search(rf"(?<![a-z0-9]){re.escape(n)}(?![a-z0-9])", low) for n in names):  # per kata, bukan potongan ("Analisis" bukan "isi"; 21.7-4, E-03)
            return i
    return None


def _number_of(value: str) -> Optional[Decimal]:
    text = (value or "").strip()
    m = re.search(r"[-\u2212\u2013]?\d[\d.,]*", text)
    if not m:
        return None
    number, _ = parse_number(m.group(0).lstrip("-\u2212\u2013"))
    if number is None:
        return None
    negative = m.group(0)[0] in "-\u2212\u2013" or bool(re.fullmatch(r"\(\s*[^()]*\d[^()]*\)", text))  # (1.000) = negatif (21.7-4, E-04)
    return -number if negative else number


def parse_extraction_table(answer: str) -> ExtractionResult:
    """Parse tabel Markdown yang memiliki kolom nilai + status + sumber. Tabel lain diabaikan."""

    result = ExtractionResult()
    lines = (answer or "").splitlines()
    i = 0
    while i < len(lines) - 1:
        if "|" in lines[i] and _is_separator(lines[i + 1]):
            headers = _cells(lines[i])
            value_col = _column(headers, _HEADER_VALUE)
            status_col = _column(headers, _HEADER_STATUS)
            source_col = _column(headers, _HEADER_SOURCE)
            note_col = _column(headers, _HEADER_NOTE)
            field_col = _column(headers, _HEADER_FIELD)
            j = i + 2
            rows: list[list[str]] = []
            while j < len(lines) and "|" in lines[j] and lines[j].strip():
                rows.append(_cells(lines[j]))
                j += 1
            # Tabel kanonik punya kolom Nilai; tabel "lebar" (kolom bernama sesuai data, mis. Produk|Jumlah|Harga|Status|Sumber)
            # juga diterima bila memuat Status + Sumber: tiap sel numerik di luar kolom meta menjadi satu field berstatus baris itu.
            if status_col is not None and (value_col is not None or source_col is not None):
                label_col = field_col if field_col is not None else 0
                meta = {c for c in (status_col, source_col, note_col, label_col) if c is not None}
                for row in rows:
                    def cell(col: Optional[int]) -> str:
                        return row[col] if col is not None and col < len(row) else ""

                    status = normalize_status(cell(status_col))
                    if status is None:
                        result.warnings.append(f"status tidak dikenal: {cell(status_col)!r}")
                        status = STATUS_UNCERTAIN
                    if value_col is not None:
                        targets = [(cell(label_col), cell(value_col))]
                    else:
                        targets = [
                            (f"{cell(label_col)} / {headers[k]}", row[k])
                            for k in range(len(headers))
                            if k not in meta and k < len(row) and _number_of(row[k]) is not None
                        ]
                    for label, value in targets:
                        result.fields.append(
                            ExtractedField(
                                id=f"r{len(result.fields) + 1}",
                                label=label,
                                value=value,
                                status=status,
                                source=cell(source_col),
                                note=cell(note_col),
                                number=_number_of(value),
                            )
                        )
                i = j
                continue
        i += 1
    return result


@dataclass(frozen=True)
class ExtractionIssue:
    code: str
    severity: str  # hard | soft
    detail: str = ""


_OPERATION_RE = re.compile(r"\d\s*[+\-*/×÷^]\s*[\d(]|[\d)]\s*[*/×÷^]\s*[\d(]")


def _equation_operands(answer: str) -> list[tuple[str, list[Decimal]]]:
    """Per baris (di luar tabel): teks persamaan + angka operand (semua ruas kecuali hasil akhir)."""

    found = []
    for line in (answer or "").splitlines():
        if "|" in line:
            continue
        text = normalize_math_text(line)
        parts = re.split(r"[=≈]", text)
        if len(parts) < 2:
            continue
        operands: list[Decimal] = []
        candidates = parts[:-1] if any(_OPERATION_RE.search(part) for part in parts[:-1]) else parts  # hasil di depan: ruas terakhir yang berisi operasi ikut dihitung (21.7-4, E-02)
        for part in candidates:
            if not _OPERATION_RE.search(part):
                continue
            for token in re.findall(r"\d[\d.,]*", part):
                number, _ = parse_number(token.rstrip(".,"))
                if number is not None:
                    operands.append(number)
        if operands:
            found.append((line.strip(), operands))
    return found


def trace_inputs(answer: str, result: ExtractionResult) -> list[dict[str, Any]]:
    """Petakan operand perhitungan ke baris tabel ekstraksi (id/status/sumber). Operand tak terpetakan ditandai."""

    by_number: dict[Decimal, list[ExtractedField]] = {}
    for f in result.fields:
        if f.number is not None:
            by_number.setdefault(f.number.normalize(), []).append(f)
    traces = []
    for lhs, numbers in _equation_operands(answer):
        matched, untraced = [], []
        for n in numbers:
            fields = by_number.get(n.normalize())
            (matched if fields else untraced).append(fields[0].id if fields else str(n))
        traces.append({"equation": lhs[:120], "inputs": matched, "untraced": untraced})
    return traces


def check_extraction(
    answer: str,
    *,
    file_based: bool,
    table_required: bool = False,
    result: Optional[ExtractionResult] = None,
) -> tuple[ExtractionResult, list[ExtractionIssue]]:
    """Periksa kontrak ekstraksi pada jawaban berbasis file."""

    result = result or parse_extraction_table(answer)
    issues: list[ExtractionIssue] = []
    if not file_based:
        return result, issues

    if table_required and not result.present:
        issues.append(ExtractionIssue("extraction_table_missing", "hard", "data dari berkas dipakai tanpa tabel ekstraksi (Data | Nilai | Status | Sumber)"))
    if not result.present:
        return result, issues

    missing = [f.id for f in result.fields if not (f.source and _SOURCE_LOCATOR_RE.search(f.source))]
    if missing:
        issues.append(ExtractionIssue("source_missing", "soft", f"baris tanpa sumber file/halaman/sel: {missing[:8]}"))

    for f in result.fields:
        blob = f"{f.value} {f.note}"
        if _CORRECTION_RE.search(blob) and not _ORIGINAL_RE.search(blob):
            issues.append(ExtractionIssue("silent_correction", "hard", f"{f.id}: koreksi/normalisasi tanpa nilai asli"))

    risky = [f for f in result.fields if f.status in (STATUS_UNCERTAIN, STATUS_UNREADABLE) and f.number is not None]
    if risky:
        used = _uncertain_inputs(answer, risky)
        if used:
            issues.append(ExtractionIssue("uncertain_used", "hard", f"nilai tidak pasti/tidak terbaca dipakai sebagai masukan: {used}"))
    return result, issues


_SCENARIO_HINT_RE = re.compile(r"\b(?:skenario|scenario|opsi|option|jika|bila|seandainya|asumsi)\b", re.IGNORECASE)  # "optional"/"opsional" bukan skenario (21.7-4b, E-05)


def _uncertain_inputs(answer: str, risky: list[ExtractedField]) -> list[str]:
    """Baris uncertain/unreadable yang angkanya muncul sebagai operand persamaan bukan-skenario.

    Persamaan pada baris/paragraf berlabel skenario/asumsi diizinkan untuk ``uncertain`` (ditampilkan sebagai skenario);
    ``unreadable`` tidak pernah boleh dihitung.
    """

    used: list[str] = []
    for line, numbers in _equation_operands(answer):
        operands = {n.normalize() for n in numbers}
        for f in risky:
            if f.number is None or f.number.normalize() not in operands:
                continue
            allowed = f.status == STATUS_UNCERTAIN and bool(_SCENARIO_HINT_RE.search(line))
            if not allowed and f.id not in used:
                used.append(f.id)
    return used


# ------------------------------------------------------------------
# Roster berkas, resolusi versi, dan kesiapan baca
# ------------------------------------------------------------------

def build_roster(file_contexts: Iterable[Any]) -> list[dict[str, Any]]:
    """Daftar SEMUA berkas giliran ini (bukan hanya yang pertama) untuk prompt dan rekonsiliasi."""

    roster = []
    for i, ctx in enumerate(file_contexts or [], start=1):
        roster.append({"index": i, "name": getattr(ctx, "name", None) or f"berkas-{i}", "mime_type": getattr(ctx, "mime_type", None)})
    return roster


def selection_note(resolution: Any) -> str:
    """Catatan pemilihan berkas untuk prompt (sumber kebenaran: ``source_reconciliation.resolve``)."""

    from source_reconciliation import (
        STATUS_ALL,
        STATUS_EXPLICIT,
        STATUS_NEEDS_CLARIFICATION,
        STATUS_VERSION_CONFIRMED,
    )

    status = resolution.status
    chosen = ", ".join(str(i) for i in resolution.chosen)
    if status == STATUS_EXPLICIT:
        return f"The user explicitly referred to attached file(s) {chosen}: base the answer on those and do not merge the others."
    if status == STATUS_VERSION_CONFIRMED:
        return f"The user confirmed a version/date, which selects file(s) {chosen}: base the answer on those and say which version you used."
    if status == STATUS_ALL:
        return "Use every attached file; keep each file's values under its own label."
    if status == STATUS_NEEDS_CLARIFICATION:
        return "Which version to use is unresolved: ask exactly one clarification question and stop."
    return ""


def prepare_file_turn(file_context: Any, message: str, message_files: Optional[Iterable[Any]] = None):
    """Isi roster + catatan pemilihan pada ``file_context`` dan kembalikan ``Resolution`` (atau None).

    Mengembalikan None bila tanpa berkas atau fitur dimatikan (``AI_FILE_EXTRACTION=off``).
    """

    if file_context is None or not getattr(file_context, "available", False) or not enabled():
        return None
    from source_reconciliation import FileInfo, resolve

    roster = getattr(file_context, "files", None) or []
    infos = [FileInfo(r["name"], r.get("mime_type"), r["index"]) for r in roster]
    resolution = resolve(message or "", infos)
    file_context.selection_note = selection_note(resolution) or None
    return resolution


MEDIA_READY_ATTEMPTS = 90  # video/audio diproses Gemini lebih lama dari dokumen: tunggu hingga ±90 dtk
DEFAULT_READY_ATTEMPTS = 10


def ready_attempts(refs: Iterable[Any]) -> int:
    """Jumlah percobaan tunggu (1 dtk each): lebih panjang bila ada audio/video."""
    for ref in refs or []:
        if str(getattr(ref, "mime_type", None) or "").lower().startswith(("audio/", "video/")):
            return MEDIA_READY_ATTEMPTS
    return DEFAULT_READY_ATTEMPTS


def wait_until_readable(refs: Iterable[Any], get_fn, *, attempts: int = 10, sleep=None) -> list[str]:
    """Pastikan tiap berkas Gemini siap dibaca (bukan PROCESSING/FAILED). Kembalikan nama berkas yang GAGAL.

    Jawaban tidak boleh berdasar berkas yang belum/tidak terbaca: pemanggil menolak permintaan bila daftar tidak kosong.
    """

    import time

    sleep = sleep or time.sleep
    current = list(refs or [])
    broken: set[int] = set()  # get_fn gagal: berhenti menunggu berkas itu, tetap dilaporkan bila masih PROCESSING
    # Satu putaran tunggu untuk SEMUA berkas yang masih diproses (bukan N x attempts berurutan; 21.7-4b, E-24).
    for _ in range(max(0, attempts)):
        pending = [i for i, ref in enumerate(current) if _state_name(ref) == "PROCESSING" and i not in broken]
        if not pending:
            break
        sleep(1)
        for i in pending:
            try:
                current[i] = get_fn(getattr(current[i], "name", None)) or current[i]
            except Exception as exc:
                logger.warning(f"gagal membaca status berkas: {type(exc).__name__}")
                broken.add(i)
    failed: list[str] = []
    for ref in current:
        if _state_name(ref) in {"FAILED", "PROCESSING"}:
            failed.append(getattr(ref, "display_name", None) or getattr(ref, "name", None) or "berkas")
    return failed


def _state_name(ref: Any) -> str:
    state = getattr(ref, "state", None)
    if state is None:
        return "ACTIVE"
    return str(getattr(state, "name", state)).split(".")[-1].upper()
