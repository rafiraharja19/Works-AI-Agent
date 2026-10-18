"""Classifier currentness (Phase 7): apakah jawaban bergantung pada kondisi SEKARANG.

Tidak hanya mencocokkan kata kunci literal:

- sinyal waktu eksplisit ("saat ini", "bulan ini", "terbaru") selalu menang;
- topik yang secara inheren berubah (jabatan/pemegang peran, harga/tarif/biaya, kebijakan/aturan visa,
  statistik, versi perangkat lunak, jadwal, berita, rekomendasi waktu/biaya) dianggap butuh data terkini;
- pertanyaan konsep/definisi ("apa itu inflasi", "peran CEO dalam perusahaan") tetap stabil walau memuat
  kata topik yang sama, sehingga tidak memicu pencarian web tanpa alasan.

Modul ini murni regex tanpa dependensi ke pipeline lain (dipakai planner, profil tugas, dan gate).
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass

CURRENT_REQUIRED = "current_required"
STABLE = "stable_or_unspecified"

_NOW_TERMS = (
    "sekarang", "saat ini", "hari ini", "minggu ini", "bulan ini", "tahun ini",
    "terkini", "terbaru", "baru-baru ini", "belakangan ini", "latest", "current", "currently",
    "today", "this week", "this month", "this year", "recent", "up to date", "right now", "up-to-date",
)

# Topik yang inheren berubah. Berlaku bila pertanyaan BUKAN definisi/konsep.
_VOLATILE_TOPIC_PATTERNS = (
    r"\bsiapa\s+(?:ceo|presiden|menteri|gubernur|ketua|pemimpin|direktur|dirut|bupati|walikota|wali kota|kapolri|panglima)\b",
    r"\b(?:harga|jadwal|skor|cuaca|kurs|nilai tukar|suku bunga|bunga acuan)\b",
    r"\b(?:aturan|regulasi|kebijakan|visa|persyaratan masuk|paspor|passport)\b",
    r"\bmenurut\s+(?:hukum|undang-undang|uu)\b",
    r"\b(?:undang-undang|peraturan pemerintah|uu\s+no)\b",
    r"\b(?:versi|rilis)\s+(?:terbaru|saat ini|sekarang|stabil)\b",
    r"\b(?:berita|tren|statistik)\b",
    # biaya/tarif yang ditanyakan nominalnya
    r"\b(?:berapa|how much)\b[^.?!\n]{0,40}\b(?:harga|biaya|tarif|ongkos|denda|gaji|iuran|cicilan|ump|umr)\b",
    r"\b(?:tarif|harga|biaya)\s+(?:tiket|masuk|tol|listrik|kuliah|pendaftaran|visa|kereta|pesawat|hotel|sewa|parkir)\b",
    r"\b(?:ump|umr|ihsg|bi[- ]?rate)\b",
    # versi/rilis perangkat lunak
    r"\b(?:lts|latest version|versi (?:berapa|stabil)|sudah rilis|apakah .{0,30}sudah (?:rilis|tersedia))\b",
    # rekomendasi waktu/biaya (musim, promo, kapan sebaiknya beli/pesan)
    r"\b(?:kapan|waktu)\s+(?:yang\s+)?(?:terbaik|tepat|sebaiknya|paling murah)\b[^.?!\n]{0,40}\b(?:beli|pesan|booking|berangkat|liburan|tiket|daftar|mendaftar)\b",
    r"\b(?:promo|diskon|flash sale)\b[^.?!\n]{0,20}\b(?:sekarang|ada|apa)\b",
    r"\b(?:jadwal|kalender)\s+(?:libur|ujian|pendaftaran|rilis|keberangkatan|penerbangan|sidang|pemilu|pilkada)\b",
    r"\b(?:deadline|batas (?:waktu|akhir))\b[^.?!\n]{0,30}\b(?:pendaftaran|pajak|spt|beasiswa|visa|pembayaran)\b",
)

_SUBJECT_AMBIGUOUS_PATTERN = r"\b(?:berita|tren|statistik)\b"
_STUDY_CONTEXT_RE = re.compile(r"\b(?:mata kuliah|kuliah|uas|uts|ujian|belajar|semester|dosen|materi|pelajaran|jurusan)\b")

# Pemegang jabatan: peran diikuti nama organisasi/negara/wilayah berhuruf kapital ("CEO Tokopedia").
_ROLE_HOLDER_RE = re.compile(
    r"\b(?:CEO|CFO|CTO|COO|Presiden|Wakil Presiden|Wapres|Menteri|Gubernur|Bupati|Walikota|Wali Kota|Ketua|"
    r"Direktur Utama|Dirut|Perdana Menteri|Kepala|Rektor|Kapolri|Panglima)\s+(?:[A-Z][\w.\-]*)",
)
_ROLE_QUESTION_RE = re.compile(
    r"\b(?:ceo|cfo|cto|presiden|wakil presiden|menteri|gubernur|bupati|walikota|wali kota|ketua|direktur utama|"
    r"dirut|perdana menteri|rektor|kapolri|panglima)\b[^.?!\n]{0,60}\b(?:siapa|sekarang|saat ini|kini|terpilih|dilantik|menjabat)\b"
    r"|\b(?:siapa|who is)\b[^.?!\n]{0,40}\b(?:ceo|cfo|cto|presiden|menteri|gubernur|bupati|walikota|ketua|perdana menteri)\b",
    re.IGNORECASE,
)

# Pertanyaan konsep/definisi/sejarah/cara kerja: stabil kecuali ada sinyal waktu eksplisit.
_STABLE_CONCEPT_RE = re.compile(
    r"^\s*(?:tolong\s+|coba\s+|bisa\s+)?(?:"
    r"apa\s+(?:itu|yang\s+dimaksud(?:\s+dengan)?|arti|pengertian|bedanya|perbedaan)|"
    r"jelaskan\s+(?:konsep|pengertian|arti|definisi|prinsip|cara kerja|apa itu|perbedaan)|"
    r"definisi|pengertian|arti\s+(?:kata|dari)|bagaimana\s+cara\s+kerja|cara\s+kerja|"
    r"sejarah|asal[- ]usul|"
    r"what\s+is|what\s+are|define|explain\s+(?:the\s+)?(?:concept|meaning|difference)|how\s+does|why\s+(?:is|are|do|does)|history\s+of"
    r")\b",
    re.IGNORECASE,
)
# "peran/tugas/fungsi/gaji-nya CEO" tanpa entitas: konsep jabatan, bukan pemegang jabatan.
_ROLE_CONCEPT_RE = re.compile(r"\b(?:peran|tugas|fungsi|tanggung jawab|wewenang|kewenangan|syarat menjadi|cara menjadi)\b", re.IGNORECASE)

_CURRENTNESS_PREPROCESS_RULES = (
    (re.compile(r"""'[^']{20,}'|"[^"]{20,}"|“[^”]{20,}”|‘[^’]{20,}’""", re.IGNORECASE), " "),
    (
        re.compile(
            r"(^|[.!?;:]\s*)(?:baru\s+)?sekarang,?\s+"
            r"(?=(?:tambahkan|saring|masukkan|lanjut\w*|ubah|buat\w*|tulis\w*|jelaskan|coba|kita|saya|aku|dosen|beri\w*|ganti|susun\w*|fokus|masuk|bantu|tolong)\b)",
            re.IGNORECASE,
        ),
        r"\1",
    ),
    (re.compile(r"\bbaru\s+sekarang\b", re.IGNORECASE), " "),
    (
        re.compile(
            r"\b(?:susun\w*|menyusun|buat\w*|membuat|bikin\w*|rancang\w*|merancang|atur|mengatur|menyesuaikan|sesuaikan)\s+(?:\w+\s+){0,2}jadwal\b",
            re.IGNORECASE,
        ),
        " ",
    ),
    (
        re.compile(
            r"\baturan\s+(?:turunan|rantai|hasil\s+kali|pembagian|perkalian|penjumlahan|l'?h[oô]pital|cramer|sinus|kosinus|simpson|trapesium|pangkat|logaritma|tanda)\b",
            re.IGNORECASE,
        ),
        " ",
    ),
    (
        re.compile(
            r"\b(?:model|aplikasi|uji|analisis|metode|perangkat\s+lunak|software|program|kelas|mata\s+kuliah)\s+statisti\w*\b",
            re.IGNORECASE,
        ),
        " ",
    ),
    (
        re.compile(r"\b(?:menaikkan|menurunkan|naikkan|turunkan|mengubah|ubah)\s+harga\b", re.IGNORECASE),
        " ",
    ),
)
_WRITING_REQUEST_RE = re.compile(
    r"\b(?:tulis\w*|menulis|buat\w*|membuat|susun\w*|menyusun|bikin\w*)\s+(?:\w+\s+){0,2}(?:pengumuman|email|e-mail|pesan|surat|notulen|caption|undangan|draf|teks)\b",
    re.IGNORECASE,
)
_WRITING_VOLATILE_WORD_RE = re.compile(r"\b(?:jadwal|harga|biaya|tarif|aturan|kebijakan|statistik|berita|tren)\b", re.IGNORECASE)
_PROVIDED_AMOUNT_RE = re.compile(r"\brp\.?\s?\d|\d[\d.,]*\s*(?:ribu|juta|rupiah)\b", re.IGNORECASE)
_AMOUNT_VOLATILE_WORD_RE = re.compile(r"\b(?:harga|biaya|tarif)\b", re.IGNORECASE)


