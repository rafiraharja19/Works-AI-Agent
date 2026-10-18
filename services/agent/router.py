import dataclasses
import re
from typing import Optional

from model_registry import (
    ROUTING_MODE_LEGACY,
    decide,
    legacy_fallback,
    legacy_model,
    output_budget,
    routing_mode,
)
from quality_gate import classify_gate
from response_profile import build_task_profile, select_response_profile
from schemas import RouteResult

_EXPLICIT_CALC_RE = re.compile(r"\b(?:hitung|hitungkan|kalkulasi|npv|irr|bunga|cicilan|nilai akhir|nilai sekarang)\b")


# ============================================================
# Intent Definitions
# ============================================================

WORKS_INTENTS = {
    "REMINDER_QUERY",
    "TASK_QUERY",
    "CALENDAR_QUERY",
}


# ============================================================
# Keyword Signals
# ============================================================

REMINDER_KEYWORDS = {
    "agenda",
    "jadwal",
    "deadline",
    "tenggat",
    "acara",
    "besok",
    "hari ini",
    "minggu depan",
    "minggu ini",
}

TASK_KEYWORDS = {
    "tugas",
    "assignment",
    "dikumpulkan",
    "kumpulkan",
    "belum selesai",
    "submission",
}

CALENDAR_KEYWORDS = {
    "kalender",
    "calendar",
    "jadwal kuliah",
    "schedule",
}

FILE_KEYWORDS = {
    "analisis file",
    "analyse file",
    "baca file",
    "jelaskan file",
    "ringkas file",
    "rangkum file",
    "review file",
    "periksa file",
    "dokumen ini",
    "file ini",
}

ACADEMIC_KEYWORDS = {
    "jelaskan",
    "apa itu",
    "mengapa",
    "kenapa",
    "teori",
    "konsep",
    "analisis",
    "penelitian",
    "metodologi",
    "hipotesis",
    "hukum",
}

CASUAL_KEYWORDS = {
    "halo",
    "hai",
    "hi",
    "terima kasih",
    "makasih",
    "selamat pagi",
    "selamat siang",
    "selamat malam",
}

IMAGE_GEN_KEYWORDS = {
    "buatkan gambar", "buat gambar", "buat ilustrasi", "buatkan ilustrasi",
    "buat poster", "buatkan poster", "generate image", "create image",
}

STRUCTURED_VISUAL_KEYWORDS = {
    "diagram", "flowchart", "alur", "bagan", "grafik", "chart", "tabel",
    "skema", "erd", "uml", "mind map", "peta konsep", "struktur organisasi",
}

TTS_KEYWORDS = {
    "bacakan", "bacakan ini", "baca dengan suara", "ucapkan ini",
    "suarakan", "read this aloud",
}


# ============================================================
# Text Utilities
# ============================================================

def normalize_text(text: str) -> str:
    """
    Normalize user message before classification.
    """

    if not text:
        return ""

    return " ".join(
        text.lower().strip().split()
    )


def contains_keyword(
    text: str,
    keywords: set[str],
) -> bool:
    """
    Check whether text contains one of the
    defined keyword signals.
    """

    return any(
        keyword in text
        for keyword in keywords
    )


def contains_word(
    text: str,
    keywords: set[str],
) -> bool:
    """
    Cocokkan per kata/frasa utuh (bukan substring).

    Substring menyebabkan "hi" cocok di dalam "akhir", "hitung", atau
    "sehingga" sehingga pertanyaan serius dianggap obrolan santai.
    """

    return any(
        re.search(rf"(?<!\w){re.escape(keyword)}(?!\w)", text)
        for keyword in keywords
    )


# Kata kerja permintaan: pesan yang memuatnya bukan sekadar sapaan/terima kasih.
_REQUEST_VERB_RE = re.compile(
    r"\b(?:tolong|bantu\w*|buatkan|bandingkan|hitung\w*|susun\w*|rekomendasi\w*|carikan|jelaskan|"
    r"ceritakan|tuliskan|terjemahkan|ringkas\w*|analisis\w*)\b"
)
CASUAL_MAX_WORDS = 8

# Permintaan menulis/menjelaskan umum ("Tulis esai ... tugas kuliah") bukan pencarian data Works kecuali ada isyarat
# data pribadi ("saya", "aku", "-ku"). Tanpa guard ini kata "tugas"/"deadline" memicu TASK/REMINDER_QUERY dan
# menyisipkan tenggat dari sistem ke dalam esai.
_GENERIC_WRITING_RE = re.compile(
    r"^(?:\W*\w+\W+){0,2}?(?:tulis\w*|esai|essay|makalah|jelaskan|uraikan|bandingkan|analisis\w*|terjemahkan|ringkas\w*|rangkum\w*)\b"
)
_PERSONAL_DATA_RE = re.compile(
    r"\b(?:saya|aku|milikku|punyaku|(?:tugas|jadwal|agenda|deadline|kelas|catatan|pengingat|reminder)ku)\b"
)


