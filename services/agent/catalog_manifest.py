"""Manifes katalog terkurasi yang bisa diperbarui tanpa rilis baru (permintaan pemilik 2026-10-30), dengan jaminan yang SAMA seperti manifes bawaan.

Daftar kepercayaan tidak boleh ditambah oleh siapa pun selain pemilik. Karena itu manifes dari jaringan hanya dipakai bila:

1. **Bertanda tangan Ed25519** oleh kunci pribadi pemilik (``scripts/manual/sign_manifest.py``); kunci publiknya tertanam di kode (``PUBLIC_KEYS_B64``, dua kunci agar bisa dirotasi).
   Tanpa kunci terpasang, fitur mati dan hanya manifes bawaan yang dipakai.
2. **Lebih baru**: ``sequence`` harus LEBIH BESAR dari yang sedang dipakai (anti-rollback; manifes lama yang sah tidak bisa dipasang ulang).
3. **Valid seluruhnya**: tiap item lolos ``curated_catalog.validate_entry`` (SHA 40 hex, ``tree_hash``, lisensi yang diizinkan, MCP dengan versi persis). Satu item salah = seluruh manifes ditolak.
4. Diambil dari **sumber pembaruan** pemilik (``WORKS_UPDATE_FEED``, https, tanpa pengalihan, maks 1 MB) dan **diperiksa ulang tanda tangannya setiap dimuat** dari cache disk, jadi berkas cache yang diubah tidak berlaku.

Memasang item TIDAK berubah: tetap hanya mengantre, hash isi dicocokkan saat clone, dan pemilik menyetujui lewat Approve. Item yang dicabut dari manifes baru tidak menghapus yang sudah terpasang.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import tempfile
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlparse

import httpx
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from store import audit, db

logger = logging.getLogger(__name__)

# Kunci publik Ed25519 (32 byte, base64). Diisi pemilik setelah ``sign_manifest.py keygen``. Kosong = manifes jaringan tidak pernah dipakai.
PUBLIC_KEYS_B64: tuple[str, ...] = ("UZ169hwqIO8iGeD0BtBZDL5CGrRNYf9ld/Ja6iW4cqo=",)
REMOTE_PATH = "catalog/manifest.json"
MAX_BYTES = 1_000_000
TIMEOUT_SECONDS = 15

Fetcher = Callable[[str], bytes]


class ManifestError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def public_keys() -> tuple[str, ...]:
    return PUBLIC_KEYS_B64


def feed_base() -> str:
    """Sumber pembaruan pemilik (diteruskan aplikasi desktop lewat ``WORKS_UPDATE_FEED``). Kosong atau ``off`` = tidak ada."""
    value = (os.getenv("WORKS_UPDATE_FEED") or "").strip()
    if not value or value.lower() == "off":
        return ""
    parsed = urlparse(value)
    return value.rstrip("/") if parsed.scheme == "https" and parsed.hostname else ""


def refresh_available() -> bool:
    return bool(public_keys() and feed_base())


def cache_path() -> Path:
    return db.data_dir() / "catalog" / "remote-manifest.json"


def canonical(manifest: dict[str, Any], sequence: int, issued_at: str) -> bytes:
    """Byte yang ditandatangani: JSON kanonik (kunci terurut, tanpa spasi) dari manifes, ``sequence``, dan ``issued_at``."""
    return json.dumps({"manifest": manifest, "sequence": sequence, "issued_at": issued_at}, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def verify(envelope: Any, keys: Optional[tuple[str, ...]] = None) -> tuple[dict[str, Any], int]:
    """Periksa amplop ``{manifest, sequence, issued_at, signature}``. Mengembalikan (manifes, sequence) atau melempar ``ManifestError``."""
    keys = public_keys() if keys is None else keys
    if not keys:
        raise ManifestError("no_public_key", "No signing key is installed, so remote lists are not used.")
    if not isinstance(envelope, dict) or set(envelope) != {"manifest", "sequence", "issued_at", "signature"}:
        raise ManifestError("malformed", "The remote list has an unexpected shape.")
    manifest, sequence, issued_at, signature = envelope["manifest"], envelope["sequence"], envelope["issued_at"], envelope["signature"]
    if not isinstance(manifest, dict) or isinstance(sequence, bool) or not isinstance(sequence, int) or sequence < 0 or not isinstance(issued_at, str) or not isinstance(signature, str):
        raise ManifestError("malformed", "The remote list has an unexpected shape.")
    try:
        raw_signature = base64.b64decode(signature, validate=True)
    except ValueError:
        raise ManifestError("bad_signature", "The remote list signature is not valid.") from None
    message = canonical(manifest, sequence, issued_at)
    for key in keys:
        try:
            Ed25519PublicKey.from_public_bytes(base64.b64decode(key)).verify(raw_signature, message)
            return manifest, sequence
        except (InvalidSignature, ValueError):
            continue
    raise ManifestError("bad_signature", "The remote list is not signed by the key this app trusts.")


def bundled_path() -> Path:
    import curated_catalog

    return curated_catalog.MANIFEST


def _bundled_document() -> dict[str, Any]:
    return json.loads(bundled_path().read_text(encoding="utf-8"))


def bundled_sequence() -> int:
    try:
        value = _bundled_document().get("sequence", 0)
    except (OSError, ValueError):
        return 0
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def _cached() -> Optional[tuple[dict[str, Any], int]]:
    """Cache jaringan yang MASIH lolos tanda tangan dan lebih baru dari bundel; selain itu ``None``."""
    path = cache_path()
    if not public_keys() or not path.is_file():
        return None
    try:
        manifest, sequence = verify(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, ManifestError):
        return None
    return (manifest, sequence) if sequence > bundled_sequence() else None


def effective_document() -> dict[str, Any]:
    cached = _cached()
    return cached[0] if cached else _bundled_document()


def effective_sequence() -> int:
    cached = _cached()
    return cached[1] if cached else bundled_sequence()


def fingerprint() -> tuple[Any, Any]:
    """Berubah bila bundel atau cache berubah (untuk cache dalam memori pemanggil)."""
    def stamp(path: Path) -> Any:
        try:
            return path.stat().st_mtime_ns
        except OSError:
            return None

    return stamp(bundled_path()), stamp(cache_path())


def status() -> dict[str, Any]:
    cached = _cached()
    return {"source": "remote" if cached else "bundled", "sequence": cached[1] if cached else bundled_sequence(), "bundled_sequence": bundled_sequence(), "refresh_available": refresh_available()}


def default_fetch(url: str) -> bytes:
    data = bytearray()
    try:
        with httpx.stream("GET", url, timeout=TIMEOUT_SECONDS, follow_redirects=False) as response:
            if response.status_code != 200:
                raise ManifestError("download_failed", f"The update source answered {response.status_code}.")
            for chunk in response.iter_bytes():
                data.extend(chunk)
                if len(data) > MAX_BYTES:
                    raise ManifestError("too_large", "The remote list is larger than allowed.")
    except httpx.HTTPError as exc:
        raise ManifestError("download_failed", f"Could not reach the update source ({type(exc).__name__}).") from None
    return bytes(data)


def refresh(fetch: Optional[Fetcher] = None) -> dict[str, Any]:
    """Ambil manifes terbaru dari sumber pembaruan, periksa semuanya, lalu simpan ke cache. Tidak memasang atau mengantre item apa pun."""
    import curated_catalog

    if not public_keys():
        raise ManifestError("no_public_key", "Remote lists are not set up yet (no signing key in this build).")
    base = feed_base()
    if not base:
        raise ManifestError("no_feed", "There is no update source configured.")
    raw = (fetch or default_fetch)(f"{base}/{REMOTE_PATH}")
    if len(raw) > MAX_BYTES:
        raise ManifestError("too_large", "The remote list is larger than allowed.")
    try:
        envelope = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise ManifestError("malformed", "The remote list is not valid JSON.") from None
    manifest, sequence = verify(envelope)
    current = effective_sequence()
    if sequence < current:
        raise ManifestError("rollback_refused", f"The remote list (#{sequence}) is older than the one in use (#{current}); it was ignored.")
    before = {entry["id"] for entry in curated_catalog.load()}
    try:
        entries = curated_catalog.parse(manifest)  # satu item salah = seluruh manifes ditolak
    except curated_catalog.CuratedError as exc:
        raise ManifestError("invalid_entries", str(exc)) from None
    if sequence == current:
        return {"updated": False, "sequence": current, "added": [], "removed": [], "items": len(entries)}
    path = cache_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix="manifest-", dir=path.parent)
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(raw)
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise
    after = {entry["id"] for entry in entries}
    try:
        audit.record("catalog_manifest", "admin", "approved", summary=f"daftar rekomendasi diperbarui ke #{sequence} ({len(after - before)} baru, {len(before - after)} dicabut)", actor="user")
    except Exception:  # noqa: BLE001
        pass
    return {"updated": True, "sequence": sequence, "added": sorted(after - before), "removed": sorted(before - after), "items": len(entries)}