def _preprocess_currentness(text: str) -> str:
    for pattern, replacement in _CURRENTNESS_PREPROCESS_RULES:
        text = pattern.sub(replacement, text)
    if _WRITING_REQUEST_RE.search(text):
        text = _WRITING_VOLATILE_WORD_RE.sub(" ", text)
    if _PROVIDED_AMOUNT_RE.search(text):
        text = _AMOUNT_VOLATILE_WORD_RE.sub(" ", text)
    return text.strip()


@dataclass(frozen=True)
class Currentness:
    label: str
    reason: str = ""

    @property
    def required(self) -> bool:
        return self.label == CURRENT_REQUIRED


def classify_currentness(message: str) -> Currentness:
    text = (message or "").strip()
    if os.getenv("AI_CURRENTNESS_V2", "1").strip().lower() not in {"0", "false", "no", "off"}:
        text = _preprocess_currentness(text)
    if not text:
        return Currentness(STABLE, "kosong")
    lowered = text.casefold()

    for term in _NOW_TERMS:
        if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", lowered):
            return Currentness(CURRENT_REQUIRED, f"sinyal waktu: {term}")

    if _ROLE_QUESTION_RE.search(text):
        return Currentness(CURRENT_REQUIRED, "pemegang jabatan")
    if _ROLE_HOLDER_RE.search(text) and not _ROLE_CONCEPT_RE.search(text) and not _STABLE_CONCEPT_RE.match(text):
        return Currentness(CURRENT_REQUIRED, "pemegang jabatan")

    if _STABLE_CONCEPT_RE.match(text):
        return Currentness(STABLE, "pertanyaan konsep/definisi")

    study_context = _STUDY_CONTEXT_RE.search(lowered) is not None
    for pattern in _VOLATILE_TOPIC_PATTERNS:
        # "Statistik"/"tren" sebagai nama mata kuliah/materi belajar bukan data yang berubah.
        if study_context and pattern == _SUBJECT_AMBIGUOUS_PATTERN:
            continue
        if re.search(pattern, lowered, re.IGNORECASE):
            return Currentness(CURRENT_REQUIRED, "topik yang berubah")
    return Currentness(STABLE, "")


def currentness_label(message: str) -> str:
    return classify_currentness(message).label
