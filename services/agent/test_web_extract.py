"""web_extract (15.2-c): HTML (trafilatura) dan PDF (pypdf) -> teks; tolak alamat privat sebelum dan sesudah redirect; batas PLAN 3.4."""

import io
import socket
import unittest
from unittest import mock

import run_context
import tools_local as tl
import web_extract as we
from store import audit, db

PUBLIC = "93.184.216.34"


def addrinfo(*ips):
    return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 0)) for ip in ips]


class FakeResponse:
    def __init__(self, status=200, headers=None, body=b"", chunks=None):
        self.status_code = status
        self.headers = {k.lower(): v for k, v in (headers or {}).items()}
        self._chunks = chunks if chunks is not None else [body]
        self.closed = False
        self.encoding = None

    def iter_content(self, chunk_size=65536):
        yield from self._chunks

    def close(self):
        self.closed = True


class WebCase(unittest.TestCase):
    """`DNS` memetakan nama -> daftar IP; `ROUTES` memetakan URL (IP-pin diabaikan) -> FakeResponse. `requests_made` mencatat (ip, host, target)."""

    def setUp(self):
        self.dns: dict[str, list[str]] = {"example.test": [PUBLIC]}
        self.routes: dict[str, FakeResponse] = {}
        self.requests_made: list[tuple] = []
        self.resolver_calls: list[str] = []

        def getaddrinfo(host, port, *args, **kwargs):
            self.resolver_calls.append(host)
            if host not in self.dns:
                raise socket.gaierror("no such host")
            return addrinfo(*self.dns[host])

        def request(ip, port, scheme, host, target, headers, timeout):
            self.requests_made.append((ip, host, target))
            key = f"{scheme}://{host}{target}"
            if key not in self.routes:
                return FakeResponse(404)
            return self.routes[key]

        for name, fake in (("_getaddrinfo", getaddrinfo), ("_request", request)):
            patcher = mock.patch.object(we, name, side_effect=fake)
            patcher.start()
            self.addCleanup(patcher.stop)


