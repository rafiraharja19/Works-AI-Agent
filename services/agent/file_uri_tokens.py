"""Token bertanda tangan untuk referensi berkas Gemini milik pengguna (Phase 276, temuan L4).

Backend mengirim `file_uris` pada frame `done` dan menerimanya kembali di `file_references`. Tanpa ikatan ke pengguna, URI berkas Gemini milik
orang lain yang bocor/ditebak bisa dipakai pengguna lain. Bila `FILE_URI_SIGNING_SECRET` diisi, setiap URI keluar sebagai `<uri>~sig=<hmac>` di mana
HMAC-SHA256 dihitung atas `user_id` + URI; saat kembali, tanda tangan harus cocok dengan pengguna pemanggil. Klien memperlakukan nilai ini sebagai string opak.

Peluncuran bertahap (kompatibel mundur): (1) isi secret → token bertanda tangan dikirim, URI polos lama MASIH diterima; (2) setelah klien lama hilang,
set `FILE_URI_SIGNING_ENFORCE=true` → URI polos ditolak (400). Tanpa secret fitur mati dan perilaku tidak berubah (akhiran `~sig=` yang tersisa dibuang agar rollback aman).
Tanda tangan tidak pernah dicatat di log.
"""

import hashlib
import hmac
import logging
import os
from typing import Optional

SECRET_ENV = "FILE_URI_SIGNING_SECRET"
ENFORCE_ENV = "FILE_URI_SIGNING_ENFORCE"
SEPARATOR = "~sig="
_MAC_HEX_CHARS = 32


class InvalidFileReference(ValueError):
    """Referensi berkas tidak bertanda tangan sah untuk pengguna ini."""


def _secret() -> Optional[bytes]:
    value = os.getenv(SECRET_ENV, "").strip()
    return value.encode("utf-8") if value else None


def signing_enabled() -> bool:
    return _secret() is not None


def _enforced() -> bool:
    return os.getenv(ENFORCE_ENV, "").strip().lower() in ("1", "true", "yes", "on")


def mode() -> str:
    """Phase 284 M4 (AUD-008): `off` (tanpa secret), `compat` (bertanda tangan, URI polos masih diterima), `enforced`.

    Hanya mode yang dilaporkan (mis. di `/health`), tidak pernah nilai secret.
    """
    if not signing_enabled():
        return "off"
    return "enforced" if _enforced() else "compat"


def warn_if_unsafe(production: bool) -> Optional[str]:
    """Peringatan sekali saat start bila produksi belum menegakkan ikatan URI ke pengguna. Mengembalikan pesannya (untuk test)."""
    current = mode()
    if not production or current == "enforced":
        return None
    message = (
        f"file URI signing mode={current}: URI berkas Gemini polos masih diterima tanpa ikatan ke pengguna. "
        f"Isi {SECRET_ENV} lalu set {ENFORCE_ENV}=true setelah klien lama hilang."
    )
    logging.getLogger(__name__).warning(message)
    return message


def _mac(secret: bytes, user_id: str, uri: str) -> str:
    return hmac.new(secret, f"{user_id}\n{uri}".encode("utf-8"), hashlib.sha256).hexdigest()[:_MAC_HEX_CHARS]


def sign(user_id: str, uri: Optional[str]) -> Optional[str]:
    """URI → token untuk klien (URI apa adanya bila penandatanganan mati atau URI kosong)."""
    secret = _secret()
    if not secret or not uri:
        return uri
    return f"{uri}{SEPARATOR}{_mac(secret, user_id, uri)}"


def verify(user_id: str, reference: str) -> str:
    """Token dari klien → URI polos. Lempar `InvalidFileReference` bila tanda tangan salah atau (mode ketat) tidak ada."""
    secret = _secret()
    uri, separator, presented = reference.rpartition(SEPARATOR)
    if not separator:
        if secret and _enforced():
            raise InvalidFileReference("referensi berkas tidak bertanda tangan")
        return reference
    if not secret:
        return uri  # penandatanganan dimatikan (rollback): buang akhiran, terima URI polos
    if not uri or not hmac.compare_digest(_mac(secret, user_id, uri), presented):
        raise InvalidFileReference("tanda tangan referensi berkas tidak cocok")
    return uri
