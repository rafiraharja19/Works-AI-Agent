"""Akses jarak jauh (Fase 10): perangkat berpasangan, kode pairing sekali pakai, dan pengaturan remote/Telegram.

* Token perangkat dan kode pairing **tidak pernah disimpan polos**: hanya hash SHA-256 (token acak 256 bit, jadi hash cepat cukup).
* Kode pairing sekali pakai dan kedaluwarsa pendek; menebak dibatasi per SUMBER (``source_limiter``) plus batas global yang longgar
  (``limiter``) sebagai cadangan terhadap penebak terdistribusi. Satu sumber yang salah menebak tidak mengunci pairing untuk yang lain.
* Perangkat kedaluwarsa dan dapat dicabut; token yang dicabut/kedaluwarsa langsung ditolak.
"""

from __future__ import annotations

import hashlib
import json
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from typing import Any, Optional

from store import db

PAIRING_TTL_SECONDS = 300
DEVICE_TTL_DAYS = 30
MAX_DEVICES = 20
LAST_SEEN_INTERVAL_SECONDS = 60
HOSTNAME_RE = re.compile(r"^(?=.{4,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$")
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # tanpa karakter yang mudah tertukar (0/O, 1/I)

VOICE_REPLY_MODES = ("off", "voice_notes", "always")
PROGRESS_LEVELS = ("off", "summary", "detail")  # 14c-7a: tingkat detail gelembung progres Telegram
SETTING_DEFAULTS: dict[str, Any] = {"remote_enabled": False, "remote_hostname": "", "new_devices_can_approve": True, "telegram_enabled": False, "telegram_allowed_ids": [], "telegram_voice_replies": "off", "telegram_progress": "detail", "telegram_screening": False, "email_enabled": False, "email_allowed_senders": [], "email_screening": False}
EMAIL_ADDRESS_RE = re.compile(r"^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$")
MAX_EMAIL_SENDERS = 5


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _at(offset_seconds: float = 0) -> str:
    """Waktu UTC berformat sama dengan kolom lain (``db.now_iso``), supaya perbandingan teks = perbandingan waktu."""
    return db.now_iso(offset_seconds)


class FailureLimiter:
    """Batas percobaan salah (kode pairing): ``limit`` kegagalan dalam ``window`` detik mengunci sampai jendela lewat."""

    def __init__(self, limit: int = 5, window: float = 60.0, clock=time.monotonic) -> None:
        self.limit, self.window, self.clock = limit, window, clock
        self._failures: list[float] = []
        self._lock = threading.Lock()

    def _prune(self) -> None:
        cutoff = self.clock() - self.window
        self._failures = [moment for moment in self._failures if moment > cutoff]

    def locked(self) -> bool:
        with self._lock:
            self._prune()
            return len(self._failures) >= self.limit

    def fail(self) -> None:
        with self._lock:
            self._prune()
            self._failures.append(self.clock())

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()


limiter = FailureLimiter(limit=30)  # cadangan global: jauh di atas batas per sumber, hanya menahan penebakan terdistribusi


class KeyedLimiter:
    """Batas per kunci (sumber/perangkat): ``limit`` kejadian dalam ``window`` detik mengunci KUNCI ITU saja sampai jendela lewat.

    Jumlah kunci dibatasi (``max_keys``); kunci terlama dibuang agar memori tidak tumbuh oleh sumber yang berganti-ganti.
    """

    def __init__(self, limit: int, window: float = 60.0, max_keys: int = 512, clock=time.monotonic) -> None:
        self.limit, self.window, self.max_keys, self.clock = limit, window, max_keys, clock
        self._events: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str) -> list[float]:
        cutoff = self.clock() - self.window
        events = [moment for moment in self._events.get(key, []) if moment > cutoff]
        if events:
            self._events[key] = events
        else:
            self._events.pop(key, None)
        return events

    def locked(self, key: str) -> bool:
        with self._lock:
            return len(self._recent(key)) >= self.limit

    def record(self, key: str) -> None:
        with self._lock:
            events = self._recent(key)
            events.append(self.clock())
            self._events[key] = events
            while len(self._events) > self.max_keys:
                self._events.pop(next(iter(self._events)))

    def reset(self, key: Optional[str] = None) -> None:
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)


source_limiter = KeyedLimiter(limit=5)  # tebakan kode pairing salah per sumber
token_limiter = KeyedLimiter(limit=10)  # token perangkat salah per sumber
request_limiter = KeyedLimiter(limit=300)  # permintaan per perangkat per menit (UI polling normal ±60)


