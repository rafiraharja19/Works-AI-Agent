"""14b.T Ta/Tb: seed sapuan UI membuat data uji di folder sementara, idempoten, menolak folder data nyata; server MCP palsu menyajikan 100 tool."""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from store import db

_MANUAL = Path(__file__).resolve().parent / "scripts" / "manual"


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, _MANUAL / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SeedUiAuditCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(db.close)
        self.seed = _load("seed_ui_audit")
        self.data = Path(self.tmp.name) / "data"

    def count(self, where: str) -> int:
        return db.scalar(f"SELECT COUNT(*) FROM conversations WHERE {where}")

    def test_creates_every_scenario_and_is_idempotent(self):
        made = self.seed.seed(self.data)
        self.assertEqual(made, {"channel": 3, "diagram": 2, "ask": 10, "widget": 8, "long": 1, "i9": 1, "explain": 1, "activity": 1, "sidechat": 1, "mcp": 1, "catalog": 123})
        self.assertEqual(Path(db.db_path()).resolve().parent, self.data.resolve())
        self.assertEqual(self.count("title LIKE 'AskUser · %'"), 10)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM pending_tool_calls WHERE status = 'pending'"), 11)  # 10 varian + kartu I9
        long_id = db.scalar("SELECT id FROM conversations WHERE title = ?", (self.seed.TITLE_LONG,))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (long_id,)), 300)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM message_explain_notes"), 2)
        server = db.row("SELECT status FROM mcp_servers WHERE id = ?", (self.seed._MCP_ID,))
        self.assertEqual(server["status"], "approved")
        before = db.scalar("SELECT COUNT(*) FROM conversations")
        self.assertEqual(sum(self.seed.seed(self.data).values()), 0)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversations"), before)

    def test_seed_catalog_totals_143_valid_items_deterministically(self):
        import catalog_feed
        import curated_catalog

        self.seed.seed(self.data)
        _entries, errors = catalog_feed.load_folder()
        self.assertEqual(errors, [])
        self.assertEqual(len(curated_catalog.all_items()), 143)  # N14b-9: 20 bawaan + 123 folder seed
        feed = self.data.parent / "data-catalog" / "seed-catalog.json"
        first = feed.read_bytes()
        feed.unlink()
        self.seed.seed(self.data)
        self.assertEqual(feed.read_bytes(), first)

    def test_approval_variants_use_the_real_card_shape(self):
        for name in ("persetujuan kode", "persetujuan shell panjang", "persetujuan diff"):
            card = self.seed.ASK_VARIANTS[name][0]
            self.assertEqual(card["kind"], "approval")
            self.assertTrue(card["tool"] and card["target"] and card["expires_at"] and card["detail"]["text"])
            self.assertEqual([option["id"] for option in card["options"]], ["approve", "approve_session", "deny"])
            self.assertFalse(any("description" in option for option in card["options"]))
        self.assertEqual(self.seed.ASK_VARIANTS["persetujuan diff"][0]["detail"]["type"], "diff")

    def test_demo_seed_is_idempotent(self):
        os.environ["WORKS_DATA_DIR"] = str(self.data)  # setUp memulihkan nilai awal lewat patch.dict
        made = self.seed.seed_demo(self.data)
        self.assertEqual(made, {"plain": 3, "channel": 2, "sidechat": 1, "chapter": 2, "galeri": 1, "checkpoint": 2, "memory": 3, "sources": 1, "git": 1, "subagent": 1, "pending": 3})
        self.assertEqual(self.count("origin_channel = 'whatsapp'"), 1)
        self.assertEqual(self.count("pinned = 1"), 1)  # Starred di sidebar tanpa HTTP
        galeri = db.scalar("SELECT id FROM conversations WHERE title = ?", (self.seed.DEMO_GALERI,))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ? AND tool_activity IS NOT NULL", (galeri,)), 10)
        self.assertEqual(sum(self.seed.seed_demo(self.data).values()), 0)

    def test_gerbang_seed_adds_cards_diff_sources_and_explain_idempotently(self):
        os.environ["WORKS_DATA_DIR"] = str(self.data)
        self.seed.seed(self.data)
        made = self.seed.seed_gerbang(self.data)
        self.assertEqual(made, {"choice": 2, "diff": 1, "explain": 1, "sources": 2, "subagent": 1, "email": 1, "plan": 1, "confirm": 1, "status": 2})
        self.assertEqual(self.count("title LIKE 'Gerbang · %'"), 12)
        self.assertEqual(self.count("origin_channel = 'email'"), 1)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM pending_tool_calls WHERE status = 'pending' AND conversation_id IN (SELECT id FROM conversations WHERE title LIKE 'Gerbang · pilihan%')"), 2)
        confirm = db.row("SELECT questions FROM pending_tool_calls WHERE conversation_id = (SELECT id FROM conversations WHERE title = ?)", (self.seed.GERBANG_CONFIRM,))["questions"]
        self.assertEqual((len(confirm), len(confirm[0]["options"]), confirm[0]["multiSelect"], "kind" in confirm[0]), (1, 2, False, False))  # bentuk confirmPair
        self.assertEqual(db.row("SELECT ai_status FROM conversations WHERE title = ?", (self.seed.GERBANG_GENERATING,))["ai_status"], "generating")
        self.assertEqual(db.row("SELECT unread FROM conversations WHERE title = ?", (self.seed.GERBANG_UNREAD,))["unread"], 1)
        explain = db.scalar("SELECT id FROM conversations WHERE title = ?", (self.seed.GERBANG_EXPLAIN,))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ? AND role = 'assistant'", (explain,)), 3)
        self.assertEqual(db.row("SELECT tint FROM subagent_profiles WHERE id = 'coder'")["tint"], "violet")
        self.assertEqual(sum(self.seed.seed_gerbang(self.data).values()), 0)
        # reset_cards: kartu dibuat ulang (percakapan baru), jumlah percakapan tetap
        before = db.scalar("SELECT COUNT(*) FROM conversations")
        self.assertEqual(self.seed.seed_gerbang(self.data, reset_cards=True)["choice"], 2)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversations"), before)

    def test_inbox_compact_seed_leaves_four_decision_cards(self):
        self.seed.seed(self.data)
        db.close()
        done = subprocess.run([sys.executable, "-I", str(_MANUAL / "seed_p8_5.py"), "--data-dir", str(self.data), "--compact"], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        db.reset()
        titles = {row["title"] for row in db.rows("SELECT c.title FROM pending_tool_calls p JOIN conversations c ON c.id = p.conversation_id WHERE p.status = 'pending'")}
        self.assertEqual(titles, {"Nightly backup run", "Rapikan folder backup"})  # + skill dan MCP = 4 kartu keputusan
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM pending_tool_call_receipts"), 0)
        self.assertEqual(self.count("1 = 1"), 2)  # Recents bersih

    def test_gerbang_seed_refuses_mismatched_data_dir(self):
        with self.assertRaises(SystemExit):  # WORKS_DATA_DIR (tmp) berbeda dari --data-dir
            self.seed.seed_gerbang(Path(self.tmp.name) / "lain")

    def test_demo_seed_refuses_unsafe_targets(self):
        with mock.patch.dict(os.environ, {"WORKS_DATA_DIR": ""}):
            with self.assertRaises(SystemExit):
                self.seed.seed_demo(self.data)
        with self.assertRaises(SystemExit):  # WORKS_DATA_DIR (tmp) berbeda dari --data-dir
            self.seed.seed_demo(Path(self.tmp.name) / "lain")
        with self.assertRaises(SystemExit):  # di dalam repo
            self.seed.refuse_real_data_dir(_MANUAL / "x")

    def test_refuses_the_real_app_data_directory(self):
        fake_appdata = Path(self.tmp.name) / "Roaming"
        with mock.patch.dict(os.environ, {"APPDATA": str(fake_appdata), "LOCALAPPDATA": str(fake_appdata / "Local")}):
            for target in (fake_appdata / "Works", fake_appdata / "Works" / "sub"):
                with self.assertRaises(SystemExit):
                    self.seed.seed(target)
        self.assertFalse((fake_appdata / "Works").exists())

    def test_fake_mcp_server_lists_100_tools_with_a_120_char_name(self):
        process = subprocess.Popen([sys.executable, "-I", str(_MANUAL / "fake_mcp_server.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            process.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}) + "\n")
            process.stdin.flush()
            tools = json.loads(process.stdout.readline())["result"]["tools"]
        finally:
            process.kill()
            process.wait()
            process.stdin.close()
            process.stdout.close()
        names = [tool["name"] for tool in tools]
        self.assertEqual((len(names), len(set(names))), (100, 100))
        self.assertEqual(max(len(name) for name in names), 120)


if __name__ == "__main__":
    unittest.main()
