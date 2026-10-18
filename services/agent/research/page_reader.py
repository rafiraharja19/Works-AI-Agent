"""Pembaca halaman publik yang dibatasi untuk Deep Research.

Modul ini sengaja terpisah dari :mod:`url_fetch`: ``url_fetch`` mengunduh
lampiran dari host yang diizinkan, sedangkan pembaca ini membaca halaman publik
dengan pagar SSRF per-hop.  Transport menerima IP yang *sudah* tervalidasi;
implementasi socket bawaan lalu menyambung tepat ke IP tersebut sambil tetap
mengirim Host dan SNI dari hostname asli.  Dengan begitu DNS tidak dapat
berubah di antara validasi dan koneksi.
"""

from __future__ import annotations

import http.client
import ipaddress
import re
import socket
import ssl
import time
from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Mapping, Protocol, Sequence
from urllib.parse import SplitResult, urljoin, urlsplit


MAX_PAGE_BYTES = 2 * 1024 * 1024
DEFAULT_TIMEOUT_SECONDS = 15.0
MAX_REDIRECTS = 5
_ALLOWED_CONTENT_TYPES = frozenset({"text/html", "text/plain", "application/xhtml+xml"})
_REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
_IGNORED_TAGS = frozenset({"script", "style", "noscript", "template", "svg"})
_DATE_META_NAMES = frozenset({
    "article:published_time",
    "article:published",
    "date",
    "datepublished",
    "publishdate",
    "publication_date",
    "pubdate",
})


class PageReaderError(RuntimeError):
    """Galat pembaca yang aman untuk dicatat/ditampilkan tanpa detail jaringan."""

    def __init__(self, code: str, message: str = "Halaman publik tidak dapat dibaca.") -> None:
        super().__init__(message)
        self.code = code


class UnsafePageURL(PageReaderError):
    def __init__(self) -> None:
        super().__init__("unsafe_url", "URL halaman publik tidak diizinkan.")


class PageTooLarge(PageReaderError):
    def __init__(self) -> None:
        super().__init__("page_too_large", "Halaman publik melebihi batas ukuran.")


class UnsupportedPageContent(PageReaderError):
    def __init__(self) -> None:
        super().__init__("unsupported_content", "Jenis konten halaman tidak didukung.")


@dataclass(frozen=True)
class TransportResponse:
    """Respons mentah dari transport setelah satu koneksi yang dipin ke IP valid."""

    status_code: int
    headers: Mapping[str, str]
    body: bytes


class PageTransport(Protocol):
    """Batas injeksi untuk DNS dan HTTP; test tidak pernah membutuhkan jaringan."""

    def resolve(self, host: str, port: int) -> Sequence[str]:
        """Kembalikan seluruh alamat IP kandidat untuk ``host``."""

    def request(
        self,
        *,
        url: str,
        connect_ip: str,
        host: str,
        port: int,
        timeout_seconds: float,
        max_bytes: int,
    ) -> TransportResponse:
        """GET ``url`` dengan koneksi tepat ke ``connect_ip`` yang diberikan."""


class _PinnedHTTPSConnection(http.client.HTTPConnection):
    """HTTPSConnection yang SNI-nya hostname asal, tetapi TCP-nya IP tervalidasi."""

    def __init__(self, connect_ip: str, port: int, server_hostname: str, timeout: float) -> None:
        super().__init__(connect_ip, port=port, timeout=timeout)
        self._server_hostname = server_hostname
        self._ssl_context = ssl.create_default_context()

    def connect(self) -> None:
        self.sock = socket.create_connection((self.host, self.port), self.timeout, self.source_address)
        if self._tunnel_host:
            self._tunnel()
        self.sock = self._ssl_context.wrap_socket(self.sock, server_hostname=self._server_hostname)


