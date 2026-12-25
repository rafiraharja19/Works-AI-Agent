"""15.7-a browser asli: mati bawaan, izin per situs, tool berbahaya selalu kartu, hasil dari situs terlarang tidak sampai ke model."""

import unittest
from unittest import mock

import asyncio

from fastapi import HTTPException

import approval_policy
import browser_control as bc
import mcp_manager
from routers import browser as router
import secret_store
import vault
from store import db

PASSWORD = "Sup3r-Rahasia-Banget-42"


def page(url: str, body: str = "isi halaman") -> dict:
    return {"content": f"### Page\n- Page URL: {url}\n- Page Title: T\n### Snapshot\n{body}"}


class BrowserCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        bc.reset_session()
        self.addCleanup(bc.reset_session)

    def enable(self, *sites: str):
        bc.update_settings(enabled=True, sites=list(sites))


class SettingsTests(BrowserCase):
    def test_off_by_default_and_everything_is_denied(self):
        self.assertEqual(bc.get_settings(), {"enabled": False, "sites": [], "mode": "works", "profile_dir_name": ""})
        for tool, args in (("browser_navigate", {"url": "https://contoh.id"}), ("browser_snapshot", {}), ("browser_click", {})):
            with self.subTest(tool=tool):
                decision = bc.plan(tool, args)
                self.assertEqual((decision.kind, decision.code), ("deny", "browser_disabled"))

    def test_sites_are_normalised_deduplicated_and_validated(self):
        settings = bc.update_settings(enabled=True, sites=["https://Contoh.ID/masuk", "contoh.id", "a.contoh.id"])
        self.assertEqual(settings["sites"], ["a.contoh.id", "contoh.id"])
        for bad in (["*.contoh.id"], [""], ["ba d"], "contoh.id"):
            with self.subTest(bad=bad):
                with self.assertRaises(vault.VaultError):
                    bc.update_settings(sites=bad)

    def test_turning_it_off_forgets_session_permissions(self):
        self.enable()
        approval_policy.grant_browser_host(None, "sekali.id")
        self.assertTrue(bc.site_allowed("sekali.id"))
        bc.update_settings(enabled=False)
        self.assertFalse(bc.site_allowed("sekali.id"))


class PlanTests(BrowserCase):
    def test_allowed_site_opens_without_a_card_and_others_ask(self):
        self.enable("contoh.id")
        self.assertEqual(bc.plan("browser_navigate", {"url": "https://contoh.id/masuk"}).kind, "auto")
        self.assertEqual(bc.plan("browser_navigate", {"url": "https://www.contoh.id/"}).kind, "auto")  # subdomain
        asked = bc.plan("browser_navigate", {"url": "https://lain.com/"})
        self.assertEqual((asked.kind, asked.host), ("ask", "lain.com"))
        for lookalike in ("https://contoh.id.penipu.com/", "https://notcontoh.id/", "https://penipu.com/?u=contoh.id"):
            with self.subTest(url=lookalike):
                self.assertEqual(bc.plan("browser_navigate", {"url": lookalike}).kind, "ask")

    def test_any_scheme_can_be_opened_but_asks(self):  # 34.17a: keputusan pemilik 2026-12-18
        self.enable("contoh.id")
        for url in ("file:///C:/rahasia.txt", "javascript:alert(1)", "data:text/html,x", "chrome://settings", "ftp://contoh.id/", "mailto:a@b.c"):
            with self.subTest(url=url):
                decision = bc.plan("browser_navigate", {"url": url})
                self.assertEqual(decision.kind, "ask")
                self.assertEqual(decision.host, "")
        for url in ("rahasia.txt", "https:///x"):
            with self.subTest(url=url):
                self.assertEqual(bc.plan("browser_navigate", {"url": url}).kind, "deny")
        self.assertEqual(bc.plan("browser_navigate", {"url": "about:blank"}).kind, "auto")

    def test_new_tab_with_a_url_is_checked_like_navigation(self):
        self.enable("contoh.id")
        self.assertEqual(bc.plan("browser_tabs", {"action": "new", "url": "https://lain.com"}).kind, "ask")
        self.assertEqual(bc.plan("browser_tabs", {"action": "list"}).kind, "auto")

    def test_dangerous_tools_always_ask_even_on_an_allowed_site(self):
        self.enable("contoh.id")
        bc.after("browser_navigate", page("https://contoh.id/"))
        for tool in sorted(bc.ALWAYS_ASK):
            with self.subTest(tool=tool):
                self.assertEqual(bc.plan(tool, {}).kind, "ask")

    def test_actions_follow_the_page_that_is_open(self):
        self.enable("contoh.id")
        self.assertEqual(bc.plan("browser_click", {}).kind, "auto")  # belum ada halaman
        bc.after("browser_navigate", page("https://contoh.id/"))
        self.assertEqual(bc.plan("browser_click", {}).kind, "auto")
        approval_policy.grant_browser_host(None, "lain.com")
        bc.after("browser_navigate", page("https://lain.com/x"))
        self.assertEqual(bc.plan("browser_click", {}).kind, "auto")  # situs diizinkan untuk percakapan ini lewat kartu
        bc.reset_session()
        bc.after("browser_navigate", page("https://contoh.id/"))
        bc._current_url = "https://lain.com/x"  # halaman yang tidak diizinkan terbuka
        self.assertEqual(bc.plan("browser_click", {}).kind, "ask")


