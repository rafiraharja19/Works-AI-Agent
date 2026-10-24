"""web_extract (Fase 15.2-c): ambil halaman web publik dan ubah menjadi teks (HTML lewat trafilatura, PDF lewat pypdf).

Pagar SSRF (urutan penting):
* hanya http/https, port 80/443, tanpa kredensial di URL, tanpa karakter kontrol, URL <= 2.000 karakter;
* nama host di-resolve SEKALI per hop dan SEMUA alamat hasilnya harus publik (``ipaddress.is_global``; IPv4-mapped IPv6 dinilai
  sebagai IPv4-nya); sambungan lalu dipin ke alamat yang sudah divalidasi itu (SNI dan Host tetap nama aslinya), jadi tidak ada
  jendela DNS rebinding antara cek dan sambung;
* redirect diikuti manual (maks 5) dan tiap hop menjalani pemeriksaan yang sama, termasuk skema;
* proxy lingkungan diabaikan (``trust_env=False``) supaya cek alamat tidak dilewati proxy.

Batas PLAN 3.4: unduhan maks 10 MB (dihitung setelah dekompresi), waktu total 30 detik, teks maks 100.000 karakter.
"""

from __future__ import annotations

import io
import ipaddress
import re
import socket
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.parse import urljoin, urlsplit

MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024
TIMEOUT_SECONDS = 30.0
CONNECT_TIMEOUT_SECONDS = 5.0
MAX_TEXT_CHARS = 100_000
MAX_URL_CHARS = 2000
MAX_REDIRECTS = 5
MAX_PDF_PAGES = 200
ALLOWED_PORTS = (80, 443)
REDIRECT_STATUSES = (301, 302, 303, 307, 308)
USER_AGENT = "Works/1.3 (personal assistant; +https://localhost)"
ACCEPT = "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.8,*/*;q=0.1"
_CONTROL = re.compile(r"[\x00-\x20\x7f]")
_HTML_TYPES = ("text/html", "application/xhtml+xml")
_TEXT_TYPES = ("text/plain", "text/markdown", "text/csv", "application/json", "application/xml", "text/xml")


class WebExtractError(Exception):
    def __init__(self, code: str, message: str, status: Optional[int] = None) -> None:
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


@dataclass
class FetchResult:
    final_url: str
    status: int
    content_type: str
    body: bytes


def _getaddrinfo(host: str, port: int, *args: Any, **kwargs: Any) -> list:
    return socket.getaddrinfo(host, port, *args, **kwargs)


def _is_public(raw: str) -> bool:
    address = ipaddress.ip_address(raw.split("%", 1)[0])
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_global and not (address.is_multicast or address.is_reserved or address.is_unspecified or address.is_loopback or address.is_link_local)


def _parse(url: str) -> tuple[str, str, int, str]:
    """(scheme, host, port, target) atau ``WebExtractError``."""
    if not isinstance(url, str) or not url or len(url) > MAX_URL_CHARS or _CONTROL.search(url):
        raise WebExtractError("invalid_url", "The URL is empty, too long, or has invalid characters.")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise WebExtractError("invalid_url", "The URL could not be parsed.") from None
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https") or not parts.hostname:
        raise WebExtractError("invalid_url", "Only http and https URLs with a host are allowed.")
    if parts.username is not None or parts.password is not None:
        raise WebExtractError("invalid_url", "URLs with credentials are not allowed.")
    port = port or (443 if scheme == "https" else 80)
    if port not in ALLOWED_PORTS:
        raise WebExtractError("port_not_allowed", "Only ports 80 and 443 are allowed.")
    target = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    return scheme, parts.hostname.lower(), port, target


def _resolve_public(host: str, port: int) -> str:
    """Satu alamat publik yang sudah divalidasi untuk ``host``; semua alamat hasil resolusi harus publik."""
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None:
        addresses = [str(literal)]
    else:
        try:
            infos = _getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except OSError:
            raise WebExtractError("dns_failed", "The host name could not be resolved.") from None
        addresses = [info[4][0] for info in infos]
        if not addresses:
            raise WebExtractError("dns_failed", "The host name could not be resolved.")
    for address in addresses:
        if not _is_public(address):
            raise WebExtractError("private_address", "That address is private or not public, so it is not fetched.")
    return addresses[0]


class _Streamed:
    """Pembungkus respons requests yang juga menutup sesinya."""

    def __init__(self, response: Any, session: Any) -> None:
        self._response, self._session = response, session
        self.status_code, self.headers, self.encoding = response.status_code, {k.lower(): v for k, v in response.headers.items()}, response.encoding

    def iter_content(self, chunk_size: int = 65536):
        return self._response.iter_content(chunk_size=chunk_size)

    def close(self) -> None:
        try:
            self._response.close()
        finally:
            self._session.close()


def _request(ip: str, port: int, scheme: str, host: str, target: str, headers: dict, timeout: tuple) -> Any:
    import requests
    from requests.adapters import HTTPAdapter

    class Pinned(HTTPAdapter):
        def init_poolmanager(self, *args: Any, **kwargs: Any) -> None:
            kwargs["server_hostname"] = host
            kwargs["assert_hostname"] = host
            super().init_poolmanager(*args, **kwargs)

    ip_host = f"[{ip}]" if ":" in ip else ip
    default = 443 if scheme == "https" else 80
    netloc = ip_host if port == default else f"{ip_host}:{port}"
    session = requests.Session()
    session.trust_env = False
    session.mount(f"{scheme}://", Pinned())
    try:
        response = session.get(f"{scheme}://{netloc}{target}", headers={**headers, "Host": host}, stream=True, allow_redirects=False, timeout=timeout)
    except requests.RequestException as exc:
        session.close()
        raise WebExtractError("fetch_failed", f"The page could not be fetched ({type(exc).__name__}).") from None
    return _Streamed(response, session)