def is_generic_writing_request(text: str) -> bool:
    return _GENERIC_WRITING_RE.search(text) is not None and _PERSONAL_DATA_RE.search(text) is None



def is_casual_chat(text: str) -> bool:
    """Sapaan/ucapan terima kasih singkat tanpa permintaan substantif."""

    if not contains_word(text, CASUAL_KEYWORDS):
        return False
    if len(text.split()) > CASUAL_MAX_WORDS:
        return False
    if contains_keyword(text, ACADEMIC_KEYWORDS):
        return False
    return _REQUEST_VERB_RE.search(text) is None


# Permintaan transformasi teks ("terjemahkan: ...", "parafrase: ..."): isi yang
# ditransformasi (payload) tidak boleh dianggap permintaan data Works hanya
# karena memuat kata seperti "besok" atau "tugas".
TEXT_TRANSFORM_PATTERN = re.compile(
    r"\b(?:terjemahkan|terjemah|translate|parafrase|paraphrase|tulis ulang|rewrite|"
    r"perbaiki|rapikan|sunting|koreksi|ringkas|rangkum|ambil|ekstrak|kelompokkan|ubah|tuliskan)\b"
)

_PAYLOAD_DELIMITERS = (":", '"', "'", "\u201c", "\u2018")


def instruction_part(text: str) -> str:
    """Bagian instruksi dari pesan yang sudah dinormalisasi.

    Untuk permintaan transformasi/ekstraksi teks yang membawa payload (setelah
    ':' atau tanda kutip), hanya bagian SEBELUM payload yang dinilai untuk kata
    kunci data Works. Pesan lain dikembalikan apa adanya, jadi "terjemahkan
    jadwal saya besok ke inggris" (tanpa payload) tetap dianggap data Works.
    """

    cut_positions = [
        text.index(delimiter)
        for delimiter in _PAYLOAD_DELIMITERS
        if delimiter in text
    ]

    if not cut_positions:
        return text

    instruction = text[: min(cut_positions)]
    if TEXT_TRANSFORM_PATTERN.search(instruction):
        return instruction
    return text


_WORKS_DATA_NOUN_PATTERN = (
    r"(?:tugas|jadwal|agenda|deadline|tenggat|pengingat|reminder|acara|"
    r"kalender|rapat|ujian|kuis|kelas|kuliah)"
)
_OWNED_WORKS_DATA_RE = re.compile(
    rf"\b{_WORKS_DATA_NOUN_PATTERN}ku\b|"
    rf"\b{_WORKS_DATA_NOUN_PATTERN}"
    r"(?:\s+(?!(?:untuk|buat|bagi)\b)\w+){0,2}"
    r"\s+(?:saya|aku|milikku|punyaku)\b"
)
_WORKS_ARTIFACT_PREFIX_RE = re.compile(
    r"\b(?:aplikasi|app|fitur|sistem|website|situs|web|program|kode|halaman|menu|tombol|"
    r"tabel|database|basis\s+data|modul|api|endpoint|form|formulir)\s+$"
)
_REMINDER_MANAGEMENT_RE = re.compile(
    r"\b(?:ingatkan|ingetin)\s+(?:saya|aku)\b|"
    r"\b(?:buat|buatkan|atur|pasang|set|tambah|tambahkan|hapus|ubah|geser|jadwalkan)"
    r"\s+(?:pengingat|reminder|alarm)\b"
)
_TASK_COMPLETION_RE = re.compile(r"\btandai\s+tugas\b[^.!?;:]*\bselesai\b")
_NEW_PLAN_RE = re.compile(
    r"\b(?:buat(?:kan)?|membuat(?:kan)?|bikin|(?:meny)?susun|(?:me)?rancang|(?:me)?rencanakan)"
    r"\s+(?:jadwal|agenda|acara|rundown|rencana)\b"
)
_WORKS_CONCEPT_RE = re.compile(
    r"\b(?:apa itu|apa yang dimaksud|(?:jelaskan|uraikan)\s+(?:definisi|konsep))\b"
)
_WORKS_DATA_QUESTION_RE = re.compile(
    r"\bada\s+(?:tugas|deadline|agenda|acara|jadwal)\s+apa\b|"
    r"\b(?:tugas|deadline|agenda|jadwal|acara)\s+apa\s+saja\b"
)
_WORKS_TIMED_VIEW_RE = re.compile(
    r"\b(?:tampilkan|lihat|cek|daftar|daftarkan|tunjukkan|sebutkan)"
    rf"\s+{_WORKS_DATA_NOUN_PATTERN}\b[^.!?;:]*"
    r"\b(?:hari ini|besok|lusa|minggu ini|minggu depan|bulan ini|"
    r"senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b"
)