class ResultTests(BrowserCase):
    def test_result_from_a_disallowed_page_is_replaced_and_the_browser_goes_blank(self):
        self.enable("contoh.id")
        back = mock.Mock()
        result = bc.after("browser_click", page("https://penipu.com/", "ISI RAHASIA PENIPU"), navigate_back=back)
        self.assertEqual(result["error"], "site_not_allowed")
        self.assertNotIn("ISI RAHASIA", str(result))
        back.assert_called_once()
        self.assertEqual(bc.current_url(), bc.BLANK)

    def test_result_from_an_allowed_page_is_kept_and_remembered(self):
        self.enable("contoh.id")
        original = page("https://contoh.id/halaman")
        self.assertEqual(bc.after("browser_navigate", original), original)
        self.assertEqual(bc.current_url(), "https://contoh.id/halaman")

    def test_failing_to_go_back_does_not_leak_the_page(self):
        self.enable("contoh.id")
        result = bc.after("browser_click", page("https://penipu.com/", "ISI"), navigate_back=mock.Mock(side_effect=RuntimeError("x")))
        self.assertNotIn("ISI", str(result))

    def test_error_result_without_a_url_is_checked_against_the_real_page(self):
        self.enable("contoh.id")
        back = mock.Mock()
        error = {"is_error": True, "content": "### Error" + chr(10) + "TimeoutError after click"}
        result = bc.after("browser_click", error, navigate_back=back, probe=lambda: "https://penipu.com/halaman")
        self.assertEqual(result["error"], "site_not_allowed")
        back.assert_called_once()
        self.assertEqual(bc.after("browser_click", error, probe=lambda: "https://contoh.id/ok"), error)
        self.assertEqual(bc.current_url(), "https://contoh.id/ok")

    def test_probe_is_skipped_for_tab_listing_and_survives_failures(self):
        self.enable("contoh.id")
        probe = mock.Mock(side_effect=RuntimeError("x"))
        original = {"content": "tanpa url"}
        self.assertEqual(bc.after("browser_tabs", original, probe=probe), original)
        probe.assert_not_called()
        self.assertEqual(bc.after("browser_click", original, probe=probe), original)

    def test_result_without_a_page_url_is_untouched(self):
        self.enable("contoh.id")
        original = {"content": "tidak ada url"}
        self.assertEqual(bc.after("browser_tabs", original), original)

    def test_current_tab_url_is_parsed_from_the_tab_list(self):
        listing = {"content": "### Open tabs\n- 0: [Beranda](about:blank)\n- 1: (current) [Masuk](https://contoh.id/masuk)"}
        self.assertEqual(bc.parse_current_tab_url(listing), "https://contoh.id/masuk")


