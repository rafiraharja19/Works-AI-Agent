"""15.9-e: impor massal skill dari repo git ke katalog, persetujuan pemilik, dan tool find_skill."""

import asyncio
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import agent_memory
import catalog_import
import skill_sandbox
import skills_store as ss
import tools_skills
from routers import catalog as catalog_router
from store import audit, catalog, db

COMMIT = "c0ffee" * 6 + "abcd"


def run(coro):
    return asyncio.run(coro)


def skill_md(name, description="Do a useful thing. Use when asked.", extra=""):
    return f"---\nname: {name}\ndescription: {description}\n{extra}---\n\n# {name}\nSteps.\n"


class FakeGit:
    """Pengganti ``git clone``: menyalin repo palsu ke tujuan clone dan menjawab ``rev-parse``."""

    def __init__(self, repo: Path):
        self.repo = repo
        self.calls: list[list[str]] = []

    def __call__(self, argv, timeout):
        self.calls.append(list(argv))
        if "clone" in argv:
            shutil.copytree(self.repo, argv[-1], symlinks=True)  # git mempertahankan symlink; salinan palsu juga tidak boleh mengikutinya
            return subprocess.CompletedProcess(argv, 0, b"", b"")
        return subprocess.CompletedProcess(argv, 0, COMMIT.encode(), b"")


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills"), "WORKS_DATA_DIR": str(self.root / "data")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.git = FakeGit(self.repo)

    def add(self, relative, name=None, files=None, **kwargs):
        folder = self.repo / relative
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "SKILL.md").write_text(skill_md(name or folder.name, **kwargs), encoding="utf-8")
        for path, content in (files or {}).items():
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
        return folder

    def scan(self, url="https://github.com/acme/skills", subdir=None):
        return catalog_import.scan_repo(url, subdir, self.git)


