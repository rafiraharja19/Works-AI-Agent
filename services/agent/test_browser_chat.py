"""19.10a: browser lewat chat: kebijakan kartu per aksi, izin PER SITUS per percakapan (bukan per tool), tool ``browser_manage`` selalu kartu."""

import unittest
from unittest import mock

import approval_policy
import auto_mode
import browser_control as bc
import job_envelope
import mcp_manager
import plan_mode
import run_context
import secret_store
import smart_approval
import tools_browser
import tools_local as tl
import tools_vault
import vault
from store import audit, db

PAGE = "https://contoh.id/halaman"


def page(url: str) -> dict:
    return {"content": f"### Page\n- Page URL: {url}\n- Page Title: T\n### Snapshot\nisi"}


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        approval_policy.clear_session()
        self.addCleanup(approval_policy.clear_session)
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        self.enter("c1")
        self.calls: list[tuple[str, dict]] = []
        self.page_url = PAGE  # alamat halaman yang dikembalikan server palsu bila panggilan tidak memuat url

        def fake_call(server, tool, arguments, timeout=60):
            self.calls.append((tool, dict(arguments)))
            return page(str(arguments.get("url") or self.page_url))

        for patcher in (mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call), mock.patch.object(bc, "PERSONAL_AVAILABLE", True)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def enter(self, conversation_id="c1", **fields):
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation_id, **fields))
        self.addCleanup(run_context._current.reset, token)

    def settings(self, *sites, mode="works"):
        bc.update_settings(enabled=True, sites=list(sites), mode=mode)

    def open_page(self, url=PAGE):
        bc.after("browser_navigate", page(url))

    def dispatch(self, tool, args):
        with mock.patch.object(mcp_manager.manager, "classify", return_value={"server": bc.SERVER_ID, "tool": tool, "auto": tool == "browser_snapshot", "transport": "stdio"}):
            return mcp_manager.dispatch_mcp_tool_call("browser_x", args)[0]

    def labels(self, result):
        return [option["label"] for option in result["__approval__"]["question"]["questions"][0]["options"]]

    def answer(self, result, *, session=False, approve=True):
        return tl.run_approval(result["__approval__"], approve, remember_for_session=session)


