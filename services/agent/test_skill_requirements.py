"""19.3: prasyarat skill (program, env, OS, tool): dibaca dari SKILL.md, dicek di komputer ini, dan menentukan apakah skill ditawarkan ke model."""

import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import curated_catalog
import mcp_manager
import run_context
import skill_requirements as sr
import skills_store as ss
import subagents
import tools_skills as ts
from routers import skills as router
from store import app_settings, db
from store import subagents as subagent_store
from test_skills import write_skill

BIN = "fakebin-xyz"


def run(coro):
    return asyncio.run(coro)


class ParseTests(unittest.TestCase):
    def test_openclaw_requires_and_os_from_a_nested_mapping(self):
        spec = sr.parse({"metadata": {"openclaw": {"requires": {"bins": ["gh", "jq"], "anyBins": ["rg", "grep"], "env": ["GH_TOKEN"], "config": ["browser.enabled"]}, "os": ["darwin", "linux", "win32"]}}})
        self.assertEqual((spec["bins"], spec["any_bins"], spec["env"], spec["config"]), (["gh", "jq"], ["rg", "grep"], ["GH_TOKEN"], ["browser.enabled"]))
        self.assertEqual(spec["os"], ["macos", "linux", "windows"])

    def test_the_same_metadata_given_as_json_text_is_read(self):
        as_text = '{"openclaw": {"requires": {"bins": ["gh"]}, "os": ["darwin"]}}'
        for metadata in (as_text, {"openclaw": '{"requires": {"bins": ["gh"]}, "os": ["darwin"]}'}):
            spec = sr.parse({"metadata": metadata})
            self.assertEqual((spec["bins"], spec["os"]), (["gh"], ["macos"]))

    def test_hermes_platforms_environment_prerequisites_and_tools(self):
        spec = sr.parse(
            {
                "platforms": ["linux", "macos", "windows"],
                "required_environment_variables": [{"name": "NOTION_API_KEY", "prompt": "Key?"}, "EXTRA_VAR"],
                "prerequisites": {"commands": ["pandoc"], "env_vars": ["SOME_TOKEN"]},
                "metadata": {"hermes": {"requires_tools": ["web_search"], "tags": ["x"]}},
            }
        )
        self.assertEqual(spec["os"], ["linux", "macos", "windows"])
        self.assertEqual(spec["env"], ["NOTION_API_KEY", "EXTRA_VAR", "SOME_TOKEN"])
        self.assertEqual((spec["bins"], spec["tools"]), (["pandoc"], ["web_search"]))

    def test_unknown_or_malformed_values_give_an_empty_spec(self):
        for frontmatter in ({}, {"metadata": "bukan json"}, {"metadata": {"openclaw": 5}}, {"metadata": {"openclaw": {"requires": {"bins": 7}}}}, {"platforms": 3}):
            with self.subTest(frontmatter):
                self.assertEqual(sr.parse(frontmatter), sr.empty_spec())

    def test_duplicates_are_removed_and_the_list_is_bounded(self):
        spec = sr.parse({"metadata": {"openclaw": {"requires": {"bins": ["gh", "gh"] + [f"p{n}" for n in range(100)]}}}})
        self.assertEqual(spec["bins"][0], "gh")
        self.assertLessEqual(len(spec["bins"]), sr.MAX_ITEMS)
        self.assertEqual(len(spec["bins"]), len(set(spec["bins"])))


