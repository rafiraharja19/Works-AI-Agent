"""14b 11.2w: favicon lewat backend lokal. Tanpa jaringan nyata: resolve dan GET di-mock."""

import os
import tempfile
import time
import unittest
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

import favicon
from routers.favicon import router

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40
PUBLIC = "93.184.216.34"


class DomainTests(unittest.TestCase):
    def test_accepts_public_names_only(self) -> None:
        self.assertEqual(favicon.valid_domain("Kontan.co.id"), "kontan.co.id")
        for bad in ["", "localhost", "127.0.0.1", "10.0.0.1", "[::1]", "a.com:8080", "a.com/x", "u@a.com", "https://a.com", "a b.com", "intranet", "x.local", "x.internal", "-a.com", None, 5]:
            self.assertIsNone(favicon.valid_domain(bad), bad)

    def test_private_ranges_rejected(self) -> None:
        for ip in ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.0.1", "169.254.169.254", "0.0.0.0", "224.0.0.1", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "100.64.0.1"]:
            self.assertFalse(favicon._is_public_ip(ip), ip)
        self.assertTrue(favicon._is_public_ip(PUBLIC))

    def test_resolve_rejects_if_any_address_private(self) -> None:
        infos = [(0, 0, 0, "", (PUBLIC, 443)), (0, 0, 0, "", ("127.0.0.1", 443))]  # rebinding: satu publik, satu loopback
        with mock.patch("socket.getaddrinfo", return_value=infos):
            self.assertIsNone(favicon.resolve_public("evil.example.com"))
        with mock.patch("socket.getaddrinfo", return_value=[(0, 0, 0, "", (PUBLIC, 443))]):
            self.assertEqual(favicon.resolve_public("ok.example.com"), PUBLIC)
        with mock.patch("socket.getaddrinfo", side_effect=OSError):
            self.assertIsNone(favicon.resolve_public("nx.example.com"))

    def test_sniff(self) -> None:
        self.assertEqual(favicon.sniff_image(PNG), "image/png")
        self.assertEqual(favicon.sniff_image(b"\x00\x00\x01\x00rest"), "image/x-icon")
        self.assertEqual(favicon.sniff_image(b"RIFF\x00\x00\x00\x00WEBPVP8 "), "image/webp")
        self.assertIsNone(favicon.sniff_image(b"<svg xmlns=\"http://www.w3.org/2000/svg\"><script/></svg>"))
        self.assertIsNone(favicon.sniff_image(b"<html>"))