def reset_limiters() -> None:
    limiter.reset()
    source_limiter.reset()
    token_limiter.reset()
    request_limiter.reset()


# --- pengaturan ----------------------------------------------------------------------------------------------------


def get_settings() -> dict[str, Any]:
    settings = {key: (list(value) if isinstance(value, list) else value) for key, value in SETTING_DEFAULTS.items()}
    marks = ",".join("?" * len(SETTING_DEFAULTS))
    for row in db.rows(f"SELECT key, value FROM app_settings WHERE key IN ({marks})", tuple(SETTING_DEFAULTS)):
        try:
            settings[row["key"]] = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
        except ValueError:
            pass
    return settings


def _validate(key: str, value: Any) -> Any:
    if key in ("remote_enabled", "new_devices_can_approve", "telegram_enabled", "email_enabled", "telegram_screening", "email_screening"):
        if not isinstance(value, bool):
            raise ValueError(f"{key} must be true or false")
        return value
    if key == "telegram_voice_replies":
        if value not in VOICE_REPLY_MODES:
            raise ValueError("telegram_voice_replies must be off, voice_notes or always")
        return value
    if key == "telegram_progress":
        if value not in PROGRESS_LEVELS:
            raise ValueError("telegram_progress must be off, summary or detail")
        return value
    if key == "remote_hostname":
        if not isinstance(value, str) or (value.strip() and not HOSTNAME_RE.match(value.strip().lower())):
            raise ValueError("the host name is not valid (example: laptop.tailnet-name.ts.net)")
        return value.strip().lower()
    if key == "telegram_allowed_ids":
        if not isinstance(value, list) or len(value) > 20 or any(isinstance(item, bool) or not isinstance(item, int) or item <= 0 for item in value):
            raise ValueError("telegram_allowed_ids must be a list of Telegram IDs (positive integers, at most 20)")
        return sorted(set(value))
    if key == "email_allowed_senders":
        if not isinstance(value, list) or len(value) > MAX_EMAIL_SENDERS or any(not isinstance(item, str) or not EMAIL_ADDRESS_RE.match(item.strip().lower()) for item in value):
            raise ValueError(f"email_allowed_senders must be a list of at most {MAX_EMAIL_SENDERS} email addresses")
        return sorted({item.strip().lower() for item in value})
    raise ValueError(f"unknown setting: {key}")


def update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    clean = {key: _validate(key, value) for key, value in changes.items()}
    if clean.get("remote_enabled") and not (clean.get("remote_hostname") or get_settings()["remote_hostname"]):
        raise ValueError("enter the tailnet host name before turning on remote access")
    with db.transaction():
        for key, value in clean.items():
            db.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (key, json.dumps(value), db.now_iso()),
            )
    return get_settings()


def allow_telegram_id(telegram_id: int) -> list[int]:
    ids = get_settings()["telegram_allowed_ids"]
    return update_settings({"telegram_allowed_ids": [*ids, telegram_id]})["telegram_allowed_ids"]


def allow_email_sender(address: str) -> list[str]:
    addresses = get_settings()["email_allowed_senders"]
    return update_settings({"email_allowed_senders": [*addresses, address]})["email_allowed_senders"]


def email_sender_allowed(address: Any) -> bool:
    """Alamat persis (huruf kecil) ada di daftar pengirim yang dipasangkan. Tidak ada pencocokan domain atau wildcard."""
    return isinstance(address, str) and address.strip().lower() in get_settings()["email_allowed_senders"]


def telegram_allowed(telegram_id: Any) -> bool:
    return isinstance(telegram_id, int) and not isinstance(telegram_id, bool) and telegram_id in get_settings()["telegram_allowed_ids"]


# --- kode pairing --------------------------------------------------------------------------------------------------


def create_pairing(kind: str, *, ttl_seconds: int = PAIRING_TTL_SECONDS) -> dict[str, Any]:
    """Kode baru (polos hanya dikembalikan di sini). ``device`` = token URL panjang untuk QR; ``telegram`` = 8 karakter untuk diketik."""
    if kind not in ("device", "telegram", "email"):
        raise ValueError("unknown pairing kind")
    code = secrets.token_urlsafe(24) if kind == "device" else "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
    expires = _at(ttl_seconds)
    with db.transaction():
        db.execute("DELETE FROM pairing_codes WHERE expires_at < ? OR used_at IS NOT NULL", (_at(),))
        db.execute("INSERT INTO pairing_codes (code_hash, kind, created_at, expires_at) VALUES (?, ?, ?, ?)", (_hash(code), kind, _at(), expires))
    return {"code": code, "kind": kind, "expires_at": expires}


