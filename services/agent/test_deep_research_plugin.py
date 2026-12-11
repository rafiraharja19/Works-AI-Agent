"""Plugin ``plugins/deep-research`` (Fase 32.6, M-45): paket valid, lulus gerbang katalog, dan skill memuat batas serta format yang dijanjikan.

Tanpa jaringan dan tanpa model: yang diuji hanya berkas di repo.
"""

import re
import unittest
from pathlib import Path

import catalog_verify
import plugin_store as ps
import skill_format

PLUGIN = Path(__file__).resolve().parents[2] / "plugins" / "deep-research"
SKILL = PLUGIN / "skills" / "deep-research"


class DeepResearchPluginTests(unittest.TestCase):
    def test_package_is_valid_and_has_one_skill(self):
        info = ps.inspect_plugin(PLUGIN)
        self.assertEqual(info["name"], "deep-research")
        self.assertEqual([s["name"] for s in info["skills"]], ["deep-research"])
        self.assertFalse(info.get("hooks"))
        self.assertFalse(info.get("mcp_servers"))

    def test_catalog_gates_pass(self):
        info = ps.inspect_plugin(PLUGIN)
        report = catalog_verify.verify_plugin_info(info, PLUGIN)
        self.assertTrue(report.passed, report.summary())
        self.assertTrue(report.gates)

    def test_skill_format_valid(self):
        report = skill_format.validate_skill_dir(SKILL, "deep-research")
        self.assertFalse(report.errors, report.errors)

    def test_skill_promises_budget_sources_and_unanswered(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        for needle in ("`web_search`", "`web_extract`", "`delegate`", "Not answered yet", "Searches used"):
            self.assertIn(needle, text)
        self.assertRegex(text, r"At most \d+ `web_search`")
        self.assertTrue(re.search(r"\(\[site name\]\(URL\)\)", text))


if __name__ == "__main__":
    unittest.main()
