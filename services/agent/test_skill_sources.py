"""15.8-d katalog sumber skill: hanya pemilik yang menambah; pemindaian lewat gerbang yang sama dengan impor repo; tidak ada yang aktif tanpa persetujuan."""

import asyncio
import json
import unittest
from unittest import mock

from fastapi import HTTPException

import catalog_import
import skill_sources
import skills_store as ss
from routers import skill_sources as router
from store import db
from test_catalog_import import Case

URL = "https://github.com/acme/skills"


def run(coro):
    return asyncio.run(coro)


class SourceCase(Case):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(ss, "_git_runner", self.git)
        patcher.start()
        self.addCleanup(patcher.stop)


class ListTests(SourceCase):
    def test_add_normalises_and_lists(self):
        source = skill_sources.add(URL + "/", " skills/ ", "  Acme   skills  ")
        self.assertEqual((source["url"], source["subdir"], source["label"]), (URL, "skills", "Acme skills"))
        self.assertEqual([item["id"] for item in skill_sources.list_sources()], [source["id"]])
        self.assertTrue(skill_sources.add("https://github.com/acme/other")["label"].endswith("acme/other"))

    def test_bad_urls_credentials_and_subdirs_are_refused(self):
        for url in ("http://github.com/acme/skills", "git@github.com:acme/skills.git", "https://user:tok@github.com/acme/skills", "https://github.com", "https://github.com/a/b?x=1", "file:///C:/repo", "", "https://git hub.com/a/b"):
            with self.subTest(url=url):
                with self.assertRaises(skill_sources.SourceError):
                    skill_sources.add(url)
        for subdir in ("../x", "/abs", "C:/x", "a\\b", "a/../b"):
            with self.subTest(subdir=subdir):
                with self.assertRaises(skill_sources.SourceError):
                    skill_sources.add(URL, subdir)

    def test_duplicates_and_the_limit(self):
        skill_sources.add(URL)
        with self.assertRaises(skill_sources.SourceError):
            skill_sources.add(URL)
        skill_sources.add(URL, "other")  # subdir berbeda = sumber berbeda
        for index in range(skill_sources.MAX_SOURCES - 2):
            skill_sources.add(f"https://github.com/acme/repo{index}")
        with self.assertRaises(skill_sources.SourceError):
            skill_sources.add("https://github.com/acme/terlalu-banyak")

    def test_remove_and_audit_without_secrets(self):
        source = skill_sources.add(URL)
        self.assertTrue(skill_sources.remove(source["id"]))
        self.assertFalse(skill_sources.remove(source["id"]))
        self.assertTrue(any(row["tool"] == "skill_source" for row in db.rows("SELECT tool FROM audit_log")))


class RefreshTests(SourceCase):
    def test_refresh_queues_skills_through_the_import_gates_and_installs_nothing(self):
        self.add("skills/alpha", files={"scripts/run.py": "print(1)\n"})
        source = skill_sources.add(URL)
        result = skill_sources.refresh(source["id"])
        self.assertEqual(len(result["scan"]["queued"]), 1)
        self.assertEqual(result["scan"]["queued"][0]["review_status"], "queued")
        self.assertIsNone(ss.get("alpha"))  # belum terpasang
        refreshed = skill_sources.get(source["id"])
        self.assertEqual((refreshed["last_queued"], refreshed["last_skipped"], refreshed["last_error"]), (1, 0, None))
        self.assertTrue(refreshed["last_commit"])
        self.assertIsNotNone(refreshed["last_scanned_at"])

    def test_unchanged_skills_are_not_queued_twice_but_changed_ones_are(self):
        self.add("skills/alpha")
        source = skill_sources.add(URL)
        skill_sources.refresh(source["id"])
        again = skill_sources.refresh(source["id"])
        self.assertEqual(len(again["scan"]["queued"]), 1)  # entri yang sama (hash isi sama), bukan baris baru
        self.assertEqual(len(catalog_import.catalog.list_items(status="queued", limit=50)), 1)
        (self.repo / "skills" / "alpha" / "SKILL.md").write_text("---\nname: alpha\ndescription: Changed upstream.\n---\n\n# Alpha\nNew steps.\n", encoding="utf-8")
        skill_sources.refresh(source["id"])
        self.assertEqual(len(catalog_import.catalog.list_items(status="queued", limit=50)), 2)  # versi baru menunggu tinjauan sendiri

    def test_invalid_and_unsafe_skills_are_skipped_not_queued(self):
        self.add("skills/bad", files={"scripts/x.py": f"KEY = 'AIza{'a' * 35}'\n"})
        source = skill_sources.add(URL)
        result = skill_sources.refresh(source["id"])
        self.assertEqual(len(result["scan"]["queued"]), 0)
        self.assertEqual(len(result["scan"]["skipped"]), 1)

    def test_a_failed_scan_is_recorded_and_reported(self):
        source = skill_sources.add(URL)
        with mock.patch.object(catalog_import, "scan_repo", side_effect=catalog_import.CatalogError("At most 10 repository imports are allowed per 24 hours.")):
            with self.assertRaises(skill_sources.SourceError):
                skill_sources.refresh(source["id"])
        self.assertIn("At most 10", skill_sources.get(source["id"])["last_error"])
        with self.assertRaises(skill_sources.SourceNotFound):
            skill_sources.refresh("tidak-ada")


class RouteTests(SourceCase):
    def test_add_list_refresh_remove_through_the_routes(self):
        self.add("skills/alpha")
        created = run(router.add_source(router.SourceBody(url=URL, subdir=None, label="Acme")))
        listing = run(router.list_sources())
        self.assertEqual([item["id"] for item in listing["sources"]], [created["id"]])
        refreshed = run(router.refresh_source(created["id"]))
        self.assertEqual(len(refreshed["scan"]["queued"]), 1)
        self.assertEqual(run(router.remove_source(created["id"])), {"removed": True})
        for call in (lambda: router.remove_source("x"), lambda: router.refresh_source("x")):
            with self.assertRaises(HTTPException) as missing:
                run(call())
            self.assertEqual(missing.exception.status_code, 404)
        with self.assertRaises(HTTPException) as bad:
            run(router.add_source(router.SourceBody(url="http://x.y/z")))
        self.assertEqual(bad.exception.status_code, 400)

    def test_the_agent_has_no_tool_and_remote_access_has_no_route(self):
        import remote_access
        import tool_registry

        self.assertFalse(any("skill_source" in name for name in tool_registry.all_names()))
        for method in ("GET", "POST", "DELETE"):
            self.assertFalse(remote_access.is_allowed(method, "/api/skill-sources"))
            self.assertFalse(remote_access.is_allowed(method, "/api/skill-sources/abc/refresh"))
        self.assertNotIn("skill_sources", json.dumps(sorted(tool_registry.all_names())))


if __name__ == "__main__":
    unittest.main()