class SocketPageTransport:
    """Transport produksi tanpa redirect otomatis atau lookup DNS tersembunyi."""

    def resolve(self, host: str, port: int) -> Sequence[str]:
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except OSError as exc:
            raise PageReaderError("dns_failed") from exc
        addresses: list[str] = []
        for info in infos:
            address = str(info[4][0])
            if address not in addresses:
                addresses.append(address)
        return addresses

    def request(
        self,
        *,
        url: str,
        connect_ip: str,
        host: str,
        port: int,
        timeout_seconds: float,
        max_bytes: int,
    ) -> TransportResponse:
        parsed = urlsplit(url)
        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query
        host_header = _host_header(host, port, parsed.scheme)
        connection: http.client.HTTPConnection
        if parsed.scheme == "https":
            connection = _PinnedHTTPSConnection(connect_ip, port, host, timeout_seconds)
        else:
            connection = http.client.HTTPConnection(connect_ip, port=port, timeout=timeout_seconds)
        try:
            connection.putrequest("GET", target, skip_host=True, skip_accept_encoding=True)
            connection.putheader("Host", host_header)
            connection.putheader("Accept", "text/html, text/plain, application/xhtml+xml")
            connection.putheader("Accept-Encoding", "identity")
            connection.putheader("User-Agent", "TaskUBuddyResearch/1.0")
            connection.putheader("Connection", "close")
            connection.endheaders()
            response = connection.getresponse()
            headers = {key.lower(): value for key, value in response.getheaders()}
            declared = headers.get("content-length")
            if declared and declared.isdigit() and int(declared) > max_bytes:
                raise PageTooLarge()
            body = bytearray()
            # Timeout socket berlaku per operasi; batas total mencegah server yang mengirim sangat lambat menahan worker.
            deadline = time.monotonic() + timeout_seconds * 2
            while True:
                if time.monotonic() > deadline:
                    raise PageReaderError("fetch_timeout")
                chunk = response.read(min(64 * 1024, max_bytes + 1 - len(body)))
                if not chunk:
                    break
                body.extend(chunk)
                if len(body) > max_bytes:
                    raise PageTooLarge()
            return TransportResponse(response.status, headers, bytes(body))
        except PageReaderError:
            raise
        except (OSError, http.client.HTTPException, ssl.SSLError) as exc:
            raise PageReaderError("fetch_failed") from exc
        finally:
            connection.close()


@dataclass(frozen=True)
class PublicPage:
    url: str
    title: str | None
    text: str
    published_at: str | None
    content_type: str
    redirects: int


@dataclass(frozen=True)
class _Target:
    url: str
    parsed: SplitResult
    host: str
    port: int
    connect_ips: tuple[str, ...]


class PageReader:
    """Baca satu halaman http(s), dengan validasi ulang pada setiap redirect."""

    def __init__(
        self,
        transport: PageTransport | None = None,
        *,
        max_bytes: int = MAX_PAGE_BYTES,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_redirects: int = MAX_REDIRECTS,
    ) -> None:
        if max_bytes <= 0 or timeout_seconds <= 0 or max_redirects < 0:
            raise ValueError("Batas pembaca halaman harus positif.")
        self._transport = transport or SocketPageTransport()
        self._max_bytes = max_bytes
        self._timeout_seconds = timeout_seconds
        self._max_redirects = max_redirects

    def read(self, url: str) -> PublicPage:
        current_url = url
        redirects = 0
        while True:
            target = self._validated_target(current_url)
            # Memilih satu IP yang telah lolos pemeriksaan dan menyerahkannya ke
            # transport adalah pagar anti DNS-rebinding. Tidak ada DNS lookup
            # setelah titik ini di jalur request.
            response = self._transport.request(
                url=target.url,
                connect_ip=target.connect_ips[0],
                host=target.host,
                port=target.port,
                timeout_seconds=self._timeout_seconds,
                max_bytes=self._max_bytes,
            )
            if response.status_code in _REDIRECT_STATUSES:
                location = _header(response.headers, "location")
                if not location or redirects >= self._max_redirects:
                    raise UnsafePageURL()
                redirects += 1
                current_url = urljoin(target.url, location)
                continue
            if not 200 <= response.status_code < 300:
                raise PageReaderError("http_status")
            return self._to_public_page(target.url, response, redirects)

    def _validated_target(self, url: str) -> _Target:
        try:
            parsed = urlsplit(url)
            port = parsed.port
        except ValueError as exc:
            raise UnsafePageURL() from exc
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise UnsafePageURL()
        # urlsplit dapat menerima userinfo kosong; larang seluruh authority yang
        # memakai @, termasuk ketika username/password-nya sendiri kosong.
        if "@" in parsed.netloc or parsed.hostname.endswith(".") or "%" in parsed.hostname:
            raise UnsafePageURL()
        try:
            host = parsed.hostname.encode("idna").decode("ascii").lower()
        except UnicodeError as exc:
            raise UnsafePageURL() from exc
        actual_port = port if port is not None else (443 if parsed.scheme == "https" else 80)
        if actual_port not in {80, 443}:
            raise UnsafePageURL()
        try:
            addresses = tuple(str(address) for address in self._transport.resolve(host, actual_port))
        except PageReaderError:
            raise
        except Exception as exc:  # Transport dapat berasal dari adapter test/aplikasi lain.
            raise PageReaderError("dns_failed") from exc
        if not addresses or any(not _is_public_ip(address) for address in addresses):
            raise UnsafePageURL()
        return _Target(url=url, parsed=parsed, host=host, port=actual_port, connect_ips=addresses)

    def _to_public_page(self, url: str, response: TransportResponse, redirects: int) -> PublicPage:
        if len(response.body) > self._max_bytes:
            raise PageTooLarge()
        encoding = _header(response.headers, "content-encoding")
        if encoding and encoding.lower() not in {"identity"}:
            raise UnsupportedPageContent()
        content_type = (_header(response.headers, "content-type") or "").split(";", 1)[0].strip().lower()
        if content_type not in _ALLOWED_CONTENT_TYPES:
            raise UnsupportedPageContent()
        source = _decode_body(response.body, _header(response.headers, "content-type"))
        if content_type == "text/plain":
            return PublicPage(url=url, title=None, text=_clean(source), published_at=None, content_type=content_type, redirects=redirects)
        parser = _PageTextParser()
        try:
            parser.feed(source)
            parser.close()
        except Exception as exc:
            raise PageReaderError("invalid_html") from exc
        return PublicPage(
            url=url,
            title=_clean(parser.title) or None,
            text=_clean(" ".join(parser.text)),
            published_at=parser.published_at,
            content_type=content_type,
            redirects=redirects,
        )


