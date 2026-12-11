"""Fase 21.6-6c (D2-21..D2-30, D2-37..D2-40): runner migrasi yang ketat, impor katalog yang tidak menimpa/mengulang, manifes terkurasi yang tahan bentuk aneh."""

import os
import sqlite3
import tempfile
import unittest

import offline_stubs
from pathlib import Path
from unittest import mock

import catalog_import
import curated_catalog
import mcp_manager
import skill_format
import skills_store
from store import catalog, db, migrate
from store import mcp as mcp_store
from test_catalog_import import skill_md
from test_curated_catalog import REPO, SHA, entry, mcp_entry
from test_plugins import make_plugin


class MigrateCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name) / "migrations"
        self.dir.mkdir()


class MigrateTests(MigrateCase):
    def test_a_sql_file_with_an_unrecognised_name_is_an_error_not_silently_skipped(self):  # D2-37
        (self.dir / "0002_ok.sql").write_text("CREATE TABLE a (x);", encoding="utf-8")
        for bad in ("0003-dash.sql", "0003_Upper.sql", "003_short.sql", "0003_.sql"):
            with self.subTest(name=bad):
                path = self.dir / bad
                path.write_text("CREATE TABLE b (x);", encoding="utf-8")
                with self.assertRaisesRegex(RuntimeError, "(?i)migrasi"):
                    migrate.migration_files(self.dir)
                path.unlink()

    def test_non_sql_files_are_ignored(self):
        (self.dir / "0002_ok.sql").write_text("CREATE TABLE a (x);", encoding="utf-8")
        (self.dir / "README.md").write_text("catatan", encoding="utf-8")
        self.assertEqual([number for number, _ in migrate.migration_files(self.dir)], [2])

    def test_the_real_migrations_folder_is_valid(self):
        self.assertGreater(len(migrate.migration_files()), 10)

    def test_a_utf8_bom_is_tolerated(self):  # D2-40
        (self.dir / "0002_bom.sql").write_bytes(b"\xef\xbb\xbfCREATE TABLE bom (x INTEGER);")
        conn = sqlite3.connect(":memory:")
        self.addCleanup(conn.close)
        self.assertEqual(migrate.migrate(conn, self.dir), 2)
        self.assertEqual(conn.execute("SELECT count(*) FROM bom").fetchone()[0], 0)

    def test_a_database_without_the_migrations_table_is_upgraded(self):  # D2-39
        (self.dir / "0002_a.sql").write_text("CREATE TABLE a (x);", encoding="utf-8")
        conn = sqlite3.connect(":memory:")
        self.addCleanup(conn.close)
        conn.execute("PRAGMA user_version = 1")
        self.assertEqual(migrate.migrate(conn, self.dir), 2)

    def test_a_migration_applied_by_another_process_in_between_is_skipped(self):  # D2-38
        (self.dir / "0002_a.sql").write_text("CREATE TABLE t (x);", encoding="utf-8")
        file = Path(self.tmp.name) / "shared.db"
        first, other = sqlite3.connect(file), sqlite3.connect(file)
        self.addCleanup(first.close)
        self.addCleanup(other.close)
        migrate.migrate(first, self.dir)  # skema dasar + 0002 oleh proses pertama
        first.execute("DROP TABLE t")
        first.execute("DELETE FROM schema_migrations WHERE version = 2")
        first.execute("PRAGMA user_version = 1")
        first.commit()
        real = migrate._apply
        calls = {"n": 0}

        def racing(conn, version, name, script, user_version=None):
            calls["n"] += 1
            if calls["n"] == 1:
                real(other, version, name, script, user_version)  # proses lain menerapkannya lebih dulu
            return real(conn, version, name, script, user_version)

        with mock.patch.object(migrate, "_apply", side_effect=racing):
            self.assertEqual(migrate.migrate(first, self.dir), 2)


class CatalogCase(unittest.TestCase):
    def setUp(self):
        offline_stubs.block(self, "osv")
        import tempfile as tf

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tf.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills"), "WORKS_DATA_DIR": str(self.root / "data")})
        patcher.start()
        self.addCleanup(patcher.stop)

    def skill_dir(self, base, name):
        folder = base / name
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(skill_md(name), encoding="utf-8")
        return folder


class SameOriginTests(CatalogCase):
    def test_missing_hashes_are_not_a_match(self):  # D2-21
        self.assertFalse(catalog_import._same_origin({"name": "alpha", "content_hash": None, "origin": ""}, {"tree_hash": "abc", "installed_hash": None, "url": None}))

    def test_a_skill_with_the_same_name_from_another_folder_of_the_same_repo_is_not_an_update(self):
        folder = self.skill_dir(self.root / "src", "alpha")
        row = catalog.record("skill", "alpha", folder, source="git", url=REPO, subdir="skills/a", commit_sha=SHA, tree_hash=skill_format.tree_hash(folder))
        catalog.set_review_status(row["id"], "approved")
        existing = {"name": "alpha", "content_hash": "zz", "origin": f"{REPO}@{SHA}"}
        other_folder = {"name": "alpha", "url": REPO, "subdir": "skills/b", "tree_hash": "h2", "installed_hash": None}
        same_folder = {"name": "alpha", "url": REPO, "subdir": "skills/a", "tree_hash": "h3", "installed_hash": None}
        self.assertFalse(catalog_import._same_origin(existing, other_folder))
        self.assertTrue(catalog_import._same_origin(existing, same_folder))


