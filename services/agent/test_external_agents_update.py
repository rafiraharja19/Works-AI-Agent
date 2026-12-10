"""31.3 (+31.3b: codex, ollama, lmstudio): cek versi terbaru + updater. Tanpa jaringan dan tanpa proses nyata: fetcher/runner palsu."""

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
        ea._last_fetch.clear()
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
        body = r.json()
        self.assertEqual({k: body[k] for k in ("agent", "installed", "latest", "needs_update", "status", "error")}, {"agent": "claude", "installed": "2.1.0", "latest": "2.2.0", "needs_update": True, "status": "update_available", "error": None})
        self.assertTrue(body["can_update"])
        self.assertNotIn("path", body)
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


# --- 31.3b: codex / ollama / lmstudio ---------------------------------------------------------------------------------

def release(tag: str, **extra) -> bytes:
    return json.dumps({"tag_name": tag, "draft": False, "prerelease": False, **extra}).encode()


def multi_fetcher(feeds: dict):
    """feeds: bagian url -> bytes atau Exception."""
    def fetch(url):
        for key, value in feeds.items():
            if key in url:
                if isinstance(value, Exception):
                    raise value
                return value
        raise AssertionError(f"unexpected url {url}")

    return fetch


class MultiBase(Base):
    def make(self, name: str) -> str:
        path = Path(self.tmp.name) / name
        path.write_bytes(b"x")
        return str(path)

    def setUp(self):
        super().setUp()
        self.bins = {"claude": self.binary, "codex": self.make("codex.exe"), "ollama": self.make("ollama.exe"), "lmstudio": self.make("lms.exe")}
        self.state = {"claude": "2.1.0", "codex": "0.5.0", "ollama": "0.5.1", "lmstudio": "0.3.9"}
        self.calls: list = []
        p = mock.patch("external_agents._find_binary", side_effect=lambda agent, binary: binary or self.bins.get(agent))
        p.start()
        self.addCleanup(p.stop)

    def runner(self, fail: tuple = ()):
        by_path = {v: k for k, v in self.bins.items()}

        def run(argv, timeout):
            self.calls.append(list(argv))
            agent = by_path[argv[0]]
            if argv[1:] == ["--version"]:
                return mock.Mock(returncode=0, stdout=f"{agent} version is {self.state[agent]}".encode(), stderr=b"")
            if agent in fail:
                return mock.Mock(returncode=1, stdout=b"", stderr=b"boom")
            self.state[agent] = "9.9.9"
            return mock.Mock(returncode=0, stdout=b"done", stderr=b"")

        return run

    @property
    def feeds(self):
        return multi_fetcher({"@anthropic-ai/claude-code": feed("2.2.0")(""), "@openai/codex": feed("0.6.0")(""), "ollama/ollama": release("v0.6.0")})


