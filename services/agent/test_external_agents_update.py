"""31.3: cek versi terbaru + updater claude. Tanpa jaringan dan tanpa proses nyata: fetcher/runner palsu."""

from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import external_agents as ea
import main
import remote_access
from store import audit, db


def feed(version: str):
    return lambda url: json.dumps({"version": version}).encode()


def runner_for(state: dict, new_version: str = "2.2.0", update_rc: int = 0, out: bytes = b"ok"):
    def run(argv, timeout):
        state.setdefault("calls", []).append((list(argv), timeout))
        if argv[1:] == ["--version"]:
            return mock.Mock(returncode=0, stdout=f"{state['version']} (Claude Code)".encode(), stderr=b"")
        if update_rc == 0:
            state["version"] = new_version
        return mock.Mock(returncode=update_rc, stdout=out, stderr=b"")

    return run


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        p.start()
        self.addCleanup(p.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        ea._latest_cache.clear()
        self.binary = str(Path(self.tmp.name) / "claude.exe")
        Path(self.binary).write_bytes(b"x")


class CheckVersionTests(Base):
    def check(self, installed, latest_fetcher):
        return ea.check_version(binary=self.binary, runner=runner_for({"version": installed}), fetcher=latest_fetcher)

    def test_old_new_same(self):
        r = self.check("2.1.0", feed("2.2.0"))
        self.assertEqual((r["installed"], r["latest"], r["needs_update"], r["status"]), ("2.1.0", "2.2.0", True, "update_available"))
        self.assertEqual(self.check("2.2.0", feed("2.2.0"))["status"], "up_to_date")
        self.assertFalse(self.check("2.3.0", feed("2.2.0"))["needs_update"])
        self.assertTrue(self.check("2.9.0", feed("2.10.0"))["needs_update"])  # numerik, bukan leksikal

    def test_network_error_and_odd_responses(self):
        def boom(url):
            raise OSError("down")

        r = self.check("2.1.0", boom)
        self.assertEqual((r["status"], r["error"], r["latest"], r["needs_update"]), ("check_failed", "check_failed", None, False))
        for raw in (b"not json", b"[]", b'{"version": "2.2.0-beta"}', b'{"version": "latest; rm -rf /"}', b'{"version": 2}', b"x" * (ea.LATEST_MAX_BYTES + 1)):
            self.assertEqual(self.check("2.1.0", lambda url, raw=raw: raw)["status"], "check_failed", raw[:30])

    def test_not_installed(self):
        with mock.patch("external_agents.shutil.which", return_value=None):
            r = ea.check_version(fetcher=feed("2.2.0"))
        self.assertEqual(r["status"], "not_installed")

    def test_default_fetcher_is_cached(self):
        calls = []
        with mock.patch("external_agents._latest_fetcher", side_effect=lambda u: calls.append(u) or feed("2.2.0")(u)):
            for _ in range(3):
                ea.fetch_latest("claude", now=100.0)
            ea.fetch_latest("claude", now=100.0 + ea.LATEST_CACHE_OK_SECONDS + 1)
        self.assertEqual(len(calls), 2)  # 3 panggilan dalam TTL = 1 jaringan, lalu 1 setelah kedaluwarsa
        self.assertEqual(ea.LATEST_URLS["claude"], "https://registry.npmjs.org/@anthropic-ai/claude-code/latest")

    def test_source_must_be_https_and_redirects_refused(self):
        with self.assertRaises(ea.ExternalAgentError):
            ea._latest_fetcher("http://registry.npmjs.org/x")
        self.assertIsNone(ea._NoRedirect().redirect_request())


class UpdateTests(Base):
    def audit_rows(self):
        return audit.recent(10, "external_agents:update")

    def test_success_pinned_argv_and_audit(self):
        state = {"version": "2.1.0"}
        r = ea.run_update(confirmed=True, binary=self.binary, runner=runner_for(state, out=b"updated sk-ant-oat01-FAKE0123456789ABCDEFGHIJKLMNOP\x1b[31m"))
        self.assertTrue(r["ok"])
        self.assertEqual((r["from_version"], r["to_version"]), ("2.1.0", "2.2.0"))
        self.assertNotIn("sk-ant", r["output"])
        self.assertNotIn("\x1b", r["output"])
        self.assertIn(([self.binary, "update"], ea.UPDATE_TIMEOUT_SECONDS), state["calls"])
        row = self.audit_rows()[0]
        self.assertEqual(row["decision"], "approved")
        self.assertEqual(json.loads(row["detail"])["from"], "2.1.0")
        self.assertNotIn("token", row["detail"].lower())

    def test_failure_nonzero_exit_timeout_and_start_error(self):
        r = ea.run_update(confirmed=True, binary=self.binary, runner=runner_for({"version": "2.1.0"}, update_rc=1))
        self.assertEqual((r["ok"], r["error"]), (False, "update_failed"))
        self.assertEqual(self.audit_rows()[0]["decision"], "failed")

        def timeout(argv, t):
            if argv[1:] == ["--version"]:
                return mock.Mock(returncode=0, stdout=b"2.1.0")
            raise ea.subprocess.TimeoutExpired(argv, t)

        self.assertEqual(ea.run_update(confirmed=True, binary=self.binary, runner=timeout)["error"], "timeout")
        self.assertEqual(ea.run_update(confirmed=True, binary=self.binary, runner=mock.Mock(side_effect=OSError))["error"], "start_failed")

    def test_requires_confirmation_and_known_agent(self):
        for kwargs in ({}, {"confirmed": False}, {"confirmed": "yes"}):
            with self.assertRaises(ea.ExternalAgentError) as cm:
                ea.run_update(binary=self.binary, runner=runner_for({"version": "1"}), **kwargs)
            self.assertEqual(cm.exception.code, "confirmation_required")
        with self.assertRaises(ea.ExternalAgentError):
            ea.run_update("evil", confirmed=True)
        self.assertEqual(self.audit_rows(), [])

    def test_binary_is_pinned(self):
        wrong = Path(self.tmp.name) / "node.exe"
        wrong.write_bytes(b"x")
        for bad in (str(wrong), "claude", str(Path(self.tmp.name) / "missing" / "claude.exe")):
            runner = mock.Mock()
            r = ea.run_update(confirmed=True, binary=bad, runner=runner)
            self.assertEqual((r["ok"], r["error"]), (False, "bad_binary"))
            runner.assert_not_called()
        self.assertEqual(len(self.audit_rows()), 3)  # percobaan yang ditolak juga tercatat

    def test_two_concurrent_clicks_only_one_runs(self):
        entered, release = threading.Event(), threading.Event()
        state = {"version": "2.1.0"}
        inner = runner_for(state)

        def slow(argv, t):
            if argv[1:] == ["update"]:
                entered.set()
                release.wait(5)
            return inner(argv, t)

        first = threading.Thread(target=lambda: ea.run_update(confirmed=True, binary=self.binary, runner=slow))
        first.start()
        self.assertTrue(entered.wait(5))
        with self.assertRaises(ea.ExternalAgentError) as cm:
            ea.run_update(confirmed=True, binary=self.binary, runner=inner)
        self.assertEqual(cm.exception.code, "busy")
        release.set()
        first.join(5)
        self.assertEqual(sum(1 for argv, _ in state["calls"] if argv[1:] == ["update"]), 1)
        ea.run_update(confirmed=True, binary=self.binary, runner=inner)  # kunci dilepas


class ApiTests(Base):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def test_version_endpoint_hides_path(self):
        with mock.patch("external_agents.shutil.which", return_value=self.binary), mock.patch("external_agents._version_runner", runner_for({"version": "2.1.0"})), mock.patch("external_agents._latest_fetcher", feed("2.2.0")):
            r = self.client.get("/api/external-agents/claude/version")
        self.assertEqual(r.json(), {"agent": "claude", "installed": "2.1.0", "latest": "2.2.0", "needs_update": True, "status": "update_available", "error": None})
        self.assertEqual(self.client.get("/api/external-agents/nope/version").status_code, 404)

    def test_update_endpoint_needs_confirm_true(self):
        self.assertEqual(self.client.post("/api/external-agents/claude/update", json={"confirm": False}).status_code, 400)
        self.assertEqual(self.client.post("/api/external-agents/claude/update", json={}).status_code, 422)
        self.assertEqual(self.client.post("/api/external-agents/claude/update", json={"confirm": True, "argv": ["x"]}).status_code, 422)
        self.assertEqual(self.client.post("/api/external-agents/nope/update", json={"confirm": True}).status_code, 404)
        self.assertEqual(self.client.get("/api/external-agents/claude/update").status_code, 405)
        state = {"version": "2.1.0"}
        with mock.patch("external_agents.shutil.which", return_value=self.binary), mock.patch("external_agents._version_runner", runner_for(state)):
            r = self.client.post("/api/external-agents/claude/update", json={"confirm": True})
        self.assertTrue(r.json()["ok"])
        self.assertEqual(r.json()["to_version"], "2.2.0")

    def test_update_not_reachable_from_remote(self):
        self.assertFalse(remote_access.is_allowed("POST", "/api/external-agents/claude/update"))
        self.assertFalse(remote_access.is_allowed("GET", "/api/external-agents/claude/version"))


if __name__ == "__main__":
    unittest.main()
