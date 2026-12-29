"""Memory preferensi akun lintas chat (Phase 9).

Hanya preferensi eksplisit dan stabil dengan key allowlist yang tervalidasi. Tidak pernah menyimpan detail tugas,
isi berkas, emosi, data sensitif (kesehatan/hukum/keuangan pribadi), credential, atau inferensi.

Lapisan konteks (dipisah dari ringkasan percakapan): recent turns -> ``context_manager``; ringkasan percakapan panjang ->
``conversation_summary`` (kolom ``conversations.running_summary``); preferensi akun eksplisit -> modul ini
(tabel SQLite ``account_preferences``).

Presedensi saat menjawab: instruksi chat sekarang > tugas/konteks aktif > preferensi akun > default.
Instruksi terbaru menang tanpa menghapus memory (blok prompt menyatakan itu).

Modul ini tidak memakai jaringan sendiri: penyimpanan lewat ``Store`` (``SqliteStore`` di produksi, fake di tes).
"""

from __future__ import annotations

import os
import re
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Optional, Protocol

from store import db

import logging

logger = logging.getLogger(__name__)

FLAG_ENV = "AI_ACCOUNT_MEMORY"
MAX_MESSAGE_CHARS = 400
MAX_PREFERENCES_PER_USER = 30
CACHE_TTL_ENV = "ACCOUNT_MEMORY_CACHE_TTL_SECONDS"
DEFAULT_CACHE_TTL_SECONDS = 60.0
# Cache blok prompt (Phase 268): menghemat satu query sinkron per pesan chat. Ditulis-tembus: setiap penulisan lewat
# AccountMemory (set/delete/undo) membuang entri, jadi basi hanya mungkin lintas proses (<= TTL).
_block_cache: Optional[tuple[float, str]] = None
_block_cache_lock = threading.Lock()


def _cache_ttl_seconds() -> float:
    raw = (os.getenv(CACHE_TTL_ENV) or "").strip()
    try:
        value = float(raw) if raw else DEFAULT_CACHE_TTL_SECONDS
    except ValueError:
        return DEFAULT_CACHE_TTL_SECONDS
    return min(max(value, 0.0), 3600.0)


def invalidate_preferences_cache() -> None:
    """Buang cache blok preferensi."""
    global _block_cache
    with _block_cache_lock:
        _block_cache = None


db.on_reset(invalidate_preferences_cache)


def _cache_get() -> Optional[str]:
    global _block_cache
    with _block_cache_lock:
        if _block_cache is None:
            return None
        if _block_cache[0] <= time.monotonic():
            _block_cache = None
            return None
        return _block_cache[1]


def _cache_put(block: str, ttl: float) -> None:
    global _block_cache
    with _block_cache_lock:
        _block_cache = (time.monotonic() + ttl, block)


class PreferenceError(ValueError):
    """Key/nilai tidak lolos allowlist atau validasi."""


class OwnershipError(PermissionError):
    """Provenance (percakapan/pesan sumber) bukan milik user."""


class ConflictError(RuntimeError):
    """Undo ditolak karena preferensi sudah berubah sejak disimpan otomatis."""


def enabled() -> bool:
    from rollout import is_legacy_request

    if is_legacy_request():
        return False
    return (os.getenv(FLAG_ENV) or "on").strip().lower() not in {"off", "0", "false", "disabled"}


# ------------------------------------------------------------------
# Allowlist key + validasi nilai (backend = otoritas key yang diterima API)
# ------------------------------------------------------------------

@dataclass(frozen=True)
class KeySpec:
    label: str
    values: Optional[tuple[str, ...]] = None  # enum
    pattern: Optional[str] = None  # regex nilai bebas terbatas

    def validate(self, value: Any) -> str:
        if not isinstance(value, str):
            raise PreferenceError("nilai harus berupa teks")
        cleaned = value.strip()
        if self.values is not None:
            if cleaned not in self.values:
                raise PreferenceError(f"nilai harus salah satu dari: {', '.join(self.values)}")
            return cleaned
        if not cleaned or not self.pattern or not re.fullmatch(self.pattern, cleaned):
            raise PreferenceError("format nilai tidak valid")
        return cleaned


