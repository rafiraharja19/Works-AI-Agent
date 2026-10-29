"""Pemasangan komponen WhatsApp (19.9, ADR-19.6b): wheel ``neonize`` dan dependensinya, dipin dengan hash di ``whatsapp_sidecar/lock.json``.

Hanya dipicu pemilik (tombol di Settings > Remote). Tiap wheel diunduh dari ``files.pythonhosted.org`` lewat https, ukurannya dibatasi, hash sha256-nya HARUS sama dengan
kunci, baru diekstrak ke folder paket sendiri (``<data>/whatsapp/pkgs``), bukan ke venv agent. Berkas dengan jalur berbahaya di dalam wheel menggagalkan pemasangan.
"""

from __future__ import annotations

import hashlib
import io
import json
import platform
import shutil
import sys
import zipfile
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlparse

import httpx

from store import db

SIDECAR_DIR = Path(__file__).resolve().parent / "whatsapp_sidecar"
LOCK_PATH = SIDECAR_DIR / "lock.json"
ALLOWED_HOST = "files.pythonhosted.org"
MAX_WHEEL_BYTES = 80 * 1024 * 1024
MARKER = ".installed"

Fetcher = Callable[[str], bytes]


class InstallError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def load_lock() -> dict[str, Any]:
    document = json.loads(LOCK_PATH.read_text(encoding="utf-8"))
    for wheel in document["wheels"]:
        if not isinstance(wheel.get("sha256"), str) or len(wheel["sha256"]) != 64:
            raise InstallError("lock_invalid", "The component lock file is damaged.")
        host = urlparse(wheel["url"])
        if host.scheme != "https" or host.hostname != ALLOWED_HOST:
            raise InstallError("lock_invalid", "The component lock file points to an unexpected host.")
    return document


def lock_fingerprint() -> str:
    return hashlib.sha256(LOCK_PATH.read_bytes()).hexdigest()[:16]


def supported() -> tuple[bool, str]:
    """Kunci hanya berisi wheel Windows x64 untuk Python 3.14 (yang dibundel aplikasi)."""
    document = load_lock()
    if sys.platform != "win32" or platform.machine().lower() not in ("amd64", "x86_64"):
        return False, "WhatsApp is only available on 64-bit Windows."
    if f"{sys.version_info.major}.{sys.version_info.minor}" != document["python"]:
        return False, f"This build of Works runs Python {sys.version_info.major}.{sys.version_info.minor}, but the WhatsApp component needs {document['python']}."
    return True, ""


def packages_dir() -> Path:
    return db.data_dir() / "whatsapp" / "pkgs"


def installed() -> bool:
    marker = packages_dir() / MARKER
    return marker.is_file() and marker.read_text(encoding="utf-8").strip() == lock_fingerprint()


def default_fetch(url: str) -> bytes:
    data = bytearray()
    try:
        with httpx.stream("GET", url, timeout=60, follow_redirects=False) as response:
            if response.status_code != 200:
                raise InstallError("download_failed", f"Download failed ({response.status_code}).")
            for chunk in response.iter_bytes():
                data.extend(chunk)
                if len(data) > MAX_WHEEL_BYTES:
                    raise InstallError("too_large", "A component file is larger than expected.")
    except httpx.HTTPError as exc:
        raise InstallError("download_failed", f"Download failed ({type(exc).__name__}).") from None
    return bytes(data)


def _extract(data: bytes, target: Path) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for member in archive.infolist():
            name = member.filename
            parts = Path(name).parts
            if name.startswith(("/", "\\")) or ".." in parts or (parts and ":" in parts[0]):
                raise InstallError("unsafe_archive", "A component file contains an unsafe path.")
        archive.extractall(target)


def install(fetch: Optional[Fetcher] = None) -> dict[str, Any]:
    ok, reason = supported()
    if not ok:
        raise InstallError("unsupported", reason)
    fetch = fetch or default_fetch
    document = load_lock()
    target = packages_dir()
    staging = target.parent / "pkgs.staging"
    shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir(parents=True)
    try:
        for wheel in document["wheels"]:
            data = fetch(wheel["url"])
            if hashlib.sha256(data).hexdigest() != wheel["sha256"]:
                raise InstallError("hash_mismatch", f"{wheel['name']} does not match the reviewed version; nothing was installed.")
            _extract(data, staging)
        (staging / MARKER).write_text(lock_fingerprint(), encoding="utf-8")
    except Exception:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    shutil.rmtree(target, ignore_errors=True)
    staging.rename(target)
    return {"installed": True, "packages": len(document["wheels"])}


def remove() -> bool:
    target = packages_dir()
    existed = target.exists()
    shutil.rmtree(target, ignore_errors=True)
    return existed