class PolicyTests(Case):
    def test_works_mode_keeps_the_old_behaviour_on_allowed_sites(self):
        self.settings("contoh.id")
        self.open_page()
        for tool in ("browser_click", "browser_type", "browser_snapshot"):
            with self.subTest(tool=tool):
                self.assertEqual(bc.plan(tool, {}).kind, "auto")
        self.assertEqual(bc.plan("browser_navigate", {"url": "https://contoh.id/lain"}).kind, "auto")

    def test_personal_mode_asks_for_every_change_even_on_an_allowed_site(self):
        self.settings("contoh.id", mode="personal")
        self.open_page()
        for tool, args in (
            ("browser_navigate", {"url": "https://contoh.id/lain"}),
            ("browser_click", {"element": "Kirim"}),
            ("browser_type", {"element": "Kolom cari", "text": "halo"}),
            ("browser_fill_form", {"fields": [{"name": "Nama", "value": "Budi"}]}),
            ("browser_select_option", {}),
            ("browser_press_key", {"key": "Enter"}),
            ("browser_hover", {}),
            ("browser_drag", {}),
            ("browser_navigate_back", {}),
            ("browser_close", {}),
            ("browser_tabs", {"action": "close"}),
            ("browser_tabs", {"action": "new", "url": "https://contoh.id/baru"}),
            ("browser_tabs", {"action": "select"}),
            ("browser_tool_belum_dikenal", {}),
        ):
            with self.subTest(tool=tool, args=args):
                self.assertEqual(bc.plan(tool, args).kind, "ask")

    def test_personal_mode_reads_for_free_on_allowed_pages_only(self):
        self.settings("contoh.id", mode="personal")
        self.open_page()
        for tool, args in (("browser_snapshot", {}), ("browser_take_screenshot", {}), ("browser_console_messages", {}), ("browser_tabs", {"action": "list"}), ("browser_wait_for", {})):
            with self.subTest(tool=tool):
                self.assertEqual(bc.plan(tool, args).kind, "auto")
        bc._current_url = "https://lain.com/x"
        self.assertEqual(bc.plan("browser_snapshot", {}).kind, "ask")

    def test_dangerous_tools_always_ask_in_both_modes(self):
        for mode in ("works", "personal"):
            self.settings("contoh.id", mode=mode)
            self.open_page()
            for tool in sorted(bc.ALWAYS_ASK):
                with self.subTest(mode=mode, tool=tool):
                    self.assertEqual(bc.plan(tool, {}).kind, "ask")

    def test_typing_into_a_password_field_is_refused_and_points_to_the_vault(self):
        self.settings("contoh.id")
        self.open_page()
        for tool, args in (
            ("browser_type", {"element": "Password textbox", "text": "rahasia"}),
            ("browser_type", {"element": "Kolom Kata Sandi", "text": "rahasia"}),
            ("browser_fill_form", {"fields": [{"name": "Nama", "value": "Budi"}, {"name": "Password", "value": "x"}]}),
        ):
            with self.subTest(args=args):
                decision = bc.plan(tool, args)
                self.assertEqual((decision.kind, decision.code), ("deny", "use_vault"))
        self.assertEqual(bc.plan("browser_type", {"element": "Kolom cari", "text": "halo"}).kind, "auto")

    def test_the_card_describes_mode_site_action_target_and_text(self):
        self.settings("contoh.id", mode="personal")
        self.open_page()
        text = bc.plan("browser_type", {"element": "Kolom cari", "text": "kopi susu", "submit": True}).message
        for fragment in ("Your browser", "contoh.id", "Type into", "Kolom cari", "kopi susu", "(then Enter)"):
            self.assertIn(fragment, text)

    def test_the_server_id_constant_is_shared_with_the_approval_policy(self):
        self.assertEqual(approval_policy.BROWSER_SERVER_ID, bc.SERVER_ID)


class GrantHostTests(Case):
    def test_navigation_to_an_unknown_site_is_grantable_and_an_allowed_site_is_not(self):
        self.settings("contoh.id")
        self.assertEqual(bc.grant_host_for("browser_navigate", {"url": "https://lain.com/x"}), "lain.com")
        self.assertEqual(bc.grant_host_for("browser_navigate", {"url": "https://contoh.id/x"}), "")
        self.assertEqual(bc.grant_host_for("browser_tabs", {"action": "new", "url": "https://baru.id"}), "baru.id")

    def test_dangerous_tools_and_a_disabled_browser_never_offer_it(self):
        self.assertEqual(bc.grant_host_for("browser_navigate", {"url": "https://lain.com/"}), "")
        self.settings()
        self.open_page("https://lain.com/")
        for tool in sorted(bc.ALWAYS_ASK):
            self.assertEqual(bc.grant_host_for(tool, {}), "")

    def test_page_cards_offer_the_open_host_except_for_changes_in_personal_mode(self):
        self.settings("contoh.id")
        bc._current_url = "https://lain.com/x"
        self.assertEqual(bc.grant_host_for("browser_click", {}), "lain.com")
        self.assertEqual(bc.grant_host_for("browser_snapshot", {}), "lain.com")
        self.settings("contoh.id", mode="personal")
        self.assertEqual(bc.grant_host_for("browser_click", {}), "")
        self.assertEqual(bc.grant_host_for("browser_snapshot", {}), "lain.com")