ALLOWED_KEYS: dict[str, KeySpec] = {
    "response_language": KeySpec("Bahasa jawaban", values=("id", "en")),
    "response_length": KeySpec("Panjang jawaban", values=("terse", "brief", "standard", "detailed")),
    "tone": KeySpec("Gaya bahasa", values=("formal", "casual", "friendly")),
    "emoji_use": KeySpec("Penggunaan emoji", values=("none", "minimal")),
    "format_preference": KeySpec("Format jawaban", values=("bullets", "prose", "table_first")),
    "expertise_level": KeySpec("Tingkat penjelasan", values=("beginner", "intermediate", "expert")),
    "default_currency": KeySpec("Mata uang default", pattern=r"[A-Z]{3}"),
    "units": KeySpec("Sistem satuan", values=("metric", "imperial")),
    "code_language_default": KeySpec(
        "Bahasa pemrograman default",
        values=("python", "javascript", "typescript", "java", "go", "rust", "php", "csharp", "kotlin", "swift"),
    ),
}
_CURRENCIES = {"IDR", "USD", "EUR", "GBP", "JPY", "SGD", "MYR", "AUD", "CNY", "SAR"}


def validate_preference(key: Any, value: Any) -> tuple[str, str]:
    if not isinstance(key, str) or key not in ALLOWED_KEYS:
        raise PreferenceError("key preferensi tidak dikenal")
    cleaned = ALLOWED_KEYS[key].validate(value)
    if key == "default_currency" and cleaned not in _CURRENCIES:
        raise PreferenceError("mata uang tidak didukung")
    return key, cleaned


# ------------------------------------------------------------------
# Deteksi otomatis: hanya pernyataan eksplisit yang jelas berlaku lintas tugas
# ------------------------------------------------------------------

_PERSIST_RE = re.compile(
    r"\b(?:selalu|senantiasa|default(?:nya)?|mulai (?:sekarang|hari ini|saat ini)|untuk (?:akun|semua (?:chat|percakapan|jawaban)) (?:saya|ku)|"
    r"di semua (?:chat|percakapan)|ke depan(?:nya)?|setiap kali|seterusnya|"
    r"always|by default|from now on|going forward|for (?:my account|all (?:chats|answers|conversations))|every time)\b",
    re.IGNORECASE,
)
_ONEOFF_RE = re.compile(
    r"\b(?:kali ini|sekali ini|untuk (?:jawaban|pertanyaan|tugas|file|berkas|dokumen|laporan|email|pesan) ini|"
    r"(?:sekarang|hari ini) saja|hanya (?:untuk )?(?:ini|sekarang)|khusus (?:ini|hari ini)|"
    r"just this once|for this (?:answer|task|file|one|time)|only (?:now|today|this time))\b",
    re.IGNORECASE,
)
_SENSITIVE_RE = re.compile(
    r"\b(?:password|kata sandi|sandi|token|api[- ]?key|secret|kredensial|credential|otp|pin|cvv|nik|ktp|paspor|passport|"
    r"diagnosis|diagnosa|penyakit|sakit|depresi|cemas|anxiety|obat|hamil|kehamilan|hiv|kanker|diabetes|hipertensi|asma|"
    r"kolesterol|jantung|stroke|epilepsi|autis|adhd|alergi|tbc|asam urat|"
    r"hukum|gugatan|pidana|perceraian|"
    r"gaji|utang|hutang|pinjaman|saldo|rekening|kartu kredit|pajak saya|"
    r"agama|suku|etnis|ras|politik|partai|orientasi|lgbt|"
    r"sedih|marah|kesal|stres|stress|takut|frustrasi|kesepian)\b",
    re.IGNORECASE,
)
# Permintaan "ingat/catat bahwa ..." atau fakta pribadi = detail/memori bebas, bukan preferensi gaya.
_PERSONAL_FACT_RE = re.compile(
    r"(?:ingat|catat|simpan|remember|note)\s+(?:bahwa|kalau|that|:)|saya\s+(?:punya|memiliki|menderita|mengidap|sedang|lagi|bekerja|tinggal)",
    re.IGNORECASE,
)
_REPLY_CUE_RE = re.compile(r"\b(?:jawab|jawaban|balas|balasan|respon|respons|tanggapan|answer|reply|respond|response|tulis|tuliskan|gaya|penjelasan|jelaskan)\w*\b", re.IGNORECASE)