def consume_code(code: str, kind: str, source: str = "local") -> bool:
    """Tandai kode terpakai bila ada, jenis cocok, belum terpakai, dan belum kedaluwarsa. Atomik (satu UPDATE).

    Kegagalan dicatat ke ``source_limiter`` (per sumber) dan ``limiter`` (cadangan global); sumber yang terkunci tidak mengunci sumber lain.
    """
    if limiter.locked() or source_limiter.locked(source):
        return False
    if not isinstance(code, str) or not 6 <= len(code.strip()) <= 128:
        limiter.fail()
        source_limiter.record(source)
        return False
    normalized = code.strip().upper() if kind in ("telegram", "email") else code.strip()
    cursor = db.execute(
        "UPDATE pairing_codes SET used_at = ? WHERE code_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?",
        (_at(), _hash(normalized), kind, _at()),
    )
    if cursor.rowcount != 1:
        limiter.fail()
        source_limiter.record(source)
        return False
    source_limiter.reset(source)
    return True


# --- perangkat -----------------------------------------------------------------------------------------------------


def redeem_device(code: str, name: str, source: str = "local") -> Optional[dict[str, Any]]:
    """Tukar kode pairing menjadi token perangkat. Token polos hanya ada di nilai kembalian ini."""
    clean_name = " ".join((name or "").split())[:60] or "Device"
    if db.scalar("SELECT COUNT(*) FROM remote_devices WHERE revoked_at IS NULL AND expires_at > ?", (_at(),)) >= MAX_DEVICES:
        return None
    if not consume_code(code, "device", source):
        return None
    token = secrets.token_urlsafe(32)
    device_id = db.new_id()
    expires = _at(DEVICE_TTL_DAYS * 86400)
    db.execute(
        "INSERT INTO remote_devices (id, name, token_hash, created_at, expires_at, can_approve) VALUES (?, ?, ?, ?, ?, ?)",
        (device_id, clean_name, _hash(token), _at(), expires, int(get_settings()["new_devices_can_approve"])),
    )
    return {"id": device_id, "name": clean_name, "token": token, "expires_at": expires}


def verify_token(token: str) -> Optional[dict[str, Any]]:
    """Perangkat bila token cocok, belum dicabut, belum kedaluwarsa; selain itu None."""
    if not isinstance(token, str) or not 20 <= len(token) <= 256:
        return None
    row = db.row("SELECT id, name, last_seen_at, can_approve FROM remote_devices WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?", (_hash(token), _at()))
    if row is None:
        return None
    last = row["last_seen_at"]
    if not last or (datetime.now(timezone.utc) - datetime.fromisoformat(last)).total_seconds() > LAST_SEEN_INTERVAL_SECONDS:
        db.execute("UPDATE remote_devices SET last_seen_at = ? WHERE id = ?", (_at(), row["id"]))
    return {"id": row["id"], "name": row["name"], "can_approve": bool(row["can_approve"])}


def list_devices() -> list[dict[str, Any]]:
    rows = db.rows("SELECT id, name, created_at, expires_at, last_seen_at, revoked_at, can_approve, EXISTS(SELECT 1 FROM push_subscriptions WHERE device_id = remote_devices.id) AS notifications FROM remote_devices ORDER BY created_at DESC")
    return [{**row, "can_approve": bool(row["can_approve"]), "notifications": bool(row["notifications"])} for row in rows]


def set_can_approve(device_id: str, can_approve: bool) -> bool:
    """Hanya dipanggil dari rute desktop; perangkat tidak punya jalan ke sini (rute tidak ada di daftar putih)."""
    return db.execute("UPDATE remote_devices SET can_approve = ? WHERE id = ? AND revoked_at IS NULL", (int(bool(can_approve)), device_id)).rowcount == 1


def device_can_approve(device_id: str) -> bool:
    """Perangkat tak dikenal atau dicabut dianggap hanya-lihat."""
    return bool(db.scalar("SELECT can_approve FROM remote_devices WHERE id = ? AND revoked_at IS NULL", (device_id,)))


def note_sender(conversation_id: str, *, view_only: bool) -> None:
    """Catat apakah pesan terakhir percakapan dikirim perangkat hanya-lihat (31d.1): berlaku juga bagi lanjutannya."""
    key = f"view_only_sender:{conversation_id}"
    if view_only:
        _save_key(key, True)
    else:
        db.execute("DELETE FROM app_settings WHERE key = ?", (key,))


