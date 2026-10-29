"""19.10b: mode ``personal`` (browser harian lewat Playwright Extension): argumen server, ganti mode, kanal, token, status ekstensi, dan privasi."""

import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest import mock

import approval_policy
import browser_control as bc
import learning
import mcp_manager
import memory_extract
import remote_access
import run_context
import secret_store
import tools_browser
import tools_local as tl
from fastapi import HTTPException
from routers import browser as router
from store import audit, db
from store import mcp as mcp_store

TOKEN = "tok-ekstensi-0123456789abcdef"


def run(coro):
    return asyncio.run(coro)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        approval_policy.clear_session()
        self.addCleanup(approval_policy.clear_session)
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        self.enter()

    def enter(self, conversation_id="c1", **fields):
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation_id, **fields))
        self.addCleanup(run_context._current.reset, token)

    def settings(self, *sites, mode="personal", **extra):
        bc.update_settings(enabled=True, sites=list(sites), mode=mode, **extra)


class ServerArgumentTests(Case):
    PINNED = ["-y", "@playwright/mcp@0.0.83", "--browser", "msedge", "--headless", "--isolated"]

    def test_personal_mode_uses_the_extension_and_never_cdp_or_a_headless_browser(self):
        self.settings()
        with mock.patch.object(bc, "find_browser", return_value=r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"), mock.patch.object(bc, "running", return_value=True):
            args = bc.extra_args(self.PINNED)
        self.assertEqual(args, ["-y", "@playwright/mcp@0.0.83", "--extension", "--browser", "msedge"])
        for forbidden in ("--headless", "--isolated", "--cdp-endpoint", "--remote-debugging-port"):
            self.assertNotIn(forbidden, args)

    def test_the_channel_follows_the_installed_browser_and_a_profile_folder_is_optional(self):
        self.settings(profile_dir_name="Profile 1")
        with mock.patch.object(bc, "find_browser", return_value=r"C:\Program Files\Google\Chrome\Application\chrome.exe"):
            args = bc.extra_args(self.PINNED)
        self.assertEqual(args[-5:], ["--extension", "--browser", "chrome", "--profile-dir-name", "Profile 1"])

    def test_works_mode_and_a_disabled_browser_keep_the_old_arguments(self):
        self.settings(mode="works")
        with mock.patch.object(bc, "running", return_value=True), mock.patch.object(bc, "endpoint", return_value="http://127.0.0.1:9999"):
            self.assertEqual(bc.extra_args(self.PINNED), ["-y", "@playwright/mcp@0.0.83", "--browser", "msedge", "--cdp-endpoint", "http://127.0.0.1:9999"])
        with mock.patch.object(bc, "running", return_value=False):
            self.assertEqual(bc.extra_args(self.PINNED), self.PINNED)
        bc.update_settings(enabled=False, mode="personal")
        self.assertEqual(bc.extra_args(self.PINNED), self.PINNED)  # mati: tidak ada yang berubah

    def test_the_pinned_arguments_and_therefore_the_approval_pin_are_not_changed(self):
        server = {"id": bc.SERVER_ID, "transport": "stdio", "command": "npx.cmd", "args": list(self.PINNED), "env_refs": {}}
        self.settings()
        with mock.patch.object(bc, "find_browser", return_value="msedge.exe"):
            bc.extra_args(server["args"])
        self.assertEqual(server["args"], self.PINNED)


class SwitchingTests(Case):
    def setUp(self):
        super().setUp()
        self.log: list[str] = []
        for patcher in (
            mock.patch.object(bc, "start", side_effect=lambda: self.log.append("start") or True),
            mock.patch.object(bc, "wait_ready", return_value=True),
            mock.patch.object(bc, "stop", side_effect=lambda: self.log.append("stop")),
            mock.patch.object(bc, "find_browser", return_value="C:/edge.exe"),
            mock.patch.object(bc, "_reconnect", side_effect=lambda enabled: self.log.append(f"reconnect:{enabled}") or True),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_turning_it_on_in_personal_mode_starts_no_browser(self):
        bc.update_settings(mode="personal")
        bc.apply_settings(enabled=True)
        self.assertEqual(self.log, ["reconnect:True"])  # tidak ada browser Works yang dijalankan; ekstensi di browser harian
        self.assertTrue(bc.get_settings()["enabled"])

    def test_switching_to_personal_closes_the_works_browser_and_reconnects(self):
        bc.apply_settings(enabled=True)
        self.log.clear()
        bc.apply_settings(mode="personal")
        self.assertEqual((self.log, bc.get_settings()["mode"]), (["stop", "reconnect:True"], "personal"))

    def test_switching_back_starts_the_works_browser(self):
        bc.update_settings(enabled=True, mode="personal")
        bc.apply_settings(mode="works")
        self.assertEqual((self.log, bc.get_settings()["mode"]), (["start", "reconnect:True"], "works"))

    def test_a_works_browser_that_cannot_start_keeps_the_previous_mode(self):
        bc.update_settings(enabled=True, mode="personal")
        with mock.patch.object(bc, "start", return_value=False):
            with self.assertRaises(bc.BrowserError) as caught:
                bc.apply_settings(mode="works")
        self.assertEqual(caught.exception.code, "browser_start_failed")
        self.assertEqual(bc.get_settings()["mode"], "personal")

    def test_switching_while_off_only_stores_the_mode(self):
        bc.apply_settings(mode="personal")
        self.assertEqual((self.log, bc.get_settings()["enabled"], bc.get_settings()["mode"]), ([], False, "personal"))

    def test_turning_it_off_in_personal_mode_disconnects_the_server(self):
        bc.update_settings(enabled=True, mode="personal")
        bc.apply_settings(enabled=False)
        self.assertIn("reconnect:False", self.log)

    def test_the_profile_folder_name_is_validated_and_reconnects_in_personal_mode(self):
        for bad in ("../x", "a/b", "x" * 80, "ba;d"):
            with self.subTest(bad), self.assertRaises(bc.BrowserError):
                bc.apply_settings(profile_dir_name=bad)
        bc.update_settings(enabled=True, mode="personal")
        self.log.clear()
        bc.apply_settings(profile_dir_name="Profile 1")
        self.assertEqual((bc.get_settings()["profile_dir_name"], self.log), ("Profile 1", ["reconnect:True"]))
        bc.apply_settings(profile_dir_name="")
        self.assertEqual(bc.get_settings()["profile_dir_name"], "")


class ChannelTests(Case):
    def test_only_the_desktop_and_telegram_may_use_the_daily_browser(self):
        self.settings("contoh.id")
        for channel, allowed in (("desktop", True), ("telegram", True), ("web-remote", False), ("webhook", False), ("scheduler", False)):
            self.enter("c1", channel=channel)
            decision = bc.plan("browser_snapshot", {})
            with self.subTest(channel=channel):
                if allowed:
                    self.assertNotEqual(decision.code, "personal_channel_not_allowed")
                else:
                    self.assertEqual((decision.kind, decision.code), ("deny", "personal_channel_not_allowed"))

    def test_the_works_browser_is_not_restricted_by_this_rule(self):
        self.settings("contoh.id", mode="works")
        self.enter("c1", channel="scheduler")
        self.assertEqual(bc.plan("browser_snapshot", {}).kind, "auto")

    def dispatch(self, tool, args):
        with mock.patch.object(mcp_manager.manager, "classify", return_value={"server": bc.SERVER_ID, "tool": tool, "auto": False, "transport": "stdio"}):
            return mcp_manager.dispatch_mcp_tool_call("browser_x", args)[0]

    def test_telegram_gets_cards_in_personal_mode_but_not_in_works_mode(self):
        self.settings("contoh.id")
        self.enter("c1", channel="telegram")
        card = self.dispatch("browser_click", {"element": "Kirim"})
        self.assertIn("__approval__", card)
        bc.update_settings(mode="works")
        bc.reset_session()
        denied = self.dispatch("browser_navigate", {"url": "https://lain.com/"})
        self.assertEqual(denied.get("error"), "denied_by_policy")  # perilaku lama: MCP dari Telegram tetap ditolak

    def test_browser_manage_set_mode_personal_is_refused_from_remote_channels(self):
        bc.update_settings(enabled=True, mode="works")
        for channel in ("web-remote", "webhook", "scheduler"):
            self.enter("c1", channel=channel)
            with self.subTest(channel=channel):
                result = tools_browser.dispatch_browser_tool_call("browser_manage", {"action": "set_mode", "mode": "personal"})[0]
                self.assertEqual(result["error"], "personal_channel_not_allowed")
        self.enter("c1", channel="telegram")
        self.assertIn("__approval__", tools_browser.dispatch_browser_tool_call("browser_manage", {"action": "set_mode", "mode": "personal"})[0])

    def test_the_card_for_the_mode_switch_states_the_promises(self):
        bc.update_settings(enabled=True, mode="works")
        card = tools_browser.dispatch_browser_tool_call("browser_manage", {"action": "set_mode", "mode": "personal"})[0]
        preview = card["__approval__"]["preview"]
        for fragment in ("Playwright Extension", "never starts that browser", "debugging port", "cookies", "memory and learning"):
            self.assertIn(fragment, preview)


class ExtensionStateTests(Case):
    def test_an_error_that_names_the_extension_marks_it_missing_and_a_success_marks_it_connected(self):
        self.settings()
        self.assertEqual(bc.status()["extension"], "unknown")
        bc.note_result({"is_error": True, "content": "Extension connection failed: the Playwright extension did not connect"})
        status = bc.status()
        self.assertEqual(status["extension"], "missing")
        self.assertIn("Playwright Extension", status["extension_help"])
        bc.note_result({"content": "### Page\n- Page URL: https://x.id"})
        self.assertEqual((bc.status()["extension"], bc.status()["extension_help"]), ("connected", None))

    def test_unrelated_errors_do_not_blame_the_extension(self):
        self.settings()
        bc.note_result({"is_error": True, "content": "TimeoutError: element not found"})
        self.assertEqual(bc.status()["extension"], "unknown")

    def test_works_mode_reports_not_used_and_changing_settings_forgets_the_state(self):
        self.settings(mode="works")
        self.assertEqual(bc.status()["extension"], "not_used")
        self.settings()
        bc.note_result({"content": "ok"})
        bc.reset_extension_state()
        self.assertEqual(bc.status()["extension"], "unknown")

    def test_browser_manage_status_and_the_next_step_hint(self):
        self.settings()
        self.assertEqual(tools_browser.public_status()["extension"], "unknown")
        self.assertIn("Playwright Extension", bc.EXTENSION_HELP)


class PrivacyTests(Case):
    def call_browser(self, conversation="c1", mode="personal"):
        self.enter(conversation)
        bc.update_settings(enabled=True, sites=["contoh.id"], mode=mode)
        with mock.patch.object(mcp_manager.manager, "call", return_value={"content": "### Page\n- Page URL: https://contoh.id/\n"}):
            return mcp_manager.call_browser("browser_snapshot", {})

    def test_reading_the_daily_browser_marks_the_conversation_private_and_it_survives_a_restart(self):
        self.call_browser("c-pribadi")
        self.assertTrue(bc.is_private("c-pribadi"))
        self.assertFalse(bc.is_private("c-lain"))
        self.assertEqual(json.loads(db.row("SELECT value FROM app_settings WHERE key = ?", (bc.PRIVATE_KEY,))["value"]), ["c-pribadi"])

    def test_the_works_browser_does_not_mark_anything(self):
        self.call_browser("c-biasa", mode="works")
        self.assertFalse(bc.is_private("c-biasa"))

    def test_only_the_latest_two_hundred_are_remembered(self):
        for number in range(bc.MAX_PRIVATE + 5):
            bc.mark_private(f"c{number}")
        self.assertFalse(bc.is_private("c0"))
        self.assertTrue(bc.is_private(f"c{bc.MAX_PRIVATE + 4}"))

    def test_automatic_memory_extraction_skips_private_conversations_only(self):
        bc.mark_private("c-pribadi")
        generate = mock.Mock(return_value=SimpleNamespace(parsed=None))
        with mock.patch.object(memory_extract, "enabled", return_value=True):
            self.assertEqual(memory_extract.extract_and_store("tanya", "jawab", conversation_id="c-pribadi", generate=generate), [])
            self.assertEqual(memory_extract.extract_from_turns([{"role": "user", "text": "x"}], conversation_id="c-pribadi", generate=generate), [])
            generate.assert_not_called()
            memory_extract.extract_and_store("tanya", "jawab", conversation_id="c-biasa", generate=generate)
            generate.assert_called_once()

    def test_background_learning_skips_private_conversations(self):
        bc.mark_private("c-pribadi")
        generate = mock.Mock(return_value=SimpleNamespace(parsed=None))
        with mock.patch.object(learning, "enabled", return_value=True), mock.patch.object(learning, "detect_trigger", return_value="multi_step"), mock.patch.object(learning.learning_quota, "try_consume", return_value=True):
            self.assertEqual(learning.review_after_turn("m", "a", [("run_shell", True)] * 4, [], "c-pribadi", generate=generate), [])
            generate.assert_not_called()
            learning.review_after_turn("m", "a", [("run_shell", True)] * 4, [], "c-biasa", generate=generate)
            generate.assert_called_once()

    def test_screenshots_are_inline_parts_for_the_model_and_never_a_stored_image(self):
        block = SimpleNamespace(type="image", data="aGVsbG8=", mimeType="image/png")
        result = mcp_manager._result_to_dict(SimpleNamespace(content=[block], is_error=False, structured_content=None))
        self.assertIn("__images__", result)
        self.assertNotIn("images", result)  # kunci ``images`` (image_url) yang disimpan ke riwayat pesan tidak dipakai


class TokenTests(Case):
    def server(self):
        mcp_store.add_server(bc.SERVER_ID, "stdio", command="npx.cmd", args=["-y", "@playwright/mcp@0.0.83"], trust="ask")

    def test_the_token_is_stored_as_a_per_server_secret_and_never_returned(self):
        self.server()
        self.assertFalse(bc.status()["extension_token_set"])
        bc.set_extension_token(f"  {TOKEN}  ")
        status = bc.status()
        self.assertTrue(status["extension_token_set"])
        self.assertNotIn(TOKEN, json.dumps(status) + json.dumps(audit.recent(30)) + json.dumps(mcp_store.get(bc.SERVER_ID)))
        extra, missing = mcp_manager._stdio_env(mcp_store.get(bc.SERVER_ID))
        self.assertEqual((extra.get(bc.TOKEN_VARIABLE), missing), (TOKEN, []))  # sampai ke proses server lewat env_refs

    def test_clearing_removes_it_and_a_second_clear_reports_nothing_to_remove(self):
        self.server()
        bc.set_extension_token(TOKEN)
        self.assertTrue(bc.clear_extension_token())
        self.assertFalse(bc.status()["extension_token_set"])
        self.assertFalse(bc.clear_extension_token())

    def test_bad_tokens_and_a_missing_plugin_are_refused(self):
        with self.assertRaises(bc.BrowserError) as no_plugin:
            bc.set_extension_token(TOKEN)
        self.assertEqual(no_plugin.exception.code, "plugin_missing")
        self.server()
        for bad in ("", "   ", "dua\nbaris", "x" * 600):
            with self.subTest(repr(bad)), self.assertRaises(bc.BrowserError) as caught:
                bc.set_extension_token(bad)
            self.assertEqual(caught.exception.code, "bad_token")

    def test_changing_the_token_reconnects_the_server_in_personal_mode_only(self):
        self.server()
        with mock.patch.object(bc, "_reconnect") as reconnect:
            bc.update_settings(enabled=True, mode="works")
            bc.set_extension_token(TOKEN)
            reconnect.assert_not_called()
            bc.update_settings(mode="personal")
            bc.set_extension_token(TOKEN + "2")
            reconnect.assert_called_once_with(True)

    def test_routes_set_and_delete_the_token_and_are_desktop_only(self):
        self.server()
        status = run(router.put_extension_token(router.ExtensionToken(value=TOKEN)))
        self.assertTrue(status["extension_token_set"])
        self.assertNotIn(TOKEN, json.dumps(status))
        self.assertFalse(run(router.delete_extension_token())["extension_token_set"])
        with self.assertRaises(HTTPException) as gone:
            run(router.delete_extension_token())
        self.assertEqual(gone.exception.status_code, 404)
        self.assertFalse(remote_access.is_allowed("PUT", "/api/browser/extension-token"))
        self.assertFalse(remote_access.is_allowed("DELETE", "/api/browser/extension-token"))

    def test_the_settings_route_accepts_the_mode_and_the_profile_folder(self):
        with mock.patch.object(bc, "_reconnect", return_value=True), mock.patch.object(bc, "stop"):
            result = run(router.put_browser(router.BrowserSettings(mode="personal", profile_dir_name="Default")))
        self.assertEqual((result["mode"], result["profile_dir_name"], result["personal_available"]), ("personal", "Default", True))


if __name__ == "__main__":
    unittest.main()