# (key, value, pola). Semua dicocokkan pada teks huruf kecil.
_RULES: list[tuple[str, str, re.Pattern]] = [
    ("response_language", "id", re.compile(r"\b(?:bahasa indonesia|indonesian)\b")),
    ("response_language", "en", re.compile(r"\b(?:bahasa inggris|english)\b")),
    ("response_length", "brief", re.compile(r"\b(?:singkat|ringkas|padat|brief|concise|short)\b")),
    ("response_length", "detailed", re.compile(r"\b(?:detail|detailed|rinci|lengkap|mendalam|thorough|comprehensive)\b")),
    ("tone", "formal", re.compile(r"\b(?:formal|baku|resmi|professional|profesional)\b")),
    ("tone", "casual", re.compile(r"\b(?:santai|kasual|casual|informal)\b")),
    ("tone", "friendly", re.compile(r"\b(?:ramah|friendly|hangat)\b")),
    ("emoji_use", "none", re.compile(r"\b(?:jangan (?:pakai|gunakan|memakai|menggunakan|tambahkan) emoji|tanpa emoji|no emoji|without emoji|don'?t use emoji)\b")),
    ("emoji_use", "minimal", re.compile(r"(?<!jangan )(?<!tanpa )(?<!no )\b(?:boleh (?:pakai|gunakan) emoji|pakai emoji|use emoji)\b")),
    ("format_preference", "bullets", re.compile(r"\b(?:poin[- ]poin|bullet|butir|daftar berpoin|bulleted)\b")),
    ("format_preference", "prose", re.compile(r"\b(?:paragraf|prosa|prose|tanpa poin|tanpa bullet)\b")),
    ("format_preference", "table_first", re.compile(r"\b(?:utamakan tabel|pakai tabel|gunakan tabel|tabel dulu|table first|use tables?)\b")),
    ("expertise_level", "beginner", re.compile(r"\b(?:pemula|beginner|awam|newbie)\b")),
    ("expertise_level", "expert", re.compile(r"\b(?:ahli|expert|senior|profesional teknis|advanced)\b")),
    ("units", "metric", re.compile(r"\b(?:satuan metrik|sistem metrik|metric)\b")),
    ("units", "imperial", re.compile(r"\b(?:satuan imperial|sistem imperial|imperial)\b")),
]
_CURRENCY_RE = re.compile(r"\b(?:mata uang|currency|kurs)\s+(?:default\s+|utama\s+)?(?:saya\s+|adalah\s+)?(rupiah|idr|usd|dolar(?: as)?|dollar|eur|euro|sgd|myr|ringgit)\b")
_CURRENCY_MAP = {"rupiah": "IDR", "idr": "IDR", "usd": "USD", "dolar": "USD", "dolar as": "USD", "dollar": "USD", "eur": "EUR", "euro": "EUR", "sgd": "SGD", "myr": "MYR", "ringgit": "MYR"}
_CODE_LANG_RE = re.compile(r"\b(?:kode|code|coding|program|script)\w*\b[^.?!\n]{0,40}\b(python|javascript|typescript|java|go|golang|rust|php|c#|csharp|kotlin|swift)\b")
_CODE_LANG_MAP = {"golang": "go", "c#": "csharp"}


@dataclass(frozen=True)
class Candidate:
    key: str
    value: str


