"""Integrasi Fase 5 (jadwal, subagent) dengan Fase 3-7: capabilities membawa delegate, subagent memakai skill, dan migrasi bernomor berurutan."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import capabilities
import skills_store as ss
import subagents
from store import db, migrate
from store import subagents as sub_store
from test_skills import write_skill


class IntegrationCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)
        sub_store.ensure_defaults()

    def install_skill(self, name="ringkas-rapat", description="Meringkas rapat.", extra_files=None):
        src = self.root / "src"
        src.mkdir(exist_ok=True)
        ss.stage(write_skill(src, name=name, description=description, files=extra_files), source="folder")
        ss.approve(name)


class MigrationOrderTests(unittest.TestCase):
    def test_all_migrations_apply_in_order_and_gaps_are_filled(self):
        numbers = [number for number, _ in migrate.migration_files()]
        self.assertEqual(numbers, sorted(numbers))
        self.assertEqual(len(numbers), len(set(numbers)))
        missing = set(range(2, migrate.latest_version() + 1)) - set(numbers)
        # Slot 0085 dicadangkan sementara untuk cabang paralel Fase 31b.1; tetap tolak celah tak terduga lain.
        self.assertTrue(missing <= {85}, f"celah migrasi tak terduga: {sorted(missing)}")

    def test_a_database_that_missed_a_lower_migration_still_gets_it(self):
        import sqlite3

        with tempfile.TemporaryDirectory() as folder:
            partial = Path(folder)
            import shutil

            # Migrasi yang dilewati harus daun (tidak ada migrasi lain yang mengubah tabelnya); 0049 = skill_sources. Bila kelak ada migrasi
            # yang mengubah skill_sources, pilih daun lain. (0037 tidak lagi daun: 0051 mengubah tool_hooks.)
            skipped = 49
            for number, path in migrate.migration_files():
                if number != skipped:
                    shutil.copy(path, partial / path.name)
            conn = sqlite3.connect(":memory:")
            conn.isolation_level = None
            migrate.migrate(conn, partial)  # DB cabang lain: semua selain 0049 terpasang
            latest = migrate.latest_version()
            self.assertEqual(migrate.current_version(conn), latest)
            self.assertIsNone(conn.execute("SELECT name FROM sqlite_master WHERE name = 'skill_sources'").fetchone())
            self.assertEqual(migrate.migrate(conn), latest)  # kode penuh: 0049 diisi, versi tetap
            self.assertIsNotNone(conn.execute("SELECT name FROM sqlite_master WHERE name = 'skill_sources'").fetchone())
            applied = [r[0] for r in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
            expected_applied = [1] + [number for number, _ in migrate.migration_files()]
            self.assertEqual(applied, expected_applied)


class CapabilitiesDelegateTests(IntegrationCase):
    def test_delegate_and_skill_tools_are_offered_together(self):
        names = {d.name for tool in capabilities.gather("riset topik").tools() for d in tool.function_declarations}
        self.assertTrue({"delegate", "use_skill", "propose_skill", "memory_search"} <= names)

    def test_delegate_disappears_inside_a_subagent_and_when_disabled(self):
        import run_context

        token = run_context.set_current(run_context.RunContext(subagent=True))
        try:
            self.assertIsNone(capabilities.gather("x").delegate_tool)
        finally:
            run_context._current.reset(token)
        sub_store.update_settings({"enabled": False})
        self.assertIsNone(capabilities.gather("x").delegate_tool)


class SubagentSkillTests(IntegrationCase):
    def test_use_skill_is_selectable_read_only_but_propose_is_locked(self):
        entries = {item["name"]: item for item in subagents.catalog()}
        self.assertTrue(entries["use_skill"]["selectable"] and entries["use_skill"]["approval"] is False)
        self.assertFalse(entries["propose_skill"]["selectable"])
        self.assertFalse(entries["report_skill_outcome"]["selectable"])
        self.assertIn("use_skill", subagents.parent_ceiling())
        with mock.patch.dict(os.environ, {"AGENT_SKILLS": "off"}):
            self.assertNotIn("use_skill", subagents.parent_ceiling())  # izin subagent tidak melebihi induk

    def test_profile_skills_are_loaded_into_the_subagent_prompt(self):
        self.install_skill()
        profile = {"id": "p", "skills": ["ringkas-rapat", "tidak-ada"]}
        text = subagents.skill_instructions(profile)
        self.assertIn("SKILL ringkas-rapat:", text)
        self.assertIn("Lakukan hal pertama", text)  # isi SKILL.md tanpa frontmatter
        self.assertNotIn("tidak-ada", text)
        self.assertEqual(subagents.skill_instructions({"id": "p", "skills": []}), "")

    def test_tampered_or_disabled_skill_is_not_loaded(self):
        self.install_skill()
        ss.set_enabled("ringkas-rapat", False)
        self.assertEqual(subagents.skill_instructions({"skills": ["ringkas-rapat"]}), "")
        ss.set_enabled("ringkas-rapat", True)
        (ss.skills_dir() / "ringkas-rapat" / "SKILL.md").write_text("---\nname: ringkas-rapat\ndescription: x\n---\ndisusupi\n", encoding="utf-8")
        self.assertEqual(subagents.skill_instructions({"skills": ["ringkas-rapat"]}), "")

    def test_run_subagent_passes_skill_text_in_system_instruction_without_extra_permissions(self):
        self.install_skill()
        seen = {}

        def runner(**kwargs):
            seen.update(kwargs)
            yield "hasil"

        profile = sub_store.get_profile("peneliti")
        sub_store.update_profile("peneliti", {"skills": ["ringkas-rapat"], "tools": ["web_search", "use_skill"]})
        import run_context

        outcome = subagents.run_subagent(sub_store.get_profile("peneliti"), "ringkas ini", run_context.RunContext(task_id="t1"), runner)
        self.assertEqual(outcome["status"], "completed")
        self.assertIn("SKILL ringkas-rapat:", seen["system_instruction"])
        declared = {d.name for tool in seen["tools"] for d in tool.function_declarations}
        self.assertEqual(declared & {"write_file", "run_shell", "delegate", "propose_skill"}, set())
        self.assertIsNotNone(profile)


if __name__ == "__main__":
    unittest.main()
