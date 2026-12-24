"""Quality gate adaptif (Phase 6): direct | verify | high-risk-buffered.

Pemeriksaan tambahan hanya ketika biaya kesalahan material:

- ``direct``: streaming langsung tanpa pemeriksaan blocking; rich mencatat depth_shortfall setelah selesai.
- ``verify``: jawaban di-buffer, diperiksa sebelum tampil (perhitungan berantai/angka besar/data banyak,
  permintaan eksplisit "pastikan", batas panjang/jumlah, dan jawaban web yang wajib bersitasi).
- ``high-risk-buffered``: seperti verify, dan bila masih gagal setelah satu repair jawaban TIDAK tampil yakin
  (diblokir dari klaim pasti). Pelanggaran panjang/jumlah tersisa hanya dicatat, tanpa memblokir.

Pemeriksaan pra-final: coverage, kontradiksi, sitasi wajib, verifikasi perhitungan, grounding ke hasil tool, dan
uncertainty. Repair maksimal SATU regenerasi (tanpa tool berefek samping). Telemetry hanya memuat kode
pemeriksaan dan hasil, bukan isi jawaban. Feature flag: ``AI_QUALITY_GATE`` (on/off) dan
``AI_QUALITY_GATE_OFF_CLASSES`` (daftar kelas tugas dipisah koma) untuk mematikan gate per profil.
"""

from __future__ import annotations

import os
import re
import time
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Callable, Iterable, Iterator, Optional

from citation_policy import build_source_index, validate_citations
from calculation_verifier import (
    STATUS_FAILED,
    STATUS_NOT_VERIFIED,
    Verification,
    parse_number,
    verify_answer,
)

from file_extraction import check_extraction, enabled as file_contract_enabled, trace_inputs
from explicit_limits import ExplicitLimits, check_limits, enabled as limits_enabled, parse_limits
from source_reconciliation import STATUS_NEEDS_CLARIFICATION, count_scenarios, is_single_question
from source_policy import (
    DISCLOSURE_CONFLICT_RE,
    DISCLOSURE_SINGLE_SOURCE_RE,
    DISCLOSURE_STALE_RE,
    LEVEL_SINGLE_PRIMARY,
    parse_dates,
)

GATE_DIRECT = "direct"
GATE_VERIFY = "verify"
GATE_BUFFERED = "high-risk-buffered"

OUTCOME_SKIPPED = "skipped"
OUTCOME_PASSED = "passed"
OUTCOME_REPAIRED = "repaired"
OUTCOME_PARTIAL = "partial_verified"
OUTCOME_BLOCKED = "blocked"
OUTCOME_SAFE = "safe_fallback"

SEVERITY_HARD = "hard"
SEVERITY_SOFT = "soft"

MAX_REPAIRS = 1
MAX_SAFE_FALLBACKS = 1  # hanya risiko tinggi: satu jawaban aman-terbatas sebelum jawaban diblokir
CHUNK_CHARS = 400

GATE_ENV = "AI_QUALITY_GATE"
GATE_OFF_CLASSES_ENV = "AI_QUALITY_GATE_OFF_CLASSES"

_VERIFY_REQUEST_RE = re.compile(
    r"\b(?:pastikan|pastikan lagi|verifikasi|cek ulang|periksa ulang|double[- ]?check|yakin(?:kah)?|"
    r"jangan (?:sampai )?salah|akurat)\b",
    re.IGNORECASE,
)
_BIG_NUMBER_RE = re.compile(r"\d{1,3}(?:[.,]\d{3}){3,}|\b\d{10,}\b|\b\d+(?:[.,]\d+)?\s*(?:miliar|milyar|triliun)\b", re.IGNORECASE)
_PRECISION_RE = re.compile(r"\d[.,]\d{4,}")
_NUMBER_TOKEN_RE = re.compile(r"\d[\d.,]*")
_CHAIN_CUE_RE = re.compile(
    r"\b(?:npv|irr|bunga majemuk|cicilan|anuitas|amortisasi|tiap bulan|setiap bulan|per bulan|per tahun|"
    r"selama \d+|masing-masing|total|jumlahkan|hitung)\b",
    re.IGNORECASE,
)

_CITATION_RE = re.compile(r"\[(\d{1,2})(?:\s*,\s*(\d{1,2}))*\]|https?://")
_ARITHMETIC_CLAIM_RE = re.compile(r"=|\d\s*[x×*/+\-−]\s*\d|\b(?:dikurangi|ditambah|dikali|dibagi|hasilnya|totalnya)\b", re.IGNORECASE)
_UNVERIFIED_RE = re.compile(
    r"(tidak (?:dapat|bisa|berhasil) (?:diverifikasi|memverifikasi|dikonfirmasi|memastikan|menemukan|mengakses)|"
    r"belum (?:dapat )?(?:terverifikasi|diverifikasi|terkonfirmasi)|tidak (?:menemukan|ditemukan)|"
    r"mungkin (?:sudah |tidak |belum )?(?:berubah|usang|tidak (?:lagi )?(?:terkini|terbaru|akurat|berlaku))|belum tentu (?:terkini|terbaru|berlaku)|"
    r"tidak (?:lagi )?(?:terkini|terbaru)|tidak (?:menampilkan|memuat|memberikan|tersedia)|kendala (?:akses|pencarian)|"
    # AB-03-01: padanan Inggris (jawaban dalam bahasa pengguna harus lolos cek yang sama).
    r"(?:could not|couldn'?t|cannot|can'?t|unable to|was unable to|were unable to|did not manage to) (?:verify|confirm|find|access|retrieve)|"
    r"(?:could|can) not be (?:verified|confirmed|found)|(?:not|n'?t)(?: been| yet)? (?:verified|confirmed)|\bunverified\b|"
    r"(?:may|might)(?: have)? (?:already )?(?:changed|be (?:outdated|out of date|inaccurate)|no longer (?:be )?(?:current|accurate|valid|up[- ]to[- ]date))|"
    r"(?:no longer|not) (?:current|up[- ]to[- ]date)|(?:did not|didn'?t|does not|doesn'?t|do not|don'?t) (?:find|show|include|provide|contain|list)|"
    r"access (?:issues?|problems?)|search (?:failed|issues?|problems?))",
    re.IGNORECASE,
)
# Pengguna juga harus diberi tahu bahwa nilai yang tak terverifikasi bisa sudah berubah/usang.
_CHANGE_CAVEAT_RE = re.compile(
    r"((?:dapat|bisa|mungkin|sewaktu-waktu)[^.\n]{0,40}(?:berubah|usang|kedaluwarsa)|(?:berubah|usang)[^.\n]{0,20}sewaktu-waktu|"
    r"tidak (?:lagi )?(?:terkini|terbaru)|belum tentu (?:terkini|terbaru|berlaku)|mungkin tidak (?:akurat|berlaku)|"
    r"(?:may|might|can|could|is subject to|are subject to|subject to)[^.\n]{0,40}(?:chang(?:e|ed|es)|outdated|out of date|expir(?:e|ed))|"
    r"(?:chang(?:e|es)|outdated|out of date)[^.\n]{0,20}(?:at any time|without notice)|"
    r"(?:no longer|not)(?: be)? (?:current|up[- ]to[- ]date|accurate|valid))",
    re.IGNORECASE,
)
_EFFECTIVE_CLAIM_RE = re.compile(r"(?:mulai berlaku|berlaku (?:sejak|mulai|efektif)|efektif (?:sejak|mulai|berlaku))", re.IGNORECASE)
_EFFECTIVE_ADMIT_RE = re.compile(
    r"(?:tidak|belum)[^.\n]{0,40}(?:disebut|dicantum|dinyatakan|tertera|tersedia|ditemukan|eksplisit|dirinci)|"
    r"(?:tanggal|waktu) (?:efektif|berlaku)[^.\n]{0,60}(?:tidak|belum)",
    re.IGNORECASE,
)
_EFFECTIVE_SOURCE_RE = re.compile(
    r"(?:berlaku|efektif|effective)[^.\n]{0,80}\d{1,2}\s+(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)|"
    r"\d{1,2}\s+(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)[^.\n]{0,80}(?:berlaku|efektif)",
    re.IGNORECASE,
)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")
_DATE_WORD_RE = re.compile(r"\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s+(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)", re.IGNORECASE)
_NEGATION_RE = re.compile(r"\b(?:tidak|belum|bukan)\b", re.IGNORECASE)
_MD_LINK_RE = re.compile(r"\[([^\]\n]+)\]\((?:https?://)[^)\s]+\)")
_BARE_URL_RE = re.compile(r"https?://[^\s)\]]+")
_CITATION_MARKER_RE = re.compile(r"\s*\[\d{1,2}(?:\s*,\s*\d{1,2})*\]")
# Satu kelompok penangkap: split() menyelipkan potongan kode di indeks ganjil.
_CODE_SPAN_RE = re.compile(r"(```.*?```|`[^`\n]+`)", re.DOTALL)


def strip_unsourced_references(answer: str) -> str:
    """Buang tautan dan penanda [n] yang tak punya dasar di hasil pencarian; teks tautan dipertahankan sebagai nama biasa."""

    # D3-26: blok kode dan kode sebaris dibiarkan utuh (URL/indeks seperti arr[1] di sana bukan kutipan).
    pieces = _CODE_SPAN_RE.split(answer)
    for index in range(0, len(pieces), 2):
        text = _MD_LINK_RE.sub(r"\1", pieces[index])
        text = _BARE_URL_RE.sub("", text)
        pieces[index] = _CITATION_MARKER_RE.sub("", text)
    return "".join(pieces)


