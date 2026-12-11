"""31.11 B: gambar web lewat backend lokal. Tanpa jaringan nyata: resolve dan GET di-mock."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

import favicon
import remote_access
import web_images
from routers.web_images import router

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40
JPEG = b"\xff\xd8\xff\xe0" + b"0" * 40
REAL_RESOLVE = favicon.resolve_public
PUBLIC = "93.184.216.34"
URL = "https://img.example.com/b52.png"


def image(url=URL):
    return {"title": "B-52", "image_url": url, "thumbnail_url": url, "source_url": url, "source_domain": "img.example.com", "width": None, "height": None}


class WebImageBase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        env.start()
        self.addCleanup(env.stop)
        web_images._registry.clear()
        resolver = mock.patch("favicon.resolve_public", side_effect=lambda host: None if host.startswith("internal") else PUBLIC)
        resolver.start()
        self.addCleanup(resolver.stop)
        self.calls = []

    def serve(self, routes: dict):
        def fake_get(ip, host, path, limit, timeout):
            self.calls.append((ip, host, path, limit))
            return routes.get((host, path), (404, {}, b""))

        patcher = mock.patch("favicon._get", side_effect=fake_get)
        patcher.start()
        self.addCleanup(patcher.stop)


class FetchTests(WebImageBase):
    def test_png_fetched_via_checked_ip_without_cookies(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        self.assertEqual(web_images.fetch_remote(URL), (PNG, "image/png"))
        self.assertEqual(self.calls, [(PUBLIC, "img.example.com", "/b52.png", web_images.MAX_BYTES)])

    def test_non_https_ip_port_userinfo_and_private_hosts_never_fetched(self) -> None:
        self.serve({})
        for bad in ["http://img.example.com/a.png", "https://127.0.0.1/a.png", "https://10.0.0.5/a.png", "https://169.254.169.254/latest", "https://[::1]/a.png",
                    "https://img.example.com:8443/a.png", "https://u:p@img.example.com/a.png", "https://internal.corp.com/a.png", "https://localhost/a.png", "file:///etc/passwd"]:
            self.assertIsNone(web_images.fetch_remote(bad), bad)
        self.assertEqual(self.calls, [])

    def test_dns_rebinding_any_private_address_rejected(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        infos = [(0, 0, 0, "", (PUBLIC, 443)), (0, 0, 0, "", ("127.0.0.1", 443))]
        with mock.patch("favicon.resolve_public", side_effect=REAL_RESOLVE), mock.patch("socket.getaddrinfo", return_value=infos):
            self.assertIsNone(web_images.fetch_remote(URL))
        self.assertEqual(self.calls, [])

    def test_redirect_to_private_host_or_ip_blocked(self) -> None:
        for target in ["https://internal.corp.com/a.png", "https://127.0.0.1/a.png", "http://other.example.com/a.png", "https://169.254.169.254/x"]:
            self.calls.clear()
            self.serve({("img.example.com", "/b52.png"): (302, {"Location": target}, b"")})
            self.assertIsNone(web_images.fetch_remote(URL), target)
            self.assertEqual([c[1] for c in self.calls], ["img.example.com"], target)

    def test_redirects_limited_to_three_hops(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (302, {"Location": "/b52.png"}, b"")})
        self.assertIsNone(web_images.fetch_remote(URL))
        self.assertEqual(len(self.calls), 4)
        self.calls.clear()
        self.serve({("img.example.com", "/b52.png"): (301, {"Location": "https://cdn.example.com/x.png"}, b""), ("cdn.example.com", "/x.png"): (200, {}, PNG)})
        self.assertEqual(web_images.fetch_remote(URL), (PNG, "image/png"))

    def test_oversize_rejected(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG + b"0" * web_images.MAX_BYTES)})
        self.assertIsNone(web_images.fetch_remote(URL))

    def test_types_svg_html_ico_rejected_jpeg_webp_gif_accepted(self) -> None:
        for body in [b"<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>", b"<html>", b"\x00\x00\x01\x00" + b"0" * 20]:
            self.serve({("img.example.com", "/b52.png"): (200, {"Content-Type": "image/png"}, body)})
            self.assertIsNone(web_images.fetch_remote(URL), body)
        for body, kind in [(JPEG, "image/jpeg"), (b"RIFF\x00\x00\x00\x00WEBPVP8 ", "image/webp"), (b"GIF89a" + b"0" * 20, "image/gif")]:
            self.serve({("img.example.com", "/b52.png"): (200, {}, body)})
            self.assertEqual(web_images.fetch_remote(URL), (body, kind))


class RouteTests(WebImageBase):
    def setUp(self) -> None:
        super().setUp()
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)

    def test_unknown_url_never_fetched(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        with mock.patch("web_images.db.rows", return_value=[]):
            response = self.client.get("/api/web-images", params={"u": URL})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (404, "web_image_unknown"))
        self.assertEqual(self.calls, [])

    def test_registered_url_served_with_safe_headers_and_cached(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        web_images.register([image()])
        first = self.client.get("/api/web-images", params={"u": URL})
        self.assertEqual((first.status_code, first.content, first.headers["content-type"]), (200, PNG, "image/png"))
        self.assertEqual(first.headers["x-content-type-options"], "nosniff")
        self.assertIn("sandbox", first.headers["content-security-policy"])
        self.assertEqual(self.client.get("/api/web-images", params={"u": URL}).content, PNG)
        self.assertEqual(len(self.calls), 1)  # kedua dari cache
        self.assertEqual(len(list(Path(self.tmp.name, "web-images").glob("*.img"))), 1)

    def test_incognito_url_not_cached(self) -> None:
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        web_images.register([image()], private=True)
        response = self.client.get("/api/web-images", params={"u": URL})
        self.assertEqual((response.status_code, response.headers["cache-control"]), (200, "no-store"))
        self.client.get("/api/web-images", params={"u": URL})
        self.assertEqual(len(self.calls), 2)
        self.assertFalse(Path(self.tmp.name, "web-images").exists())

    def test_url_from_saved_message_is_known_but_model_text_is_not(self) -> None:
        rows = [{"images": [image()]}]
        with mock.patch("web_images.db.rows", return_value=rows):
            self.assertIs(web_images.is_known(URL), False)
            self.assertIsNone(web_images.is_known("https://evil.example.com/?d=secret"))

    def test_parallel_limit_and_cache_trim(self) -> None:
        for _ in range(web_images.MAX_PARALLEL):
            self.assertTrue(web_images._slots.acquire(blocking=False))
        self.addCleanup(lambda: [web_images._slots.release() for _ in range(web_images.MAX_PARALLEL)])
        self.serve({("img.example.com", "/b52.png"): (200, {}, PNG)})
        self.assertIsNone(web_images.get_image(URL, False))
        self.assertEqual(self.calls, [])
        folder = Path(self.tmp.name, "web-images")
        folder.mkdir()
        for i in range(web_images.MAX_CACHE_FILES + 5):
            (folder / f"{i:04d}.img").write_bytes(PNG)
        web_images._trim_cache(folder)
        self.assertEqual(len(list(folder.glob("*.img"))), web_images.MAX_CACHE_FILES)

    def test_register_is_bounded_and_ignores_bad_items(self) -> None:
        web_images.register([image(f"https://a.example.com/{i}.png") for i in range(web_images.MAX_REGISTRY + 10)] + ["x", {"image_url": 5}, None])
        self.assertEqual(len(web_images._registry), web_images.MAX_REGISTRY)


class FinalizerTests(WebImageBase):
    def test_web_search_result_registers_images_with_privacy_flag(self) -> None:
        from chat_pipeline.finalize import ResponseFinalizer

        for private in (False, True):
            web_images._registry.clear()
            f = ResponseFinalizer(protocol_version=2, telemetry=mock.Mock(), images_private=private)
            f.accept_item(("__tool_result__", "web_search", {"images": [image()]}))
            self.assertIs(web_images.is_known(URL), private)


class RemoteTests(unittest.TestCase):
    def test_route_not_reachable_from_remote(self) -> None:
        self.assertFalse(remote_access.is_allowed("GET", "/api/web-images"))


if __name__ == "__main__":
    unittest.main()