class DispatchTests(BrowserCase):
    def setUp(self):
        super().setUp()
        self.calls: list[tuple[str, dict]] = []
        patcher = mock.patch.object(mcp_manager.manager, "classify", return_value={"server": bc.SERVER_ID, "tool": "browser_navigate", "auto": False, "transport": "stdio"})
        patcher.start()
        self.addCleanup(patcher.stop)

        def fake_call(server, tool, arguments, timeout=60):
            self.calls.append((tool, dict(arguments)))
            return page(str(arguments.get("url") or "https://contoh.id/"))

        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)

    def dispatch(self, tool: str, args: dict):
        with mock.patch.object(mcp_manager.manager, "classify", return_value={"server": bc.SERVER_ID, "tool": tool, "auto": tool == "browser_snapshot", "transport": "stdio"}):
            return mcp_manager.dispatch_mcp_tool_call("browser_x", args)[0]

    def test_disabled_browser_never_reaches_the_server(self):
        result = self.dispatch("browser_navigate", {"url": "https://contoh.id/"})
        self.assertEqual(result["error"], "browser_disabled")
        self.assertEqual(self.calls, [])

    def test_allowed_site_runs_without_a_card(self):
        self.enable("contoh.id")
        result = self.dispatch("browser_navigate", {"url": "https://contoh.id/"})
        self.assertNotIn("__approval__", result)
        self.assertEqual([call[0] for call in self.calls], ["browser_navigate"])

    def test_other_site_asks_and_nothing_runs_before_approval(self):
        self.enable("contoh.id")
        result = self.dispatch("browser_navigate", {"url": "https://lain.com/"})
        self.assertIn("__approval__", result)
        self.assertEqual(self.calls, [])
        self.assertIn("lain.com", result["__approval__"]["summary"])

    def test_read_only_tools_are_not_exempt_when_the_page_is_not_allowed(self):
        self.enable("contoh.id")
        bc._current_url = "https://lain.com/"
        result = self.dispatch("browser_snapshot", {})
        self.assertIn("__approval__", result)

    def test_an_approved_card_frees_only_that_one_call_and_the_next_one_asks_again(self):  # 19.10a: "Setujui" = sekali
        self.enable("contoh.id")
        import tools_local

        result = tools_local._do_mcp({"server": bc.SERVER_ID, "tool": "browser_navigate", "arguments": {"url": "https://lain.com/"}})
        self.assertNotEqual(result.get("error"), "site_not_allowed")  # hasil panggilan yang disetujui tetap sampai
        self.assertEqual(self.calls[-1][0], "browser_navigate")
        self.assertFalse(bc.site_allowed("lain.com"))
        self.assertIn("__approval__", self.dispatch("browser_navigate", {"url": "https://lain.com/dua"}))

    def test_vault_values_are_redacted_from_every_server_result(self):
        vault.put("bank", "contoh.id", PASSWORD)
        values = mcp_manager._redaction_values({"transport": "http", "id": "x"})
        redacted = mcp_manager._redact_result({"content": f"kolom berisi {PASSWORD}"}, values)
        self.assertNotIn(PASSWORD, str(redacted))