def read_public_page(url: str, *, transport: PageTransport | None = None, max_bytes: int = MAX_PAGE_BYTES) -> PublicPage:
    """Pembungkus ringkas untuk pemakai tahap riset; transport tetap dapat diinjeksi."""

    return PageReader(transport=transport, max_bytes=max_bytes).read(url)


def _is_public_ip(raw: str) -> bool:
    try:
        address = ipaddress.ip_address(raw.split("%", 1)[0])
    except ValueError:
        return False
    mapped = getattr(address, "ipv4_mapped", None)
    if mapped is not None:
        address = mapped
    return bool(
        address.is_global
        and not address.is_private
        and not address.is_loopback
        and not address.is_link_local
        and not address.is_multicast
        and not address.is_reserved
        and not address.is_unspecified
    )


def _host_header(host: str, port: int, scheme: str) -> str:
    display_host = f"[{host}]" if ":" in host else host
    default_port = 443 if scheme == "https" else 80
    return display_host if port == default_port else f"{display_host}:{port}"


def _header(headers: Mapping[str, str], name: str) -> str | None:
    wanted = name.lower()
    for key, value in headers.items():
        if key.lower() == wanted:
            return value
    return None


def _decode_body(body: bytes, content_type: str | None) -> str:
    match = re.search(r"charset=([!#$%&'*+.^_`{|}~0-9a-zA-Z-]+)", content_type or "", re.IGNORECASE)
    charset = match.group(1) if match else "utf-8"
    try:
        return body.decode(charset, errors="replace")
    except LookupError:
        return body.decode("utf-8", errors="replace")


def _clean(value: str) -> str:
    return " ".join(value.split())


class _PageTextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.text: list[str] = []
        self.title = ""
        self.published_at: str | None = None
        self._ignored_depth = 0
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attributes = {key.lower(): value or "" for key, value in attrs}
        if tag in _IGNORED_TAGS:
            self._ignored_depth += 1
            return
        if self._ignored_depth:
            return
        if tag == "title":
            self._in_title = True
        elif tag == "meta":
            name = (attributes.get("property") or attributes.get("name") or attributes.get("itemprop") or "").lower()
            if name in _DATE_META_NAMES and attributes.get("content"):
                self.published_at = self.published_at or _clean(attributes["content"])
        elif tag == "time" and attributes.get("datetime"):
            self.published_at = self.published_at or _clean(attributes["datetime"])

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in _IGNORED_TAGS and self._ignored_depth:
            self._ignored_depth -= 1
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._ignored_depth:
            return
        if self._in_title:
            self.title += " " + data
        else:
            self.text.append(data)