def fetch(url: str) -> FetchResult:
    deadline = time.monotonic() + TIMEOUT_SECONDS
    current = url
    for _hop in range(MAX_REDIRECTS + 1):
        scheme, host, port, target = _parse(current)
        ip = _resolve_public(host, port)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise WebExtractError("timeout", "The page took too long to download.")
        response = _request(ip, port, scheme, host, target, {"User-Agent": USER_AGENT, "Accept": ACCEPT}, (min(CONNECT_TIMEOUT_SECONDS, remaining), remaining))
        try:
            status = response.status_code
            if status in REDIRECT_STATUSES and response.headers.get("location"):
                current = urljoin(current, response.headers["location"])
                continue
            if status >= 400:
                raise WebExtractError("http_error", f"The server answered with HTTP {status}.", status)
            if status >= 300:
                raise WebExtractError("http_error", f"Unexpected HTTP {status} answer.", status)
            declared = response.headers.get("content-length", "")
            if declared.isdigit() and int(declared) > MAX_DOWNLOAD_BYTES:
                raise WebExtractError("too_large", "The page is larger than the 10 MB download limit.")
            body = bytearray()
            for chunk in response.iter_content(65536):
                if time.monotonic() > deadline:
                    raise WebExtractError("timeout", "The page took too long to download.")
                body.extend(chunk)
                if len(body) > MAX_DOWNLOAD_BYTES:
                    raise WebExtractError("too_large", "The page is larger than the 10 MB download limit.")
            return FetchResult(current, status, response.headers.get("content-type", ""), bytes(body))
        finally:
            response.close()
    raise WebExtractError("too_many_redirects", f"More than {MAX_REDIRECTS} redirects.")


# --- ekstraksi -----------------------------------------------------------------------------------------------------


def _clean(text: str) -> str:
    return re.sub(r"\n{3,}", "\n\n", text.replace("\r\n", "\n").replace("\r", "\n")).strip()


def _html_text(body: bytes, final_url: str) -> tuple[str, str]:
    import trafilatura

    text = trafilatura.extract(body, url=final_url, output_format="txt", include_comments=False, include_tables=True, favor_recall=True)
    title = ""
    try:
        meta = trafilatura.extract_metadata(body)
        title = (getattr(meta, "title", None) or "").strip()
    except Exception:  # noqa: BLE001 - judul opsional
        pass
    if not text:  # halaman tanpa artikel yang jelas: ambil teks tampak dengan lxml
        try:
            import lxml.html

            tree = lxml.html.fromstring(body)
            for node in tree.xpath("//script|//style|//noscript|//nav|//footer"):
                node.drop_tree()
            text = tree.text_content()
        except Exception:  # noqa: BLE001
            text = ""
    return _clean(text or ""), title


def _pdf_text(body: bytes) -> tuple[str, str]:
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(body))
        if reader.is_encrypted and not reader.decrypt(""):
            raise WebExtractError("unreadable_document", "The PDF is password protected.")
        pieces, total = [], 0
        for page in reader.pages[:MAX_PDF_PAGES]:
            piece = page.extract_text() or ""
            pieces.append(piece)
            total += len(piece)
            if total > MAX_TEXT_CHARS:
                break
        title = ""
        try:
            title = (reader.metadata.title or "").strip() if reader.metadata else ""
        except Exception:  # noqa: BLE001
            pass
        return _clean("\n\n".join(pieces)), title
    except WebExtractError:
        raise
    except Exception:  # noqa: BLE001 - PDF rusak
        raise WebExtractError("unreadable_document", "The PDF could not be read.") from None


def _plain_text(body: bytes, content_type: str) -> str:
    match = re.search(r"charset=([\w-]+)", content_type, re.I)
    for encoding in ([match.group(1)] if match else []) + ["utf-8"]:
        try:
            return _clean(body.decode(encoding))
        except (LookupError, UnicodeDecodeError):
            continue
    return _clean(body.decode("utf-8", errors="replace"))


def extract(url: str) -> dict[str, Any]:
    result = fetch(url)
    main = result.content_type.split(";", 1)[0].strip().lower()
    if main in _HTML_TYPES:
        text, title = _html_text(result.body, result.final_url)
    elif main == "application/pdf":
        text, title = _pdf_text(result.body)
    elif main in _TEXT_TYPES or main.startswith("text/"):
        text, title = _plain_text(result.body, result.content_type), ""
    else:
        raise WebExtractError("unsupported_type", f"Unsupported content type: {main or 'unknown'}. Only HTML, PDF and plain text are supported.")
    total = len(text)
    return {
        "url": url,
        "final_url": result.final_url,
        "title": title,
        "content_type": main,
        "text": text[:MAX_TEXT_CHARS],
        "total_chars": total,
        "truncated": total > MAX_TEXT_CHARS,
        "bytes": len(result.body),
    }
