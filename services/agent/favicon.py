"""Favicon sumber web lewat backend lokal (14b 11.2w, P18): `GET /api/favicon?domain=`.

Backend meminta ikon LANGSUNG ke situs sumber (tanpa layanan pihak ketiga) dan menyimpannya di
`<WORKS_DATA_DIR>/favicons`. Ini permukaan SSRF, jadi berlapis:

- `domain` harus nama host publik (huruf/angka/titik/strip, >= 2 label, bukan IP literal, tanpa skema/port/path);
- host di-resolve, SEMUA alamatnya harus publik; sambungan dibuat ke IP yang sudah diperiksa itu
  (TLS tetap diverifikasi terhadap nama host) sehingga DNS rebinding tidak punya celah;
- hanya https; redirect dibatasi 3 lompatan dan tiap lompatan divalidasi ulang dengan aturan yang sama;
- batas waktu 5 dtk per permintaan + 12 dtk total, badan <= 100 KB (HTML <= 200 KB), tanpa cookie/header pengguna;
- hanya PNG/ICO/GIF/JPEG/WebP (dikenali dari isi, bukan header); SVG dan lainnya ditolak;
- gagal disimpan sebagai cache negatif (1 hari) agar tidak diminta ulang terus.
"""

import hashlib
import ipaddress
import logging
import os
import re
import socket
import time
from pathlib import Path
from typing import Optional
from urllib.parse import urljoin, urlparse

import urllib3

logger = logging.getLogger(__name__)

MAX_ICON_BYTES = 100 * 1024
MAX_HTML_BYTES = 200 * 1024
MAX_REDIRECTS = 3
REQUEST_TIMEOUT = 5.0
TOTAL_DEADLINE = 12.0
POSITIVE_TTL = 7 * 86400
NEGATIVE_TTL = 86400