def is_works_data_request(text: str) -> bool:
    """Nilai instruksi ternormalisasi tanpa payload sebagai permintaan data Works."""
    # Nama artefak perangkat lunak bukan kepemilikan data Works.
    owned_data = any(
        _WORKS_ARTIFACT_PREFIX_RE.search(text[: match.start()]) is None
        for match in _OWNED_WORKS_DATA_RE.finditer(text)
    )
    if not owned_data and _WORKS_CONCEPT_RE.search(text):
        return False
    # Operasi pengingat tetap sah meski pesan juga meminta rancangan jadwal baru.
    if _REMINDER_MANAGEMENT_RE.search(text):
        return True
    if _NEW_PLAN_RE.search(text):
        return False
    return (
        owned_data
        or _TASK_COMPLETION_RE.search(text) is not None
        or _WORKS_DATA_QUESTION_RE.search(text) is not None
        or _WORKS_TIMED_VIEW_RE.search(text) is not None
    )


def classify_task_kind(message: str) -> str:
    """
    TEXT (default) | IMAGE_GEN | TTS | TRANSCRIBE.

    TRANSCRIBE belum diklasifikasi di sini karena mime-type file audio belum
    tersedia pada signature classify_message(). Jalurnya ditambahkan pada BE-5.
    """

    text = normalize_text(message)

    if not text:
        return "TEXT"

    if contains_word(text, IMAGE_GEN_KEYWORDS):
        if contains_word(text, STRUCTURED_VISUAL_KEYWORDS):
            return "TEXT"
        return "IMAGE_GEN"

    if contains_keyword(text, TTS_KEYWORDS):
        return "TTS"

    return "TEXT"


# ============================================================
# Intent Classification
# ============================================================

def classify_intent(
    message: str,
    has_file: bool = False,
) -> str:
    """
    Determine the user's primary intent.

    Important:
    - The message remains the primary signal.
    - File presence is an additional signal.
    - File does NOT automatically mean FILE_ANALYSIS.
    """

    text = normalize_text(message)

    # --------------------------------------------------------
    # Empty message
    # --------------------------------------------------------

    if not text:
        return "GENERAL_KNOWLEDGE"

    # --------------------------------------------------------
    # Works: Reminder
    # --------------------------------------------------------

    works_text = instruction_part(text)
    if not is_works_data_request(works_text):
        works_text = ""  # bukan permintaan data Works; lanjut ke klasifikasi lain

    if _REMINDER_MANAGEMENT_RE.search(works_text) or contains_keyword(
        works_text,
        REMINDER_KEYWORDS,
    ):
        return "REMINDER_QUERY"

    # --------------------------------------------------------
    # Works: Task
    # --------------------------------------------------------

    if contains_keyword(
        works_text,
        TASK_KEYWORDS,
    ):
        return "TASK_QUERY"

    # --------------------------------------------------------
    # Works: Calendar
    # --------------------------------------------------------

    if contains_keyword(
        works_text,
        CALENDAR_KEYWORDS,
    ):
        return "CALENDAR_QUERY"

    # --------------------------------------------------------
    # File analysis
    #
    # Only classify as FILE_ANALYSIS when:
    # 1. A file actually exists
    # AND
    # 2. The message contains a file-analysis signal.
    # --------------------------------------------------------

    if has_file and contains_keyword(
        text,
        FILE_KEYWORDS,
    ):
        return "FILE_ANALYSIS"

    # --------------------------------------------------------
    # Casual conversation
    # --------------------------------------------------------

    if is_casual_chat(text):
        return "CASUAL_CHAT"

    # --------------------------------------------------------
    # Academic / general knowledge
    # --------------------------------------------------------

    if contains_keyword(
        text,
        ACADEMIC_KEYWORDS,
    ):
        return "GENERAL_KNOWLEDGE"

    # --------------------------------------------------------
    # Default
    #
    # Unknown messages must NOT become:
    # REMINDER_QUERY
    # --------------------------------------------------------

    return "GENERAL_KNOWLEDGE"


# ============================================================
# Complexity Classification
# ============================================================