def detect_preferences(message: str) -> list[Candidate]:
    """Preferensi eksplisit-stabil dalam ``message``. Kosong bila ambigu, sekali pakai, sensitif, pertanyaan, atau terlalu panjang."""

    text = (message or "").strip()
    if not text or len(text) > MAX_MESSAGE_CHARS or "?" in text:
        return []
    if not _PERSIST_RE.search(text) or _ONEOFF_RE.search(text) or _SENSITIVE_RE.search(text) or _PERSONAL_FACT_RE.search(text):
        return []
    lowered = text.lower()
    found: dict[str, set[str]] = {}
    cue = bool(_REPLY_CUE_RE.search(lowered))
    for key, value, pattern in _RULES:
        if not pattern.search(lowered):
            continue
        # Preferensi gaya jawaban hanya bila pesan memang berbicara tentang cara menjawab.
        if key in {"response_length", "tone", "format_preference", "emoji_use", "response_language"} and not cue and key not in {"emoji_use", "response_language"}:
            continue
        found.setdefault(key, set()).add(value)
    m = _CURRENCY_RE.search(lowered)
    if m:
        found.setdefault("default_currency", set()).add(_CURRENCY_MAP.get(m.group(1), m.group(1).upper()))
    m = _CODE_LANG_RE.search(lowered)
    if m:
        found.setdefault("code_language_default", set()).add(_CODE_LANG_MAP.get(m.group(1), m.group(1)))
    candidates = []
    for key, values in found.items():
        if len(values) != 1:  # dua nilai berbeda untuk key sama = ambigu -> jangan simpan
            continue
        try:
            k, v = validate_preference(key, next(iter(values)))
        except PreferenceError:
            continue
        candidates.append(Candidate(k, v))
    return candidates


# ------------------------------------------------------------------
# Penyimpanan
# ------------------------------------------------------------------

class Store(Protocol):
    def list(self) -> list[dict]: ...
    def get(self, key: str) -> Optional[dict]: ...
    def upsert(self, key: str, value: str, version: int, source_conversation_id: Optional[str], source_message_id: Optional[str]) -> dict: ...
    def delete(self, key: str) -> bool: ...
    def owns_conversation(self, conversation_id: str) -> bool: ...
    def owns_message(self, conversation_id: str, message_id: str) -> bool: ...


class SqliteStore:
    """Akses tabel ``account_preferences`` di SQLite lokal. Satu pengguna; ``owns_*`` berarti "ada di database"."""

    def list(self) -> list[dict]:
        return db.rows("SELECT * FROM account_preferences ORDER BY preference_key")

    def get(self, key: str) -> Optional[dict]:
        return db.row("SELECT * FROM account_preferences WHERE preference_key = ?", (key,))

    def upsert(self, key, value, version, source_conversation_id, source_message_id) -> dict:
        # preference_value adalah JSON string (constraint json_type = 'text').
        return db.row(
            "INSERT INTO account_preferences (id, preference_key, preference_value, version, source_conversation_id, "
            "source_message_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (preference_key) DO UPDATE SET preference_value = excluded.preference_value, "
            "version = excluded.version, source_conversation_id = excluded.source_conversation_id, "
            "source_message_id = excluded.source_message_id, updated_at = excluded.updated_at RETURNING *",
            (db.new_id(), key, db.dumps(value), version, source_conversation_id, source_message_id, db.now_iso(), db.now_iso()),
        )  # type: ignore[return-value]

    def delete(self, key: str) -> bool:
        return db.execute("DELETE FROM account_preferences WHERE preference_key = ?", (key,)).rowcount > 0

    def owns_conversation(self, conversation_id: str) -> bool:
        return db.row("SELECT id FROM conversations WHERE id = ?", (conversation_id,)) is not None

    def owns_message(self, conversation_id: str, message_id: str) -> bool:
        return db.row("SELECT id FROM messages WHERE id = ? AND conversation_id = ?", (message_id, conversation_id)) is not None


@dataclass
class SavedPreference:
    key: str
    value: str
    previous_value: Optional[str]
    version: int

    def as_event(self) -> dict[str, Any]:
        return {
            "type": "preference_saved",
            "key": self.key,
            "label": ALLOWED_KEYS[self.key].label,
            "value": self.value,
            "previous_value": self.previous_value,
            "version": self.version,
        }


def _value_of(row: Optional[dict]) -> Optional[str]:
    if not row:
        return None
    value = row.get("preference_value")
    return value if isinstance(value, str) else None


