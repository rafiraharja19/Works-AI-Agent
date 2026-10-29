"""19.11: anggaran skill subagen (bawaan tanpa batas), peringatan profil, dan ``suggested_profiles`` di katalog kurasi."""

import unittest

import subagents
from store import subagents as sub_store
from test_integration_5_7 import IntegrationCase
from test_skills import write_skill


def long_skill(name: str, size: int) -> str:
    return f"---\nname: {name}\ndescription: Skill panjang untuk uji. Gunakan saat uji anggaran.\n---\n" + ("x" * size)


class SkillBudgetTests(IntegrationCase):
    def install_long(self, size: int = 19_000, name: str = "panjang"):
        src = self.root / "src"
        src.mkdir(exist_ok=True)
        import skills_store as ss

        ss.stage(write_skill(src, name=name, body=long_skill(name, size)), source="folder")
        ss.approve(name)

    def test_default_is_unlimited_and_keeps_the_whole_skill(self):
        self.assertEqual(sub_store.get_settings()["skill_char_budget"], 0)
        self.install_long()
        text = subagents.skill_instructions({"id": "p", "skills": ["panjang"]})
        self.assertGreater(text.count("x"), 18_000)  # lebih dari 6000 lama
        self.assertNotIn(subagents.TRUNCATION_MARK, text)

    def test_budget_truncates_with_a_mark_and_clearing_it_restores_the_skill(self):
        self.install_long()
        sub_store.update_settings({"skill_char_budget": 500})
        text = subagents.skill_instructions({"id": "p", "skills": ["panjang"]})
        self.assertIn(subagents.TRUNCATION_MARK, text)
        self.assertLess(text.count("x"), 600)
        sub_store.update_settings({"skill_char_budget": 0})
        self.assertNotIn(subagents.TRUNCATION_MARK, subagents.skill_instructions({"id": "p", "skills": ["panjang"]}))

    def test_budget_is_shared_across_skills_and_stops_after_it_runs_out(self):
        self.install_long(3000, "satu")
        self.install_long(3000, "dua")
        sub_store.update_settings({"skill_char_budget": 4000})
        text = subagents.skill_instructions({"id": "p", "skills": ["satu", "dua"]})
        self.assertIn("SKILL satu:", text)
        self.assertIn("SKILL dua:", text)
        self.assertEqual(text.count(subagents.TRUNCATION_MARK), 1)

    def test_setting_rejects_negative_values(self):
        with self.assertRaises(sub_store.SubagentConfigError):
            sub_store.update_settings({"skill_char_budget": -1})


class ProfileWarningTests(IntegrationCase):
    def test_missing_skill_and_tool_are_reported(self):
        warnings = subagents.profile_warnings({"id": "p", "skills": ["tidak-ada"], "tools": ["alat-hantu"]})
        codes = {w["code"] for w in warnings}
        self.assertEqual(codes, {"skill_unavailable", "tool_unavailable"})

    def test_healthy_profile_has_no_warnings(self):
        self.install_skill()
        self.assertEqual(subagents.profile_warnings({"id": "p", "skills": ["ringkas-rapat"], "tools": []}), [])

    def test_disabled_skill_is_reported(self):
        import skills_store as ss

        self.install_skill()
        ss.set_enabled("ringkas-rapat", False)
        self.assertEqual([w["code"] for w in subagents.profile_warnings({"id": "p", "skills": ["ringkas-rapat"], "tools": []})], ["skill_unavailable"])


class SuggestedProfilesTests(unittest.TestCase):
    def test_loader_reads_and_validates_suggested_profiles(self):
        import curated_catalog
        from test_curated_catalog import entry

        self.assertEqual(curated_catalog.validate_entry(entry())["suggested_profiles"], [])
        self.assertEqual(curated_catalog.validate_entry(entry(suggested_profiles=["peneliti"]))["suggested_profiles"], ["peneliti"])
        with self.assertRaises(Exception):
            curated_catalog.validate_entry(entry(suggested_profiles=["Bad Id"]))


if __name__ == "__main__":
    unittest.main()
