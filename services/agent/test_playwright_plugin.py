"""Plugin Playwright yang dibawa repo (`plugins/playwright`, Fase 12 D10): paketnya valid dan tidak aktif sebelum disetujui.

Uji nyata dengan server MCP sungguhan: scripts/manual/live_plugin_playwright.py (butuh Node dan Edge, tidak dijalankan di sini).
"""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import plugin_store as ps
from store import db
from store import mcp as mcp_store

PLUGIN = Path(__file__).resolve().parents[2] / "plugins" / "playwright"


class PlaywrightPluginTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(root / "data"), "WORKS_SKILLS_DIR": str(root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_package_is_valid_and_pinned(self):
        mcp = json.loads((PLUGIN / ".mcp.json").read_text(encoding="utf-8"))["mcpServers"]["browser"]
        self.assertEqual(mcp["command"], "npx.cmd")
        package = next(arg for arg in mcp["args"] if arg.startswith("@playwright/mcp"))
        self.assertRegex(package, r"^@playwright/mcp@\d+\.\d+\.\d+$")  # versi dikunci, bukan latest
        self.assertIn("--isolated", mcp["args"])  # tanpa profil yang bertahan antar sesi
        self.assertNotIn("env", mcp)  # tidak membawa rahasia

    def test_install_only_stages_and_nothing_is_active(self):
        staged = ps.install("folder", str(PLUGIN))
        self.assertIsNotNone(staged)
        self.assertIsNone(ps.get("playwright"))
        self.assertIsNotNone(ps.get_proposal("playwright"))
        self.assertIsNone(mcp_store.get("playwright-browser"))

    def test_approve_registers_server_with_trust_ask_and_skill(self):
        ps.install("folder", str(PLUGIN))
        ps.approve("playwright")
        server = mcp_store.get("playwright-browser")
        self.assertEqual((server["status"], server.get("trust")), ("approved", "ask"))
        ps.remove("playwright")
        self.assertIsNone(mcp_store.get("playwright-browser"))


if __name__ == "__main__":
    unittest.main()
