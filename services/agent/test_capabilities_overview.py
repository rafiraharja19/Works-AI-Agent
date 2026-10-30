"""Tool ``capabilities_overview``: gambaran kemampuan hanya-baca untuk model utama (tidak untuk subagen), bersih dari rahasia dan jalur, teks pihak ketiga dipotong dan ditandai tidak tepercaya."""

import json
import unittest
from unittest import mock

import capabilities
import run_context
import skills_store as ss
import tool_registry
import tools_capabilities as tc
from store import db
from store import mcp as mcp_store
from store import subagents as sub_store
from test_skills import write_skill


class Case(unittest.TestCase):
    def setUp(self):
        import os
        import tempfile
        from pathlib import Path

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(Path(self.tmp.name) / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)
        sub_store.ensure_defaults()
        token = run_context.set_current(run_context.RunContext(conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def call(self, **args):
        return tc.dispatch_capabilities_tool_call("capabilities_overview", args)[0]


class OverviewTests(Case):
    def test_all_sections_are_present_and_marked_untrusted(self):
        result = self.call()
        self.assertIn("untrusted_notice", result)
        for section in ("tools", "skills", "mcp", "plugins", "subagents", "catalog", "rules"):
            self.assertIn(section, result)
            self.assertNotIn("error", result[section] if isinstance(result[section], dict) else {})

    def test_subagent_limits_and_profiles_are_reported_from_the_real_settings(self):
        sub_store.update_settings({"max_parallel": 4, "max_per_task": 9})
        section = self.call(section="subagents")["subagents"]
        self.assertEqual((section["limits"]["parallel_at_once"], section["limits"]["per_task"]), (4, 9))
        self.assertEqual(section["limits"]["tokens_per_task"], "no limit")
        ids = {profile["id"] for profile in section["profiles"]}
        self.assertTrue({"peneliti", "peringkas"} <= ids)
        researcher = next(profile for profile in section["profiles"] if profile["id"] == "peneliti")
        self.assertIn("web_search", researcher["tools"])

    def test_tools_section_says_which_need_cards_and_which_are_locked_for_subagents(self):
        section = self.call(section="tools")["tools"]
        self.assertIn("run_shell", section["need_approval_card"])
        self.assertIn("write_file", section["need_approval_card"])
        self.assertIn("send_message", section["locked_for_subagents"])
        self.assertIn("capabilities_overview", section["locked_for_subagents"])
        self.assertEqual(section["tier"]["run_shell"], "exec")

    def test_installed_skills_show_status_and_long_descriptions_are_cut(self):
        import os
        from pathlib import Path

        src = Path(self.tmp.name) / "src"
        src.mkdir()
        ss.stage(write_skill(src, name="panjang", description="Deskripsi sangat panjang. " * 40), source="folder")
        ss.approve("panjang")
        skills = self.call(section="skills")["skills"]
        item = next(skill for skill in skills["installed"] if skill["name"] == "panjang")
        self.assertLessEqual(len(item["does"]), tc.TEXT_LIMIT)
        self.assertTrue(item["enabled"])
        self.assertEqual(skills["total"], 1)

    def test_mcp_section_never_exposes_commands_urls_or_env(self):
        mcp_store.add_server("gh", "stdio", command="C:/rahasia/jalur/server.exe", args=["--token", "SANGAT-RAHASIA"], env_refs={"TOKEN": "secret:x"})
        text = json.dumps(self.call(section="mcp"))
        self.assertIn('"id": "gh"', text)
        for leak in ("rahasia/jalur", "SANGAT-RAHASIA", "server.exe", "secret:x", "env_refs"):
            self.assertNotIn(leak, text)

    def test_catalog_section_lists_only_items_the_owner_has_not_installed_and_frames_them_as_suggestions(self):
        catalog = self.call(section="catalog")["catalog"]
        ids = {item["id"] for item in catalog["not_installed_yet"]}
        self.assertIn("hermes-systematic-debugging", ids) if any(i.startswith("hermes-") for i in ids) else None
        self.assertTrue(ids, "daftar katalog bawaan harus terbaca")
        self.assertIn("bukan sebagai sesuatu yang bisa kamu lakukan", catalog["note"])

    def test_invalid_section_is_refused(self):
        self.assertEqual(self.call(section="rahasia")["error"], "invalid_arguments")

    def test_one_broken_section_does_not_break_the_others(self):
        with mock.patch.object(tc, "_skills", side_effect=RuntimeError("rusak")):
            tc.BUILDERS["skills"] = tc._skills
            self.addCleanup(lambda: tc.BUILDERS.__setitem__("skills", tc.__dict__["_skills"]))
            result = tc.overview("all")
        self.assertEqual(result["skills"], {"error": "RuntimeError"})
        self.assertIn("limits", result["subagents"])


class AvailabilityTests(Case):
    def test_subagents_cannot_read_it_and_it_is_locked_in_the_registry(self):
        token = run_context.set_current(run_context.RunContext(conversation_id="c1", subagent=True))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(self.call()["error"], "not_available")
        self.assertIn("capabilities_overview", tool_registry.names(tool_registry.LOCKED))

    def test_the_main_agent_is_offered_the_tool_and_it_changes_nothing(self):
        caps = capabilities.gather("halo")
        names = {declaration.name for tool in caps.tools() for declaration in tool.function_declarations}
        self.assertIn("capabilities_overview", names)
        before = db.scalar("SELECT count(*) FROM audit_log")
        self.call()
        self.assertEqual(db.scalar("SELECT count(*) FROM audit_log"), before)  # hanya baca: tidak menulis apa pun

    def test_incognito_gets_no_extra_tools(self):
        self.assertFalse(capabilities.gather("x", enabled=False).capabilities_overview)


if __name__ == "__main__":
    unittest.main()