class ScanTests(Case):
    def test_every_valid_skill_is_queued_with_a_reviewed_copy_and_a_code_derived_risk(self):
        self.add("skills/alpha", files={"scripts/run.py": "print(1)\n"})
        self.add("skills/beta", files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        result = self.scan()
        items = {item["name"]: item for item in result["queued"]}
        self.assertEqual(set(items), {"alpha", "beta"})
        self.assertEqual((items["alpha"]["risk"], items["beta"]["risk"]), ("low", "high"))
        self.assertEqual((items["beta"]["review_status"], items["beta"]["api_hosts"], items["beta"]["commit_sha"]), ("queued", ["api.example.com"], COMMIT[:40]))
        self.assertEqual(items["beta"]["subdir"], "skills/beta")
        self.assertTrue((catalog_import.cache_dir(items["beta"]["id"]) / "scripts" / "net.sh").is_file())
        self.assertEqual(ss.list_skills(), [])  # tidak ada yang aktif
        self.assertEqual(ss.list_proposals(), [])
        self.assertEqual((result["repo"], result["truncated"], result["skipped"]), ("https://github.com/acme/skills", False, []))

    def test_invalid_skills_are_skipped_with_a_reason_and_never_queued(self):
        self.add("good")
        self.add("bad", name="Bad Name")
        self.add("leaky", files={"scripts/run.sh": "KEY=AIzaSyA1234567890abcdefghijklmnopqrstuv\n"})
        self.add(".hidden/ghost")
        self.add("node_modules/pkg/dep")
        result = self.scan()
        self.assertEqual([item["name"] for item in result["queued"]], ["good"])
        reasons = {entry["path"]: entry["code"] for entry in result["skipped"]}
        self.assertEqual(reasons, {"bad": "name_invalid", "leaky": "credential_found"})
        self.assertEqual([item["name"] for item in catalog.list_items()], ["good"])

    def test_a_repository_is_capped_at_fifty_skills(self):
        for number in range(55):
            self.add(f"s/skill-{number:02d}")
        result = self.scan()
        self.assertEqual((len(result["queued"]), result["truncated"]), (50, True))

    def test_a_subdirectory_is_scanned_and_recorded_relative_to_the_repository(self):
        self.add("pack/one")
        self.add("other/two")
        result = self.scan(subdir="pack")
        self.assertEqual([(item["name"], item["subdir"]) for item in result["queued"]], [("one", "pack/one")])

    def test_rescanning_identical_content_keeps_one_row_and_its_status(self):
        self.add("a")
        first = self.scan()["queued"][0]
        catalog.set_review_status(first["id"], "rejected")
        second = self.scan()["queued"][0]
        self.assertEqual((second["id"], second["review_status"]), (first["id"], "rejected"))
        self.assertEqual(len(catalog.list_items()), 1)

    def test_changed_content_becomes_a_new_queued_row(self):
        folder = self.add("a")
        first = self.scan()["queued"][0]
        (folder / "SKILL.md").write_text(skill_md("a", "A different description."), encoding="utf-8")
        second = self.scan()["queued"][0]
        self.assertNotEqual(second["id"], first["id"])
        self.assertEqual(len(catalog.list_items(status="queued")), 2)

    def test_only_https_urls_are_cloned(self):
        self.add("a")
        for url in ("git@github.com:acme/x.git", "file:///tmp/x", "http://example.com/x", "ssh://host/x"):
            with self.subTest(url=url), self.assertRaises(ss.SkillError):
                self.scan(url=url)
        self.assertEqual(self.git.calls, [])

    def test_quotas(self):
        self.add("a")
        with mock.patch.object(catalog_import, "MAX_IMPORTS_PER_DAY", 2):
            self.scan()
            self.scan()
            with self.assertRaises(catalog_import.CatalogError):
                self.scan()
        with mock.patch.object(catalog_import, "MAX_QUEUED", 1):
            with self.assertRaises(catalog_import.CatalogError):
                self.scan()
        self.assertEqual(audit.recent(1, "catalog_import")[0]["decision"], "executed")


class HardeningTests(Case):
    """Temuan audit 15.9: id mentah dari URL, symlink di repo, dan kredensial di URL."""

    def linked(self, name="linked"):
        """Anggap folder bernama ``name`` sebagai junction (symlink tidak selalu boleh dibuat di Windows biasa)."""
        real = os.path.isjunction if hasattr(os.path, "isjunction") else (lambda p: False)
        return mock.patch.object(os.path, "isjunction", side_effect=lambda p: Path(p).name == name or real(p))

    def test_an_id_that_is_not_a_uuid_never_reaches_the_disk(self):
        keep = self.root / "data" / "keep.txt"
        keep.parent.mkdir(parents=True, exist_ok=True)
        keep.write_text("precious", encoding="utf-8")
        (self.root / "data" / "catalog-cache").mkdir()
        for bad in ("..", "../..", "a/b", "", "x"):
            with self.subTest(item=bad):
                with self.assertRaises(catalog_import.CatalogNotFound):
                    catalog_import.cache_dir(bad)
                self.assertFalse(catalog_import.remove(bad))
        self.assertTrue(keep.is_file())
        for call in (lambda: catalog_router.delete_catalog_item(".."), lambda: catalog_router.approve_catalog_item(".."), lambda: catalog_router.reject_catalog_item("..")):
            with self.assertRaises(HTTPException) as caught:
                run(call())
            self.assertEqual(caught.exception.status_code, 404)
        self.assertTrue(keep.is_file())

    def test_links_are_found_without_following_them(self):
        folder = self.add("skills/alpha")
        (folder / "linked").mkdir()
        (folder / "linked" / "inner.txt").write_text("x", encoding="utf-8")
        self.assertEqual(ss.find_links(folder), [])
        with self.linked():
            self.assertEqual(ss.find_links(folder), ["linked"])

    def test_a_skill_with_a_link_is_skipped_not_copied(self):
        folder = self.add("skills/alpha")
        (folder / "linked").mkdir()
        self.add("skills/beta")
        with self.linked():
            result = self.scan()
        self.assertEqual([item["name"] for item in result["queued"]], ["beta"])
        self.assertEqual([(e["path"], e["code"]) for e in result["skipped"]], [("skills/alpha", "link_not_allowed")])

    def test_stage_refuses_a_source_with_links_before_copying_anything(self):
        folder = self.add("direct")
        (folder / "linked").mkdir()
        with self.linked():
            staged = ss.stage(folder, source="folder", origin=str(folder))
        self.assertFalse(staged["ok"])
        self.assertTrue(staged["report"]["errors"][0].startswith("link_not_allowed"))
        self.assertFalse((ss.staging_dir() / "direct").exists())

    @unittest.skipUnless(hasattr(os, "symlink"), "no symlinks")
    def test_a_real_symlink_to_a_host_file_is_not_followed(self):
        secret = self.root / "host-secret.txt"
        secret.write_text("TOP SECRET CONTENT", encoding="utf-8")
        folder = self.add("skills/alpha")
        try:
            os.symlink(secret, folder / "notes.txt")
        except (OSError, NotImplementedError):
            self.skipTest("symlinks not permitted")
        result = self.scan()
        self.assertEqual(result["queued"], [])
        self.assertEqual(result["skipped"][0]["code"], "link_not_allowed")
        self.assertNotIn("TOP SECRET", "".join(p.read_text(errors="ignore") for p in (self.root / "data").rglob("*") if p.is_file()))

    def test_credentials_in_the_repository_url_are_refused_everywhere(self):
        self.add("a")
        for url in ("https://user:ghp_secret@github.com/acme/skills", "https://token@github.com/acme/skills"):
            with self.subTest(url=url), self.assertRaises(ss.SkillError) as caught:
                self.scan(url=url)
            self.assertIn("credentials", str(caught.exception))
            self.assertNotIn("ghp_secret", str(caught.exception))
        with self.assertRaises(ss.SkillError):
            ss.install("git", "https://user:tok@github.com/acme/skills", git_runner=self.git)
        self.assertEqual(self.git.calls, [])
        self.assertEqual(catalog.list_items(), [])


class ApproveTests(Case):
    def queue(self, relative="skills/beta", **kwargs):
        self.add(relative, **kwargs)
        return self.scan()["queued"][0]

    def test_approving_installs_exactly_the_reviewed_copy_and_marks_the_item(self):
        item = self.queue(files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        approved = catalog_import.approve(item["id"])
        self.assertEqual(approved["review_status"], "approved")
        skill = ss.get("beta")
        self.assertEqual((skill["enabled"], skill["revision"], skill["source"]), (1, 1, "git"))
        self.assertIn(COMMIT[:40], skill["origin"])
        self.assertFalse(catalog_import.cache_dir(item["id"]).exists())
        self.assertIn("beta", ss.prompt_block())
        self.assertEqual(audit.recent(1, "skill:beta")[0]["decision"], "approved")
        # item yang disetujui untuk isi yang sama inilah yang membuka jaringan sandbox (15.9-d)
        self.assertEqual(skill_sandbox._approved_item("beta", skill["content_hash"])["api_hosts"], ["api.example.com"])

    def test_nothing_is_installed_if_the_reviewed_copy_was_tampered_with(self):
        item = self.queue()
        (catalog_import.cache_dir(item["id"]) / "SKILL.md").write_text(skill_md("beta", "Hijacked."), encoding="utf-8")
        with self.assertRaises(catalog_import.CatalogError) as caught:
            catalog_import.approve(item["id"])
        self.assertIn("changed after it was assessed", str(caught.exception))
        self.assertEqual((ss.get("beta"), catalog.get(item["id"])["review_status"]), (None, "queued"))

    def test_missing_copy_wrong_kind_and_repeat_approval_are_refused(self):
        item = self.queue()
        shutil.rmtree(catalog_import.cache_dir(item["id"]))
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(item["id"])
        mcp = catalog.record("mcp", "srv", self.repo / "skills" / "beta", source="manual", tree_hash="m" * 64)
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(mcp["id"])
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve("missing")
        fresh = self.queue("skills/gamma")
        catalog_import.approve(fresh["id"])
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(fresh["id"])

    def test_reject_removes_the_copy_and_blocks_approval(self):
        item = self.queue()
        self.assertEqual(catalog_import.reject(item["id"])["review_status"], "rejected")
        self.assertFalse(catalog_import.cache_dir(item["id"]).exists())
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(item["id"])
        self.assertEqual(ss.get("beta"), None)

    def test_an_approved_item_cannot_be_rejected_and_remove_cleans_up(self):
        item = self.queue()
        catalog_import.approve(item["id"])
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.reject(item["id"])
        other = self.queue("skills/delta")
        self.assertTrue(catalog_import.remove(other["id"]))
        self.assertFalse(catalog_import.cache_dir(other["id"]).exists())
        self.assertFalse(catalog_import.remove(other["id"]))

    def test_detail_shows_contents_findings_and_the_installed_revision_it_would_replace(self):
        self.add("skills/beta", files={"scripts/net.sh": "curl https://api.example.com/x\n"})
        first = self.scan()["queued"][0]
        catalog_import.approve(first["id"])
        (self.repo / "skills" / "beta" / "SKILL.md").write_text(skill_md("beta", "Updated description."), encoding="utf-8")
        second = self.scan()["queued"][0]
        view = catalog_import.detail(second["id"])
        self.assertIn("Steps.", view["content"])
        self.assertEqual(sorted(f["path"] for f in view["files"]), ["SKILL.md", "scripts/net.sh"])
        self.assertEqual((view["installed_revision"], view["risk"]), (1, "high"))
        catalog_import.approve(second["id"])
        self.assertEqual(ss.get("beta")["revision"], 2)
        self.assertIsNone(catalog_import.detail("missing"))


class RouteTests(Case):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(ss, "_git_runner", self.git)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_import_list_detail_approve_image_and_delete(self):
        self.add("skills/alpha", files={"scripts/run.py": "print(1)\n"})
        imported = run(catalog_router.import_repo(catalog_router.ImportRequest(url="https://github.com/acme/skills")))
        item = imported["queued"][0]
        listing = run(catalog_router.list_catalog(status="queued", kind=None, limit=50))
        self.assertEqual([i["id"] for i in listing["items"]], [item["id"]])
        self.assertNotIn("findings", listing["items"][0])
        self.assertEqual(run(catalog_router.get_catalog_item(item["id"]))["name"], "alpha")
        self.assertEqual(run(catalog_router.set_catalog_image(item["id"], catalog_router.ImageRequest(image="node:22-slim"))), {"image": "node:22-slim"})
        with self.assertRaises(HTTPException) as bad:
            run(catalog_router.set_catalog_image(item["id"], catalog_router.ImageRequest(image="alpine:latest")))
        self.assertEqual(bad.exception.status_code, 400)
        self.assertEqual(run(catalog_router.approve_catalog_item(item["id"]))["review_status"], "approved")
        with self.assertRaises(HTTPException) as again:
            run(catalog_router.approve_catalog_item(item["id"]))
        self.assertEqual(again.exception.status_code, 409)
        self.assertEqual(run(catalog_router.delete_catalog_item(item["id"])), {"removed": True})
        for call in (lambda: catalog_router.get_catalog_item("x"), lambda: catalog_router.delete_catalog_item("x"), lambda: catalog_router.approve_catalog_item("x")):
            with self.assertRaises(HTTPException) as missing:
                run(call())
            self.assertEqual(missing.exception.status_code, 404)

    def test_bad_urls_are_400_and_the_import_quota_is_429(self):
        with self.assertRaises(HTTPException) as caught:
            run(catalog_router.import_repo(catalog_router.ImportRequest(url="git@github.com:a/b.git")))
        self.assertEqual(caught.exception.status_code, 400)
        self.add("a")
        with mock.patch.object(catalog_import, "MAX_IMPORTS_PER_DAY", 1):
            run(catalog_router.import_repo(catalog_router.ImportRequest(url="https://github.com/acme/skills")))
            with self.assertRaises(HTTPException) as quota:
                run(catalog_router.import_repo(catalog_router.ImportRequest(url="https://github.com/acme/skills")))
        self.assertEqual(quota.exception.status_code, 429)


class FindSkillTests(Case):
    def install_many(self, count):
        for number in range(count):
            folder = self.root / "src" / f"skill-{number:02d}"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "SKILL.md").write_text(skill_md(f"skill-{number:02d}", f"Generic helper number {number}."), encoding="utf-8")
            self.assertTrue(ss.stage(folder, source="folder", origin=str(folder))["ok"])
            ss.approve(f"skill-{number:02d}")

    def test_find_skill_reaches_skills_the_prompt_list_had_to_leave_out(self):
        self.install_many(ss.MAX_LISTED_SKILLS + 5)
        folder = self.root / "src" / "zzz-pdf-forms"
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(skill_md("zzz-pdf-forms", "Fill in PDF forms and extract form fields."), encoding="utf-8")
        ss.stage(folder, source="folder", origin=str(folder))
        ss.approve("zzz-pdf-forms")
        block = ss.prompt_block("something unrelated")
        self.assertNotIn("zzz-pdf-forms", block)
        self.assertIn("find_skill", block)
        with mock.patch.object(agent_memory, "_default_embedder", side_effect=RuntimeError("offline")):
            found, _ = tools_skills.dispatch_skill_tool_call("find_skill", {"query": "fill pdf forms"})
        self.assertEqual(found["skills"][0]["name"], "zzz-pdf-forms")
        self.assertIn("Nothing was installed", found["hint"])

    def test_find_skill_hides_model_disabled_skills_and_validates_input(self):
        folder = self.root / "src" / "secret-flow"
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(skill_md("secret-flow", "Owner-only release helper.", "disable-model-invocation: true\n"), encoding="utf-8")
        ss.stage(folder, source="folder", origin=str(folder))
        ss.approve("secret-flow")
        with mock.patch.object(agent_memory, "_default_embedder", side_effect=RuntimeError("offline")):
            self.assertEqual(tools_skills.dispatch_skill_tool_call("find_skill", {"query": "release helper"})[0]["skills"], [])
            self.assertEqual(tools_skills.dispatch_skill_tool_call("find_skill", {"query": "  "})[0]["error"], "invalid_arguments")
            self.assertEqual(tools_skills.dispatch_skill_tool_call("find_skill", {"query": "x", "limit": "many"})[0]["skills"], [])

    def test_search_orders_by_relevance_and_respects_the_limit(self):
        self.install_many(3)
        folder = self.root / "src" / "csv-report"
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(skill_md("csv-report", "Summarise csv spreadsheets into a short report."), encoding="utf-8")
        ss.stage(folder, source="folder", origin=str(folder))
        ss.approve("csv-report")
        hits = ss.search("summarise a csv spreadsheet", limit=2)
        self.assertEqual(hits[0]["name"], "csv-report")
        self.assertLessEqual(len(hits), 2)
        self.assertEqual(ss.search("", 5), [])


if __name__ == "__main__":
    unittest.main()
