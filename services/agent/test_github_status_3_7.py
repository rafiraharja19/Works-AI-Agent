"""14b 3.7: status PR GitHub lewat MCP palsu (tanpa jaringan, tanpa DB nyata)."""

from __future__ import annotations

import json
import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import github_status


class FakeManager:
    def __init__(self, tools, responses):
        self._lock = threading.RLock()
        self._connections = {"gh": SimpleNamespace(client=object(), tools=[SimpleNamespace(name=t) for t in tools])}
        self.responses = responses
        self.calls = []

    def call(self, server_id, tool, args):
        self.calls.append((tool, args))
        out = self.responses[tool if tool != "pull_request_read" else f"prr:{args['method']}"]
        if isinstance(out, Exception):
            raise out
        return out if "error" in out or "is_error" in out else {"is_error": False, "content": json.dumps(out)}


SERVER = {"id": "gh", "status": "approved", "transport": "stdio", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"]}
PR = [{"number": 7, "title": "Tambah X", "html_url": "https://github.com/o/n/pull/7"}]


def run(servers, manager=None, repo="o/n", branch="feat"):
    with mock.patch.object(github_status.mcp_store, "list_servers", return_value=servers):
        return github_status.pr_status(repo, branch, manager)


class GithubStatusTests(unittest.TestCase):
    def setUp(self):
        github_status._cache.clear()

    def test_detection(self):
        f = github_status.find_server
        self.assertEqual(f([SERVER]), "gh")
        self.assertEqual(f([{**SERVER, "command": "C:/bin/github-mcp-server.exe", "args": ["stdio"]}]), "gh")
        self.assertEqual(f([{**SERVER, "command": "docker", "args": ["run", "ghcr.io/github/github-mcp-server"]}]), "gh")
        image = "ghcr.io/github/github-mcp-server@sha256:" + "a" * 64
        self.assertEqual(f([{**SERVER, "command": "docker", "args": ["run", "-i", image, "stdio"]}]), "gh")
        self.assertEqual(f([{**SERVER, "id": "github", "command": "docker", "args": ["x"]}]), "github")  # terpasang lewat katalog
        self.assertIsNone(f([{**SERVER, "status": "pending"}]))
        self.assertIsNone(f([{**SERVER, "args": ["mcp-server-git==1"]}, {**SERVER, "args": ["evil-server-github-x"]}]))

    def test_not_connected(self):
        self.assertEqual(run([]), {"github": "not_connected", "catalog_id": "github"})

    def test_no_pr(self):
        m = FakeManager(["list_pull_requests"], {"list_pull_requests": []})
        self.assertEqual(run([SERVER], m), {"github": "connected", "pr": None})
        tool, args = m.calls[0]
        self.assertEqual((tool, args["head"], args["state"]), ("list_pull_requests", "o:feat", "open"))

    def test_pr_with_green_ci_old_server(self):
        m = FakeManager(["list_pull_requests", "get_pull_request_status"], {"list_pull_requests": PR, "get_pull_request_status": {"state": "success"}})
        out = run([SERVER], m)
        self.assertEqual(out["pr"], {"number": 7, "title": "Tambah X", "url": "https://github.com/o/n/pull/7", "ci": "success"})
        self.assertEqual({t for t, _ in m.calls}, {"list_pull_requests", "get_pull_request_status"})  # hanya tool baca

    def test_pr_with_checks_official_server(self):
        responses = {"list_pull_requests": PR, "prr:get_status": {"state": "success"}, "prr:get_check_runs": {"check_runs": [{"status": "completed", "conclusion": "success"}, {"status": "in_progress", "conclusion": None}]}}
        m = FakeManager(["list_pull_requests", "pull_request_read"], responses)
        self.assertEqual(run([SERVER], m)["pr"]["ci"], "pending")
        github_status._cache.clear()
        responses["prr:get_check_runs"] = {"check_runs": [{"status": "completed", "conclusion": "failure"}]}
        self.assertEqual(run([SERVER], m)["pr"]["ci"], "failure")

    def test_pr_without_ci_tool(self):
        m = FakeManager(["list_pull_requests"], {"list_pull_requests": PR})
        self.assertIsNone(run([SERVER], m)["pr"]["ci"])

    def test_errors_never_raise(self):
        for resp in ({"error": "mcp_call_failed"}, {"is_error": True, "content": "x"}, RuntimeError("boom"), {"is_error": False, "content": "bukan json"}):
            github_status._cache.clear()
            m = FakeManager(["list_pull_requests"], {"list_pull_requests": resp})
            self.assertEqual(run([SERVER], m), {"github": "error"})
        github_status._cache.clear()
        self.assertEqual(run([SERVER], SimpleNamespace(_lock=threading.RLock(), _connections={})), {"github": "error"})  # tidak tersambung

    def test_ci_error_keeps_pr(self):
        m = FakeManager(["list_pull_requests", "get_pull_request_status"], {"list_pull_requests": PR, "get_pull_request_status": {"error": "x"}})
        self.assertIsNone(run([SERVER], m)["pr"]["ci"])

    def test_cache_60s(self):
        m = FakeManager(["list_pull_requests"], {"list_pull_requests": PR})
        run([SERVER], m)
        run([SERVER], m)
        self.assertEqual(len(m.calls), 1)
        with mock.patch.object(github_status.time, "monotonic", return_value=1e9):
            run([SERVER], m)
        self.assertEqual(len(m.calls), 2)

    def test_no_repo_or_branch(self):
        self.assertEqual(run([SERVER], None, repo=None), {"github": "connected", "pr": None})
        self.assertEqual(run([SERVER], None, branch="detached@abc1234"), {"github": "connected", "pr": None})


class RouteTests(unittest.TestCase):
    def test_route(self):
        from fastapi.testclient import TestClient

        import main
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        cid = db.insert("conversations", {})["id"]
        client = TestClient(main.app)
        self.assertEqual(client.get("/api/conversations/nope/git/pr").status_code, 404)
        self.assertEqual(client.get(f"/api/conversations/{cid}/git/pr").json(), {"github": "not_connected", "catalog_id": "github"})


if __name__ == "__main__":
    unittest.main()