class SourcesTests(MultiBase):
    def test_sources_are_hardcoded_https(self):
        self.assertEqual(ea.LATEST_URLS["codex"], "https://registry.npmjs.org/@openai/codex/latest")
        self.assertEqual(ea.LATEST_URLS["ollama"], "https://api.github.com/repos/ollama/ollama/releases/latest")
        self.assertNotIn("lmstudio", ea.LATEST_URLS)
        self.assertTrue(all(u.startswith("https://") for u in ea.LATEST_URLS.values()))
        self.assertEqual(set(ea.UPDATE_ARGS), {"claude"})  # hanya claude punya perintah pembaruan mandiri
        self.assertEqual(ea.AGENTS, ("claude",))  # penjalan tugas tidak ikut berubah

    def test_versions_summary(self):
        rows = {r["agent"]: r for r in ea.check_versions(runner=self.runner(), fetcher=self.feeds)}
        self.assertEqual(list(rows), ["claude", "codex", "ollama", "lmstudio"])
        self.assertEqual((rows["claude"]["status"], rows["claude"]["can_update"]), ("update_available", True))
        self.assertEqual((rows["codex"]["installed"], rows["codex"]["latest"], rows["codex"]["status"], rows["codex"]["can_update"]), ("0.5.0", "0.6.0", "update_available", False))
        self.assertEqual(rows["codex"]["update_command"], "npm install -g @openai/codex@latest")
        self.assertEqual((rows["ollama"]["latest"], rows["ollama"]["needs_update"], rows["ollama"]["can_update"]), ("0.6.0", True, False))
        self.assertEqual(rows["ollama"]["download_url"], "https://ollama.com/download")
        self.assertEqual((rows["lmstudio"]["status"], rows["lmstudio"]["latest"], rows["lmstudio"]["needs_update"], rows["lmstudio"]["can_update"]), ("check_unavailable", None, False, False))

    def test_same_old_and_not_installed(self):
        self.state["ollama"] = "0.6.0"
        self.assertEqual(ea.check_version("ollama", runner=self.runner(), fetcher=self.feeds)["status"], "up_to_date")
        self.state["ollama"] = "0.10.0"
        self.assertFalse(ea.check_version("ollama", runner=self.runner(), fetcher=self.feeds)["needs_update"])  # numerik
        self.bins["codex"] = None
        r = ea.check_version("codex", fetcher=self.feeds)
        self.assertEqual((r["status"], r["installed"], r["can_update"]), ("not_installed", None, False))

    def test_lmstudio_not_installed(self):
        self.bins["lmstudio"] = None
        self.assertEqual(ea.check_version("lmstudio")["status"], "not_installed")

    def test_network_error_and_odd_github_responses(self):
        r = ea.check_version("ollama", runner=self.runner(), fetcher=multi_fetcher({"ollama": OSError("down")}))
        self.assertEqual((r["status"], r["error"]), ("check_failed", "check_failed"))
        odd = (b"not json", b"[]", release("v0.6.0-rc1"), release("latest"), release("v0.6"), release("v0.6.0", prerelease=True), json.dumps({"tag_name": "v0.6.0"}).encode(),
               json.dumps({"tag_name": 6, "draft": False, "prerelease": False}).encode(), b"x" * (ea.LATEST_MAX_BYTES + 1))
        for raw in odd:
            self.assertEqual(ea.check_version("ollama", runner=self.runner(), fetcher=lambda url, raw=raw: raw)["status"], "check_failed", raw[:40])
        self.assertEqual(ea.parse_github_release(release("0.6.1")), "0.6.1")  # tanpa awalan v

    def test_binary_not_pinned_is_not_executed(self):
        wrong = self.make("evil.exe")
        runner = mock.Mock()
        r = ea.check_version("ollama", binary=wrong, runner=runner, fetcher=self.feeds)
        self.assertEqual((r["status"], r["error"]), ("not_installed", "bad_binary"))
        runner.assert_not_called()


class UnsupportedUpdateTests(MultiBase):
    def test_codex_ollama_lmstudio_never_run(self):
        for agent in ("codex", "ollama", "lmstudio"):
            runner = mock.Mock()
            with self.assertRaises(ea.ExternalAgentError) as cm:
                ea.run_update(agent, confirmed=True, runner=runner)
            self.assertEqual(cm.exception.code, "update_unsupported")
            runner.assert_not_called()
        self.assertEqual(audit.recent(10, "external_agents:update"), [])

    def test_confirmation_checked_first(self):
        with self.assertRaises(ea.ExternalAgentError) as cm:
            ea.run_update("codex")
        self.assertEqual(cm.exception.code, "confirmation_required")


