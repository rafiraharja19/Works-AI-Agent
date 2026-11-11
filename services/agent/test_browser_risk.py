"""14b 10.3 (15.7e): unduhan dan submit form oleh agen selalu kartu (semua mode, situs diizinkan, mode Auto), tanpa izin sesi, nilai sensitif disamarkan, tercatat di audit."""

import unittest
from unittest import mock

import approval_card
import browser_control as bc
import mcp_manager
import run_context
import secret_store
import tools_local
from store import db

RISKY = (
    ("browser_navigate", {"url": "https://contoh.id/laporan.zip"}, "download"),
    ("browser_click", {"element": "Download report"}, "download"),
    ("browser_click", {"element": "Unduh faktur"}, "download"),
    ("browser_click", {"element": "Submit"}, "submit"),
    ("browser_click", {"element": "Kirim pesan"}, "submit"),
    ("browser_type", {"element": "Search", "text": "x", "submit": True}, "submit"),
    ("browser_press_key", {"key": "Enter"}, "submit"),
)


class RiskCase(unittest.TestCase):
    mode = "works"

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        token = run_context._current.set(run_context.RunContext(channel="desktop", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        bc.update_settings(enabled=True, sites=["contoh.id"], mode=self.mode)
        bc._current_url = "https://contoh.id/form"
        self.calls = []

        def fake_call(server, tool, arguments, timeout=60):
            self.calls.append(tool)
            return {"content": "### Page\n- Page URL: https://contoh.id/form\n"}

        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)

    def dispatch(self, tool, args):
        with mock.patch.object(mcp_manager.manager, "classify", return_value={"server": bc.SERVER_ID, "tool": tool, "auto": False, "transport": "stdio"}):
            return mcp_manager.dispatch_mcp_tool_call("browser_x", args)[0]


class RiskTests(RiskCase):
    def test_every_risky_action_asks_on_an_allowed_site_and_runs_nothing(self):
        for tool, args, kind in RISKY:
            with self.subTest(tool=tool, args=args):
                self.assertEqual(bc.risk_of(tool, args), kind)
                result = self.dispatch(tool, args)
                self.assertIn("__approval__", result)
                self.assertEqual(self.calls, [])  # tolak/menunggu = aksi tidak dijalankan

    def test_mode_auto_and_session_grant_do_not_skip_the_card(self):
        with mock.patch("auto_mode.allows", return_value=(True, "ok")), mock.patch("tools_local.audit_event"):
            result = self.dispatch("browser_click", {"element": "Submit"})
        self.assertIn("__approval__", result)
        self.assertEqual(self.calls, [])

    def test_card_offers_no_session_grant(self):
        approval = self.dispatch("browser_click", {"element": "Submit"})["__approval__"]
        ids = [option["id"] for option in approval["question"]["questions"][0]["options"]]
        self.assertNotIn(approval_card.SESSION_ID, ids)
        self.assertEqual(bc.grant_host_for("browser_click", {"element": "Submit"}), "")

    def test_download_card_shows_source_and_file_name(self):
        approval = self.dispatch("browser_navigate", {"url": "https://contoh.id/files/laporan.zip"})["__approval__"]
        self.assertIn("https://contoh.id/files/laporan.zip", approval["preview"])
        self.assertIn("File name: laporan.zip", approval["preview"])
        self.assertIn("Download", approval["summary"])

    def test_submit_card_shows_destination_and_field_names_and_masks_sensitive_values(self):
        args = {"element": "Submit", "fields": [{"name": "Email", "value": "a@b.id"}, {"name": "API key", "value": "sk-RAHASIA"}]}
        approval = self.dispatch("browser_click", args)["__approval__"]
        preview = approval["preview"]
        self.assertNotIn("sk-RAHASIA", str(approval["question"]))  # kartu yang tampil di UI
        self.assertIn("Destination: https://contoh.id/form", preview)
        self.assertIn("Email, API key", preview)
        self.assertIn("Field Email: a@b.id", preview)
        self.assertNotIn("sk-RAHASIA", preview)
        self.assertIn(bc.MASK, preview)

    def test_ask_is_audited(self):
        self.dispatch("browser_click", {"element": "Submit"})
        rows = db.rows("SELECT decision, summary FROM audit_log WHERE decision = 'asked'")
        self.assertTrue(any("Submit a form" in row["summary"] for row in rows))

    def test_harmless_actions_are_unchanged(self):  # tes mutasi: deteksi tidak boleh melebar ke semua klik
        for tool, args in (("browser_click", {"element": "Menu"}), ("browser_type", {"element": "Search", "text": "x"}), ("browser_press_key", {"key": "Tab"}), ("browser_navigate", {"url": "https://contoh.id/halaman.html"})):
            with self.subTest(tool=tool):
                self.assertEqual(bc.risk_of(tool, args), "")
                self.assertEqual(bc.plan(tool, args).kind, "auto")

    def test_approved_card_runs_the_action_once(self):
        result = mcp_manager.call_browser("browser_click", {"element": "Submit"}, approved=True)
        self.assertNotIn("error", result)
        self.assertEqual(self.calls, ["browser_click"])


class PersonalRiskTests(RiskCase):
    mode = "personal"

    def test_personal_mode_asks_with_the_risk_card(self):
        decision = bc.plan("browser_click", {"element": "Submit"})
        self.assertEqual((decision.kind, decision.code), ("ask", "submit"))
        self.assertIn("Submit a form", decision.summary)


if __name__ == "__main__":
    unittest.main()