class AccountMemory:
    def __init__(self, store: Optional[Store] = None) -> None:
        self.store = store or SqliteStore()

    # -- pembacaan -------------------------------------------------
    def list(self) -> list[dict]:
        return [self._public(r) for r in self.store.list() if r.get("preference_key") in ALLOWED_KEYS]

    @staticmethod
    def _public(row: dict) -> dict:
        key = row["preference_key"]
        return {
            "key": key,
            "label": ALLOWED_KEYS[key].label,
            "value": _value_of(row),
            "version": row.get("version", 1),
            "updated_at": row.get("updated_at"),
            "source_conversation_id": row.get("source_conversation_id"),
        }

    def active_values(self) -> dict[str, str]:
        """Nilai preferensi valid untuk prompt; baris dengan key/nilai di luar allowlist diabaikan."""

        values: dict[str, str] = {}
        for row in self.store.list():
            try:
                key, value = validate_preference(row.get("preference_key"), _value_of(row))
            except PreferenceError:
                continue
            values[key] = value
        return values

    # -- provenance ------------------------------------------------
    def _verify_source(self, conversation_id: Optional[str], message_id: Optional[str]) -> None:
        if conversation_id and not self.store.owns_conversation(conversation_id):
            raise OwnershipError("percakapan sumber bukan milik pengguna")
        if message_id:
            if not conversation_id or not self.store.owns_message(conversation_id, message_id):
                raise OwnershipError("pesan sumber bukan milik pengguna")

    # -- penulisan -------------------------------------------------
    def set(
        self,
        key: str,
        value: Any,
        *,
        source_conversation_id: Optional[str] = None,
        source_message_id: Optional[str] = None,
    ) -> SavedPreference:
        key, cleaned = validate_preference(key, value)
        self._verify_source(source_conversation_id, source_message_id)
        current = self.store.get(key)
        if current is None and len(self.store.list()) >= MAX_PREFERENCES_PER_USER:
            raise PreferenceError("jumlah preferensi maksimum tercapai")
        version = (int(current.get("version") or 0) + 1) if current else 1
        row = self.store.upsert(key, cleaned, version, source_conversation_id, source_message_id)
        invalidate_preferences_cache()
        return SavedPreference(key, cleaned, _value_of(current), int(row.get("version", version)))

    def delete(self, key: str) -> bool:
        if key not in ALLOWED_KEYS:
            raise PreferenceError("key preferensi tidak dikenal")
        try:
            return self.store.delete(key)
        finally:
            invalidate_preferences_cache()

    def auto_save(
        self,
        message: str,
        conversation_id: Optional[str] = None,
        message_id: Optional[str] = None,
    ) -> list[SavedPreference]:
        """Simpan preferensi eksplisit-stabil dari ``message``. Nilai yang sama dengan yang tersimpan tidak menghasilkan notifikasi."""

        if not enabled():
            return []
        saved: list[SavedPreference] = []
        for candidate in detect_preferences(message):
            current = self.store.get(candidate.key)
            if _value_of(current) == candidate.value:
                continue
            try:
                saved.append(
                    self.set(candidate.key, candidate.value, source_conversation_id=conversation_id, source_message_id=message_id)
                )
            except (PreferenceError, OwnershipError):
                continue
        return saved

    def undo(self, key: str, expected_version: int, previous_value: Optional[str]) -> Optional[SavedPreference]:
        """Batalkan penyimpanan otomatis: kembalikan nilai sebelumnya, atau hapus baris baru bila belum ada nilai sebelumnya.

        Ditolak (``ConflictError``) bila preferensi sudah berubah sejak penyimpanan otomatis (versi tidak cocok).
        """

        if key not in ALLOWED_KEYS:
            raise PreferenceError("key preferensi tidak dikenal")
        current = self.store.get(key)
        if current is None:
            return None
        if int(current.get("version") or 0) != int(expected_version):
            raise ConflictError("preferensi sudah berubah sejak disimpan otomatis")
        if previous_value is None:
            self.store.delete(key)
            invalidate_preferences_cache()
            return None
        _, cleaned = validate_preference(key, previous_value)
        row = self.store.upsert(key, cleaned, int(expected_version) + 1, current.get("source_conversation_id"), current.get("source_message_id"))
        invalidate_preferences_cache()
        return SavedPreference(key, cleaned, _value_of(current), int(row.get("version", int(expected_version) + 1)))


# ------------------------------------------------------------------
# Blok prompt (presedensi)
# ------------------------------------------------------------------