class UpdateAllTests(MultiBase):
    def results(self, **kw):
        out = ea.update_all(confirmed=True, runner=kw.pop("runner", None) or self.runner(), fetcher=self.feeds, **kw)
        return out, {r["agent"]: r for r in out["results"]}

    def test_only_updatable_and_needed_run(self):
        out, rows = self.results()
        self.assertTrue(out["ok"])
        self.assertEqual((out["updated"], out["failed"]), (1, 0))
        self.assertEqual(rows["claude"]["to_version"], "9.9.9")
        self.assertEqual([rows[a]["skipped"] for a in ("codex", "ollama", "lmstudio")], ["cannot_update", "cannot_update", "check_unavailable"])
        self.assertEqual([c for c in self.calls if c[1:] == ["update"]], [[self.bins["claude"], "update"]])
        self.assertEqual(len(audit.recent(10, "external_agents:update")), 1)

    def test_nothing_to_do_when_current(self):
        self.state["claude"] = "2.2.0"
        out, rows = self.results()
        self.assertEqual((out["ok"], out["updated"]), (True, 0))
        self.assertEqual(rows["claude"]["skipped"], "up_to_date")
        self.assertFalse([c for c in self.calls if c[1:] == ["update"]])

    def test_partial_failure_is_reported(self):
        out, rows = self.results(runner=self.runner(fail=("claude",)))
        self.assertEqual((out["ok"], out["updated"], out["failed"]), (False, 0, 1))
        self.assertEqual(rows["claude"]["error"], "update_failed")
        self.assertEqual(audit.recent(10, "external_agents:update")[0]["decision"], "failed")

    def test_failure_does_not_stop_the_next_agent(self):
        specs = dict(ea.SPECS)
        specs["codex"] = ea.UpdateSpec("Codex", "codex", specs["codex"].latest_url, "npm", ("selfupdate",), None, None)  # skenario hipotetis: dua agen bisa update
        with mock.patch.dict(ea.SPECS, specs), mock.patch.dict(ea.UPDATE_ARGS, {"codex": ("selfupdate",)}):
            out, rows = self.results(runner=self.runner(fail=("claude",)))
        self.assertEqual((rows["claude"]["error"], rows["codex"]["ok"]), ("update_failed", True))
        self.assertEqual((out["updated"], out["failed"]), (1, 1))
        self.assertEqual([c[0] for c in self.calls if c[1:] in (["update"], ["selfupdate"])], [self.bins["claude"], self.bins["codex"]])  # berurutan

    def test_requires_confirmation(self):
        for kw in ({}, {"confirmed": False}, {"confirmed": "yes"}):
            with self.assertRaises(ea.ExternalAgentError) as cm:
                ea.update_all(runner=mock.Mock(), fetcher=self.feeds, **kw)
            self.assertEqual(cm.exception.code, "confirmation_required")
        self.assertEqual(self.calls, [])

    def test_single_lock_blocks_update_all_and_update(self):
        entered, release_ev = threading.Event(), threading.Event()
        inner = self.runner()

        def slow(argv, t):
            if argv[1:] == ["update"]:
                entered.set()
                release_ev.wait(5)
            return inner(argv, t)

        first = threading.Thread(target=lambda: ea.update_all(confirmed=True, runner=slow, fetcher=self.feeds))
        first.start()
        self.assertTrue(entered.wait(5))
        for call in (lambda: ea.update_all(confirmed=True, runner=inner, fetcher=self.feeds), lambda: ea.run_update(confirmed=True, runner=inner)):
            with self.assertRaises(ea.ExternalAgentError) as cm:
                call()
            self.assertEqual(cm.exception.code, "busy")
        release_ev.set()
        first.join(5)
        self.assertEqual(sum(1 for c in self.calls if c[1:] == ["update"]), 1)
        ea.update_all(confirmed=True, runner=inner, fetcher=self.feeds)  # kunci dilepas


