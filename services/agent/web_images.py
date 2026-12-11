"""Gambar web hasil `web_search` lewat backend lokal (31.11 B): `GET /api/web-images?u=`.

CSP renderer tetap tanpa `https:` (gambar buatan model dapat menyelundupkan data lewat URL). Gambar diambil backend,
lalu UI memuatnya sebagai blob. Permukaan SSRF dan eksfiltrasi, jadi berlapis:

- hanya URL yang PERNAH muncul di `images` hasil tool `web_search` (registri memori; cadangan: kolom `messages.images`
  percakapan tersimpan). URL dari teks model tidak pernah lolos;
- pengaman jaringan memakai ulang `favicon`: https saja, host publik bernama (bukan IP literal), SEMUA IP hasil DNS
  harus publik dan sambungan dipin ke IP itu (anti DNS rebinding), redirect <= 3 dan tiap lompatan divalidasi ulang,
  tanpa cookie/Referer/header pengguna;
- hanya JPEG/PNG/WebP/GIF dikenali dari isi (bukan header; SVG ditolak), <= 5 MB, batas waktu 8 dtk, maks 3 paralel;
- cache disk kecil (<= 50 berkas); jawaban incognito tidak dicache.
"""

import hashlib
import json
import logging
import threading
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any, Iterable, Optional

import favicon
from store import db

logger = logging.getLogger(__name__)

MAX_BYTES = 5 * 1024 * 1024
TIMEOUT = 8.0
MAX_URL_LENGTH = 2048
MAX_PARALLEL = 3
MAX_REGISTRY = 500
MAX_CACHE_FILES = 50
ALLOWED_TYPES = frozenset({"image/jpeg", "image/png", "image/webp", "image/gif"})

_registry: "OrderedDict[str, bool]" = OrderedDict()  # url -> pribadi (incognito: tanpa cache disk)
_lock = threading.Lock()
_slots = threading.BoundedSemaphore(MAX_PARALLEL)


def register(images: Iterable[Any], private: bool = False) -> None:
    """Catat URL gambar dari hasil tool `web_search` sebagai satu-satunya yang boleh diambil."""
    with _lock:
        for image in images or []:
            url = image.get("image_url") if isinstance(image, dict) else None
            if isinstance(url, str) and url:
                _registry[url] = private or _registry.get(url, False)
                _registry.move_to_end(url)
        while len(_registry) > MAX_REGISTRY:
            _registry.popitem(last=False)


def is_known(url: str) -> Optional[bool]:
    """None bila URL tidak dikenal; selain itu True bila pribadi (tanpa cache)."""
    with _lock:
        if url in _registry:
            return _registry[url]
    for row in db.rows("SELECT images FROM messages WHERE images IS NOT NULL AND instr(images, ?) > 0 LIMIT 20", (url,)):
        images = row["images"]
        if isinstance(images, str):
            try:
                images = json.loads(images)
            except ValueError:
                continue
        if any(isinstance(i, dict) and i.get("image_url") == url for i in images or []):
            return False
    return None


def cache_dir() -> Path:
    return favicon.cache_dir().parent / "web-images"


def _key(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:32]


def fetch_remote(url: str) -> Optional[tuple[bytes, str]]:
    """Ambil gambar dengan pengaman SSRF `favicon`. Tidak pernah raise."""
    try:
        found = favicon._request(url, MAX_BYTES, time.monotonic() + TIMEOUT, timeout=TIMEOUT)
    except Exception as exc:
        logger.info(f"web-images: galat tak terduga ({type(exc).__name__})")
        return None
    if found is None:
        return None
    content_type = favicon.sniff_image(found[2])
    return (found[2], content_type) if content_type in ALLOWED_TYPES else None


def _trim_cache(folder: Path) -> None:
    files = sorted(folder.glob("*.img"), key=lambda f: f.stat().st_mtime)
    for old in files[: max(0, len(files) - MAX_CACHE_FILES)]:
        old.unlink(missing_ok=True)


def get_image(url: str, private: bool) -> Optional[tuple[bytes, str]]:
    """Dari cache disk bila ada (kecuali pribadi), selain itu ambil dari situs sumber. None bila gagal/slot penuh."""
    folder = cache_dir()
    path = folder / f"{_key(url)}.img"
    if not private and path.exists():
        data = path.read_bytes()
        content_type = favicon.sniff_image(data)
        if content_type in ALLOWED_TYPES:
            return data, content_type
    if not _slots.acquire(blocking=False):
        return None
    try:
        image = fetch_remote(url)
    finally:
        _slots.release()
    if image and not private:
        try:
            folder.mkdir(parents=True, exist_ok=True)
            tmp = folder / f"{_key(url)}.tmp"
            tmp.write_bytes(image[0])
            tmp.replace(path)
            _trim_cache(folder)
        except OSError as exc:
            logger.warning(f"web-images: cache gagal ditulis ({type(exc).__name__})")
    return image