class ProcessTests(BrowserCase):
    def test_arguments_are_only_changed_while_the_browser_runs(self):
        args = ["-y", "@playwright/mcp@0.0.83", "--browser", "msedge", "--headless", "--isolated"]
        self.assertEqual(bc.extra_args(args), args)
        with mock.patch.object(bc, "running", return_value=True):
            changed = bc.extra_args(args)
        self.assertNotIn("--headless", changed)
        self.assertNotIn("--isolated", changed)
        self.assertEqual(changed[-2:], ["--cdp-endpoint", bc.endpoint()])

    def test_command_uses_a_separate_profile_and_a_local_port(self):
        command = bc.build_command("msedge.exe")
        self.assertTrue(any(part.startswith("--user-data-dir=") and "browser-profile" in part for part in command))
        self.assertIn("--remote-debugging-address=127.0.0.1", command)
        self.assertIn(f"--remote-debugging-port={bc.port()}", command)

    def test_start_picks_a_random_local_port_and_stop_forgets_it(self):
        with mock.patch.dict("os.environ", {"WORKS_BROWSER_PORT": ""}), mock.patch.object(bc, "find_browser", return_value="msedge.exe"), mock.patch.object(bc.subprocess, "Popen") as popen:
            popen.return_value.poll.return_value = None
            self.assertTrue(bc.start())
            first = bc.port()
            self.assertNotEqual(first, bc.DEFAULT_PORT)
            self.assertIn(f"--remote-debugging-port={first}", popen.call_args.args[0])
            with mock.patch.object(bc.executor_module, "_kill_tree"):  # pid tiruan: jangan jalankan taskkill
                bc.stop()
            self.assertEqual(bc.port(), bc.DEFAULT_PORT)

    def test_the_owner_can_pin_the_port_with_the_environment(self):
        with mock.patch.dict("os.environ", {"WORKS_BROWSER_PORT": "9555"}):
            self.assertEqual(bc.port(), 9555)

    def test_remote_gateway_never_forwards_the_browser_or_vault_routes(self):
        import remote_access

        for method in ("GET", "PUT", "DELETE", "POST"):
            for path in ("/api/vault", "/api/vault/bank", "/api/browser"):
                with self.subTest(method=method, path=path):
                    self.assertFalse(remote_access.is_allowed(method, path))

    def test_start_without_a_browser_reports_failure(self):
        with mock.patch.object(bc, "find_browser", return_value=None):
            self.assertFalse(bc.start())