class MultiApiTests(MultiBase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)
        for target, value in (("external_agents._version_runner", self.runner()), ("external_agents._latest_fetcher", self.feeds)):
            p = mock.patch(target, value)
            p.start()
            self.addCleanup(p.stop)

    def test_version_endpoint_per_agent(self):
        r = self.client.get("/api/external-agents/codex/version").json()
        self.assertEqual((r["status"], r["can_update"], r["update_command"]), ("update_available", False, "npm install -g @openai/codex@latest"))
        self.assertEqual(self.client.get("/api/external-agents/lmstudio/version").json()["status"], "check_unavailable")
        self.assertEqual(self.client.get("/api/external-agents/nope/version").status_code, 404)

    def test_versions_endpoint(self):
        body = self.client.get("/api/external-agents/versions").json()
        self.assertEqual([a["agent"] for a in body["agents"]], ["claude", "codex", "ollama", "lmstudio"])
        self.assertNotIn(self.bins["claude"], json.dumps(body))  # jalur biner tidak keluar

    def test_update_unsupported_and_unknown(self):
        for agent in ("codex", "ollama", "lmstudio"):
            r = self.client.post(f"/api/external-agents/{agent}/update", json={"confirm": True})
            self.assertEqual((r.status_code, r.json()["detail"]["code"]), (400, "update_unsupported"), r.text)
        self.assertEqual(self.client.post("/api/external-agents/evil/update", json={"confirm": True}).status_code, 404)

    def test_update_all_endpoint(self):
        for bad in ({"confirm": False}, {}, {"confirm": True, "agents": ["x"]}):
            self.assertIn(self.client.post("/api/external-agents/update-all", json=bad).status_code, (400, 422))
        self.assertEqual(self.calls and [c for c in self.calls if c[1:] == ["update"]], [])
        body = self.client.post("/api/external-agents/update-all", json={"confirm": True}).json()
        self.assertEqual((body["ok"], body["updated"]), (True, 1))
        self.assertEqual(self.client.get("/api/external-agents/update-all").status_code, 405)

    def test_not_reachable_from_remote(self):
        for method, path in (("GET", "/api/external-agents/versions"), ("POST", "/api/external-agents/update-all"), ("POST", "/api/external-agents/codex/update"),
                             ("GET", "/api/external-agents/ollama/version"), ("POST", "/api/external-agents/lmstudio/update")):
            self.assertFalse(remote_access.is_allowed(method, path), path)


class HardeningTests(MultiBase):
    def test_ascii_digits_only(self):
        self.assertIsNone(ea.SEMVER.match("\u0661.\u0662.\u0663"))
        self.assertIsNotNone(ea.SEMVER.match("1.2.3"))
        self.assertIsNone(ea._read_version(self.binary, lambda argv, t: mock.Mock(returncode=0, stdout="\u0661.\u0662.\u0663 (Claude Code)".encode(), stderr=b"")))

    def test_clean_output_drops_c1_and_bidi(self):
        out = ea._clean_output("ok\x85\u202e\u2066\u200bdone\x1b[0m\nline\ttab".encode())
        self.assertEqual(out, "okdone[0m\nline\ttab")

    def test_update_refused_while_agent_runs(self):
        runner = mock.Mock()
        with mock.patch("process_manager._running", side_effect=lambda kind: kind == "agent"):
            with self.assertRaises(ea.ExternalAgentError) as cm:
                ea.run_update(confirmed=True, binary=self.binary, runner=runner)
            self.assertEqual(cm.exception.code, "busy")
            with self.assertRaises(ea.ExternalAgentError) as cm:
                ea.update_all(confirmed=True, runner=runner, fetcher=self.feeds)
            self.assertEqual(cm.exception.code, "busy")
        runner.assert_not_called()

    def test_refresh_is_rate_limited(self):
        ea._last_fetch.clear()
        calls = []
        with mock.patch("external_agents._latest_fetcher", side_effect=lambda u: calls.append(u) or feed("2.2.0")(u)):
            ea.fetch_latest("claude", now=1000.0)
            ea.fetch_latest("claude", now=1001.0, refresh=True)  # < 60 dtk: cache
            self.assertEqual(len(calls), 1)
            ea.fetch_latest("claude", now=1000.0 + ea.REFRESH_MIN_SECONDS, refresh=True)
            self.assertEqual(len(calls), 2)
            ea.fetch_latest("claude", now=1000.0 + ea.REFRESH_MIN_SECONDS + 1, refresh=True)
            self.assertEqual(len(calls), 2)

    def test_refresh_query_param(self):
        client = TestClient(main.app)
        with mock.patch("external_agents.fetch_latest", return_value=("2.2.0", None)) as fl, mock.patch("external_agents.shutil.which", return_value=self.binary), mock.patch("external_agents._version_runner", runner_for({"version": "2.1.0"})):
            client.get("/api/external-agents/claude/version?refresh=1")
            client.get("/api/external-agents/claude/version")
        self.assertEqual([c.kwargs.get("refresh") for c in fl.call_args_list], [True, False])


if __name__ == "__main__":
    unittest.main()