class EvaluateTests(unittest.TestCase):
    def which(self, present):
        return mock.patch.object(sr.shutil, "which", side_effect=lambda name: f"C:/bin/{name}.exe" if name in present else None)

    def test_missing_programs_env_and_other_platforms_are_unmet_with_reasons(self):
        spec = {**sr.empty_spec(), "bins": ["gh", "jq"], "any_bins": ["rg", "grep"], "env": ["WORKS_TEST_VAR_UNSET"], "os": ["macos"]}
        with self.which({"jq"}), mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("WORKS_TEST_VAR_UNSET", None)
            result = sr.evaluate(spec)
        self.assertFalse(result["met"])
        kinds = [(item["kind"], item["name"]) for item in result["unmet"]]
        self.assertEqual(kinds, [("bin", "gh"), ("bin", "rg or grep"), ("env", "WORKS_TEST_VAR_UNSET"), ("os", "macos")])
        gh = result["unmet"][0]
        self.assertIn("not found on PATH", gh["message"])
        self.assertIn("winget install --id GitHub.cli", gh["hint"])

    def test_everything_present_is_met(self):
        spec = {**sr.empty_spec(), "bins": ["gh"], "any_bins": ["rg", "grep"], "env": ["WORKS_TEST_VAR_SET"], "os": ["windows", "linux"]}
        with self.which({"gh", "grep"}), mock.patch.dict(os.environ, {"WORKS_TEST_VAR_SET": "1"}):
            self.assertEqual(sr.evaluate(spec), {"met": True, "unmet": []})
        self.assertEqual(sr.evaluate(sr.empty_spec()), {"met": True, "unmet": []})

    def test_windows_aliases_count_as_windows(self):
        for name in ("windows", "win32", "Win"):
            with self.subTest(name):
                self.assertTrue(sr.evaluate({**sr.empty_spec(), "os": [name, "darwin"]})["met"])

    def test_install_hints_prefer_the_item_then_the_table_then_a_generic_line(self):
        self.assertEqual(sr.hint_for("gh", {"gh": "scoop install gh"}), "scoop install gh")
        self.assertIn("astral-sh.uv", sr.hint_for("uvx"))
        self.assertIn("OpenJS.NodeJS", sr.hint_for("npx.cmd"))
        generic = sr.hint_for("raretool")
        self.assertIn("raretool", generic)
        self.assertNotIn("brew", generic.lower())

    def test_known_works_tools_must_exist_and_foreign_tool_names_are_ignored(self):
        with mock.patch.object(sr, "_tool_names", return_value=frozenset({"run_shell"})):
            missing = sr.evaluate({**sr.empty_spec(), "tools": ["bash", "grep", "terminal"]})
        self.assertEqual([(item["kind"], item["name"]) for item in missing["unmet"]], [("tool", "search_files")])  # "terminal" tidak dikenal Works: tidak menyembunyikan skill

    def test_status_is_cached_for_five_minutes_and_recheck_clears_it(self):
        self.addCleanup(sr.recheck)
        sr.recheck()
        spec = {**sr.empty_spec(), "bins": [BIN]}
        clock = [100.0]
        with mock.patch.object(sr, "_clock", lambda: clock[0]):
            with self.which(set()):
                self.assertFalse(sr.status(spec, key=("s", "h"))["met"])
            with self.which({BIN}):
                self.assertFalse(sr.status(spec, key=("s", "h"))["met"])  # masih cache
                clock[0] += sr.TTL_SECONDS + 1
                self.assertTrue(sr.status(spec, key=("s", "h"))["met"])  # cache kedaluwarsa
            with self.which(set()):
                self.assertTrue(sr.status(spec, key=("s", "h"))["met"])
                sr.recheck()
                self.assertFalse(sr.status(spec, key=("s", "h"))["met"])
        self.assertFalse(sr.status(spec)["met"] is None)  # tanpa key tidak memakai cache


class SkillCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        app_settings.set_outside_access(False)
        self.addCleanup(db.close)
        self.addCleanup(sr.recheck)
        sr.recheck()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.src = self.root / "sumber"
        self.src.mkdir()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)

    def install(self, name="pdf-tools", extra="", **kwargs):
        folder = write_skill(self.src, name=name, extra=extra, **kwargs)
        result = ss.stage(folder, source="folder")
        self.assertTrue(result["ok"], result)
        ss.approve(name)
        return folder

    def which(self, present):
        return mock.patch.object(sr.shutil, "which", side_effect=lambda name: f"C:/bin/{name}.exe" if name in present else None)