_HOST_RE = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
_LINK_RE = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_ATTR_RE = re.compile(r"""([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")
_MAGIC = (
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\x00\x00\x01\x00", "image/x-icon"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
    (b"\xff\xd8\xff", "image/jpeg"),
)


def valid_domain(raw: object) -> Optional[str]:
    """Nama host publik huruf kecil, atau None. IP literal, port, userinfo, path, dan nama tanpa titik ditolak."""
    if not isinstance(raw, str):
        return None
    host = raw.strip().lower().rstrip(".")
    return host if _HOST_RE.match(host) and not host.endswith(".local") and not host.endswith(".internal") else None


def sniff_image(data: bytes) -> Optional[str]:
    for prefix, content_type in _MAGIC:
        if data.startswith(prefix):
            return content_type
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _is_public_ip(raw: str) -> bool:
    address = ipaddress.ip_address(raw.split("%", 1)[0])
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return not (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_multicast
        or address.is_reserved
        or address.is_unspecified
        or not address.is_global
    )


def resolve_public(host: str) -> Optional[str]:
    """IP pertama dari host bila SEMUA alamatnya publik; selain itu None."""
    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError:
        return None
    addresses = [info[4][0] for info in infos]
    if not addresses or not all(_is_public_ip(address) for address in addresses):
        return None
    return addresses[0]


def _get(ip: str, host: str, path: str, limit: int, timeout: float) -> tuple[int, dict, bytes]:
    """Satu GET https ke `ip` (TLS diverifikasi terhadap `host`). Tanpa cookie, tanpa dekompresi, badan dibatasi `limit`."""
    pool = urllib3.HTTPSConnectionPool(
        ip,
        443,
        server_hostname=host,
        assert_hostname=host,
        cert_reqs="CERT_REQUIRED",
        timeout=urllib3.Timeout(connect=timeout, read=timeout),
        retries=False,
    )
    try:
        response = pool.request(
            "GET",
            path,
            headers={"Host": host, "User-Agent": "Works-favicon/1", "Accept": "image/*,text/html;q=0.5", "Accept-Encoding": "identity"},
            redirect=False,
            preload_content=False,
            decode_content=False,
        )
        body = response.read(limit + 1, decode_content=False)
        response.release_conn()
        return response.status, dict(response.headers), body
    finally:
        pool.close()


def _request(url: str, limit: int, deadline: float, timeout: float = REQUEST_TIMEOUT) -> Optional[tuple[str, dict, bytes]]:
    """GET dengan redirect manual (<= 3, tiap lompatan divalidasi). Hasil: (url akhir, header, badan) atau None."""
    for _ in range(MAX_REDIRECTS + 1):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        parsed = urlparse(url)
        host = valid_domain(parsed.hostname or "")
        if parsed.scheme != "https" or host is None or parsed.username or parsed.password or parsed.port not in (None, 443):
            return None
        ip = resolve_public(host)
        if ip is None:
            logger.info("favicon: host ditolak (non-publik/tak ter-resolve)")
            return None
        path = (parsed.path or "/") + (f"?{parsed.query}" if parsed.query else "")
        try:
            status, headers, body = _get(ip, host, path, limit, min(timeout, remaining))
        except Exception as exc:
            logger.info(f"favicon: permintaan gagal ({type(exc).__name__})")
            return None
        if status in (301, 302, 303, 307, 308):
            location = headers.get("Location") or headers.get("location")
            if not location:
                return None
            url = urljoin(url, location)
            continue
        if status != 200 or len(body) > limit:
            return None
        return url, headers, body
    return None


def _icon_from(url: str, deadline: float) -> Optional[tuple[bytes, str]]:
    found = _request(url, MAX_ICON_BYTES, deadline)
    if found is None:
        return None
    content_type = sniff_image(found[2])
    return (found[2], content_type) if content_type else None


def _page_icon_urls(base_url: str, html: bytes) -> list[str]:
    urls = []
    for tag in _LINK_RE.findall(html.decode("utf-8", errors="ignore")):
        attrs = {m.group(1).lower(): (m.group(2) or m.group(3) or m.group(4) or "") for m in _ATTR_RE.finditer(tag)}
        rel = attrs.get("rel", "").lower().split()
        if "icon" in rel and "mask-icon" not in rel and attrs.get("href"):
            urls.append(urljoin(base_url, attrs["href"].strip()))
    return urls[:3]


def fetch_remote(domain: str) -> Optional[tuple[bytes, str]]:
    """`/favicon.ico`, lalu ikon dari `<link rel=icon>` halaman akar. Tidak pernah raise."""
    deadline = time.monotonic() + TOTAL_DEADLINE
    try:
        icon = _icon_from(f"https://{domain}/favicon.ico", deadline)
        if icon:
            return icon
        page = _request(f"https://{domain}/", MAX_HTML_BYTES, deadline)
        if page and "html" in (page[1].get("Content-Type") or page[1].get("content-type") or "").lower():
            for url in _page_icon_urls(page[0], page[2]):
                icon = _icon_from(url, deadline)
                if icon:
                    return icon
    except Exception as exc:  # pengaman terakhir: favicon tidak boleh menjatuhkan permintaan
        logger.info(f"favicon: galat tak terduga ({type(exc).__name__})")
    return None


# --- cache disk ---

def cache_dir() -> Path:
    base = os.getenv("WORKS_DATA_DIR")
    return (Path(base) if base else Path(os.getenv("APPDATA", str(Path.home()))) / "Works") / "favicons"


def _key(domain: str) -> str:
    return hashlib.sha256(domain.encode()).hexdigest()[:32]


def _fresh(path: Path, ttl: int) -> bool:
    try:
        return time.time() - path.stat().st_mtime < ttl
    except OSError:
        return False


def get_icon(domain: str) -> Optional[tuple[bytes, str]]:
    """Dari cache bila segar (positif 7 hari, negatif 1 hari); selain itu ambil dari situs sumber dan simpan."""
    folder = cache_dir()
    positive, negative = folder / f"{_key(domain)}.img", folder / f"{_key(domain)}.miss"
    if _fresh(positive, POSITIVE_TTL):
        data = positive.read_bytes()
        content_type = sniff_image(data)
        if content_type:
            return data, content_type
    elif _fresh(negative, NEGATIVE_TTL):
        return None
    icon = fetch_remote(domain)
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if icon:
            tmp = folder / f"{_key(domain)}.tmp"
            tmp.write_bytes(icon[0])
            os.replace(tmp, positive)
            negative.unlink(missing_ok=True)
        else:
            negative.write_bytes(b"")
            positive.unlink(missing_ok=True)
    except OSError as exc:
        logger.warning(f"favicon: cache gagal ditulis ({type(exc).__name__})")
    return icon
