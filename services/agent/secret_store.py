"""Rahasia (API key) yang diatur pengguna lewat GUI, bukan ``.env`` (Fase 8c-0).

* Nilai disimpan **terenkripsi** (Fernet) di tabel ``secrets``; kunci enkripsi (master key) hanya ada di Windows Credential Manager,
  tidak pernah di database, berkas, atau backup. Database yang disalin ke komputer lain tidak dapat dibuka kuncinya.
* Aturan nama: nama rahasia = nama variabel lingkungan dalam huruf kecil (``GEMINI_API_KEY`` -> ``gemini_api_key``).
  Rahasia dari GUI **menang** atas ``.env``; ``.env`` tetap jadi cadangan bila GUI belum mengisi.
* Nilai tidak pernah dikembalikan lewat API (hanya status dan 4 karakter terakhir), tidak masuk audit/log, dan tidak ikut backup.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time
from contextlib import contextmanager
from typing import Any, Callable, Iterator, Optional, Protocol

from cryptography.fernet import Fernet, InvalidToken

from store import db

logger = logging.getLogger(__name__)

INTERNAL_SECRETS = frozenset({"webpush_vapid_private"})  # 32.2: dikelola push_web; tidak ditampilkan di daftar rahasia (last4 tidak boleh bocor)
NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}\Z")
MAX_VALUE_CHARS = 4096
CREDENTIAL_TARGET = "Works/master-key"

# Rahasia yang dikenal aplikasi (muncul di GUI walau belum diisi). Nama lain yang valid juga boleh disimpan (mis. token server MCP).
KNOWN_SECRETS: dict[str, str] = {
    "gemini_api_key": "Google Gemini",
    "groq_api_key": "Groq",
    "anthropic_api_key": "Anthropic",
    "tavily_api_key": "Tavily (web search)",
    "brave_api_key": "Brave Search (web search backup)",
    "telegram_bot_token": "Telegram bot",
    "claude_code_oauth_token": "Claude Code token for the reviewer and coding agents (claude setup-token)",
}


class SecretError(Exception):
    """Kesalahan yang aman ditampilkan ke pengguna (tanpa nilai rahasia)."""


class MasterKeyBackend(Protocol):
    def get(self) -> Optional[bytes]: ...

    def set(self, key: bytes) -> None: ...


class WindowsCredentialBackend:
    """Master key di Windows Credential Manager (``CredRead``/``CredWrite``), terikat ke akun Windows pengguna."""

    def get(self) -> Optional[bytes]:
        import pywintypes
        import win32cred

        try:
            credential = win32cred.CredRead(CREDENTIAL_TARGET, win32cred.CRED_TYPE_GENERIC)
        except pywintypes.error as exc:
            if exc.winerror == 1168:  # ERROR_NOT_FOUND
                return None
            raise
        blob = credential["CredentialBlob"]  # Windows menyimpan teks sebagai UTF-16-LE; kunci Fernet adalah ASCII base64
        return bytes(blob).decode("utf-16-le").encode("ascii") if isinstance(blob, (bytes, bytearray, memoryview)) else str(blob).encode("ascii")

    def set(self, key: bytes) -> None:
        import win32cred

        win32cred.CredWrite(
            {
                "Type": win32cred.CRED_TYPE_GENERIC,
                "TargetName": CREDENTIAL_TARGET,
                "UserName": "works",
                "CredentialBlob": key.decode("ascii"),
                "Persist": win32cred.CRED_PERSIST_LOCAL_MACHINE,
            },
            0,
        )


class MemoryBackend:
    """Backend uji: tidak menyentuh Credential Manager sungguhan."""

    def __init__(self) -> None:
        self.key: Optional[bytes] = None

    def get(self) -> Optional[bytes]:
        return self.key

    def set(self, key: bytes) -> None:
        self.key = key


_lock = threading.RLock()
_backend: MasterKeyBackend = WindowsCredentialBackend()
CACHE_TTL_SECONDS = 30.0  # supervisor dan backend proses berbeda: nilai yang diubah di proses lain terlihat paling lambat setelah ini (21.6-4, D1-03)
_cache: dict[str, tuple[float, Optional[str]]] = {}
_on_change: list[Callable[[str], None]] = []


def set_backend(backend: MasterKeyBackend) -> None:
    global _backend
    with _lock:
        _backend = backend
        _cache.clear()


def on_change(callback: Callable[[str], None]) -> None:
    """Daftarkan pemanggil balik saat sebuah rahasia berubah (mis. bangun ulang klien provider)."""
    if callback not in _on_change:
        _on_change.append(callback)


def off_change(callback: Callable[[str], None]) -> None:
    """Lepas pemanggil balik yang didaftarkan lewat ``on_change`` (mis. saat aplikasi shutdown)."""
    if callback in _on_change:
        _on_change.remove(callback)


def _fernet() -> Fernet:
    try:
        key = _backend.get()
        if key is None:
            key = Fernet.generate_key()
            _backend.set(key)
        return Fernet(key)
    except SecretError:
        raise
    except Exception as exc:  # noqa: BLE001 - detail OS tidak perlu bocor ke API
        logger.warning("master key tidak tersedia: %s", type(exc).__name__)
        raise SecretError("Windows key storage (Credential Manager) is not available.") from None


def encrypt_text(value: str) -> str:
    """Enkripsi nilai dengan master key yang sama (dipakai brankas 15.7-b)."""
    with _lock:
        return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_text(token: str) -> Optional[str]:
    """Nilai asli, atau None bila master key berbeda/hilang."""
    with _lock:
        try:
            return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
        except (InvalidToken, SecretError):
            return None


def _check_name(name: str) -> str:
    if not isinstance(name, str) or not NAME_RE.match(name):
        raise SecretError("A secret name must use lowercase letters, digits, or underscores (at most 64) and start with a letter.")
    return name


def env_to_name(env_name: str) -> str:
    return env_name.strip().lower()


# --- tulis ---------------------------------------------------------------------------------------------------------


def put(name: str, value: str) -> dict[str, Any]:
    name = _check_name(name)
    if not isinstance(value, str) or not value.strip():
        raise SecretError("The value cannot be empty.")
    value = value.strip()
    if len(value) > MAX_VALUE_CHARS:
        raise SecretError(f"The value is too long (at most {MAX_VALUE_CHARS} characters).")
    with _lock:
        token = _fernet().encrypt(value.encode("utf-8")).decode("ascii")
        now = db.now_iso()
        db.execute(
            "INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT (name) DO UPDATE SET ciphertext = excluded.ciphertext, last4 = excluded.last4, updated_at = excluded.updated_at",
            (name, token, value[-4:] if len(value) >= 12 else "", now, now),
        )
        _cache[name] = (time.monotonic(), value)
    _notify(name)
    return _status_for(name)


@contextmanager
def atomic() -> Iterator[None]:
    """Transaksi DB yang boleh memuat ``put``. Kunci rahasia diambil dulu (urutan sama dengan ``put``: tanpa deadlock); bila batal, cache nilai dibuang."""
    with _lock, db.transaction():
        try:
            yield
        except BaseException:
            _cache.clear()  # nilai yang sudah di-cache tidak boleh bertahan setelah ROLLBACK
            raise


def delete(name: str) -> bool:
    name = _check_name(name)
    with _lock:
        removed = db.execute("DELETE FROM secrets WHERE name = ?", (name,)).rowcount > 0
        _cache.pop(name, None)
    if removed:
        _notify(name)
    return removed


def _notify(name: str) -> None:
    for callback in list(_on_change):
        try:
            callback(name)
        except Exception as exc:  # noqa: BLE001 - satu pendengar rusak tidak boleh menggagalkan penyimpanan
            logger.warning("pendengar perubahan rahasia gagal: %s", type(exc).__name__)


# --- baca ----------------------------------------------------------------------------------------------------------


def get(name: str) -> Optional[str]:
    """Nilai dari GUI, atau None bila belum diisi / tidak bisa didekripsi (master key hilang)."""
    if not isinstance(name, str) or not NAME_RE.match(name):
        return None
    with _lock:
        cached = _cache.get(name)
        if cached is not None and time.monotonic() - cached[0] < CACHE_TTL_SECONDS:
            return cached[1]
        row = db.rows("SELECT ciphertext FROM secrets WHERE name = ?", (name,))
        if not row:
            _cache.pop(name, None)  # yang belum ada tidak dikunci sebagai kosong
            return None
        try:
            value: Optional[str] = _fernet().decrypt(row[0]["ciphertext"].encode("ascii")).decode("utf-8")
        except (InvalidToken, SecretError):
            logger.warning("rahasia %s tidak dapat didekripsi (master key berbeda/hilang)", name)
            value = None
        if value is not None:
            _cache[name] = (time.monotonic(), value)
        return value


def warm() -> None:
    """Muat rahasia yang dikenal ke cache (dipanggil di thread saat start) agar pembacaan di event loop tidak menyentuh database."""
    for name in KNOWN_SECRETS:
        try:
            get(name)
        except Exception:  # noqa: BLE001
            pass


def resolve_env(env_name: str) -> Optional[str]:
    """GUI menang; ``.env``/lingkungan sebagai cadangan. Tidak pernah melempar (basis data/Credential Manager bermasalah -> cadangan)."""
    try:
        value = get(env_to_name(env_name))
    except Exception:  # noqa: BLE001
        value = None
    if value:
        return value.strip() or None
    env_value = os.getenv(env_name)
    return env_value.strip() or None if isinstance(env_value, str) else None


def source_of(name: str) -> str:
    """``gui`` | ``env`` | ``none`` -- dari mana nilai yang berlaku saat ini berasal."""
    try:
        if get(name):
            return "gui"
    except Exception:  # noqa: BLE001
        pass
    return "env" if os.getenv(name.upper()) else "none"


def _status_for(name: str) -> dict[str, Any]:
    rows = db.rows("SELECT last4, updated_at FROM secrets WHERE name = ?", (name,))
    stored = rows[0] if rows else None
    decryptable = bool(stored) and get(name) is not None
    return {
        "name": name,
        "label": KNOWN_SECRETS.get(name, name),
        "known": name in KNOWN_SECRETS,
        "env_name": name.upper(),
        "source": source_of(name),
        "stored": bool(stored),
        "decryptable": decryptable,
        "last4": (stored or {}).get("last4") or None,
        "updated_at": (stored or {}).get("updated_at"),
        "env_present": bool(os.getenv(name.upper())),
    }


def status() -> list[dict[str, Any]]:
    """Semua rahasia yang dikenal plus yang tersimpan; tanpa nilai."""
    names = list(KNOWN_SECRETS) + [row["name"] for row in db.rows("SELECT name FROM secrets ORDER BY name") if row["name"] not in KNOWN_SECRETS and row["name"] not in INTERNAL_SECRETS]
    return [_status_for(name) for name in names]