class CardTests(Case):
    def test_an_unknown_site_card_offers_a_session_allowance_for_that_site_only(self):
        self.settings("contoh.id")
        result = self.dispatch("browser_navigate", {"url": "https://lain.com/"})
        self.assertEqual(self.calls, [])
        self.assertEqual(self.labels(result), [tl.APPROVE_LABEL, tl.SESSION_LABEL, tl.DENY_LABEL])
        description = result["__approval__"]["question"]["questions"][0]["options"][1]["description"]
        self.assertIn("lain.com", description)
        self.assertIn("this conversation", description)

    def test_cards_that_must_always_ask_have_no_session_option(self):
        self.settings("contoh.id")
        self.open_page()
        evaluate = self.dispatch("browser_evaluate", {"function": "() => 1"})
        self.assertEqual(self.labels(evaluate), [tl.APPROVE_LABEL, tl.DENY_LABEL])
        self.settings("contoh.id", mode="personal")
        click = self.dispatch("browser_click", {"element": "Kirim"})
        self.assertEqual(self.labels(click), [tl.APPROVE_LABEL, tl.DENY_LABEL])

    def test_allow_rules_for_the_browser_server_do_not_skip_the_card(self):
        self.settings("contoh.id")
        approval_policy.add_rule("allow", "mcp_call", "playwright-browser:.*")
        result = self.dispatch("browser_navigate", {"url": "https://lain.com/"})
        self.assertIn("__approval__", result)
        self.assertEqual(self.calls, [])


class SessionAllowanceTests(Case):
    def navigate_card(self, url="https://lain.com/"):
        return self.dispatch("browser_navigate", {"url": url})

    def test_choosing_the_session_option_allows_that_site_for_this_conversation_only(self):
        self.settings("contoh.id")
        card = self.navigate_card()
        self.answer(card, session=True)
        self.assertTrue(bc.site_allowed("lain.com"))
        self.assertTrue(bc.site_allowed("www.lain.com"))
        self.assertNotIn("__approval__", self.navigate_card("https://lain.com/dua"))
        self.enter("c2")
        self.assertFalse(bc.site_allowed("lain.com"))
        self.assertIn("__approval__", self.navigate_card())

    def test_it_never_becomes_a_per_tool_allowance_so_other_sites_still_ask(self):
        self.settings("contoh.id")
        self.answer(self.navigate_card(), session=True)
        self.assertIn("__approval__", self.navigate_card("https://ketiga.com/"))
        self.assertNotIn("mcp:playwright-browser:browser_navigate", approval_policy._session.get("c1", set()))
        self.assertEqual(approval_policy.browser_granted_hosts(), ["lain.com"])

    def test_choosing_approve_frees_only_that_call(self):
        self.settings("contoh.id")
        result = self.answer(self.navigate_card())
        self.assertNotEqual(result.get("error"), "site_not_allowed")
        self.assertFalse(bc.site_allowed("lain.com"))
        self.assertIn("__approval__", self.navigate_card())

    def test_a_forged_session_answer_on_a_card_that_never_offered_it_grants_nothing(self):
        self.settings("contoh.id", mode="personal")
        self.open_page()
        click = self.dispatch("browser_click", {"element": "Kirim"})
        self.answer(click, session=True)
        evaluate = self.dispatch("browser_evaluate", {"function": "() => 1"})
        self.answer(evaluate, session=True)
        self.assertEqual(approval_policy.browser_granted_hosts(), [])
        self.assertIn("__approval__", self.dispatch("browser_click", {"element": "Kirim"}))
        self.assertIn("__approval__", self.dispatch("browser_evaluate", {"function": "() => 1"}))

    def test_a_deny_rule_still_beats_a_session_allowance(self):
        self.settings("contoh.id")
        approval_policy.add_rule("deny", "mcp_call", "playwright-browser:browser_navigate")
        result = self.navigate_card()
        self.assertEqual(result["error"], "denied_by_rule")

    def test_turning_the_browser_off_forgets_every_allowance(self):
        self.settings("contoh.id")
        self.answer(self.navigate_card(), session=True)
        bc.update_settings(enabled=False)
        self.assertEqual(approval_policy.browser_granted_hosts(), [])

    def test_a_click_approved_on_a_not_yet_allowed_page_is_not_blanked_but_the_next_one_asks(self):  # temuan audit 2
        self.settings("contoh.id")
        bc._current_url = "https://lain.com/x"
        self.page_url = "https://lain.com/x"  # klik tetap berada di halaman yang sama
        card = self.dispatch("browser_click", {"element": "Tombol"})
        self.assertIn("__approval__", card)
        result = self.answer(card)
        self.assertNotEqual(result.get("error"), "site_not_allowed")
        self.assertIn("__approval__", self.dispatch("browser_click", {"element": "Tombol"}))