def sent_by_view_only(conversation_id: str) -> bool:
    return bool(_load_key(f"view_only_sender:{conversation_id}", False))


def revoke_device(device_id: str) -> bool:
    revoked = db.execute("UPDATE remote_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", (_at(), device_id)).rowcount == 1
    if revoked:
        delete_push_subscription(device_id)  # ON DELETE CASCADE tidak terpicu karena baris perangkat hanya diberi revoked_at
    return revoked


def revoke_all() -> int:
    count = db.execute("UPDATE remote_devices SET revoked_at = ? WHERE revoked_at IS NULL", (_at(),)).rowcount
    db.execute("DELETE FROM push_subscriptions")
    return count


# --- langganan Web Push (32.2) -------------------------------------------------------------------------------------


def save_push_subscription(device_id: str, endpoint: str, p256dh: str, auth: str) -> None:
    """Satu langganan per perangkat; endpoint yang sama dari perangkat lain (HP yang sama dipasangkan ulang) menggantikan yang lama."""
    with db.transaction():
        db.execute("DELETE FROM push_subscriptions WHERE device_id = ? OR endpoint = ?", (device_id, endpoint))
        db.execute("INSERT INTO push_subscriptions (id, device_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)", (secrets.token_hex(16), device_id, endpoint, p256dh, auth, _at()))


def delete_push_subscription(device_id: str) -> bool:
    return db.execute("DELETE FROM push_subscriptions WHERE device_id = ?", (device_id,)).rowcount > 0


def delete_all_push_subscriptions() -> int:
    return db.execute("DELETE FROM push_subscriptions").rowcount


def drop_push_subscription(subscription_id: str) -> None:
    db.execute("DELETE FROM push_subscriptions WHERE id = ?", (subscription_id,))


def mark_push_success(subscription_id: str) -> None:
    db.execute("UPDATE push_subscriptions SET last_success_at = ? WHERE id = ?", (_at(), subscription_id))


def push_targets() -> list[dict[str, Any]]:
    """Langganan milik perangkat yang belum dicabut dan belum kedaluwarsa; sisanya dibersihkan sekalian."""
    db.execute("DELETE FROM push_subscriptions WHERE device_id NOT IN (SELECT id FROM remote_devices WHERE revoked_at IS NULL AND expires_at > ?)", (_at(),))
    return db.rows("SELECT id, device_id, endpoint, p256dh, auth FROM push_subscriptions ORDER BY created_at")


# --- percakapan per chat Telegram ----------------------------------------------------------------------------------

_CHAT_MAP_KEY = "telegram_conversations"


def _chat_map() -> dict[str, str]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (_CHAT_MAP_KEY,))
    if row is None:
        return {}
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def get_chat_conversation(chat_id: int) -> Optional[str]:
    return _chat_map().get(str(chat_id))


def set_chat_conversation(chat_id: int, conversation_id: Optional[str]) -> None:
    """Simpan percakapan aktif satu chat (``None`` = mulai baru pada pesan berikutnya, perintah /new)."""
    mapping = _chat_map()
    if conversation_id:
        mapping[str(chat_id)] = conversation_id
    else:
        mapping.pop(str(chat_id), None)
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (_CHAT_MAP_KEY, json.dumps(mapping), _at()),
    )


# --- kanal Email (19.8): percakapan per pengirim dan posisi baca Gmail ------------------------------------------------------

_EMAIL_MAP_KEY = "email_conversations"
_EMAIL_HISTORY_KEY = "email_history_id"


def _save_key(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), _at()),
    )


def _load_key(key: str, default: Any) -> Any:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None:
        return default
    try:
        return json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return default


def get_email_conversation(address: str) -> Optional[str]:
    mapping = _load_key(_EMAIL_MAP_KEY, {})
    return mapping.get(address.strip().lower()) if isinstance(mapping, dict) else None


def set_email_conversation(address: str, conversation_id: Optional[str]) -> None:
    mapping = _load_key(_EMAIL_MAP_KEY, {})
    mapping = mapping if isinstance(mapping, dict) else {}
    if conversation_id:
        mapping[address.strip().lower()] = conversation_id
    else:
        mapping.pop(address.strip().lower(), None)
    _save_key(_EMAIL_MAP_KEY, mapping)


def get_email_history_id() -> str:
    value = _load_key(_EMAIL_HISTORY_KEY, "")
    return value if isinstance(value, str) else ""


def set_email_history_id(history_id: str) -> None:
    _save_key(_EMAIL_HISTORY_KEY, str(history_id))
