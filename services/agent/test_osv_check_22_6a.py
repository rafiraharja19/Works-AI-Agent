"""22.6-a: cek advisori OSV sebelum server npx/uvx disetujui. Transport palsu saja; tidak ada panggilan jaringan nyata."""

import asyncio
import json
import unittest
from unittest import mock

from fastapi import HTTPException

import osv_check
from routers import admin
from store import audit, db
from store import mcp as mcp_store

NPX = ("npx", ["-y", "@scope/notes-mcp@1.4.1"])


def reply(*vulns):
    return lambda url, body, limit: json.dumps({"vulns": list(vulns)}).encode()


class Recorder:
    def __init__(self, fn):
        self.fn, self.calls = fn, []

    def __call__(self, url, body, limit):
        self.calls.append((url, body))
        return self.fn(url, body, limit)


class ParseTests(unittest.TestCase):
    def test_package_name_version_and_ecosystem(self):
        self.assertEqual(osv_check.parse_package(*NPX), ("npm", "@scope/notes-mcp", "1.4.1"))
        self.assertEqual(osv_check.parse_package("uvx", ["mcp-server-fetch==1.0.0"]), ("PyPI", "mcp-server-fetch", "1.0.0"))
        self.assertEqual(osv_check.parse_package("uvx", ["pkg[extra]@0.4.1"]), ("PyPI", "pkg", "0.4.1"))

    def test_nothing_to_check_without_a_pinned_package_runner(self):
        for command, args in (("python", ["s.py"]), ("npx", ["pkg"]), ("npx", ["pkg@latest"]), (None, [])):
            self.assertIsNone(osv_check.parse_package(command, args), (command, args))


class CheckTests(unittest.TestCase):
    def setUp(self):
        osv_check.clear_cache()
        self.addCleanup(osv_check.clear_cache)

    def test_clean(self):
        result = osv_check.check(*NPX, transport=reply())
        self.assertEqual((result["status"], result["advisories"], result["package"]), ("clean", [], "@scope/notes-mcp@1.4.1"))

    def test_only_name_version_and_ecosystem_are_sent(self):
        transport = Recorder(reply())
        osv_check.check("npx", ["-y", "@scope/notes-mcp@1.4.1", "--token=SECRET", "/home/me/x"], transport=transport)
        url, body = transport.calls[0]
        self.assertEqual(url, "https://api.osv.dev/v1/query")
        self.assertEqual(json.loads(body), {"package": {"name": "@scope/notes-mcp", "ecosystem": "npm"}, "version": "1.4.1"})
        self.assertNotIn(b"SECRET", body)

    def test_mal_advisory_is_malware_and_listed_first(self):
        result = osv_check.check(*NPX, transport=reply({"id": "GHSA-7q2p-x4vm-93rr", "summary": "x"}, {"id": "MAL-2026-1184", "summary": "Malware"}))
        self.assertEqual(result["status"], "malware")
        self.assertEqual(result["advisories"][0]["id"], "MAL-2026-1184")

    def test_ordinary_advisory(self):
        result = osv_check.check(*NPX, transport=reply({"id": "GHSA-7q2p-x4vm-93rr", "summary": "path   traversal", "database_specific": {"severity": "MODERATE"}}, {"id": "bad id!"}))
        self.assertEqual(result["status"], "advisories")
        self.assertEqual(result["advisories"], [{"id": "GHSA-7q2p-x4vm-93rr", "severity": "moderate", "summary": "path traversal"}])

    def test_unreachable_cases_are_not_checked_and_not_cached(self):
        def timeout(*_):
            raise TimeoutError()

        cases = {"timeout": timeout, "garbage": lambda *_: b"<html>", "not-utf8": lambda *_: b"\xff\xfe", "wrong shape": lambda *_: b'{"vulns": "x"}', "list": lambda *_: b"[]", "huge": lambda *_: b"x" * (osv_check.MAX_RESPONSE_BYTES + 1)}
        for name, fn in cases.items():
            with self.subTest(name):
                self.assertEqual(osv_check.check(*NPX, transport=fn)["status"], "unchecked")
        self.assertEqual(osv_check.check(*NPX, transport=reply())["status"], "clean")  # tidak ada hasil gagal yang tersimpan

    def test_failure_log_has_no_package_name(self):
        with self.assertLogs("osv_check", "WARNING") as logs:
            osv_check.check(*NPX, transport=lambda *_: b"nope")
        self.assertNotIn("notes-mcp", " ".join(logs.output))

    def test_results_are_cached_per_package_version(self):
        transport = Recorder(reply())
        osv_check.check(*NPX, transport=transport)
        osv_check.check(*NPX, transport=transport)
        self.assertEqual(len(transport.calls), 1)
        self.assertEqual(osv_check.cached(*NPX)["status"], "clean")
        osv_check.check("npx", ["@scope/notes-mcp@1.4.2"], transport=transport)
        self.assertEqual(len(transport.calls), 2)

    def test_no_network_without_npx_or_uvx(self):
        transport = Recorder(reply())
        for command, args in (("python", ["s.py"]), (None, []), ("npx", ["unpinned"])):
            self.assertEqual(osv_check.check(command, args, transport=transport)["status"], "skipped")
        with mock.patch.object(osv_check.requests, "post", side_effect=AssertionError("network")):
            self.assertEqual(osv_check.check("python", []) ["status"], "skipped")
        self.assertEqual(transport.calls, [])


class RouteTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        osv_check.clear_cache()
        self.addCleanup(osv_check.clear_cache)
        mcp_store.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])

    def run_approve(self, fn):
        with mock.patch.object(osv_check, "default_transport", fn):
            return asyncio.run(admin.approve_mcp_server("notes"))

    def test_malware_refuses_install_and_is_audited(self):
        with self.assertRaises(HTTPException) as caught:
            self.run_approve(reply({"id": "MAL-2026-1184"}))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertEqual(mcp_store.get("notes")["status"], "pending")
        entry = audit.recent(5, "mcp:notes")[0]
        self.assertEqual(entry["decision"], "blocked")

    def test_unreachable_osv_still_installs_and_is_audited(self):
        def down(*_):
            raise OSError("down")

        with mock.patch.object(admin.mcp_manager.manager, "connect", return_value=True):
            self.assertEqual(self.run_approve(down)["status"], "approved")
        decisions = [e["decision"] for e in audit.recent(10, "mcp:notes")]
        self.assertIn("approved", decisions)
        self.assertIn("asked", decisions)  # "Not checked" tercatat

    def test_manifest_carries_only_cached_advisory(self):
        from mcp_secrets import manifest

        server = mcp_store.get("notes")
        self.assertIsNone(manifest(server)["advisory"])
        with mock.patch.object(osv_check, "default_transport", reply({"id": "GHSA-7q2p-x4vm-93rr"})):
            asyncio.run(admin.check_mcp_advisory("notes"))
        self.assertEqual(manifest(server)["advisory"]["status"], "advisories")


if __name__ == "__main__":
    unittest.main()