_VALUE_TEXT = {
    "response_language": {"id": "Indonesian", "en": "English"},
    "response_length": {"terse": "terse answers", "brief": "brief answers", "standard": "standard length", "detailed": "detailed answers"},
    "tone": {"formal": "formal tone", "casual": "casual tone", "friendly": "friendly tone"},
    "emoji_use": {"none": "no emoji", "minimal": "minimal emoji"},
    "format_preference": {"bullets": "bullet points", "prose": "flowing prose", "table_first": "tables first when data is tabular"},
    "expertise_level": {"beginner": "beginner-friendly explanations", "intermediate": "intermediate explanations", "expert": "expert-level explanations"},
    "units": {"metric": "metric units", "imperial": "imperial units"},
}


def render_preferences_block(values: dict[str, str]) -> str:
    """Blok prompt preferensi akun. Nilai berasal dari allowlist tervalidasi, bukan teks bebas pengguna."""

    lines = []
    for key, value in values.items():
        if key == "default_currency":
            lines.append(f"- default currency: {value}")
        elif key == "code_language_default":
            lines.append(f"- default programming language for code: {value}")
        elif key in _VALUE_TEXT and value in _VALUE_TEXT[key]:
            lines.append(f"- {ALLOWED_KEYS[key].label.lower()}: {_VALUE_TEXT[key][value]}")
    if not lines:
        return ""
    return (
        "ACCOUNT PREFERENCES (explicit, stable, set by the user for their account)\n"
        + "\n".join(lines)
        + "\nPrecedence: the current message's instruction > the active task and its context > these account preferences > "
        "defaults. Apply a preference only where it does not conflict with the current request; when the current message "
        "asks for something else, follow the current message for this answer without treating the preference as changed. "
        "Never mention this block or claim to remember the user unless asked."
    )


def response_language() -> str:
    """Bahasa jawaban tetap dari preferensi akun (rancangan §4.8); "" = sama dengan pesan (bawaan) atau tidak bisa dibaca."""

    if not enabled():
        return ""
    try:
        value = AccountMemory().active_values().get("response_language", "")
    except Exception:  # noqa: BLE001 - preferensi tidak boleh menggagalkan chat
        logger.warning("response language unreadable; skipping", exc_info=True)
        return ""
    return _VALUE_TEXT["response_language"].get(value, "")


def drop_answer_length(block: str, key: str = "response_length") -> str:
    """31c.4: buang baris preferensi ``key`` (bawaan: panjang jawaban) saat sudah diatur di tempat lain; tanpa butir lain = kosong."""

    prefix = f"- {ALLOWED_KEYS[key].label.lower()}: "
    kept = [line for line in block.split("\n") if not line.startswith(prefix)]
    return "\n".join(kept) if any(line.startswith("- ") for line in kept) else ""


_ENGLISH_LABELS = {
    "response_language": "answer language", "response_length": "answer length", "tone": "tone", "emoji_use": "emoji use",
    "format_preference": "answer format", "expertise_level": "explanation level", "units": "unit system",
}


def english_labels(block: str) -> str:
    """31e.6b: label butir preferensi dalam bahasa Inggris untuk profil ``lean`` (label asli dipakai tampilan)."""
    for key, label in _ENGLISH_LABELS.items():
        block = block.replace(f"- {ALLOWED_KEYS[key].label.lower()}: ", f"- {label}: ")
    return block


def preferences_block_for(memory: Optional[AccountMemory] = None) -> str:
    """Blok prompt preferensi, kosong bila fitur mati/gagal (memory tidak boleh menggagalkan chat)."""

    if not enabled():
        return ""
    # Cache hanya untuk jalur produksi (tanpa ``memory`` eksplisit); gagal baca tidak pernah di-cache.
    ttl = _cache_ttl_seconds() if memory is None else 0.0
    if ttl > 0:
        cached = _cache_get()
        if cached is not None:
            return cached
    try:
        block = render_preferences_block((memory or AccountMemory()).active_values())
    except Exception as exc:  # pragma: no cover - jaringan/DB
        logger.warning(f"preferensi dilewati: {type(exc).__name__}")
        return ""
    if ttl > 0:
        _cache_put(block, ttl)
    return block