class ManageToolTests(Case):
    def setUp(self):
        super().setUp()
        self.started: list[str] = []
        for patcher in (
            mock.patch.object(bc, "start", side_effect=lambda: self.started.append("start") or True),
            mock.patch.object(bc, "wait_ready", return_value=True),
            mock.patch.object(bc, "stop", side_effect=lambda: self.started.append("stop")),
            mock.patch.object(bc, "find_browser", return_value="C:/edge.exe"),
            mock.patch.object(bc, "_reconnect", return_value=True),
            mock.patch.object(bc, "status", wraps=bc.status),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        manager = mock.patch.object(mcp_manager, "manager")
        self.manager = manager.start()
        self.manager.status.return_value = []
        self.addCleanup(manager.stop)

    def call(self, **args):
        return tools_browser.dispatch_browser_tool_call("browser_manage", args)[0]

    def test_status_runs_without_a_card_and_hides_ports_and_paths(self):
        result = self.call(action="status")
        self.assertEqual((result["enabled"], result["mode"], result["allowed_sites"]), (False, "works", []))
        self.assertNotIn("port", result)
        self.assertNotIn("__approval__", result)

    def test_turning_it_on_needs_a_card_and_changes_nothing_until_it_is_approved(self):
        card = self.call(action="enable")
        self.assertIn("__approval__", card)
        self.assertFalse(bc.get_settings()["enabled"])
        self.assertEqual(self.started, [])
        self.assertIn("Works browser", card["__approval__"]["summary"])
        self.assertEqual(self.labels(card), [tl.APPROVE_LABEL, tl.DENY_LABEL])  # tanpa izin sesi
        result = self.answer(card)
        self.assertTrue(result["ok"] and result["enabled"])
        self.assertEqual(self.started, ["start"])
        self.assertEqual(audit.recent(5, "browser_manage")[0]["decision"], "approved")

    def test_a_denied_card_changes_nothing(self):
        card = self.call(action="enable")
        self.assertEqual(self.answer(card, approve=False)["error"], "denied_by_user")
        self.assertFalse(bc.get_settings()["enabled"])

    def test_the_session_choice_cannot_make_it_automatic(self):
        card = self.call(action="enable")
        self.answer(card, session=True)
        bc.update_settings(enabled=False)
        self.assertIn("__approval__", self.call(action="enable"))

    def test_turning_it_off_allowing_and_forgetting_sites_all_use_cards(self):
        self.settings()
        off = self.call(action="disable")
        self.assertIn("__approval__", off)
        allow = self.call(action="allow_site", site="https://Contoh.ID/masuk")
        self.assertEqual(allow["__approval__"]["args"]["site"], "contoh.id")
        self.answer(allow)
        self.assertEqual(bc.get_settings()["sites"], ["contoh.id"])
        forget = self.call(action="forget_site", site="contoh.id")
        self.assertIn("__approval__", forget)
        self.answer(forget)
        self.assertEqual(bc.get_settings()["sites"], [])
        self.answer(off)
        self.assertFalse(bc.get_settings()["enabled"])
        self.assertIn("stop", self.started)

    def test_no_op_requests_do_not_raise_a_card(self):
        self.settings("contoh.id")
        self.assertTrue(self.call(action="enable")["unchanged"])
        self.assertTrue(self.call(action="allow_site", site="contoh.id")["unchanged"])
        self.assertTrue(self.call(action="set_mode", mode="works")["unchanged"])
        self.assertEqual(self.call(action="forget_site", site="lain.com")["error"], "not_found")
        bc.update_settings(enabled=False)
        self.assertTrue(self.call(action="disable")["unchanged"])

    def test_the_daily_profile_mode_is_refused_until_it_exists_and_then_goes_through_a_card(self):
        self.settings()
        with mock.patch.object(bc, "PERSONAL_AVAILABLE", False):
            self.assertEqual(self.call(action="set_mode", mode="personal")["error"], "personal_mode_unavailable")
            self.assertEqual(bc.get_settings()["mode"], "works")
            self.assertEqual(bc.status()["personal_available"], False)
        card = self.call(action="set_mode", mode="personal")
        self.assertIn("__approval__", card)
        self.assertIn("Every change on a page", card["__approval__"]["preview"])
        self.answer(card)
        self.assertEqual(bc.get_settings()["mode"], "personal")

    def test_bad_arguments_are_refused_without_a_card(self):
        for args in ({"action": "hapus"}, {"action": "set_mode", "mode": "x"}, {"action": "allow_site"}, {"action": "allow_site", "site": "*.contoh.id"}, {"action": "enable", "extra": 1}, {}):
            with self.subTest(args=args):
                result = self.call(**args)
                self.assertEqual(result["error"], "invalid_arguments")

    def test_a_missing_browser_is_reported_before_asking(self):
        with mock.patch.object(bc, "find_browser", return_value=None):
            self.assertEqual(self.call(action="enable")["error"], "browser_not_found")

    def test_a_start_failure_leaves_the_browser_off_and_reports_it(self):
        card = self.call(action="enable")
        with mock.patch.object(bc, "start", return_value=False):
            result = self.answer(card)
        self.assertEqual(result["error"], "browser_start_failed")
        self.assertFalse(bc.get_settings()["enabled"])

    def test_a_forged_approval_with_other_arguments_is_refused(self):
        for args in ({"action": "status"}, {"action": "allow_site", "site": "*.x"}, {"action": "enable", "evil": 1}, {}):
            with self.subTest(args=args):
                self.assertEqual(tools_browser.apply(args)["error"], "invalid_approval")

    def test_subagents_cannot_manage_the_browser(self):
        self.enter("c1", subagent=True)
        self.assertEqual(self.call(action="enable")["error"], "not_available")

    def test_plan_mode_blocks_the_changes_but_not_the_status(self):
        with mock.patch.object(plan_mode, "is_active", return_value=True):
            self.assertEqual(plan_mode.blocked("browser_manage", {"action": "enable"})["error"], "plan_mode_blocked")
            self.assertEqual(plan_mode.blocked("browser_manage", {"action": "allow_site", "site": "x.id"})["error"], "plan_mode_blocked")
            self.assertIsNone(plan_mode.blocked("browser_manage", {"action": "status"}))

    def test_it_is_never_automatic_in_auto_mode_envelopes_or_smart_approval(self):
        self.assertNotIn("browser_manage", auto_mode.AUTO_TOOLS)
        self.assertNotIn("browser_manage", job_envelope.ENVELOPE_TOOLS)
        self.assertNotIn("browser_manage", smart_approval.SMART_TOOLS)
        self.assertIn("browser_manage", approval_policy.NO_SESSION_TOOLS)
        self.assertIn("browser_manage", approval_policy.APPROVAL_TOOLS)

    def test_the_dispatcher_routes_it_and_knows_it_has_its_own_card(self):
        from chat_pipeline import helpers

        self.assertTrue(helpers.tool_has_own_approval("browser_manage", {"action": "enable"}))
        self.assertFalse(helpers.tool_has_own_approval("browser_manage", {"action": "status"}))
        result, _ = helpers._dispatch_any_tool_call("browser_manage", {"action": "status"})
        self.assertIn("enabled", result)

    def test_it_is_offered_to_the_main_agent_only(self):
        import capabilities
        import tool_registry

        self.assertIn(tools_browser.BROWSER_TOOL, capabilities.gather("halo").tools())
        self.assertIn("browser_manage", tool_registry.locked_reasons())

    def settings(self, *sites, mode="works"):
        super().settings(*sites, mode=mode)


class VaultRegressionTests(Case):
    def test_vault_fill_with_bad_arguments_returns_a_tuple_instead_of_crashing(self):  # temuan audit 3
        self.settings("contoh.id")
        vault.put("bank", "contoh.id", "Sup3r-Rahasia-42")
        result = tools_vault.dispatch_vault_tool_call("vault_fill", {"name": "bank", "element": "", "target": "x"})
        self.assertEqual(result[0]["error"], "invalid_arguments")
        self.assertIsNone(result[1])


if __name__ == "__main__":
    unittest.main()