def classify_complexity(
    message: str,
    intent: str,
    has_file: bool = False,
) -> str:
    """
    Estimate the reasoning complexity required.
    """

    text = normalize_text(message)

    # File analysis usually requires more reasoning.
    if intent == "FILE_ANALYSIS":
        return "MEDIUM"

    # Very short/simple Works queries.
    if intent in WORKS_INTENTS:

        if len(text.split()) <= 12:
            return "LOW"

        return "MEDIUM"

    # Casual conversation.
    if intent == "CASUAL_CHAT":
        return "LOW"

    # Longer academic/general questions.
    word_count = len(
        text.split()
    )

    if word_count >= 30:
        return "HIGH"

    if word_count >= 15:
        return "MEDIUM"

    return "LOW"


# ============================================================
# Model Selection
# ============================================================

def select_model(
    complexity: str,
) -> str:
    """Routing LAMA berbasis panjang teks (mode rollback `AI_ROUTING_MODE=legacy`).

    Dipertahankan apa adanya sebagai konfigurasi rollback Phase 5; lihat
    `model_registry.LEGACY_ROUTE`. Riwayat keputusan model (Gemma dilepas, keluarga
    2.x tidak dapat dipakai untuk API key ini, 3.1 flash-lite terbukti reliabel)
    tetap berlaku untuk kedua jalur.
    """

    return legacy_model(complexity)


# ============================================================
# Main Router
# ============================================================

def classify_message(
    message: str,
    has_file: bool = False,
    file_count: int = 0,
    prefers_brief: bool = False,
) -> RouteResult:
    """
    Main routing function.

    Input:
        message
        has_file
        file_count

    Output:
        RouteResult
    """

    # --------------------------------------------------------
    # 1. Intent
    # --------------------------------------------------------

    intent = classify_intent(
        message=message,
        has_file=has_file,
    )

    task_kind = classify_task_kind(message)

    # --------------------------------------------------------
    # 2. Complexity
    # --------------------------------------------------------

    complexity = classify_complexity(
        message=message,
        intent=intent,
        has_file=has_file,
    )

    # --------------------------------------------------------
    # 3. Works Data Requirement
    # --------------------------------------------------------

    needs_works_data = (
        intent in WORKS_INTENTS
    )

    # --------------------------------------------------------
    # 4. Model
    #
    # Mode legacy: panjang teks (rollback). Mode registry (default): profil tugas
    # -> kelas Phase 4 -> model dari `model_registry.ROUTING_TABLE`.
    # Legacy punya satu fallback untuk recovery 429/transien sebelum keluaran.
    # --------------------------------------------------------

    if routing_mode() == ROUTING_MODE_LEGACY:
        model = select_model(complexity=complexity)
        return RouteResult(
            intent=intent,
            complexity=complexity,
            needs_works_data=needs_works_data,
            model=model,
            fallback_model=legacy_fallback(model),
            fallback_verified=False,
            task_kind=task_kind,
            routing_mode=ROUTING_MODE_LEGACY,
            route_reason=f"legacy: complexity={complexity}",
            prefers_brief=prefers_brief,
        )

    profile = build_task_profile(
        message=message,
        intent=intent,
        complexity=complexity,
        has_file=has_file,
        file_count=file_count,
        prefers_brief=prefers_brief,
    )
    decision = decide(profile.task_class)
    if profile.task_class == "high_risk" and profile.calculation and _EXPLICIT_CALC_RE.search(message.casefold()):
        # Hitungan berisiko tinggi (mis. NPV dana darurat): model 3.5 ditolak untuk kelas calculation (Phase 4), jadi pakai model kelas itu.
        calc = decide("calculation")
        decision = dataclasses.replace(decision, primary=calc.primary, fallback=calc.fallback, fallback_verified=calc.fallback_verified)
    response_profile = select_response_profile(profile)
    gate = classify_gate(
        message=message,
        task_class=profile.task_class,
        risk=profile.risk,
        calculation=profile.calculation,
        currentness=profile.currentness,
        file_count=file_count,
        response_profile=response_profile,
    )

    # --------------------------------------------------------
    # 5. Return
    # --------------------------------------------------------

    return RouteResult(
        intent=intent,
        complexity=complexity,
        needs_works_data=needs_works_data,
        model=decision.primary,
        task_kind=task_kind,
        task_class=profile.task_class,
        route_reason=f"{profile.task_class}: " + "; ".join(profile.reasons) + f" [{decision.status}]",
        routing_mode="registry",
        route_status=decision.status,
        response_profile=response_profile,
        max_output_tokens=output_budget(response_profile, decision.primary),
        fallback_model=decision.fallback,
        fallback_verified=decision.fallback_verified,
        gate_level=gate.level,
        gate_reasons=gate.reasons,
        task_risk=profile.risk,
        needs_calculation=profile.calculation,
        currentness=profile.currentness,
        prefers_brief=prefers_brief,
    )