class GatingTests(SkillCase):
    NEEDS_BIN = 'metadata: {"openclaw": {"requires": {"bins": ["' + BIN + '"]}}}\n'

    def test_the_spec_is_stored_when_the_skill_is_approved(self):
        self.install(extra=self.NEEDS_BIN)
        self.assertEqual(ss.get("pdf-tools")["requirements"]["bins"], [BIN])

    def test_an_unmet_skill_is_hidden_from_the_prompt_and_from_find_skill(self):
        self.install(extra=self.NEEDS_BIN)
        self.install(name="notes-helper", description="Catatan. Gunakan saat pengguna menyebut catatan.")
        with self.which(set()):
            self.assertEqual([row["name"] for row in ss.model_visible_skills()], ["notes-helper"])
            self.assertNotIn("pdf-tools", ss.prompt_block("pdf"))
            self.assertIn("notes-helper", ss.prompt_block("catatan"))
            self.assertEqual(ss.search("PDF"), [])
        sr.recheck()
        with self.which({BIN}):
            self.assertEqual({row["name"] for row in ss.model_visible_skills()}, {"pdf-tools", "notes-helper"})
            self.assertEqual([hit["name"] for hit in ss.search("PDF")], ["pdf-tools"])

    def test_use_skill_explains_what_is_missing_instead_of_loading_the_instructions(self):
        self.install(extra=self.NEEDS_BIN, files={"references/REF.md": "isi rujukan"})
        with self.which(set()):
            result, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
            by_file, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools", "file": "references/REF.md"})
        self.assertEqual(result["error"], "requirements_unmet")
        self.assertNotIn("instructions", result)
        self.assertEqual(result["unmet"][0]["name"], BIN)
        self.assertIn(BIN, result["message"])
        self.assertIn("winget", result["unmet"][0]["hint"])
        self.assertEqual(by_file["error"], "requirements_unmet")
        sr.recheck()
        with self.which({BIN}):
            loaded, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertIn("Lakukan hal pertama", loaded["instructions"])

    def test_a_macos_only_skill_is_hidden_on_windows_and_a_cross_platform_one_is_not(self):
        self.install(name="apple-notes", extra='metadata: {"openclaw": {"os": ["darwin"]}}\n', description="Catatan Apple. Gunakan saat Apple Notes.")
        self.install(name="portable", extra='metadata: {"openclaw": {"os": ["darwin", "linux", "win32"]}}\n', description="Portabel. Gunakan saat portabel.")
        self.assertEqual([row["name"] for row in ss.model_visible_skills()], ["portable"])
        unmet = ss.requirements_status(ss.get("apple-notes"))["unmet"]
        self.assertEqual((unmet[0]["kind"], unmet[0]["name"]), ("os", "macos"))

    def test_skills_without_requirements_are_unaffected(self):
        self.install()
        with self.which(set()):
            self.assertEqual([row["name"] for row in ss.model_visible_skills()], ["pdf-tools"])

    def test_a_skill_approved_before_19_3_is_read_from_its_folder(self):
        self.install(extra=self.NEEDS_BIN)
        db.execute("UPDATE agent_skills SET requirements = NULL")
        self.assertIsNone(ss.get("pdf-tools")["requirements"])
        with self.which(set()):
            self.assertFalse(ss.requirements_status(ss.get("pdf-tools"))["met"])


class ConnectorTests(SkillCase):
    """26c.4: ``requires.mcp``."""

    NEEDS_MCP = "requires: {mcp: [acme-mail]}\n"

    def servers(self, *connected):
        return mock.patch.object(mcp_manager.manager, "status", return_value=[{"id": name, "connected": True} for name in connected])

    def test_both_frontmatter_forms_are_read(self):
        for frontmatter in ({"requires": {"mcp": ["acme-mail"]}}, {"metadata": {"openclaw": {"requires": {"mcp": "acme-mail"}}}}):
            self.assertEqual(sr.parse(frontmatter)["mcp"], ["acme-mail"])

    def test_a_skill_missing_only_a_connector_is_offered_with_a_tag_until_it_connects(self):
        self.install(extra=self.NEEDS_MCP)
        with self.servers():
            self.assertIn("[needs connect: acme-mail]", ss.prompt_block("pdf"))
            self.assertEqual(ss.search("PDF")[0]["needs_connect"], ["acme-mail"])
            result, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertEqual((result["error"], result["servers"]), ("needs_connection", ["acme-mail"]))
        self.assertIn("request_connection", result["message"])
        self.assertNotIn("instructions", result)
        with self.servers("acme-mail"):  # tanpa recheck: status connector tidak di-cache
            self.assertNotIn("needs connect", ss.prompt_block("pdf"))
            loaded, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertIn("instructions", loaded)

    def test_a_skill_also_missing_a_program_or_on_another_os_stays_hidden(self):
        self.install(extra=self.NEEDS_MCP + GatingTests.NEEDS_BIN)
        self.install(name="apple-mail", extra=self.NEEDS_MCP + 'metadata: {"openclaw": {"os": ["darwin"]}}\n', description="Surat Apple. Gunakan saat surat.")
        self.install(name="env-mail", extra=self.NEEDS_MCP + 'metadata: {"openclaw": {"requires": {"env": ["WORKS_TEST_VAR_UNSET"]}}}\n', description="Surat env. Gunakan saat surat.")
        with self.servers(), self.which(set()):
            self.assertEqual(ss.model_visible_skills(), [])
            result, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertEqual(result["error"], "requirements_unmet")

    def run_helper(self, profile, runner):
        parent = run_context.RunContext(channel="desktop", task_id="parent-1", conversation_id="c1")
        return subagents.run_subagent(profile, "baca surat", parent, runner=runner)

    def test_a_subagent_that_hits_the_missing_connector_passes_needs_connection_to_the_parent(self):
        self.install(extra=self.NEEDS_MCP)
        profile = subagent_store.create_profile("surat", {"name": "Surat", "instruction": "x", "tools": ["use_skill"]})

        def runner(**kwargs):
            kwargs["tool_dispatcher"]("use_skill", {"name": "pdf-tools"})
            yield "Butuh connector surat."

        with self.servers():
            outcome = self.run_helper(profile, runner)
        self.assertEqual(outcome["status"], "needs_connection", outcome)
        self.assertEqual([item["server"] for item in outcome["needs_connection"]], ["acme-mail"])
        self.assertIn("pdf-tools", outcome["needs_connection"][0]["reason"])
        self.assertIn("request_connection", outcome["note"])
        self.assertEqual(outcome["result"], "Butuh connector surat.")
        (row,) = subagent_store.list_runs("parent-1")
        self.assertEqual((row["status"], row["error"]), ("needs_approval", "needs_connection"))

    def test_a_profile_skill_without_its_connector_returns_before_the_model_runs(self):
        self.install(extra=self.NEEDS_MCP)
        profile = subagent_store.create_profile("surat", {"name": "Surat", "instruction": "x", "skills": ["pdf-tools"]})
        runner = mock.Mock()
        with self.servers():
            outcome = self.run_helper(profile, runner)
        self.assertEqual((outcome["status"], outcome["needs_connection"][0]["server"]), ("needs_connection", "acme-mail"))
        runner.assert_not_called()