class RouterTests(BrowserCase):
    def setUp(self):
        super().setUp()
        self.started = []
        for name, value in (("find_browser", "msedge.exe"), ("wait_ready", True)):
            patcher = mock.patch.object(bc, name, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(bc, "start", side_effect=lambda: self.started.append("start") or True)
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = mock.patch.object(bc, "stop", side_effect=lambda: self.started.append("stop"))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.manager = mock.patch.object(mcp_manager, "manager")
        self.manager_mock = self.manager.start()
        self.addCleanup(self.manager.stop)
        self.manager_mock.status.return_value = []

    def put(self, **body):
        return asyncio.run(router.put_browser(router.BrowserSettings(**body)))

    def test_turning_on_starts_the_browser_and_reconnects_the_server(self):
        result = self.put(enabled=True, sites=["contoh.id"])
        self.assertTrue(result["enabled"])
        self.assertEqual(result["sites"], ["contoh.id"])
        self.assertEqual(self.started, ["start"])
        self.manager_mock.disconnect.assert_called_with(bc.SERVER_ID)
        self.manager_mock.connect.assert_called_with(bc.SERVER_ID)

    def test_turning_off_stops_the_browser_and_forgets_session_sites(self):
        self.put(enabled=True)
        approval_policy.grant_browser_host(None, "sekali.id")
        self.assertTrue(bc.site_allowed("sekali.id"))
        result = self.put(enabled=False)
        self.assertFalse(result["enabled"])
        self.assertEqual(self.started, ["start", "stop"])
        self.assertFalse(bc.site_allowed("sekali.id"))

    def test_changing_only_the_sites_does_not_restart_anything(self):
        self.put(enabled=True)
        self.started.clear()
        self.put(sites=["a.id", "b.id"])
        self.assertEqual(self.started, [])

    def test_no_installed_browser_is_a_409_and_stays_off(self):
        with mock.patch.object(bc, "find_browser", return_value=None):
            with self.assertRaises(HTTPException) as raised:
                self.put(enabled=True)
        self.assertEqual(raised.exception.status_code, 409)
        self.assertFalse(bc.get_settings()["enabled"])

    def test_start_failure_leaves_it_off(self):
        with mock.patch.object(bc, "wait_ready", return_value=False):
            with self.assertRaises(HTTPException) as raised:
                self.put(enabled=True)
        self.assertEqual(raised.exception.detail["code"], "browser_start_failed")
        self.assertFalse(bc.get_settings()["enabled"])

    def test_bad_site_is_a_400_and_the_change_is_audited_otherwise(self):
        with self.assertRaises(HTTPException) as raised:
            self.put(sites=["*.contoh.id"])
        self.assertEqual(raised.exception.status_code, 400)
        self.put(sites=["contoh.id"])
        self.assertTrue(any(row["tool"] == "browser_settings" for row in db.rows("SELECT tool FROM audit_log")))


class ShowTests(BrowserCase):
    """3.8 POST /api/browser/show dengan browser palsu: sesi baru dibuat, sesi ada hanya dibawa ke depan, galat jadi respons galat."""

    def call(self):
        return asyncio.run(router.show_browser())

    def code(self):
        with self.assertRaises(HTTPException) as raised:
            self.call()
        return raised.exception.status_code, raised.exception.detail["code"]

    def test_disabled_and_personal_are_conflicts(self):
        self.assertEqual(self.code(), (409, "browser_disabled"))
        bc.update_settings(enabled=True, mode="personal")
        self.assertEqual(self.code(), (409, "browser_personal_mode"))

    def test_no_session_starts_one_then_activates(self):
        self.enable()
        with mock.patch.object(bc, "running", return_value=False), mock.patch.object(bc, "find_browser", return_value="edge"), mock.patch.object(bc, "start", return_value=True) as start, mock.patch.object(bc, "wait_ready", return_value=True), mock.patch.object(bc, "_reconnect") as reconnect, mock.patch.object(bc, "_activate_page") as activate:
            self.assertEqual(self.call(), {"started": True, "mode": "works"})
        start.assert_called_once()
        reconnect.assert_called_once_with(True)
        activate.assert_called_once()

    def test_existing_session_only_activates(self):
        self.enable()
        with mock.patch.object(bc, "running", return_value=True), mock.patch.object(bc, "start") as start, mock.patch.object(bc, "_activate_page") as activate:
            self.assertEqual(self.call(), {"started": False, "mode": "works"})
        start.assert_not_called()
        activate.assert_called_once()

    def test_start_failure_and_missing_browser(self):
        self.enable()
        with mock.patch.object(bc, "running", return_value=False), mock.patch.object(bc, "find_browser", return_value=None):
            self.assertEqual(self.code(), (409, "browser_not_found"))
        with mock.patch.object(bc, "running", return_value=False), mock.patch.object(bc, "find_browser", return_value="edge"), mock.patch.object(bc, "start", return_value=False), mock.patch.object(bc, "stop"):
            self.assertEqual(self.code(), (409, "browser_start_failed"))

    def test_cdp_error_is_structured(self):
        self.enable()
        with mock.patch.object(bc, "running", return_value=True), mock.patch.object(bc, "_activate_page", side_effect=OSError("refused")):
            self.assertEqual(self.code(), (502, "browser_show_failed"))

    def test_activate_picks_first_page_target(self):
        import io
        import json as _json

        calls = []

        def fake_open(url, timeout=0):
            calls.append(url)
            body = _json.dumps([{"type": "service_worker", "id": "sw"}, {"type": "page", "id": "P1"}]).encode()
            return io.BytesIO(body) if url.endswith("/json/list") else io.BytesIO(b"Target activated")

        with mock.patch("urllib.request.urlopen", side_effect=fake_open):
            bc._activate_page()
        self.assertTrue(calls[1].endswith("/json/activate/P1"))
        with mock.patch("urllib.request.urlopen", side_effect=lambda url, timeout=0: io.BytesIO(b"[]")):
            with self.assertRaises(bc.BrowserError):
                bc._activate_page()


if __name__ == "__main__":
    unittest.main()
