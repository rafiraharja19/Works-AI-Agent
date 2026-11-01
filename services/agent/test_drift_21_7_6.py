"""Fase 21.7-6 (H-35, G-24, D1-34, AB-07-13): galat thread OAuth dicatat, uvicorn menerima objek app, konstanta tahap tidak menyimpang, komentar tidak menyesatkan."""

import asyncio
import re
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from routers import admin
from supervisor import deps_build, pipeline

HERE = Path(__file__).parent


class OAuthThreadTests(unittest.TestCase):
    def test_a_failing_connect_is_logged_and_the_flow_is_finished(self):  # H-35
        class Inline:
            def __init__(self, target, **_kwargs):
                self.target = target

            def start(self):
                self.target()

        server = {"id": "s1", "auth": "oauth", "status": "approved"}
        request = SimpleNamespace(base_url="http://127.0.0.1:8000/")
        manager = mock.Mock()
        manager.connect.side_effect = RuntimeError("tidak bisa tersambung")
        with mock.patch.object(admin.mcp_store, "get", return_value=server), \
             mock.patch.object(admin.mcp_oauth, "begin", return_value=object()), \
             mock.patch.object(admin.mcp_oauth, "finish") as finish, \
             mock.patch.object(admin.mcp_manager, "manager", manager), \
             mock.patch.object(admin, "_record"), \
             mock.patch.object(admin, "threading", SimpleNamespace(Thread=Inline)), \
             self.assertLogs(admin.logger, "WARNING") as logs:
            result = asyncio.run(admin.start_mcp_oauth("s1", request))
        self.assertEqual(result, {"status": "started"})
        finish.assert_called_once_with("s1")
        self.assertTrue(any("RuntimeError" in line for line in logs.output))


class DriftGuardTests(unittest.TestCase):
    def test_the_dependency_stage_name_is_the_same_in_both_modules(self):  # D1-34
        self.assertEqual(pipeline.DEPS_STAGE, deps_build.STAGE)

    def test_uvicorn_gets_the_app_object_unless_reload_needs_a_string(self):  # G-24
        source = (HERE / "main.py").read_text(encoding="utf-8")
        self.assertRegex(source, r'"main:app" if reload else app')
        self.assertNotRegex(source, r'uvicorn\.run\(\s*"main:app",')

    def test_stale_comments_are_gone(self):  # AB-07-13, D1-34
        sql = (HERE / "store" / "migrations" / "0027_learning_proposals.sql").read_text(encoding="utf-8").splitlines()[0]
        self.assertNotIn("Hanya usulan", sql)
        gates = (HERE / "supervisor" / "gates.py").read_text(encoding="utf-8")
        self.assertNotIn("supervisor membangun kunci dari metadata paket di fase 9.6", gates)
        self.assertTrue(re.search(r"deps_build", gates))


if __name__ == "__main__":
    unittest.main()
