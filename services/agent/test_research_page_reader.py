"""Uji offline pembaca halaman publik Deep Research; tidak memakai jaringan nyata."""

from __future__ import annotations

import os
import sys
from dataclasses import dataclass

sys.path.insert(0, os.path.dirname(__file__))

from research.page_reader import (  # noqa: E402
    PageReader,
    PageReaderError,
    PageTooLarge,
    TransportResponse,
    UnsafePageURL,
    UnsupportedPageContent,
)
from test_support_patching import patch_main  # noqa: F401, E402 -- standar helper test backend.


PUBLIC = "93.184.216.34"


@dataclass
class _FakeTransport:
    resolutions: dict[str, tuple[str, ...]]
    responses: dict[str, TransportResponse]

    def __post_init__(self) -> None:
        self.requests: list[dict[str, object]] = []

    def resolve(self, host: str, port: int) -> tuple[str, ...]:
        return self.resolutions.get(host, (PUBLIC,))

    def request(self, **kwargs: object) -> TransportResponse:
        self.requests.append(kwargs)
        return self.responses[str(kwargs["url"])]


def _reader(url: str, response: TransportResponse, *, resolutions: dict[str, tuple[str, ...]] | None = None, **kwargs: object):
    transport = _FakeTransport(resolutions or {}, {url: response})
    return PageReader(transport, **kwargs), transport


def _html(body: bytes = b"<title>Judul</title><p>Isi halaman</p>", **headers: str) -> TransportResponse:
    return TransportResponse(200, {"content-type": "text/html; charset=utf-8", **headers}, body)


def test_html_diekstrak_dengan_judul_dan_tanggal() -> None:
    url = "https://contoh.test/artikel"
    response = _html(b"<html><head><title> Judul &amp; Bersih </title><meta property='article:published_time' content='2026-10-09'></head><body><script>rahasia</script><p>Isi <b>utama</b>.</p></body></html>")
    reader, transport = _reader(url, response)
    page = reader.read(url)
    assert page.title == "Judul & Bersih"
    assert page.text == "Isi utama ."
    assert page.published_at == "2026-10-09"
    assert transport.requests[0]["connect_ip"] == PUBLIC
    assert transport.requests[0]["host"] == "contoh.test"


def test_dns_privat_ditolak_sebelum_request() -> None:
    url = "https://contoh.test/a"
    reader, transport = _reader(url, _html(), resolutions={"contoh.test": ("10.1.2.3",)})
    try:
        reader.read(url)
    except UnsafePageURL:
        pass
    else:
        raise AssertionError("DNS privat harus ditolak")
    assert transport.requests == []


def test_redirect_ke_loopback_ditolak_sebelum_hop_kedua() -> None:
    start = "https://contoh.test/a"
    transport = _FakeTransport(
        {"contoh.test": (PUBLIC,), "internal.test": ("127.0.0.1",)},
        {start: TransportResponse(302, {"location": "http://internal.test/private"}, b"")},
    )
    try:
        PageReader(transport).read(start)
    except UnsafePageURL:
        pass
    else:
        raise AssertionError("redirect loopback harus ditolak")
    assert len(transport.requests) == 1


def test_redirect_ke_ip_privat_ditolak_sebelum_hop_kedua() -> None:
    start = "https://contoh.test/a"
    transport = _FakeTransport(
        {"contoh.test": (PUBLIC,), "private.test": ("192.168.1.9",)},
        {start: TransportResponse(301, {"location": "https://private.test/private"}, b"")},
    )
    try:
        PageReader(transport).read(start)
    except UnsafePageURL:
        pass
    else:
        raise AssertionError("redirect privat harus ditolak")
    assert len(transport.requests) == 1


def test_ipv4_mapped_ipv6_ditolak() -> None:
    url = "https://contoh.test/a"
    reader, transport = _reader(url, _html(), resolutions={"contoh.test": ("::ffff:127.0.0.1",)})
    try:
        reader.read(url)
    except UnsafePageURL:
        pass
    else:
        raise AssertionError("IPv4-mapped loopback harus ditolak")
    assert transport.requests == []


def test_userinfo_dan_port_terlarang_ditolak() -> None:
    for url in ("https://user:pass@contoh.test/a", "https://contoh.test:8443/a", "ftp://contoh.test/a"):
        reader, transport = _reader(url, _html())
        try:
            reader.read(url)
        except UnsafePageURL:
            pass
        else:
            raise AssertionError(f"harus ditolak: {url}")
        assert transport.requests == []


def test_body_oversized_ditolak_dan_content_type_dibatasi() -> None:
    url = "https://contoh.test/a"
    reader, _ = _reader(url, _html(b"x" * 11), max_bytes=10)
    try:
        reader.read(url)
    except PageTooLarge:
        pass
    else:
        raise AssertionError("body oversized harus ditolak")
    reader, _ = _reader(url, TransportResponse(200, {"content-type": "application/pdf"}, b"%PDF"))
    try:
        reader.read(url)
    except UnsupportedPageContent:
        pass
    else:
        raise AssertionError("PDF default harus ditolak")


def test_rebinding_menggunakan_ip_yang_sudah_divalidasi() -> None:
    url = "https://rebinding.test/a"
    validated_ip = "93.184.216.35"
    reader, transport = _reader(url, _html(), resolutions={"rebinding.test": (validated_ip,)})
    reader.read(url)
    assert transport.requests == [
        {
            "url": url,
            "connect_ip": validated_ip,
            "host": "rebinding.test",
            "port": 443,
            "timeout_seconds": 15.0,
            "max_bytes": 2 * 1024 * 1024,
        }
    ]


def test_redirect_diikuti_dengan_validasi_dan_http_error_tidak_diterima() -> None:
    start = "http://contoh.test/a"
    next_url = "http://contoh.test/b"
    transport = _FakeTransport(
        {},
        {
            start: TransportResponse(302, {"location": "/b"}, b""),
            next_url: TransportResponse(503, {"content-type": "text/plain"}, b"offline"),
        },
    )
    try:
        PageReader(transport).read(start)
    except PageReaderError as error:
        assert error.code == "http_status"
    else:
        raise AssertionError("status non-2xx harus gagal")