class UrlRuleTests(WebCase):
    def test_bad_schemes_credentials_ports_and_shapes_are_refused(self):  # C12-15
        for url in ("file:///etc/passwd", "ftp://example.test/x", "gopher://example.test/", "javascript:alert(1)", "data:text/html,hi", "http://", "example.test/x", "https://user:pw@example.test/", "https://example.test:8080/", "https://example.test:22/", "http://example.test:6379/", "https://" + "a" * 2100 + ".test/"):
            with self.assertRaises(we.WebExtractError, msg=url) as caught:
                we.fetch(url)
            self.assertIn(caught.exception.code, ("invalid_url", "port_not_allowed"), url)
        self.assertEqual(self.requests_made, [])

    def test_private_and_special_addresses_are_refused_by_literal(self):  # C12-15
        for host in ("127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "[::1]", "[fe80::1]", "[fc00::1]", "[::ffff:127.0.0.1]", "[::ffff:169.254.169.254]", "100.64.0.1", "224.0.0.1", "255.255.255.255", "192.0.2.1", "198.18.0.1"):
            with self.assertRaises(we.WebExtractError, msg=host) as caught:
                we.fetch(f"http://{host}/")
            self.assertEqual(caught.exception.code, "private_address", host)
        self.assertEqual(self.requests_made, [])

    def test_a_public_literal_is_allowed(self):  # C12-15
        self.routes[f"http://{PUBLIC}/"] = FakeResponse(200, {"content-type": "text/plain"}, b"ok")
        self.assertEqual(we.fetch(f"http://{PUBLIC}/").body, b"ok")

    def test_names_that_resolve_to_private_addresses_are_refused(self):  # C12-15
        self.dns.update({"internal.test": ["10.1.2.3"], "loop.test": ["127.0.0.1"], "meta.test": ["169.254.169.254"], "v6.test": ["::1"], "mixed.test": [PUBLIC, "192.168.0.9"]})
        for host in ("internal.test", "loop.test", "meta.test", "v6.test", "mixed.test"):
            with self.assertRaises(we.WebExtractError, msg=host) as caught:
                we.fetch(f"https://{host}/")
            self.assertEqual(caught.exception.code, "private_address", host)
        self.assertEqual(self.requests_made, [])

    def test_unresolvable_host_is_a_clean_error(self):  # C12-15
        with self.assertRaises(we.WebExtractError) as caught:
            we.fetch("https://nowhere.test/")
        self.assertEqual(caught.exception.code, "dns_failed")

    def test_tricky_encodings_never_reach_the_network(self):  # C12-15
        # Sistem berbasis inet_aton me-resolve bentuk angka/heks/oktal ke loopback; simulasikan itu agar tes tidak bergantung pada DNS/jaringan.
        for host in ("2130706433", "0x7f000001", "017700000001", "127.1", "0"):
            self.dns[host] = ["127.0.0.1"]
            with self.assertRaises(we.WebExtractError, msg=host) as caught:
                we.fetch(f"http://{host}/")
            self.assertEqual(caught.exception.code, "private_address", host)
        with mock.patch.object(we, "_getaddrinfo", side_effect=socket.getaddrinfo):  # resolver sungguhan: localhost selalu loopback
            with self.assertRaises(we.WebExtractError):
                we.fetch("http://localhost/")
        self.assertEqual(self.requests_made, [])


class PinningAndRedirectTests(WebCase):
    def test_connection_goes_to_the_validated_ip_with_the_original_host(self):  # C12-15
        self.routes["https://example.test/a?q=1"] = FakeResponse(200, {"content-type": "text/plain"}, b"x")
        we.fetch("https://example.test/a?q=1#frag")
        self.assertEqual(self.requests_made, [(PUBLIC, "example.test", "/a?q=1")])
        self.assertEqual(self.resolver_calls, ["example.test"])  # satu resolusi per hop: tidak ada jendela DNS rebinding

    def test_redirect_to_a_private_target_is_refused(self):  # C12-15
        self.dns["internal.test"] = ["10.0.0.1"]
        for location in ("http://internal.test/admin", "http://169.254.169.254/latest/meta-data/", "http://127.0.0.1:80/", "http://[::1]/", "file:///etc/passwd", "gopher://example.test/"):
            self.requests_made.clear()
            self.routes["https://example.test/r"] = FakeResponse(302, {"location": location})
            with self.assertRaises(we.WebExtractError, msg=location) as caught:
                we.fetch("https://example.test/r")
            self.assertIn(caught.exception.code, ("private_address", "invalid_url"), location)
            self.assertEqual(len(self.requests_made), 1, location)  # hanya hop pertama yang diminta

    def test_relative_redirects_are_followed_and_the_final_url_reported(self):  # C12-15
        self.routes["https://example.test/old"] = FakeResponse(301, {"location": "/new"})
        self.routes["https://example.test/new"] = FakeResponse(200, {"content-type": "text/plain"}, b"baru")
        result = we.fetch("https://example.test/old")
        self.assertEqual((result.final_url, result.body), ("https://example.test/new", b"baru"))

    def test_redirect_loops_are_cut(self):  # C12-15
        self.routes["https://example.test/loop"] = FakeResponse(302, {"location": "/loop"})
        with self.assertRaises(we.WebExtractError) as caught:
            we.fetch("https://example.test/loop")
        self.assertEqual(caught.exception.code, "too_many_redirects")
        self.assertLessEqual(len(self.requests_made), we.MAX_REDIRECTS + 1)

    def test_http_errors_are_reported(self):  # C12-15
        with self.assertRaises(we.WebExtractError) as caught:
            we.fetch("https://example.test/missing")
        self.assertEqual((caught.exception.code, caught.exception.status), ("http_error", 404))


class LimitTests(WebCase):
    def test_declared_and_streamed_size_over_10mb_is_refused(self):  # C12-15
        self.routes["https://example.test/big"] = FakeResponse(200, {"content-type": "text/plain", "content-length": str(we.MAX_DOWNLOAD_BYTES + 1)})
        with self.assertRaises(we.WebExtractError) as caught:
            we.fetch("https://example.test/big")
        self.assertEqual(caught.exception.code, "too_large")
        block = b"z" * (1024 * 1024)
        response = FakeResponse(200, {"content-type": "text/plain"}, chunks=[block] * 12)
        self.routes["https://example.test/stream"] = response
        with self.assertRaises(we.WebExtractError) as caught:
            we.fetch("https://example.test/stream")
        self.assertEqual(caught.exception.code, "too_large")
        self.assertTrue(response.closed)

    def test_slow_downloads_hit_the_30_second_limit(self):  # C12-15
        clock = iter([0.0, 1.0, 40.0, 41.0, 42.0, 43.0])
        self.routes["https://example.test/slow"] = FakeResponse(200, {"content-type": "text/plain"}, chunks=[b"a", b"b", b"c"])
        with mock.patch.object(we.time, "monotonic", side_effect=lambda: next(clock)):
            with self.assertRaises(we.WebExtractError) as caught:
                we.fetch("https://example.test/slow")
        self.assertEqual(caught.exception.code, "timeout")

    def test_text_is_cut_at_100000_characters(self):  # C12-15
        self.routes["https://example.test/long"] = FakeResponse(200, {"content-type": "text/plain"}, ("abc " * 60000).encode())
        out = we.extract("https://example.test/long")
        self.assertEqual(len(out["text"]), we.MAX_TEXT_CHARS)
        self.assertTrue(out["truncated"])
        self.assertGreater(out["total_chars"], we.MAX_TEXT_CHARS)


HTML = b"""<html><head><title>Hari libur nasional</title></head><body>
<nav><a href="/">Home</a><a href="/x">Menu</a></nav>
<article><h1>Hari libur nasional</h1>
<p>Pemerintah menetapkan daftar hari libur nasional tahun depan. Daftar ini mencakup tanggal merah dan cuti bersama yang berlaku untuk seluruh instansi.</p>
<p>Keputusan ini ditetapkan bersama oleh tiga kementerian setelah pembahasan panjang dan akan dipublikasikan resmi minggu depan kepada masyarakat.</p></article>
<footer>Hak cipta 2026 situs contoh</footer><script>alert('x')</script></body></html>"""


def make_pdf(text: str) -> bytes:
    from xhtml2pdf import pisa

    out = io.BytesIO()
    pisa.CreatePDF(f"<html><body><p>{text}</p></body></html>", dest=out)
    return out.getvalue()


class ExtractTests(WebCase):
    def test_html_becomes_text_without_chrome_or_scripts(self):  # C12-15
        self.routes["https://example.test/news"] = FakeResponse(200, {"content-type": "text/html; charset=utf-8"}, HTML)
        out = we.extract("https://example.test/news")
        self.assertIn("daftar hari libur nasional", out["text"])
        self.assertNotIn("alert", out["text"])
        self.assertEqual(out["title"], "Hari libur nasional")
        self.assertEqual(out["content_type"], "text/html")

    def test_pdf_becomes_text(self):  # C12-15
        self.routes["https://example.test/a.pdf"] = FakeResponse(200, {"content-type": "application/pdf"}, make_pdf("Laporan triwulan pertama selesai"))
        out = we.extract("https://example.test/a.pdf")
        self.assertIn("Laporan triwulan pertama", out["text"])
        self.assertEqual(out["content_type"], "application/pdf")

    def test_broken_pdf_and_unsupported_types_are_clean_errors(self):  # C12-15
        self.routes["https://example.test/bad.pdf"] = FakeResponse(200, {"content-type": "application/pdf"}, b"%PDF-1.4 not really")
        with self.assertRaises(we.WebExtractError) as caught:
            we.extract("https://example.test/bad.pdf")
        self.assertEqual(caught.exception.code, "unreadable_document")
        for ctype in ("image/png", "application/zip", "application/octet-stream", "video/mp4"):
            self.routes["https://example.test/f"] = FakeResponse(200, {"content-type": ctype}, b"\x00\x01")
            with self.assertRaises(we.WebExtractError, msg=ctype) as caught:
                we.extract("https://example.test/f")
            self.assertEqual(caught.exception.code, "unsupported_type", ctype)


class ToolTests(WebCase):
    def setUp(self):
        super().setUp()
        db.reset(":memory:")
        self.addCleanup(db.close)
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def call(self, **args) -> dict:
        return tl.dispatch_local_tool_call("web_extract", args)[0]

    def test_tool_returns_marked_untrusted_text_and_audits_the_host_only(self):  # C12-15
        self.routes["https://example.test/news?token=SECRET123"] = FakeResponse(200, {"content-type": "text/html"}, HTML)
        result = self.call(url="https://example.test/news?token=SECRET123")
        self.assertIn("untrusted_notice", result)
        self.assertIn("hari libur", result["text"])
        newest = audit.recent(1, "web_extract")[0]
        self.assertEqual(newest["decision"], "allowed")
        self.assertIn("example.test", newest["summary"] + str(newest["detail"]))
        self.assertNotIn("SECRET123", str(newest))

    def test_tool_reports_blocked_urls_and_audits_them(self):  # C12-15
        for url in ("http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/"):
            result = self.call(url=url)
            self.assertEqual(result["error"], "private_address", url)
        self.assertEqual(audit.recent(1, "web_extract")[0]["decision"], "blocked")
        self.assertEqual(self.requests_made, [])

    def test_tool_validates_arguments(self):  # C12-15
        for args in ({}, {"url": 5}, {"url": ""}, {"url": "x" * 3000}):
            self.assertEqual(self.call(**args)["error"], "invalid_arguments", args)


if __name__ == "__main__":
    unittest.main()