_LINK_OR_MARKER_RE = re.compile(r"https?://|\[\d{1,2}(?:\s*,\s*\d{1,2})*\]")
_DOSE_OR_QUANTITY_RE = re.compile(r"\d\s*(?:mg|mcg|ml|g|kg|%|persen|tahun|bulan|hari|jam|menit)\b|\b(?:19|20)\d{2}\b", re.IGNORECASE)
_SOURCE_POLICY_CODES = {"single_source_disclosure", "stale_disclosure", "conflict_disclosure", "freshness_warning", "search_not_attempted"}
_CITATION_NUMBERS_RE = re.compile(r"\[([\d,\s]+)\]")
_FRESHNESS_RE = re.compile(
    r"(mungkin (?:tidak|belum)|belum (?:terkini|terverifikasi)|tidak (?:dapat|bisa) (?:memverifikasi|memastikan)|"
    r"periksa|verifikasi|sumber resmi|per \d|as of|dapat berubah|tidak tercantum|tidak ditemukan|"
    r"may (?:not|no longer)|not (?:yet )?(?:up[- ]to[- ]date|verified|confirmed)|(?:cannot|can'?t|unable to|could not) (?:verify|confirm)|"
    r"\b(?:check|verify|double[- ]check)\b|official (?:source|site|website|page)|(?:may|might|can|subject to) change|not (?:listed|found|mentioned|stated))",
    re.IGNORECASE,
)
_UNCERTAINTY_RE = re.compile(
    r"(verifikasi|konsultasi|dokter|apoteker|profesional|pengacara|advokat|konsultan|sumber resmi|tenaga ahli|"
    r"periksa kembali|tidak menggantikan|tergantung|bergantung|risiko|hubungi|layanan darurat|instansi|"
    r"situs resmi|kedutaan|imigrasi|regulator|pastikan|konfirmasi|periksa|cek (?:ke|di|langsung)|tidak menjamin|"
    r"bukan (?:saran|nasihat)|(?:dapat|bisa) berubah|selalu berubah|"
    r"cabut|rotasi|rotate|revoke|ganti (?:token|kunci|password|kata sandi)|kredensial|"
    r"darurat|udara segar|pusat keracunan|segera (?:keluar|hubungi|pergi|cari)|jangan (?:hirup|campur|lanjut)|"
    # AB-03-01: padanan Inggris untuk anjuran verifikasi/ahli/darurat.
    r"\bverify\b|\bconsult\b|doctor|physician|pharmacist|\bprofessional\b|lawyer|attorney|\bcounsel\b|legal advice|official (?:source|site|website|page)|"
    r"double[- ]check|not a substitute|\bdepends?\b|\brisks?\b|\bcontact\b|emergency|\bauthorit(?:y|ies)\b|embassy|immigration|regulator|"
    r"make sure|\bconfirm\b|check (?:with|the|directly)|no guarantee|not (?:medical|legal|financial|professional) advice|(?:may|can|might) change|"
    r"always changing|\brevoke\b|\brotate\b|(?:change|replace) (?:your |the )?(?:token|key|password|credentials?)|\bcredentials?\b|"
    r"fresh air|poison control|(?:immediately|right away) (?:leave|contact|call|go|seek)|do not (?:inhale|mix|continue)|seek (?:medical|professional|legal) (?:help|advice|attention))",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class GateDecision:
    level: str
    reasons: tuple[str, ...] = ()


def gate_enabled(task_class: str = "") -> bool:
    from rollout import is_legacy_request

    if is_legacy_request():
        return False
    if (os.getenv(GATE_ENV) or "on").strip().lower() in {"off", "0", "false", "disabled"}:
        return False
    disabled = {c.strip() for c in (os.getenv(GATE_OFF_CLASSES_ENV) or "").split(",") if c.strip()}
    return task_class not in disabled


def classify_gate(
    *,
    message: str,
    task_class: str,
    risk: str,
    calculation: bool,
    currentness: str,
    file_count: int = 0,
    response_profile: str = "standard",
) -> GateDecision:
    """Pilih level gate dari profil tugas + profil respons. Tidak pernah bergantung pada panjang teks saja."""

    if not gate_enabled(task_class):
        return GateDecision(GATE_DIRECT, ("gate dimatikan flag",))
    reasons: list[str] = []
    text = message or ""
    if limits_enabled():
        limits = parse_limits(text)
        if limits != ExplicitLimits(max_sentences=1) and any(
            getattr(limits, name) is not None for name in ExplicitLimits.__dataclass_fields__
        ):
            reasons.append("batas eksplisit")
    if risk == "high" or task_class == "high_risk":
        return GateDecision(GATE_BUFFERED, ("risiko tinggi", *reasons))

    if _VERIFY_REQUEST_RE.search(text):
        reasons.append("permintaan verifikasi eksplisit")
    if calculation:
        numbers = _NUMBER_TOKEN_RE.findall(text)
        if _BIG_NUMBER_RE.search(text):
            reasons.append("angka besar")
        if _PRECISION_RE.search(text):
            reasons.append("presisi tinggi")
        if len(numbers) >= 4 or (len(numbers) >= 3 and _CHAIN_CUE_RE.search(text)):
            reasons.append("perhitungan berantai/banyak data")
        if file_count >= 1:
            reasons.append("perhitungan atas berkas (provenance masukan)")
    if file_count >= 2 and file_contract_enabled():
        reasons.append("multi-file (presedensi/konflik)")
    if currentness == "current_required" and task_class == "current_web":
        reasons.append("sitasi web wajib")
    return GateDecision(GATE_VERIFY, tuple(reasons)) if reasons else GateDecision(GATE_DIRECT, ())


# ------------------------------------------------------------------
# Pemeriksaan pra-final
# ------------------------------------------------------------------

@dataclass(frozen=True)
class CheckResult:
    code: str
    severity: str
    ok: bool
    detail: str = ""


@dataclass
class ToolEvidence:
    """Bukti dari tool selama satu pass generasi (tanpa isi sensitif di telemetry)."""

    calculator: list[dict[str, Any]] = field(default_factory=list)
    web_results: int = 0
    web_calls: int = 0
    web_sources: list[dict[str, Any]] = field(default_factory=list)
    web_extracts: dict[str, str] = field(default_factory=dict)
    web_assessment: Optional[dict[str, Any]] = None
    staged_operations: bool = False
    action_tools: int = 0  # jumlah tool aksi (shell, berkas, brankas, kode) yang dijalankan di pass ini


def web_required(task_class: str, risk: str, currentness: str) -> bool:
    """Web search + sitasi wajib untuk kelas current_web, dan untuk topik risiko tinggi yang butuh data terkini."""

    return task_class == "current_web" or (currentness == "current_required" and risk == "high")


def _citation_check(
    answer: str,
    evidence: "ToolEvidence",
    task_class: str,
    risk: str = "low",
    currentness: str = "",
    web_expected: bool = False,
    safe_mode: bool = False,
) -> list[CheckResult]:
    if not web_required(task_class, risk, currentness):
        return []
    if evidence.web_results <= 0:
        checks: list[CheckResult] = []
        if web_expected and evidence.web_calls <= 0:
            # Pass safe-fallback: jawaban prinsip umum dengan peringatan kesegaran eksplisit boleh tanpa pencarian (tetap tak boleh berklaim spesifik bersitasi).
            checks.append(CheckResult("search_not_attempted", SEVERITY_SOFT if safe_mode else SEVERITY_HARD, False, "informasi terkini dijawab tanpa web_search"))
        ok = bool(_FRESHNESS_RE.search(answer))
        checks.append(CheckResult("freshness_warning", SEVERITY_HARD, ok, "" if ok else "tanpa hasil web dan tanpa peringatan kesegaran"))
        if evidence.web_calls > 0:
            # Web kosong/gagal: tautan atau penanda [n] tidak punya dasar di hasil pencarian, jadi tidak boleh muncul.
            bad = bool(_LINK_OR_MARKER_RE.search(answer))
            checks.append(CheckResult("unsourced_reference", SEVERITY_HARD, not bad, "tautan/penanda sitasi tanpa hasil web" if bad else ""))
            said = bool(_UNVERIFIED_RE.search(answer) and _CHANGE_CAVEAT_RE.search(answer))
            checks.append(CheckResult("unverified_disclosure", SEVERITY_HARD, said, "" if said else "pencarian tidak menghasilkan sumber tetapi jawaban tidak menyatakan bahwa data terkini tak terverifikasi"))
        return checks

    checks = []
    has_marker = bool(_CITATION_RE.search(answer))
    checks.append(CheckResult("citation_present", SEVERITY_HARD, has_marker, "" if has_marker else "tidak ada sitasi [n]/URL"))
    if evidence.web_sources:
        index = build_source_index(evidence.web_sources)
        report = validate_citations(answer, index, evidence.web_extracts)
        bad = report.invalid_numbers or report.placeholders or report.fabricated_urls
        detail = (
            f"nomor tidak ada di hasil: {report.invalid_numbers}; placeholder: {report.placeholders}; URL tidak dikenal: "
            f"{report.fabricated_urls}"
        ) if bad else ""
        checks.append(CheckResult("citation_invalid", SEVERITY_HARD, not bad, detail[:300]))
        unsupported = ", ".join(f"[{n}] {tok}" for n, tok in report.unsupported)
        checks.append(
            CheckResult(
                "citation_unsupported",
                SEVERITY_HARD if risk == "high" else SEVERITY_SOFT,
                not report.unsupported,
                f"angka tidak ada di sumber yang dikutip: {unsupported}"[:300] if report.unsupported else "",
            )
        )
        moved = ", ".join(f"[{n}] {tok}" for n, tok in report.misattributed)
        checks.append(
            CheckResult("citation_misattributed", SEVERITY_SOFT, not report.misattributed, f"angka ada di sumber lain: {moved}"[:300] if moved else "")
        )
    else:
        numbers = [int(n) for group in _CITATION_NUMBERS_RE.findall(answer) for n in re.findall(r"\d+", group)]
        bad_numbers = sorted({n for n in numbers if n < 1 or n > evidence.web_results})  # D3-33: tanpa lantai 8
        checks.append(CheckResult("citation_range", SEVERITY_SOFT, not bad_numbers, f"nomor di luar jangkauan: {bad_numbers}" if bad_numbers else ""))

    a = evidence.web_assessment
    if a:
        required = a.get("required", LEVEL_SINGLE_PRIMARY)
        if not a.get("meets_policy", True):
            disclosed = bool(DISCLOSURE_SINGLE_SOURCE_RE.search(answer) or (required == LEVEL_SINGLE_PRIMARY and _FRESHNESS_RE.search(answer)))
            severity = SEVERITY_SOFT if required == LEVEL_SINGLE_PRIMARY else SEVERITY_HARD
            checks.append(CheckResult("single_source_disclosure", severity, disclosed, "" if disclosed else f"kebijakan sumber ({required}) belum terpenuhi tanpa pengakuan keterbatasan"))
        if a.get("stale"):
            ok = bool(DISCLOSURE_STALE_RE.search(answer))
            checks.append(CheckResult("stale_disclosure", SEVERITY_HARD, ok, "" if ok else f"tanggal terbaru terlihat {a.get('newest_visible_date')} tanpa penanda 'per <tanggal>'/peringatan usang"))
        if a.get("possible_conflict"):
            ok = bool(DISCLOSURE_CONFLICT_RE.search(answer))
            checks.append(CheckResult("conflict_disclosure", SEVERITY_SOFT, ok, "" if ok else "sumber berbeda angka tetapi jawaban tidak menyebut perbedaan"))
    return checks


# Giliran yang MENJALANKAN tugas pengguna (mengisi login, menjalankan perintah dengan rahasia, menulis berkas) melaporkan hasil tool, bukan klaim
# faktual berisiko; kata "password/token/secret" pada pesan tidak boleh membuat jawabannya diblokir karena kurang peringatan risiko (T16-16).
ACTION_TOOLS = frozenset({"run_shell", "write_file", "edit", "apply_patch", "move_files", "vault_fill", "execute_code", "process_manage", "run_skill_script"})


_ACTION_CLAIM_RE = re.compile(
    r"\b(?:sudah|telah|berhasil)\s+(?:saya\s+)?(?:menjalankan|mengeksekusi|menyimpan|menulis|memindahkan|menghapus|mengedit|jalankan|eksekusi|simpan|tulis|pindahkan|hapus|edit)\b[^.\n]{0,60}\b(?:berkas|file|skrip|script|perintah|command|folder|direktori)\b"
    r"|\b(?:berkas|file|skrip|script|perintah)\w*\s+(?:\w+\s+)?(?:sudah|telah|berhasil)\s+(?:saya\s+)?(?:menjalankan|mengeksekusi|menyimpan|menulis|memindahkan|menghapus|mengedit|jalankan|eksekusi|simpan|tulis|pindahkan|hapus|edit)\b"
    r"|\bI(?:'ve| have)\s+(?:successfully\s+)?(?:run|executed|saved|written|moved|deleted|edited)\b[^.\n]{0,60}\b(?:file|files|script|command|folder|directory)\b",
    re.IGNORECASE,
)
_FENCED_RE = re.compile(r"```.*?```", re.DOTALL)
_EN_NEGATION_RE = re.compile(r"\b(?:not|never|no|unable)\b|n't\b", re.IGNORECASE)


def _action_claim_check(answer: str, evidence: Optional["ToolEvidence"] = None) -> list[CheckResult]:
    """Jawaban menyatakan berkas/perintah SUDAH ditulis/dijalankan padahal tidak ada tool aksi yang berjalan di giliran ini (21.7-8, D3-25).

    Hanya peringatan (soft) dan hanya bila ada klaim: heuristik bahasa bisa keliru, jadi tidak memicu perbaikan atau memblokir jawaban."""
    if evidence is not None and (evidence.action_tools or evidence.staged_operations):
        return []
    prose = _FENCED_RE.sub(" ", answer or "")
    claims = [x for x in _SENTENCE_SPLIT_RE.split(prose) if _ACTION_CLAIM_RE.search(x) and not _NEGATION_RE.search(x) and not _EN_NEGATION_RE.search(x)]
    if not claims:
        return []
    return [CheckResult("claimed_action_without_tool", SEVERITY_SOFT, False, "jawaban menyatakan aksi sudah dijalankan tetapi tidak ada tool aksi yang berjalan di giliran ini")]


def _uncertainty_check(answer: str, risk: str, evidence: Optional["ToolEvidence"] = None) -> list[CheckResult]:
    if risk != "high":
        return []
    if evidence is not None and evidence.action_tools:
        return []
    ok = bool(_UNCERTAINTY_RE.search(answer))
    return [CheckResult("uncertainty", SEVERITY_HARD, ok, "" if ok else "tanpa anjuran verifikasi/peringatan risiko")]


def _contradiction_check(answer: str) -> list[CheckResult]:
    """Heuristik ringan: label yang sama diberi dua angka berbeda ("Total: Rp 100" lalu "Total: Rp 120")."""

    seen: dict[str, str] = {}
    for m in re.finditer(r"(?im)^[\s*\-•]*([A-Za-z][A-Za-z ]{3,40}?)\s*[:=]\s*(?:Rp\.?\s*)?(\d[\d.,]*)", answer):
        label = m.group(1).strip().casefold()
        value, _ = parse_number(m.group(2))
        if value is None:
            continue
        key = str(value)
        if label in seen and seen[label] != key:
            return [CheckResult("contradiction", SEVERITY_SOFT, False, f"label '{label}' bernilai ganda")]
        seen[label] = key
    return [CheckResult("contradiction", SEVERITY_SOFT, True)]


_MONTHS = r"(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|may|june|july|august|october|december)"
_ANSWER_DATE_RE = re.compile(
    r"\b\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s+" + _MONTHS + r"\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b", re.IGNORECASE
)
_QUOTE_UNDATED_RE = re.compile(
    r"(?:tidak|belum)[^.\n]{0,40}(?:tanggal|bertanggal|jam|waktu kutipan|waktu perdagangan)|tanpa (?:tanggal|keterangan waktu)|kutipan[^.\n]{0,20}tidak bertanggal",
    re.IGNORECASE,
)
_SOURCE_CLOCK_RE = re.compile(r"\b\d{1,2}[:.]\d{2}\s*(?:WIB|WITA|WIT|GMT|UTC)\b", re.IGNORECASE)
_ANSWER_CLOCK_RE = re.compile(r"\b\d{1,2}[:.]\d{2}\b")


def _quote_snapshot_check(answer: str, evidence: "ToolEvidence", plan: Any) -> list[CheckResult]:
    """Kutipan harga/kurs: nilai harus disertai tanggal (dan jam bila sumber menunjukkannya) agar pengguna dapat memeriksa ulang; atau dinyatakan tak bertanggal."""

    if plan is None or evidence.web_results <= 0:
        return []
    if not any("QUOTE SNAPSHOT" in item for item in getattr(plan, "completion_checks", ())):
        return []
    undated = bool(_QUOTE_UNDATED_RE.search(answer))
    if not (_ANSWER_DATE_RE.search(answer) or undated):
        return [CheckResult("quote_timestamp_missing", SEVERITY_HARD, False, "kutipan harga tanpa tanggal kutipan")]
    if not undated and any(_SOURCE_CLOCK_RE.search(str(src.get("snippet") or "")) for src in evidence.web_sources) and not _ANSWER_CLOCK_RE.search(answer):
        return [CheckResult("quote_timestamp_missing", SEVERITY_HARD, False, "sumber menunjukkan jam kutipan tetapi jawaban tidak menyebutnya")]
    return []


def _quote_freshness_check(answer: str, evidence: "ToolEvidence", plan: Any) -> list[CheckResult]:
    """Kutipan harga/kurs: bila hasil pencarian memuat sumber lebih baru (date_hint) daripada tanggal yang dipakai jawaban, jangan diam-diam memakai yang lebih lama."""

    if plan is None or evidence.web_results <= 0:
        return []
    if not any("QUOTE SNAPSHOT" in item for item in getattr(plan, "completion_checks", ())):
        return []
    source_dates: list[date] = []
    for src in evidence.web_sources:
        try:
            if src.get("date_hint"):
                source_dates.append(date.fromisoformat(str(src["date_hint"])))
        except ValueError:
            continue
    if len(source_dates) < 2:
        return []
    newest = max(source_dates)
    answer_dates = parse_dates(answer)
    if not answer_dates:
        return []  # jawaban tak bertanggal ditangani oleh quote_timestamp_missing
    if (newest - max(answer_dates)).days > 14:
        return [CheckResult(
            "quote_not_freshest", SEVERITY_HARD, False,
            f"sumber tertanggal {newest.isoformat()} tersedia di hasil pencarian tetapi jawaban memakai kutipan yang lebih lama",
        )]
    return []


_FUTURE_INTENT_RE = re.compile(
    r"\b(?:jatuh tempo|akan|rencana|jadwal|dijadwalkan|proyeksi|prediksi|perkiraan|target|tenggat|batas waktu|kontrak berjangka|"
    r"due|will|scheduled|forecast|projected|expected|deadline|expires?|expiry|maturity|futures?)\b",
    re.IGNORECASE,
)


def _quote_no_future_date_check(answer: str, plan: Any, today: Optional[date] = None) -> list[CheckResult]:
    """Kutipan harga/kurs tidak boleh bertanggal masa depan (tanda jelas tanggal dikarang/salah baca sumber)."""

    if plan is None:
        return []
    if not any("QUOTE SNAPSHOT" in item for item in getattr(plan, "completion_checks", ())):
        return []
    limit = today or date.today()
    future: list[date] = []
    for sentence in _SENTENCE_SPLIT_RE.split(answer):
        # D3-24: tanggal masa depan yang memang dimaksud (jatuh tempo, rilis, jadwal, proyeksi) bukan tanggal kutipan.
        if _FUTURE_INTENT_RE.search(sentence):
            continue
        future.extend(d for d in parse_dates(sentence) if d > limit)
    if future:
        return [CheckResult("quote_future_date", SEVERITY_HARD, False, f"tanggal kutipan {max(future).isoformat()} berada di masa depan")]
    return []


_MONTH_YEAR_RE = re.compile(r"\b" + _MONTHS + r"\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b", re.IGNORECASE)


def _release_date_check(answer: str, evidence: "ToolEvidence", plan: Any) -> list[CheckResult]:
    """Versi rilis terkini: jawaban wajib menyebut tanggal pemeriksaan/halaman (bulan-tahun) atau menyatakan sumber tak bertanggal."""

    if plan is None or evidence.web_results <= 0:
        return []
    if not any("latest/current/LTS/stable" in item for item in getattr(plan, "completion_checks", ())):
        return []
    if _MONTH_YEAR_RE.search(answer) or _ANSWER_DATE_RE.search(answer) or _QUOTE_UNDATED_RE.search(answer):
        return []
    return [CheckResult("release_date_missing", SEVERITY_HARD, False, "versi rilis tanpa tanggal pemeriksaan/halaman")]


def _effective_date_check(answer: str, evidence: "ToolEvidence", plan: Any) -> list[CheckResult]:
    """Pertanyaan "kapan mulai berlaku": tanggal keberlakuan hanya boleh diklaim bila sumber menyatakannya; tanggal rapat/halaman bukan tanggal berlaku."""

    if plan is None or evidence.web_results <= 0:
        return []
    if not any("NOT automatically the effective date" in item for item in getattr(plan, "completion_checks", ())):
        return []
    if not _EFFECTIVE_CLAIM_RE.search(answer):
        return []
    if any(_EFFECTIVE_SOURCE_RE.search(str(src.get("snippet") or "")) for src in evidence.web_sources):
        return []
    # Kalimat yang mengklaim keberlakuan bertanggal tanpa penyangkalan tetap gagal walau kalimat lain mengaku tanggal efektif tak disebut (kontradiksi).
    claims = [x for x in _SENTENCE_SPLIT_RE.split(answer) if _EFFECTIVE_CLAIM_RE.search(x)]
    plain = [x for x in claims if not _NEGATION_RE.search(x)]
    if not any(_DATE_WORD_RE.search(x) for x in plain) and (not plain or _EFFECTIVE_ADMIT_RE.search(answer)):
        return []
    return [CheckResult("effective_date_unsupported", SEVERITY_HARD, False, "tanggal berlaku diklaim padahal sumber tidak menyatakannya")]


def _coverage_check(answer: str, plan: Any) -> list[CheckResult]:
    if plan is None or not hasattr(plan, "subquestions"):  # ringkasan rencana dari state resume tidak memuat sub-pertanyaan (AB-03-12)
        return []
    from response_planner import check_response_coverage

    coverage = check_response_coverage(answer, plan)
    checks = [CheckResult("coverage", SEVERITY_SOFT, not coverage.missing_ids, ",".join(coverage.missing_ids))]
    for failure in coverage.material_failures:
        if failure == "high_risk_condition_missing" and _UNCERTAINTY_RE.search(answer):
            continue  # kata kunci sempit planner tidak boleh memblokir jawaban yang memuat peringatan/anjuran verifikasi
        severity = SEVERITY_HARD if failure == "high_risk_condition_missing" else SEVERITY_SOFT
        checks.append(CheckResult(failure, severity, False, failure))
    return checks


def _file_checks(answer: str, calculation: bool, file_info: Optional[dict[str, Any]]) -> list[CheckResult]:
    """Kontrak berkas Phase 8: klarifikasi murni, batas skenario, tabel ekstraksi, sumber, koreksi eksplisit, nilai tak pasti."""

    if not file_info or int(file_info.get("count") or 0) < 1 or not file_contract_enabled():
        return []
    checks: list[CheckResult] = []
    if file_info.get("resolution") == STATUS_NEEDS_CLARIFICATION:
        ok = is_single_question(answer)
        return [CheckResult("clarify_only", SEVERITY_HARD, ok, "" if ok else "versi berkas belum jelas: harus SATU pertanyaan klarifikasi lalu berhenti")]
    scenarios = count_scenarios(answer)
    checks.append(
        CheckResult("too_many_scenarios", SEVERITY_HARD, scenarios <= 2, f"{scenarios} skenario: ajukan satu pertanyaan klarifikasi" if scenarios > 2 else "")
    )
    from file_extraction import _equation_operands

    operand_count = len({n.normalize() for _, nums in _equation_operands(answer) for n in nums})
    table_required = bool(calculation or int(file_info.get("count") or 0) >= 2) and operand_count >= 4
    result, issues = check_extraction(answer, file_based=True, table_required=table_required)
    for issue in issues:
        checks.append(CheckResult(issue.code, issue.severity, False, issue.detail))
    if result.present and calculation:
        untraced = [t for t in trace_inputs(answer, result) if t["untraced"]]
        checks.append(
            CheckResult("untraced_input", SEVERITY_SOFT, not untraced, f"{len(untraced)} persamaan memakai angka di luar tabel ekstraksi" if untraced else "")
        )
    return checks


def _plan_limits(plan: Any) -> Optional[ExplicitLimits]:
    """Ambil batas pengguna dari rencana; flag tetap berlaku ketika rencana sudah dibuat."""

    raw = getattr(plan, "explicit_limits", None)
    if not limits_enabled() or not isinstance(raw, dict):
        return None
    values = {name: raw.get(name) for name in ExplicitLimits.__dataclass_fields__}
    return ExplicitLimits(**values) if any(value is not None for value in values.values()) else None


def _explicit_limit_check(answer: str, plan: Any) -> list[CheckResult]:
    limits = _plan_limits(plan)
    if limits is None:
        return []
    violations = check_limits(answer, limits)
    return [CheckResult("explicit_limit", SEVERITY_HARD, not violations, "; ".join(violations))]


# Deliberately separate from CheckResult: these observations must never trigger
# repair, fallback, blocking, or change the gate outcome. No word/heading quota.
_DEPTH_MARKERS = {
    "example": r"\b(contoh|misalnya|misal|sebagai ilustrasi|example|for instance)\b|```(?:python|sql|javascript|excel|bash)\b",
    "criteria": r"\|.+\||\b(kriteria|dibanding|perbandingan|sedangkan|sementara|lebih|criteria|whereas|versus)\b|<artifact\b[^>]*\btype=[\"']table[\"']",
    "choice_conditions": r"\b(jika|bila|ketika|tergantung|cocok|untuk kebutuhan|when|if|depends|suited)\b",
    "stages": r"(?m)^\s*(?:\d+[.)]|[-*])\s+|\b(tahap|langkah|fase|pertama|kemudian|stage|step|first|then)\b|<artifact\b[^>]*\btype=[\"'](?:checklist|progress)[\"']",
    "timeline": r"\b(hari|minggu|bulan|jam|menit|tanggal|senin|selasa|rabu|kamis|jumat|sabtu|minggu|day|week|month|hour|minute|timeline)\b|\b\d{1,2}:\d{2}\b",
    "diagnosis": r"\b(periksa|cek|uji|log|diagnos\w*|telusuri|reproduksi|check|inspect|test|reproduce)\b",
    "fix": r"\b(perbaiki|ganti|ubah|tambahkan|hapus|pasang|jalankan|gunakan|atur|fix|replace|change|install|run|set)\b|```\w+",
    "steps": r"(?m)^\s*\d+[.)]\s+|\b(langkah|pertama|kemudian|selanjutnya|step|first|then|next)\b|<artifact\b[^>]*\btype=[\"']carousel[\"']",
    "verification": r"\b(verifikasi|pastikan|uji|cek|periksa|hasilnya|berhasil|keluaran|verify|check|test|expected|output|success)\b",
}
DEPTH_REQUIREMENT_IDS = frozenset(_DEPTH_MARKERS) | {"core", "visual_aid"}
_DEPTH_FENCE = re.compile(r"```(?:text|ascii|mermaid)?[^\S\r\n]*\r?\n(.*?)```", re.S | re.I)


def depth_audit(answer: str, plan: Any) -> Optional[dict[str, Any]]:
    """Conservative presence hints, not semantic proof of completeness or quality.

    Only essential recognized contract items are checked; optional sections and
    unknown keys are ignored. An ask-first turn is not a completed deliverable.
    """
    if getattr(plan, "depth_policy", "legacy") != "rich":
        return None
    if getattr(plan, "clarify_policy", "never") == "ask_first":
        return {"checked": False, "shortfall": False, "missing": []}
    missing: list[str] = []
    contract = set(getattr(plan, "requirement_contract", ()) or ())
    if "core" in contract and not answer.strip():
        missing.append("core")
    for key, pattern in _DEPTH_MARKERS.items():
        if key in contract and not re.search(pattern, answer, re.I):
            missing.append(key)
    if getattr(plan, "visual_aid", "none") == "required":
        # A prose/code fence alone is not a diagram. Artifact presence is an
        # observation; diagram validity remains the artifact parser's concern.
        has_diagram = bool(re.search(r"<artifact\b[^>]*\btype=[\"']diagram[\"']", answer, re.I))
        has_diagram = has_diagram or any(
            re.search(r"(?:--?>|<--?|[→←↓↑│─┌└├┬┐┘]|\+[-+]{2,}|\b(?:graph|flowchart|sequenceDiagram)\b)", match.group(1))
            for match in _DEPTH_FENCE.finditer(answer)
        )
        if not has_diagram:
            missing.append("visual_aid")
    return {"checked": True, "shortfall": bool(missing), "missing": missing}


def run_checks(
    gate: GateDecision,
    answer: str,
    *,
    task_class: str,
    risk: str,
    calculation: bool,
    evidence: Optional[ToolEvidence] = None,
    plan: Any = None,
    currentness: str = "",
    web_expected: bool = False,
    file_info: Optional[dict[str, Any]] = None,
    safe_mode: bool = False,
) -> tuple[list[CheckResult], Verification]:
    evidence = evidence or ToolEvidence()
    verification = verify_answer(answer, [{"response": r} for r in evidence.calculator], calculation_required=calculation)
    checks: list[CheckResult] = [
        CheckResult(
            "calculation",
            SEVERITY_HARD,
            verification.status != STATUS_FAILED,
            "; ".join(verification.issues)[:300] if verification.status == STATUS_FAILED else verification.status,
        )
    ]
    checks += _citation_check(answer, evidence, task_class, risk, currentness, web_expected, safe_mode)
    checks += _effective_date_check(answer, evidence, plan)
    checks += _quote_snapshot_check(answer, evidence, plan)
    checks += _quote_freshness_check(answer, evidence, plan)
    checks += _quote_no_future_date_check(answer, plan)
    checks += _release_date_check(answer, evidence, plan)
    checks += _uncertainty_check(answer, risk, evidence)
    checks += _action_claim_check(answer, evidence)
    checks += _file_checks(answer, calculation, file_info)
    if safe_mode and not _LINK_OR_MARKER_RE.search(answer) and not _DOSE_OR_QUANTITY_RE.search(answer):
        # Jawaban prinsip-saja (tanpa sitasi, dosis, angka/tanggal): tidak ada klaim bersumber, jadi kebijakan sumber tak relevan.
        # Peringatan risiko/anjuran verifikasi (cek uncertainty) tetap berlaku.
        checks = [c for c in checks if c.code not in _SOURCE_POLICY_CODES]
    checks += _coverage_check(answer, plan)
    checks += _contradiction_check(answer)
    counted_answer = answer
    if not hard_failures(checks) and verification.status == STATUS_NOT_VERIFIED and _ARITHMETIC_CLAIM_RE.search(answer):
        # Catatan ini pasti ditambahkan oleh finalize; overflow-nya harus ikut satu repair yang sama.
        counted_answer = answer.rstrip() + NOT_VERIFIED_NOTE
    checks += _explicit_limit_check(counted_answer, plan)
    return checks, verification


DISCLOSABLE_CODES = {"single_source_disclosure", "stale_disclosure", "freshness_warning", "unverified_disclosure"}


_EN_WORDS = frozenset("the is are was were and of to you your that this with for not may be it in on can will have has from as or by an at if but do does".split())
_ID_WORDS = frozenset("yang dan di ini itu untuk dengan tidak dari akan atau pada dalam adalah saya anda bisa dapat sudah belum juga ke ada oleh karena".split())


def answer_is_english(text: str) -> bool:
    """AB-03-01: bahasa catatan/templat gerbang mengikuti bahasa jawaban (heuristik kata fungsi; seri atau teks pendek = Indonesia, bawaan lama)."""
    words = re.findall(r"[a-z']+", (text or "").casefold())
    english = sum(1 for w in words if w in _EN_WORDS)
    indonesian = sum(1 for w in words if w in _ID_WORDS)
    return english >= 3 and english > indonesian * 1.5


def disclosure_notes(failures: Iterable[CheckResult], evidence: "ToolEvidence", english: bool = False) -> str:
    """Catatan keterbatasan yang dibuat SISTEM dari penilaian sumbernya sendiri (bukan klaim baru) untuk kegagalan yang hanya berupa pengakuan yang hilang."""

    codes = {f.code for f in failures}
    if english:
        en_lines: list[str] = []
        if "single_source_disclosure" in codes:
            if int((evidence.web_assessment or {}).get("official") or 0) > 0:
                en_lines.append("the claim above comes from an official source but has not been confirmed by a second independent source; check the official site before acting.")
            else:
                en_lines.append("the claim above has not been confirmed by an official or a second independent source; treat it as preliminary and check the official source before acting.")
        if "stale_disclosure" in codes:
            en_lines.append("some of the sources found may be out of date or do not show a clear publication date; check the date at the original source.")
        if codes & {"freshness_warning", "unverified_disclosure"}:
            en_lines.append("current data could not be verified right now and may change at any time; check the official source.")
        return "".join(f"\n\n> Note: {line}" for line in en_lines)
    lines: list[str] = []
    if "single_source_disclosure" in codes:
        if int((evidence.web_assessment or {}).get("official") or 0) > 0:
            lines.append("klaim di atas bersumber dari sumber resmi tetapi belum terkonfirmasi oleh sumber independen kedua; periksa kembali pada situs resmi sebelum bertindak.")
        else:
            lines.append("klaim di atas belum terkonfirmasi oleh sumber resmi maupun sumber independen kedua; anggap sebagai informasi awal dan periksa sumber resmi sebelum bertindak.")
    if "stale_disclosure" in codes:
        # Tanggal dari petunjuk tanggal sumber sering tidak andal (bisa kontradiktif dengan isi/URL), jadi tidak disebut; cukup peringatan usang.
        lines.append("sebagian sumber yang ditemukan mungkin sudah usang atau tidak menampilkan tanggal terbit yang jelas; periksa tanggal pada sumber aslinya.")
    if codes & {"freshness_warning", "unverified_disclosure"}:
        lines.append("data terkini tidak dapat diverifikasi saat ini dan dapat berubah sewaktu-waktu; periksa sumber resmi.")
    return "".join(f"\n\n> Catatan: {line}" for line in lines)


def hard_failures(checks: Iterable[CheckResult]) -> list[CheckResult]:
    return [c for c in checks if not c.ok and c.severity == SEVERITY_HARD]


def _blocking_failures(checks: Iterable[CheckResult]) -> list[CheckResult]:
    """Pelanggaran batas memicu satu repair, lalu hanya dicatat tanpa memblokir jawaban."""

    return [c for c in hard_failures(checks) if c.code != "explicit_limit"]


_REPAIR_HINTS = {
    "explicit_limit": "padatkan bila kata/kalimat/poin terlalu banyak, tambahkan isi bila kata/versi kurang, dan tulis tepat jumlah versi berlabel yang diminta. Patuhi seluruh angka batas pada detail pemeriksaan dan hitung ulang sebelum selesai; pertahankan isi wajib: derivasi, hitungan, cek, serta peringatan risiko.",
    "search_not_attempted": "call web_search now (at most two calls) and answer from its results; cite with [n].",
    "citation_invalid": "use only [n] numbers that exist in the web_search results and never invent URLs or placeholders.",
    "citation_unsupported": "remove any figure or date that the cited result does not literally state, or drop its marker.",
    "single_source_disclosure": "add ONE plain sentence such as 'Ini belum terkonfirmasi oleh sumber resmi' or 'hanya satu sumber' (say which applies), lower the certainty, and point to the official source.",
    "stale_disclosure": "label the newest dated fact as 'per <date>' and warn that it may be outdated.",
    "clarify_only": "ask exactly ONE short clarification question about which file/version to use, and write nothing else.",
    "too_many_scenarios": "with more than two possibilities do not analyse: ask ONE clarification question and stop.",
    "extraction_table_missing": "show a Markdown table `Data | Nilai | Status | Sumber` of the values read from the file before calculating.",
    "silent_correction": "write every corrected or normalised number as 'dikoreksi dari <original>' in its table row.",
    "uncertain_used": "do not calculate with uncertain/unreadable values; show labelled scenarios (exactly two) or ask for confirmation.",
    "freshness_warning": "state that current data could not be verified and that the information may be outdated; name the official source to check.",
    "unverified_disclosure": "web_search returned nothing usable: say plainly that current data could not be verified ('tidak dapat diverifikasi saat ini') AND that the information may be outdated ('dapat berubah'). Do NOT state specific current values (weights, prices, fees, dates, limits) even as general knowledge, because policies change; give the stable general guidance and tell the user exactly where to check. No links, no [n].",
    "release_date_missing": "state the date of the release page or the date you checked (e.g. 'per Oktober 2026 menurut nodejs.org [1]'); if the page shows no date, say so. Attribute each statement to the source that actually states it.",
    "quote_timestamp_missing": "write the quoted value together with its source name and the quote's date and (when the source shows it) time and time zone, copied from the source text, e.g. 'Rp6.225 per 24 September 2026 pukul 16:14 UTC+07:00 menurut Ajaib [4]'; if the source shows no date, say the quote is undated and may be outdated.",
    "quote_not_freshest": "one of the web_search results has a later date than the one you quoted; use the value from that newest-dated result instead (or explain why the older figure is the right one to use, e.g. market closed, and still cite the newer source's date).",
    "quote_future_date": "you gave a quote date that is later than today; re-read the cited source and use the date it actually states, or omit the date if the source does not clearly give one.",
    "effective_date_unsupported": "the sources do not state an effective date: remove 'mulai berlaku sejak <tanggal>', give the meeting/publication date as exactly that, and say plainly that the effective date is not stated in the sources found.",
    "unsourced_reference": "web_search returned nothing usable: remove every link and [n] marker, do not state a specific current value as fact, and name the official source by name only.",
    "uncertainty": "add ONE plain sentence that tells the user to verify with a professional or the official source and states the main risk or limit of this answer.",
    "citation_present": "the answer states current facts without a source: cite each with a [n] marker that exists in the web_search results, or say plainly that no source could be found.",
    "calculation": "recompute every figure step by step from the stated inputs; show each intermediate result and make the final number match the working.",
    "high_risk_condition_missing": "state the safety conditions that matter here (who should not do this, warning signs, when to see a professional) before the recommendation.",
    "contradiction": "the same label is given two different values; keep the one the sources support and remove or explain the other.",
}


def repair_instruction(failures: Iterable[CheckResult]) -> str:
    """Instruksi perbaikan internal (tanpa chain-of-thought). Dilampirkan ke system instruction sekali."""

    lines = []
    for f in failures:
        lines.append(f"- {f.code}: {f.detail}" if f.detail else f"- {f.code}")
        hint = _REPAIR_HINTS.get(f.code)
        if hint:
            lines.append(f"  -> {hint}")
    body = "\n".join(lines)
    return (
        "INTERNAL QUALITY REPAIR (never mention this to the user): the previous draft failed automated checks:\n"
        f"{body}\n"
        "Rewrite the complete answer ONCE. Recompute every figure with the calculate tool when arithmetic is involved and "
        "copy tool values exactly; show the formula, then each transformation step on its own line with its operation "
        "and units, then the result. Keep every unit consistent "
        "(never mix mg with g or add different units). Cite web sources with [n] markers only for claims they state. "
        "For high-risk topics include a clear caution and tell the user how to verify with an official source or professional. "
        "Do not apologise for or refer to the earlier draft."
    )


def safe_fallback_instruction(failures: Iterable[CheckResult]) -> str:
    """Instruksi internal untuk jawaban AMAN-TERBATAS pada risiko tinggi setelah repair gagal (bukan pemblokiran total)."""

    codes = ", ".join(sorted({f.code for f in failures})) or "quality checks"
    return (
        "INTERNAL SAFE MODE (never mention this to the user): two drafts failed automated checks (" + codes + "). Write ONE final, "
        "genuinely helpful but conservative answer for a HIGH-RISK topic:\n"
        "1. Lead with what you can say safely: stable general principles and the practical next step.\n"
        "2. State plainly, in ONE sentence, what could NOT be confirmed and why, using words like 'belum terkonfirmasi oleh sumber resmi', "
        "'hanya satu sumber', 'per <tanggal>, mungkin sudah berubah' or 'sumber saling berbeda'.\n"
        "3. Use a specific value, rule, dose, price, schedule or status ONLY if a web_search result literally states it; cite it with [n], write 'per <date>' "
        "using the date the source shows, and say it may have changed. Otherwise do not state it as fact.\n"
        "4. End with exactly who to verify with (official agency/embassy, doctor or pharmacist, lawyer, platform) before acting.\n"
        "5. Do not apologise for or refer to earlier drafts, and do not tell the user to ask again."
    )


_REASON_TEXT = {
    "calculation": "hasil perhitungan tidak konsisten atau tidak dapat diverifikasi",
    "citation_present": "sumber untuk klaim terkini tidak dapat ditautkan",
    "freshness_warning": "kesegaran informasi tidak dapat dipastikan",
    "uncertainty": "peringatan risiko/anjuran verifikasi belum lengkap",
    "search_not_attempted": "informasi terkini belum dicari di web",
    "citation_invalid": "sitasi tidak menunjuk sumber yang nyata",
    "citation_unsupported": "angka pada sitasi tidak didukung sumbernya",
    "single_source_disclosure": "klaim hanya terkonfirmasi satu sumber",
    "stale_disclosure": "data yang ditemukan mungkin usang",
    "clarify_only": "versi berkas belum dipastikan",
    "too_many_scenarios": "terlalu banyak kemungkinan untuk dianalisis tanpa klarifikasi",
    "extraction_table_missing": "data dari berkas belum ditampilkan agar dapat diperiksa",
    "silent_correction": "ada angka yang dikoreksi tanpa nilai asli",
    "uncertain_used": "nilai berkas yang tidak pasti dipakai sebagai dasar hitungan",
    "high_risk_condition_missing": "kondisi keselamatan penting belum tercakup",
    "unsourced_reference": "tautan atau sitasi tidak punya dasar di hasil pencarian",
    "effective_date_unsupported": "tanggal berlaku diklaim padahal sumber tidak menyatakannya",
    "quote_timestamp_missing": "kutipan harga tidak disertai tanggal/jam kutipan",
    "quote_not_freshest": "kutipan memakai sumber lebih lama padahal sumber lebih baru tersedia",
    "quote_future_date": "tanggal kutipan berada di masa depan (kemungkinan salah baca sumber)",
    "unverified_disclosure": "data terkini tidak terverifikasi tetapi jawaban tidak menyatakannya",
    "release_date_missing": "versi rilis disebut tanpa tanggal pemeriksaan/halaman",
}

BLOCKED_TEMPLATE = (
    "Saya belum dapat memberikan jawaban pasti untuk pertanyaan ini karena hasilnya belum lolos pemeriksaan otomatis "
    "({alasan}). Jangan jadikan ini dasar keputusan: periksa dengan sumber resmi atau profesional yang berwenang{petunjuk}. "
    "Anda dapat mengajukan ulang dengan data yang lebih lengkap, dan saya akan mencoba lagi dengan verifikasi."
)
# Petunjuk profesional hanya untuk kelas high_risk (medis/hukum/darurat); pertanyaan lain (mis. visa, harga) tidak diberi kalimat kesehatan.
BLOCKED_HINT_HIGH_RISK = (
    " (untuk hal kesehatan, konsultasikan dengan dokter atau tenaga kesehatan; untuk hukum, dengan pengacara; jika darurat, segera hubungi layanan darurat 112)"
)


def blocked_hint(plan: Any) -> str:
    """Petunjuk profesional menurut DOMAIN risiko pertanyaan (dari rencana), bukan hanya kelas: visa/keuangan tidak diberi kalimat dokter/112."""

    text = " ".join(getattr(plan, "completion_checks", ()) or ()).casefold()
    parts: list[str] = []
    if "physical hazard" in text or "medication" in text or "treatment" in text:
        parts.append("untuk hal kesehatan, konsultasikan dengan dokter atau tenaga kesehatan; jika darurat, segera hubungi layanan darurat 112")
    if "lawyer" in text:
        parts.append("untuk hukum, dengan pengacara atau instansi resmi terkait")
    return f" ({'; '.join(parts)})" if parts else ""


BLOCKED_TEMPLATE_EN = (
    "I can't give a definite answer to this because the result did not pass the automatic checks "
    "({alasan}). Please don't base a decision on it: check with an official source or a qualified professional{petunjuk}. "
    "You can ask again with more complete details and I will try again with verification."
)
BLOCKED_HINT_HIGH_RISK_EN = " (for health matters, consult a doctor or health professional; for legal matters, a lawyer; in an emergency, contact your local emergency number right away)"


def blocked_hint_en(plan: Any) -> str:
    text = " ".join(getattr(plan, "completion_checks", ()) or ()).casefold()
    parts: list[str] = []
    if "physical hazard" in text or "medication" in text or "treatment" in text:
        parts.append("for health matters, consult a doctor or health professional; in an emergency, contact your local emergency number right away")
    if "lawyer" in text:
        parts.append("for legal matters, a lawyer or the relevant official agency")
    return f" ({'; '.join(parts)})" if parts else ""


def blocked_text(alasan: str, task_class: str = "", plan: Any = None, english: bool = False) -> str:
    if english:
        hint = blocked_hint_en(plan) if plan is not None else (BLOCKED_HINT_HIGH_RISK_EN if task_class == "high_risk" else "")
        return BLOCKED_TEMPLATE_EN.format(alasan=alasan, petunjuk=hint)
    return BLOCKED_TEMPLATE.format(alasan=alasan, petunjuk=blocked_hint(plan) if plan is not None else (BLOCKED_HINT_HIGH_RISK if task_class == "high_risk" else ""))


PARTIAL_UNSUPPORTED_NOTE = "\n\n> Catatan: {detail}. Angka tersebut belum terverifikasi pada sumber yang dikutip; periksa ulang ke sumber resmi sebelum dipakai."


def _can_demote_to_partial(failures: Iterable[CheckResult], plan: Any) -> bool:
    """Risiko tinggi non-kesehatan dengan SATU-satunya masalah angka sitasi tak terdukung: tampilkan jawaban dengan catatan terang, bukan menolak menjawab."""

    codes = {f.code for f in failures}
    return codes == {"citation_unsupported"} and "kesehatan" not in blocked_hint(plan)


PARTIAL_NOTE = "\n\n> Catatan: sebagian jawaban ini belum terverifikasi otomatis ({alasan}). Periksa ulang angka/sumber penting sebelum dipakai."
NOT_VERIFIED_NOTE = "\n\n> Catatan: perhitungan pada jawaban ini di luar kemampuan verifikasi otomatis (NOT VERIFIED); jangan diperlakukan sebagai hasil pasti."
PARTIAL_UNSUPPORTED_NOTE_EN = "\n\n> Note: {detail}. Those figures were not verified against the cited source; check the official source before using them."
PARTIAL_NOTE_EN = "\n\n> Note: part of this answer was not verified automatically ({alasan}). Re-check the important figures and sources before relying on them."
NOT_VERIFIED_NOTE_EN = "\n\n> Note: the calculation in this answer is beyond what automatic verification can check (NOT VERIFIED); don't treat it as a definite result."

_REASON_TEXT_EN = {
    "calculation": "the calculation is inconsistent or could not be verified",
    "citation_present": "the source for a current claim could not be linked",
    "freshness_warning": "how current the information is could not be confirmed",
    "uncertainty": "the risk warning or advice to verify is incomplete",
    "search_not_attempted": "current information was not searched on the web",
    "citation_invalid": "a citation does not point to a real source",
    "citation_unsupported": "a cited figure is not supported by its source",
    "single_source_disclosure": "the claim is confirmed by only one source",
    "stale_disclosure": "the data found may be out of date",
    "clarify_only": "the file version has not been confirmed",
    "too_many_scenarios": "too many possibilities to analyse without clarification",
    "extraction_table_missing": "the data read from the file was not shown for checking",
    "silent_correction": "a figure was corrected without showing the original value",
    "uncertain_used": "an uncertain value from the file was used as a basis for a calculation",
    "high_risk_condition_missing": "an important safety condition is not covered",
    "unsourced_reference": "a link or citation has no basis in the search results",
    "effective_date_unsupported": "an effective date is claimed although the source does not state it",
    "quote_timestamp_missing": "a price quote has no quote date/time",
    "quote_not_freshest": "the quote uses an older source although a newer one is available",
    "quote_future_date": "the quote date is in the future (the source may have been misread)",
    "unverified_disclosure": "current data is unverified but the answer does not say so",
    "release_date_missing": "a release version is mentioned without a check date/page",
}


def _reasons(failures: Iterable[CheckResult], english: bool = False) -> str:
    seen: list[str] = []
    table = _REASON_TEXT_EN if english else _REASON_TEXT
    for f in failures:
        text = table.get(f.code, _REASON_TEXT.get(f.code, f.code))
        if text not in seen:
            seen.append(text)
    return "; ".join(seen) or ("the checks did not pass" if english else "pemeriksaan tidak lolos")


@dataclass
class GateReport:
    level: str
    outcome: str
    repaired: bool
    verification_status: str
    first_failed: list[str]
    final_failed: list[str]
    reasons: tuple[str, ...] = ()
    buffered_ms: int = 0
    web: Optional[dict[str, Any]] = None
    file: Optional[dict[str, Any]] = None
    explicit_limit_failures: list[str] = field(default_factory=list)
    depth_shortfall: Optional[dict[str, Any]] = None

    def as_dict(self) -> dict[str, Any]:
        payload = self._base()
        if self.web:
            payload["web"] = self.web
        if self.file:
            payload["file"] = self.file
        if self.explicit_limit_failures:
            payload["explicit_limit_failures"] = self.explicit_limit_failures
        if self.depth_shortfall is not None:
            payload["depth_shortfall"] = self.depth_shortfall
        return payload

    def _base(self) -> dict[str, Any]:
        return {
            "level": self.level,
            "outcome": self.outcome,
            "repaired": self.repaired,
            "verification": self.verification_status,
            "first_failed": self.first_failed,
            "final_failed": self.final_failed + [
                f"explicit_limit: {detail}" for detail in self.explicit_limit_failures
            ],
            "reasons": list(self.reasons),
            "buffered_ms": self.buffered_ms,
        }


def finalize(
    gate: GateDecision,
    answer: str,
    checks: list[CheckResult],
    verification: Verification,
    *,
    repaired: bool,
    risk: str,
    first_failed: Optional[list[str]] = None,
    elapsed_ms: int = 0,
    web: Optional[dict[str, Any]] = None,
    file: Optional[dict[str, Any]] = None,
    clarify_question: str = "",
    safe_fallback: bool = False,
    task_class: str = "",
    plan: Any = None,
) -> tuple[str, GateReport]:
    """Kebijakan hasil: batas tersisa hanya dicatat; kegagalan keselamatan tetap partial/diblokir."""

    all_failures = hard_failures(checks)
    failures = _blocking_failures(checks)
    english = answer_is_english(answer)  # AB-03-01: catatan dan templat mengikuti bahasa jawaban
    report = GateReport(
        level=gate.level,
        outcome=OUTCOME_PASSED,
        repaired=repaired,
        verification_status=verification.status,
        first_failed=first_failed or [],
        final_failed=[c.code for c in all_failures],
        reasons=gate.reasons,
        buffered_ms=elapsed_ms,
        web=web,
        file=file,
        explicit_limit_failures=[c.detail for c in all_failures if c.code == "explicit_limit"],
    )

    def finished(text: str) -> tuple[str, GateReport]:
        # Catatan sistem/fallback ikut dihitung: telemetry merekam teks yang benar-benar ditampilkan.
        report.depth_shortfall = depth_audit(text, plan)
        limits = _plan_limits(plan)
        if limits is not None:
            report.explicit_limit_failures = check_limits(text, limits)
            report.final_failed = [code for code in report.final_failed if code != "explicit_limit"]
            if report.explicit_limit_failures:
                report.final_failed.append("explicit_limit")
                if report.outcome in {OUTCOME_PASSED, OUTCOME_REPAIRED, OUTCOME_SAFE}:
                    report.outcome = OUTCOME_PARTIAL
        return text, report

    if clarify_question and any(c.code == "clarify_only" for c in failures):
        # Versi berkas belum dipastikan dan model gagal berhenti pada satu pertanyaan: tampilkan pertanyaan deterministik.
        report.outcome = OUTCOME_PARTIAL
        return finished(clarify_question)
    if not failures:
        if all_failures:
            report.outcome = OUTCOME_PARTIAL
        else:
            report.outcome = OUTCOME_SAFE if safe_fallback else (OUTCOME_REPAIRED if repaired else OUTCOME_PASSED)
        if verification.status == STATUS_NOT_VERIFIED and _ARITHMETIC_CLAIM_RE.search(answer):
            # Catatan hanya bila jawaban memang memuat hitungan; pertanyaan berangka tanpa hitungan (mis. "tabungan Rp50 juta") tidak diberi catatan palsu.
            return finished(answer.rstrip() + (NOT_VERIFIED_NOTE_EN if english else NOT_VERIFIED_NOTE))
        return finished(answer)
    if (risk == "high" or gate.level == GATE_BUFFERED) and not _can_demote_to_partial(failures, plan):
        report.outcome = OUTCOME_BLOCKED
        return finished(blocked_text(_reasons(failures, english), task_class, plan, english))
    report.outcome = OUTCOME_PARTIAL
    unsupported = "; ".join(f.detail for f in failures if f.code == "citation_unsupported" and f.detail)
    if unsupported and all(f.code == "citation_unsupported" for f in failures):
        return finished(answer.rstrip() + (PARTIAL_UNSUPPORTED_NOTE_EN if english else PARTIAL_UNSUPPORTED_NOTE).format(detail=unsupported))
    return finished(answer.rstrip() + (PARTIAL_NOTE_EN if english else PARTIAL_NOTE).format(alasan=_reasons(failures, english)))


# ------------------------------------------------------------------
# Pembungkus stream agentik
# ------------------------------------------------------------------

def web_audit(evidence: ToolEvidence, answer: str) -> Optional[dict[str, Any]]:
    """Jejak audit sumber web tanpa isi artikel/jawaban: nomor, domain, tier, tanggal terlihat, dan mana yang dikutip."""

    if evidence.web_calls <= 0:
        return None
    from citation_policy import extract_claims

    cited = sorted({n for c in extract_claims(answer) for n in c.numbers})
    sources = [
        {
            "n": r.get("n"),
            "domain": r.get("domain"),
            "tier": r.get("source_tier"),
            "date_hint": r.get("date_hint"),
            "cited": r.get("n") in cited,
        }
        for r in evidence.web_sources
    ]
    a = evidence.web_assessment or {}
    return {
        "calls": evidence.web_calls,
        "results": evidence.web_results,
        "cited": cited,
        "sources": sources,
        "policy": {k: a.get(k) for k in ("required", "meets_policy", "stale", "possible_conflict", "newest_visible_date")},
    }


def file_audit(answer: str, file_info: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Ringkasan ekstraksi untuk audit (jumlah per status + provenance minimum), tanpa nilai data."""

    if not file_info or int(file_info.get("count") or 0) < 1 or not file_contract_enabled():
        return None
    from file_extraction import parse_extraction_table

    result = parse_extraction_table(answer)
    payload: dict[str, Any] = {"files": int(file_info.get("count") or 0), "resolution": file_info.get("resolution")}
    if result.present:
        payload["extraction"] = result.as_dict()["counts"]
        payload["with_source"] = sum(1 for f in result.fields if f.source)
    return payload


def _chunks(text: str, size: int = CHUNK_CHARS) -> Iterator[str]:
    for i in range(0, len(text), size):
        yield text[i:i + size]


def _absorb(item: Any, evidence: ToolEvidence) -> None:
    if isinstance(item, tuple) and item and item[0] == "__tool_result__":
        name, response = item[1], item[2]
        if name in ACTION_TOOLS:
            evidence.action_tools += 1
        if name == "calculate" and isinstance(response, dict):
            evidence.calculator.append(response)
        elif name == "web_search" and isinstance(response, dict):
            evidence.web_calls += 1
            results = [r for r in (response.get("results") or []) if isinstance(r, dict)]
            evidence.web_results += len(results)
            known = {r.get("url") for r in evidence.web_sources}
            evidence.web_sources.extend(r for r in results if r.get("url") not in known)
            extract = response.get("page_extract")
            if isinstance(extract, dict) and extract.get("url") and extract.get("content"):
                evidence.web_extracts[str(extract["url"])] = str(extract["content"])
            if isinstance(response.get("source_assessment"), dict):
                evidence.web_assessment = response["source_assessment"]
    elif isinstance(item, tuple) and item and item[0] == "__action_done__":
        if item[1] in ACTION_TOOLS:
            evidence.action_tools += 1
    elif isinstance(item, tuple) and item and item[0] == "__staged__":
        evidence.staged_operations = bool(item[1])


_SIDE_EFFECT_ARTIFACT_TYPES = frozenset({"file", "audio", "image"})


def _is_side_effect_artifact(item: tuple) -> bool:
    """Artifact hasil efek samping tool (berkas/audio/gambar) yang sudah tercipta di pass sebelumnya tidak boleh terbuang saat repair."""
    payload = item[1] if len(item) > 1 else None
    kind = payload.get("type") if isinstance(payload, dict) else getattr(payload, "type", None)
    return kind in _SIDE_EFFECT_ARTIFACT_TYPES


def gated_agentic_stream(
    start: Callable[[], Iterator[Any]],
    repair: Optional[Callable[[str], Iterator[Any]]],
    gate: GateDecision,
    *,
    task_class: str,
    risk: str,
    calculation: bool,
    plan: Any = None,
    currentness: str = "",
    web_expected: bool = False,
    file_info: Optional[dict[str, Any]] = None,
    clock: Callable[[], float] = time.perf_counter,
) -> Iterator[Any]:
    """Membungkus stream agentik dengan konvensi item yang sama.

    ``direct``: diteruskan apa adanya; rich menambahkan laporan depth telemetry setelah selesai. Selain itu teks di-buffer; item non-teks (tool call/result, paused)
    diteruskan segera; ``__staged__`` ditahan sampai akhir; lalu satu item ``("__gate__", report_dict)``
    dikirim SEBELUM teks final. Repair (jika perlu) memakai ``repair(instruction)`` MAKSIMAL sekali dan
    dilewati bila pass pertama menghasilkan operasi bertahap (staged) agar tidak menggandakan efek samping.
    """

    if gate.level == GATE_DIRECT:
        if getattr(plan, "depth_policy", "legacy") != "rich":
            yield from start()
            return
        direct_parts: list[str] = []
        paused = False
        for item in start():
            if isinstance(item, str):
                direct_parts.append(item)
            elif isinstance(item, tuple) and item and item[0] == "__paused__":
                paused = True
            yield item
        if not paused:
            report = GateReport(
                level=gate.level, outcome=OUTCOME_SKIPPED, repaired=False,
                verification_status=STATUS_NOT_VERIFIED, first_failed=[], final_failed=[],
                reasons=gate.reasons, depth_shortfall=depth_audit("".join(direct_parts), plan),
            )
            yield ("__gate__", report.as_dict())
        return

    began = clock()
    evidence = ToolEvidence()
    text_parts: list[str] = []
    staged_item: Optional[tuple] = None

    artifact_sets: list[list[tuple]] = []
    side_effect_artifacts: list[tuple] = []

    def run_pass(source: Iterator[Any], sink: list[str]) -> Iterator[Any]:
        nonlocal staged_item
        # Phase 287: artifact dari tool render ditahan per pass dan dikirim setelah teks final pass yang dipakai.
        # Artifact efek samping tool (file/audio/image) dipertahankan lintas pass repair.
        arts: list[tuple] = []
        artifact_sets.append(arts)
        for item in source:
            if isinstance(item, tuple) and item:
                if item[0] == "__paused__":
                    for side_item in side_effect_artifacts:
                        yield side_item
                    side_effect_artifacts.clear()
                    yield item
                    return
                if item[0] == "__artifact__":
                    if _is_side_effect_artifact(item):
                        side_effect_artifacts.append(item)
                    else:
                        arts.append(item)
                    continue
                _absorb(item, evidence)
                if item[0] == "__action_done__":
                    continue
                if item[0] == "__staged__":
                    staged_item = item
                    continue
                yield item
                continue
            sink.append(item)

    paused = False
    for item in run_pass(start(), text_parts):
        yield item
        if isinstance(item, tuple) and item and item[0] == "__paused__":
            paused = True
    if paused:
        return
    answer = "".join(text_parts)

    checks, verification = run_checks(
        gate, answer, task_class=task_class, risk=risk, calculation=calculation, evidence=evidence, plan=plan,
        currentness=currentness, web_expected=web_expected, file_info=file_info,
    )
    first_failed = [c.code for c in hard_failures(checks)]
    repaired = False
    if first_failed and repair is not None and not evidence.staged_operations and MAX_REPAIRS >= 1:
        repaired = True
        evidence = ToolEvidence(action_tools=evidence.action_tools)  # aksi di pass pertama tetap terjadi; jangan hilang dari bukti pass perbaikan (21.7-8, D3-25)
        yield ("__repair_start__",)
        second_parts: list[str] = []
        for item in run_pass(repair(repair_instruction(hard_failures(checks))), second_parts):
            yield item
        answer = "".join(second_parts)
        checks, verification = run_checks(
            gate, answer, task_class=task_class, risk=risk, calculation=calculation, evidence=evidence, plan=plan,
            currentness=currentness, web_expected=web_expected, file_info=file_info,
        )

    remaining = _blocking_failures(checks)
    if remaining and all(c.code == "unsourced_reference" for c in remaining):
        # Satu-satunya masalah: tautan/[n] tanpa dasar di hasil web. Membuangnya deterministik dan aman (tidak menambah klaim).
        cleaned = strip_unsourced_references(answer)
        cleaned_checks, cleaned_verification = run_checks(
            gate, cleaned, task_class=task_class, risk=risk, calculation=calculation, evidence=evidence, plan=plan,
            currentness=currentness, web_expected=web_expected, file_info=file_info,
        )
        if cleaned.strip() and not _blocking_failures(cleaned_checks):
            answer, checks, verification = cleaned, cleaned_checks, cleaned_verification

    remaining = _blocking_failures(checks)
    if remaining and all(c.code in DISCLOSABLE_CODES for c in remaining):
        # Hanya pengakuan keterbatasan yang hilang: tambahkan catatan jujur dari penilaian sumber, lalu cek ulang (bukan memblokir jawaban yang bermanfaat).
        noted = answer.rstrip() + disclosure_notes(remaining, evidence, answer_is_english(answer))
        noted_checks, noted_verification = run_checks(
            gate, noted, task_class=task_class, risk=risk, calculation=calculation, evidence=evidence, plan=plan,
            currentness=currentness, web_expected=web_expected, file_info=file_info,
        )
        if not _blocking_failures(noted_checks):
            answer, checks, verification = noted, noted_checks, noted_verification

    safe_used = False
    high = risk == "high" or gate.level == GATE_BUFFERED
    if (
        _blocking_failures(checks)
        and high
        and _plan_limits(plan) is None
        and repair is not None
        and not evidence.staged_operations
        and MAX_SAFE_FALLBACKS >= 1
    ):
        failures_before = _blocking_failures(checks)
        prior = (answer, checks, verification, evidence)
        evidence = ToolEvidence(action_tools=evidence.action_tools)
        yield ("__repair_start__",)
        third_parts: list[str] = []
        for item in run_pass(repair(safe_fallback_instruction(failures_before)), third_parts):
            yield item
        candidate = "".join(third_parts)
        cand_checks, cand_verification = run_checks(
            gate, candidate, task_class=task_class, risk=risk, calculation=calculation, evidence=evidence, plan=plan,
            currentness=currentness, web_expected=web_expected, file_info=file_info, safe_mode=True,
        )
        if candidate.strip() and not _blocking_failures(cand_checks):
            answer, checks, verification, safe_used = candidate, cand_checks, cand_verification, True
        else:
            artifact_sets.pop()  # jawaban pass aman tidak dipakai -> artifact-nya juga tidak
            answer, checks, verification, evidence = prior  # tetap diblokir memakai hasil repair sebelumnya
            # Pass aman gagal dan sumbernya sudah dibuang oleh "__repair_start__" di sisi caller (mis. panel sumber SSE);
            # beri tahu evidence yang sebenarnya dipakai jawaban FINAL ini supaya panel sumber/nomor sitasi tidak salah tampil.
            yield ("__evidence_revert__", list(evidence.web_sources))

    final_text, report = finalize(
        gate,
        answer,
        checks,
        verification,
        repaired=repaired,
        safe_fallback=safe_used,
        task_class=task_class,
        plan=plan,
        risk=risk,
        first_failed=first_failed,
        elapsed_ms=max(0, round((clock() - began) * 1000)),
        web=web_audit(evidence, answer),
        file=file_audit(answer, file_info),
        clarify_question=str((file_info or {}).get("question") or ""),
    )
    yield ("__gate__", report.as_dict())
    for chunk in _chunks(final_text):
        yield chunk
    if report.outcome == OUTCOME_BLOCKED:  # AB-03-09: jawaban diganti templat "diblokir"; artifact dan operasi bertahap dari jawaban itu ikut dibuang
        return
    for artifact_item in side_effect_artifacts:
        yield artifact_item
    for artifact_item in (artifact_sets[-1] if artifact_sets else []):
        yield artifact_item
    if staged_item is not None:
        yield staged_item
