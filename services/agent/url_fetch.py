"""
url_fetch.py

Unduh berkas dari `file_url` (dipakai tombol "Tanya Works" pada lampiran agenda,
yang mengirim signed URL Supabase Storage) dengan pagar keamanan:

- hanya `https` (http hanya untuk localhost bila ALLOW_INSECURE_FILE_URL=1, untuk dev);
- host harus ada di allowlist: host dari SUPABASE_URL + FILE_URL_ALLOWED_HOSTS
  (daftar dipisah koma), dibandingkan PERSIS (bukan endswith longgar);
- host yang ter-resolve ke IP privat/loopback/link-local/reserved ditolak (SSRF);
- redirect TIDAK diikuti;
- body dibaca bertahap dan dihentikan saat melewati batas ukuran (default sama
  dengan batas upload langsung), jadi tidak ada unduhan tak terbatas ke memori.

Pesan galat ke klien sengaja generik; detail hanya ke log.
"""

import ipaddress
import os
import socket
from typing import Optional, Tuple
from urllib.parse import unquote, urlparse

import requests
from fastapi import HTTPException

from upload_limits import MAX_UPLOAD_FILE_BYTES, UploadLimitError

import logging

logger = logging.getLogger(__name__)

CONNECT_TIMEOUT_SECONDS = 5
READ_TIMEOUT_SECONDS = 30
CHUNK_BYTES = 64 * 1024
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def _bad_url() -> HTTPException:
    return HTTPException(status_code=400, detail="file_url tidak diizinkan.")


def allowed_hosts() -> frozenset:
    hosts = set()
    supabase_host = urlparse(os.getenv("SUPABASE_URL", "")).hostname
    if supabase_host:
        hosts.add(supabase_host.lower())
    for item in os.getenv("FILE_URL_ALLOWED_HOSTS", "").split(","):
        item = item.strip().lower()
        if item:
            hosts.add(item)
    return frozenset(hosts)


def _insecure_allowed() -> bool:
    return os.getenv("ALLOW_INSECURE_FILE_URL", "").strip() == "1"


def _is_public_ip(raw: str) -> bool:
    address = ipaddress.ip_address(raw.split("%", 1)[0])
    return not (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_multicast
        or address.is_reserved
        or address.is_unspecified
    )


def _assert_public_host(host: str) -> None:
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError as exc:
        logger.warning(f"gagal resolve host file_url: {type(exc).__name__}")
        raise _bad_url()
    if not infos:
        raise _bad_url()
    for info in infos:
        if not _is_public_ip(info[4][0]):
            logger.warning("host file_url ter-resolve ke alamat non-publik; ditolak")
            raise _bad_url()


def _validate(url: str):
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if not host:
        raise _bad_url()

    local_dev = parsed.scheme == "http" and host in _LOCAL_HOSTS and _insecure_allowed()
    if parsed.scheme != "https" and not local_dev:
        raise _bad_url()
    if host not in allowed_hosts() and not local_dev:
        logger.warning("host file_url tidak ada di allowlist; ditolak")
        raise _bad_url()
    if not local_dev:
        _assert_public_host(host)
    return parsed


def _filename(parsed) -> str:
    return unquote(parsed.path.rsplit("/", 1)[-1]) or "downloaded_file"


def fetch_allowed_file(
    url: str, max_bytes: int = MAX_UPLOAD_FILE_BYTES
) -> Tuple[bytes, Optional[str], str]:
    """Kembalikan (isi, content_type, nama_file). Melempar HTTPException/UploadLimitError."""
    parsed = _validate(url)

    def too_large() -> UploadLimitError:
        return UploadLimitError(
            413,
            "file_too_large",
            f"File dari tautan melebihi batas {max_bytes // (1024 * 1024)} MB.",
            max_bytes=max_bytes,
        )

    try:
        response = requests.get(
            url,
            stream=True,
            allow_redirects=False,
            timeout=(CONNECT_TIMEOUT_SECONDS, READ_TIMEOUT_SECONDS),
        )
    except requests.RequestException as exc:
        logger.warning(f"gagal mengunduh file_url: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Tidak dapat mengunduh file dari tautan.")

    try:
        if response.is_redirect or 300 <= response.status_code < 400:
            raise _bad_url()
        if response.status_code >= 400:
            logger.warning(f"unduhan file_url berstatus {response.status_code}")
            raise HTTPException(status_code=502, detail="Tidak dapat mengunduh file dari tautan.")

        declared = response.headers.get("content-length")
        if declared and declared.isdigit() and int(declared) > max_bytes:
            raise too_large()

        body = bytearray()
        for chunk in response.iter_content(chunk_size=CHUNK_BYTES):
            body.extend(chunk)
            if len(body) > max_bytes:
                raise too_large()
        return bytes(body), response.headers.get("content-type"), _filename(parsed)
    finally:
        response.close()
