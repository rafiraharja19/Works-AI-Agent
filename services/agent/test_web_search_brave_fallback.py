"""Tes 32.5: Brave Search sebagai cadangan Tavily, dengan transport palsu (tanpa jaringan nyata)."""

import unittest
from unittest import mock

import requests

import tool_activity
import web_search

TAVILY_OK = {"results": [{"title": "T", "url": "https://www.example.com/a", "content": "isi tavily"}], "images": []}
BRAVE_OK = {"web": {"results": [{"title": "B", "url": "https://www.example.com/a", "description": "isi brave"}]}}


class FakeResponse:
    def __init__(self, status: int, body: dict | None = None) -> None:
        self.status_code, self._body = status, body or {}

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")

    def json(self) -> dict:
        return self._body


def run(tavily, brave, tavily_key="tvly-x", brave_key="BSA-x", **kwargs):
    """Panggil tavily_search dengan transport palsu; kembalikan (hasil, mock_post, mock_get)."""
    with mock.patch.object(web_search, "tavily_key", return_value=tavily_key), \
         mock.patch.object(web_search, "brave_key", return_value=brave_key), \
         mock.patch.object(web_search.requests, "post", side_effect=tavily) as post, \
         mock.patch.object(web_search.requests, "get", side_effect=brave) as get:
        return web_search.tavily_search("q", **kwargs), post, get


def raises(exc):
    def _raise(*a, **k):
        raise exc
    return _raise


class BraveFallbackTests(unittest.TestCase):
    def test_tavily_ok_never_calls_brave(self):
        out, _, get = run(lambda *a, **k: FakeResponse(200, TAVILY_OK), raises(AssertionError()))
        get.assert_not_called()
        self.assertEqual(out["results"][0]["snippet"], "isi tavily")
        self.assertNotIn("provider", out)

    def test_tavily_429_falls_back_to_brave_with_same_shape(self):
        ok, _, _ = run(lambda *a, **k: FakeResponse(200, TAVILY_OK), raises(AssertionError()))
        out, _, get = run(lambda *a, **k: FakeResponse(429), lambda *a, **k: FakeResponse(200, BRAVE_OK))
        self.assertEqual(get.call_args.kwargs["headers"]["X-Subscription-Token"], "BSA-x")
        self.assertEqual(set(out["results"][0]), set(ok["results"][0]))
        self.assertEqual(out["results"][0]["domain"], "example.com")
        self.assertEqual(out["results"][0]["snippet"], "isi brave")
        self.assertEqual((out["images"], out["provider"]), ([], "brave"))

    def test_tavily_timeout_and_empty_key_fall_back(self):
        out, _, _ = run(raises(requests.Timeout()), lambda *a, **k: FakeResponse(200, BRAVE_OK))
        self.assertEqual(out["provider"], "brave")
        out, post, _ = run(raises(AssertionError()), lambda *a, **k: FakeResponse(200, BRAVE_OK), tavily_key=None)
        post.assert_not_called()
        self.assertEqual(out["provider"], "brave")

    def test_domains_become_site_operator(self):
        _, _, get = run(lambda *a, **k: FakeResponse(429), lambda *a, **k: FakeResponse(200, BRAVE_OK), include_domains=["go.id"])
        self.assertIn("site:go.id", get.call_args.kwargs["params"]["q"])

    def test_both_fail_gives_clear_error(self):
        out, _, _ = run(lambda *a, **k: FakeResponse(429), lambda *a, **k: FakeResponse(401))
        self.assertEqual(out["results"], [])
        self.assertEqual(out["error"], web_search.SEARCH_FAILED_MESSAGE)
        out, _, _ = run(raises(AssertionError()), raises(AssertionError()), tavily_key=None, brave_key=None)
        self.assertEqual(out["error"], web_search.SEARCH_FAILED_MESSAGE)

    def test_brave_empty_results_is_not_an_error(self):
        out, _, _ = run(lambda *a, **k: FakeResponse(429), lambda *a, **k: FakeResponse(200, {}))
        self.assertEqual((out["results"], out["provider"]), ([], "brave"))
        self.assertNotIn("error", out)

    def test_configured_follows_either_key(self):
        for tavily, brave, expected in ((None, None, False), ("t", None, True), (None, "b", True)):
            with mock.patch.object(web_search, "tavily_key", return_value=tavily), mock.patch.object(web_search, "brave_key", return_value=brave):
                self.assertEqual(web_search.web_search_configured(), expected)

    def test_activity_row_names_provider_only_for_fallback(self):
        def row(response):
            tracker = tool_activity.ActivityTracker()
            tracker.call("web_search", {"query": "kurs"}, "c1")
            return tracker.result("c1", response, 5)

        used = row({"results": [], "images": [], "provider": "brave"})
        self.assertEqual((used["provider"], used["summary"].endswith("(via Brave Search)")), ("Brave Search", True))
        self.assertNotIn("provider", row({"results": [], "images": []}))


if __name__ == "__main__":
    unittest.main()