class QueueTests(CatalogCase):
    def queue(self, base):
        return catalog_import.queue_skill_folders(base, self.root / "scratch", source="git", url=REPO, subdir=None, commit=SHA)

    def test_a_rescan_reports_the_real_status_of_an_item_that_was_already_decided(self):  # D2-24
        base = self.root / "repo"
        self.skill_dir(base, "alpha")
        queued, _, _ = self.queue(base)
        catalog.set_review_status(queued[0]["id"], "approved")
        again, _, _ = self.queue(base)
        self.assertEqual([item["review_status"] for item in again], ["approved"])
        self.assertEqual(len(catalog.list_items()), 1)

    def test_a_partial_cache_folder_is_repaired_on_the_next_queue(self):
        base = self.root / "repo"
        self.skill_dir(base, "alpha")
        queued, _, _ = self.queue(base)
        cache = catalog_import.cache_dir(queued[0]["id"])
        (cache / "SKILL.md").unlink()
        self.queue(base)
        self.assertTrue((cache / "SKILL.md").is_file())

    def test_the_queue_limit_is_enforced_while_queueing_many(self):  # D2-30
        base = self.root / "repo"
        for name in ("alpha", "beta", "gamma"):
            self.skill_dir(base, name)
        with mock.patch.object(catalog_import, "MAX_QUEUED", 2):
            queued, skipped, _ = self.queue(base)
        self.assertEqual(len(queued), 2)
        self.assertIn("queue_full", [item["code"] for item in skipped])


class McpApprovalTests(CatalogCase):
    def queued_server(self):
        item = curated_catalog._install_mcp(curated_catalog.validate_entry(mcp_entry(id="docs", command="npx", args=["-y", "docs-mcp@1.2.3"])))["queued"][0]
        return item["id"]

    def test_a_definition_without_an_id_is_a_catalog_error(self):  # D2-22
        item_id = self.queued_server()
        path = catalog_import.cache_dir(item_id) / "mcp.json"
        import json

        definition = json.loads(path.read_text(encoding="utf-8"))
        definition.pop("id")
        path.write_text(json.dumps(definition), encoding="utf-8")
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(item_id)

    def test_a_failure_after_registering_removes_the_server_again(self):
        item_id = self.queued_server()
        with mock.patch.object(mcp_manager.manager, "connect", side_effect=RuntimeError("tidak bisa tersambung")):
            with self.assertRaises(RuntimeError):
                catalog_import.approve(item_id)
        self.assertIsNone(mcp_store.get("docs"))
        self.assertEqual(catalog.get(item_id)["review_status"], "queued")
        self.assertEqual(catalog_import.approve(item_id, connect=False)["review_status"], "approved")  # bisa dicoba lagi

    def test_the_approval_runs_under_a_lock(self):  # D2-23
        item_id = self.queued_server()
        seen = {}

        def spy(server_id):
            seen["free"] = catalog_import._approve_lock.acquire(blocking=False)
            if seen["free"]:
                catalog_import._approve_lock.release()
            return True

        with mock.patch.object(mcp_manager.manager, "connect", side_effect=spy):
            catalog_import.approve(item_id)
        self.assertFalse(seen["free"])


class CuratedValidationTests(CatalogCase):
    def test_a_list_license_is_a_manifest_error_not_a_type_error(self):  # D2-25
        for field, value in (("license", ["MIT"]), ("license", {"a": 1}), ("tier", [1]), ("windows", ["ok"]), ("kind", ["skill"])):
            with self.subTest(field=field):
                with self.assertRaises(curated_catalog.CuratedError):
                    curated_catalog.validate_entry(entry(**{field: value}))

    def test_reviewed_read_tools_never_raises_on_a_broken_manifest(self):
        with mock.patch.object(curated_catalog, "load", side_effect=TypeError("rusak")):
            curated_catalog._manifest_cache.update({"mtime": None, "entries": []})
            self.assertIsNone(curated_catalog.reviewed_read_tools({"id": "x", "transport": "stdio"}))

    def test_credentials_in_an_http_url_are_refused_and_the_host_is_the_real_one(self):  # D2-26
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.validate_entry(mcp_entry(id="web", transport="http", command=None, args=None, url="https://good.com:x@evil.com/mcp"))
        self.assertEqual(curated_catalog._url_host("https://good.com:x@evil.com/mcp"), "evil.com")
        self.assertEqual(curated_catalog._url_host("https://API.Example.com:8443/x"), "api.example.com")

    def test_launcher_pin_is_checked_on_the_package_not_on_any_argument(self):  # D2-27
        curated_catalog.validate_entry(mcp_entry(id="ok1", command="npx.exe", args=["-y", "docs-mcp@1.2.3"]))
        curated_catalog.validate_entry(mcp_entry(id="ok2", command="npx", args=["-y", "docs-mcp@1.2.3", "--root=~/data"]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.validate_entry(mcp_entry(id="bad1", command="npx.exe", args=["-y", "docs-mcp"]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.validate_entry(mcp_entry(id="bad2", command="npx", args=["-y", "docs-mcp", "--tag=x@1.2.3"]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.validate_entry(mcp_entry(id="bad3", command="npx", args=["-y", "docs-mcp@latest"]))

    def test_install_as_is_not_applied_when_a_folder_holds_several_skills(self):  # D2-28
        pinned = self.skill_dir(self.root / "pin", "alpha")
        spec = entry(install_as="pilihan-saya", tree_hash=skill_format.tree_hash(pinned))
        queued = [{"id": "i1", "name": "alpha"}, {"id": "i2", "name": "beta"}]
        with mock.patch.object(skills_store, "clone_git", return_value=(pinned, SHA)), \
                mock.patch.object(catalog_import, "queue_skill_folders", return_value=(queued, [], False)), \
                mock.patch.object(curated_catalog.catalog, "set_install") as set_install:
            curated_catalog._install_skill(spec, None)
        set_install.assert_not_called()


if __name__ == "__main__":
    unittest.main()