class RouteTests(SkillCase):
    NEEDS_BIN = GatingTests.NEEDS_BIN

    def test_list_and_get_carry_the_requirement_status_and_content_stays_viewable(self):
        self.install(extra=self.NEEDS_BIN)
        with self.which(set()):
            listed = run(router.list_skills())["skills"][0]
            detail = run(router.get_skill("pdf-tools"))
        self.assertEqual((listed["requirements"]["bins"], listed["requirements_status"]["met"]), ([BIN], False))
        self.assertFalse(detail["requirements_status"]["met"])
        self.assertIn("Lakukan hal pertama", detail["content"]["instructions"])  # pemilik tetap bisa membaca skill yang belum terpenuhi

    def test_recheck_clears_the_cache_and_reports_every_skill(self):
        self.install(extra=self.NEEDS_BIN)
        self.install(name="notes-helper", description="Catatan. Gunakan saat catatan.")
        with self.which(set()):
            self.assertFalse(ss.requirements_status(ss.get("pdf-tools"))["met"])
        with self.which({BIN}):
            self.assertFalse(ss.requirements_status(ss.get("pdf-tools"))["met"])  # masih cache
            report = run(router.recheck_skill_requirements())["skills"]
        self.assertEqual({row["name"]: row["met"] for row in report}, {"notes-helper": True, "pdf-tools": True})


class CatalogViewTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def entry(self, **overrides):
        base = {"id": "alpha", "kind": "skill", "repo": "https://github.com/acme/skills", "path": "skills/alpha", "commit_sha": "a" * 40, "tree_hash": "f" * 64, "license": "MIT", "tier": 1, "windows": "ok"}
        return curated_catalog.validate_entry({**base, **overrides})

    def test_listing_shows_unmet_programs_with_the_item_own_install_hint(self):
        item = self.entry(requires={"bins": [BIN, "gh"]}, install_hints={BIN: "scoop install fakebin"})
        with mock.patch.object(sr.shutil, "which", side_effect=lambda name: "C:/bin/gh.exe" if name == "gh" else None):
            row = curated_catalog.listing([item])[0]
        self.assertEqual([(u["name"], u["hint"]) for u in row["unmet"]], [(BIN, "scoop install fakebin")])

    def test_a_stdio_mcp_item_needs_its_launcher_on_path(self):
        raw = {"id": "g", "kind": "mcp", "repo": "https://github.com/acme/skills", "path": "", "commit_sha": "a" * 40, "license": "MIT", "tier": 1, "windows": "ok", "transport": "stdio", "command": "uvx", "args": ["workspace-mcp==1.2.3"]}
        item = curated_catalog.validate_entry({**raw, "tree_hash": curated_catalog.manifest_hash(raw)})
        with mock.patch.object(sr.shutil, "which", return_value=None):
            row = curated_catalog.listing([item])[0]
        self.assertEqual([u["name"] for u in row["unmet"]], ["uvx"])
        self.assertIn("astral-sh.uv", row["unmet"][0]["hint"])
        with mock.patch.object(sr.shutil, "which", return_value="C:/bin/uvx.exe"):
            self.assertEqual(curated_catalog.listing([item])[0]["unmet"], [])


if __name__ == "__main__":
    unittest.main()