class FetchTests(unittest.TestCase):
    def setUp(self) -> None:
        resolver = mock.patch("favicon.resolve_public", side_effect=lambda host: None if host.startswith("internal") else PUBLIC)
        resolver.start()
        self.addCleanup(resolver.stop)

    def serve(self, routes: dict):
        calls = []

        def fake_get(ip, host, path, limit, timeout):
            calls.append((ip, host, path))
            return routes.get((host, path), (404, {}, b""))

        patcher = mock.patch("favicon._get", side_effect=fake_get)
        patcher.start()
        self.addCleanup(patcher.stop)
        return calls

    def test_direct_favicon_ico_uses_checked_ip(self) -> None:
        calls = self.serve({("a.com", "/favicon.ico"): (200, {}, PNG)})
        self.assertEqual(favicon.fetch_remote("a.com"), (PNG, "image/png"))
        self.assertEqual(calls, [(PUBLIC, "a.com", "/favicon.ico")])

    def test_falls_back_to_link_rel_icon(self) -> None:
        html = b'<html><head><link rel="shortcut icon" href="/static/i.png"><link rel="mask-icon" href="/m.svg"></head>'
        self.serve({("a.com", "/"): (200, {"Content-Type": "text/html"}, html), ("a.com", "/static/i.png"): (200, {}, PNG)})
        self.assertEqual(favicon.fetch_remote("a.com"), (PNG, "image/png"))

    def test_svg_and_html_bodies_rejected(self) -> None:
        self.serve({("a.com", "/favicon.ico"): (200, {}, b"<svg><script>x</script></svg>"), ("a.com", "/"): (404, {}, b"")})
        self.assertIsNone(favicon.fetch_remote("a.com"))

    def test_oversize_rejected(self) -> None:
        self.serve({("a.com", "/favicon.ico"): (200, {}, PNG + b"0" * favicon.MAX_ICON_BYTES), ("a.com", "/"): (404, {}, b"")})
        self.assertIsNone(favicon.fetch_remote("a.com"))

    def test_redirect_to_private_host_blocked(self) -> None:
        calls = self.serve({("a.com", "/favicon.ico"): (302, {"Location": "https://internal.corp.com/favicon.ico"}, b""), ("a.com", "/"): (404, {}, b"")})
        self.assertIsNone(favicon.fetch_remote("a.com"))
        self.assertNotIn("internal.corp.com", [c[1] for c in calls])

    def test_redirect_to_http_ip_or_port_blocked(self) -> None:
        for target in ["http://b.com/x.ico", "https://127.0.0.1/x.ico", "https://b.com:8443/x.ico", "https://u:p@b.com/x.ico"]:
            calls = self.serve({("a.com", "/favicon.ico"): (302, {"Location": target}, b""), ("a.com", "/"): (404, {}, b"")})
            self.assertIsNone(favicon.fetch_remote("a.com"), target)
            self.assertNotIn("b.com", [c[1] for c in calls], target)

    def test_valid_redirect_followed_but_limited_to_three(self) -> None:
        self.serve({("a.com", "/favicon.ico"): (301, {"Location": "https://www.a.com/f.png"}, b""), ("www.a.com", "/f.png"): (200, {}, PNG)})
        self.assertEqual(favicon.fetch_remote("a.com"), (PNG, "image/png"))
        loop = {("a.com", "/favicon.ico"): (302, {"Location": "/favicon.ico"}, b""), ("a.com", "/"): (404, {}, b"")}
        calls = self.serve(loop)
        self.assertIsNone(favicon.fetch_remote("a.com"))
        self.assertLessEqual(len(calls), 5)


def _app() -> FastAPI:
    app = FastAPI()
    app.include_router(router)
    return app


class CacheAndRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp.name})
        env.start()
        self.addCleanup(env.stop)
        self.client = TestClient(_app())

    def test_positive_cache_hits_network_once(self) -> None:
        with mock.patch("favicon.fetch_remote", return_value=(PNG, "image/png")) as fetch:
            first = self.client.get("/api/favicon", params={"domain": "a.com"})
            second = self.client.get("/api/favicon", params={"domain": "a.com"})
        self.assertEqual((first.status_code, second.status_code, fetch.call_count), (200, 200, 1))
        self.assertEqual(first.headers["content-type"], "image/png")
        self.assertEqual(first.headers["x-content-type-options"], "nosniff")
        self.assertEqual(second.content, PNG)

    def test_negative_cache_then_expiry(self) -> None:
        with mock.patch("favicon.fetch_remote", return_value=None) as fetch:
            self.assertEqual(self.client.get("/api/favicon", params={"domain": "a.com"}).status_code, 404)
            self.assertEqual(self.client.get("/api/favicon", params={"domain": "a.com"}).status_code, 404)
            self.assertEqual(fetch.call_count, 1)
            miss = next(favicon.cache_dir().glob("*.miss"))
            old = time.time() - favicon.NEGATIVE_TTL - 10
            os.utime(miss, (old, old))
            self.client.get("/api/favicon", params={"domain": "a.com"})
            self.assertEqual(fetch.call_count, 2)

    def test_invalid_domain_is_400_without_network(self) -> None:
        with mock.patch("favicon.fetch_remote") as fetch:
            for bad in ["127.0.0.1", "localhost", "a.com:81", "../etc"]:
                self.assertEqual(self.client.get("/api/favicon", params={"domain": bad}).status_code, 400, bad)
        fetch.assert_not_called()


class WebSearchTests(unittest.TestCase):
    def test_no_third_party_favicon(self) -> None:
        import web_search

        data = {"results": [{"title": "t", "url": "https://www.kontan.co.id/x", "content": "c"}]}
        with mock.patch.object(web_search, "_tavily_request", return_value=data):
            item = web_search.tavily_search("q")["results"][0]
        self.assertEqual(item["favicon"], "/api/favicon?domain=kontan.co.id")
        self.assertNotIn("google", item["favicon"])


if __name__ == "__main__":
    unittest.main()
