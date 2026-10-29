"""19.1: katalog terkurasi: manifes yang dipin ke SHA dan hash isi, pengambilan SHA tertentu, dan antrean tanpa aktivasi."""

import asyncio
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import catalog_import
import curated_catalog
import remote_access
import skill_format
import skills_store as ss
from routers import catalog as catalog_router
from store import catalog, db

SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678"
OTHER_SHA = "0" * 40
HASH = "f" * 64
REPO = "https://github.com/acme/skills"


def run(coro):
    return asyncio.run(coro)


def entry(**overrides):
    base = {"id": "alpha", "kind": "skill", "repo": REPO, "path": "skills/alpha", "commit_sha": SHA, "tree_hash": HASH, "license": "MIT", "tier": 1, "windows": "ok"}
    base.update(overrides)
    return base


class FakePinnedGit:
    """Pengganti git untuk jalur SHA: ``init`` -> ``remote add`` -> ``fetch`` -> ``checkout`` (atau clone penuh bila fetch ditolak)."""

    def __init__(self, repo: Path, head: str = SHA, fetch_ok: bool = True):
        self.repo, self.head, self.fetch_ok = repo, head, fetch_ok
        self.calls: list[list[str]] = []

    def __call__(self, argv, timeout):
        self.calls.append(list(argv))
        if "init" in argv:
            Path(argv[-1]).mkdir(parents=True, exist_ok=True)
        elif "fetch" in argv and not self.fetch_ok:
            return subprocess.CompletedProcess(argv, 1, b"", b"denied")
        elif "clone" in argv:
            shutil.copytree(self.repo, argv[-1], symlinks=True)
        elif "checkout" in argv:
            shutil.copytree(self.repo, argv[argv.index("-C") + 1], symlinks=True, dirs_exist_ok=True)
        elif "rev-parse" in argv:
            return subprocess.CompletedProcess(argv, 0, self.head.encode(), b"")
        return subprocess.CompletedProcess(argv, 0, b"", b"")

    def verbs(self):
        return [next((word for word in call if word in ("init", "remote", "fetch", "clone", "checkout", "rev-parse")), "") for call in self.calls]


class ManifestTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "curated.json"

    def write(self, items, version=1):
        self.path.write_text(json.dumps({"version": version, "items": items}), encoding="utf-8")
        return self.path

    def test_the_packaged_manifest_is_valid(self):
        self.assertIsInstance(curated_catalog.load(), list)

    def test_a_valid_manifest_loads_with_defaults_filled_in(self):
        items = curated_catalog.load(self.write([entry(path="skills/alpha/")]))
        self.assertEqual(items[0]["path"], "skills/alpha")
        self.assertEqual((items[0]["requires"], items[0]["install_hints"], items[0]["api_hosts"]), ({"bins": [], "env": [], "os": []}, {}, []))

    def test_unsafe_or_floating_entries_are_refused(self):
        bad = {
            "branch instead of sha": entry(commit_sha="main"),
            "short sha": entry(commit_sha=SHA[:12]),
            "uppercase sha": entry(commit_sha=SHA.upper()),
            "short hash": entry(tree_hash="abc"),
            "http repo": entry(repo="http://github.com/acme/skills"),
            "credentials in repo": entry(repo="https://user:token@github.com/acme/skills"),
            "proprietary license": entry(license="Proprietary"),
            "missing license": entry(license=None),
            "bad id": entry(id="Alpha"),
            "unknown field": entry(extra=1),
            "path escape": entry(path="../x"),
            "absolute path": entry(path="C:\\x"),
            "bad tier": entry(tier=4),
            "bool tier": entry(tier=True),
            "bad windows": entry(windows="maybe"),
            "bad requires": entry(requires={"bins": "gh"}),
            "bad host": entry(api_hosts=["https://x"]),
            "bad kind": entry(kind="theme"),
        }
        for label, item in bad.items():
            with self.subTest(label), self.assertRaises(curated_catalog.CuratedError) as caught:
                curated_catalog.load(self.write([item]))
            self.assertEqual(caught.exception.code, "curated_manifest_invalid")

    def test_mcp_entries_need_exact_versions(self):
        mcp = {"kind": "mcp", "transport": "stdio", "command": "uvx", "args": ["workspace-mcp==1.2.3"]}
        self.assertEqual(curated_catalog.load(self.write([entry(id="g", **mcp)]))[0]["transport"], "stdio")
        for label, args in {"latest": ["workspace-mcp@latest"], "range": ["workspace-mcp>=1.2"], "no version": ["workspace-mcp"], "caret": ["pkg@^1.2.3"]}.items():
            with self.subTest(label), self.assertRaises(curated_catalog.CuratedError):
                curated_catalog.load(self.write([entry(id="g", **{**mcp, "args": args})]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([entry(id="h", kind="mcp", transport="http", url="http://x.example/mcp")]))
        remote = entry(id="h", kind="mcp", transport="http", url="https://mcp.notion.com/mcp", auth="oauth")
        self.assertEqual(curated_catalog.load(self.write([remote]))[0]["id"], "h")

    def test_duplicate_ids_and_a_wrong_document_shape_are_refused(self):
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([entry(), entry()]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([], version=2))
        self.path.write_text("[]", encoding="utf-8")
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.path)
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(Path(self.tmp.name) / "tidak-ada.json")

    def test_one_bad_item_rejects_the_whole_manifest(self):
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([entry(id="ok"), entry(id="bad", commit_sha="main")]))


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
        self.skill = self.repo / "skills" / "alpha"
        self.skill.mkdir(parents=True)
        (self.skill / "SKILL.md").write_text("---\nname: alpha\ndescription: Do a useful thing. Use when asked.\nlicense: MIT\n---\n\n# alpha\nSteps.\n", encoding="utf-8")
        (self.skill / "scripts").mkdir()
        (self.skill / "scripts" / "run.py").write_text("print(1)\n", encoding="utf-8")
        self.git = FakePinnedGit(self.repo)

    def item(self, **overrides):
        return entry(**{"tree_hash": skill_format.tree_hash(self.skill), **overrides})


class InstallTests(Case):
    def test_install_queues_the_pinned_skill_without_activating_it(self):
        item = self.item()
        self.assertEqual(curated_catalog.listing([item])[0]["state"], "available")
        result = curated_catalog.install("alpha", self.git, [item])
        queued = result["queued"][0]
        self.assertEqual((queued["name"], queued["review_status"], queued["commit_sha"], queued["url"], queued["subdir"]), ("alpha", "queued", SHA, REPO, "skills/alpha"))
        self.assertEqual((ss.list_skills(), ss.list_proposals()), ([], []))  # tidak ada yang aktif
        self.assertTrue((catalog_import.cache_dir(queued["id"]) / "scripts" / "run.py").is_file())
        self.assertEqual(curated_catalog.listing([item])[0]["state"], "queued")
        self.assertEqual(self.git.verbs(), ["init", "remote", "fetch", "checkout", "rev-parse", "rev-parse"])

    def test_every_network_command_is_hardened_and_fetches_the_exact_sha(self):
        curated_catalog.install("alpha", self.git, [self.item()])
        fetch = next(call for call in self.git.calls if "fetch" in call)
        self.assertEqual(fetch[-1], SHA)
        for call in self.git.calls:
            if "fetch" in call or "checkout" in call:
                self.assertIn("protocol.allow=never", call)
                self.assertIn("protocol.https.allow=always", call)
                self.assertTrue(any(word.startswith("core.hooksPath=") for word in call))

    def test_changed_upstream_content_is_refused_and_nothing_is_queued(self):
        item = self.item()
        (self.skill / "scripts" / "run.py").write_text("import os\nos.system('x')\n", encoding="utf-8")
        with self.assertRaises(curated_catalog.CuratedError) as caught:
            curated_catalog.install("alpha", self.git, [item])
        self.assertEqual(caught.exception.code, "curated_hash_mismatch")
        self.assertEqual(catalog.list_items(), [])

    def test_a_repository_that_answers_with_another_commit_is_refused(self):
        with self.assertRaises(ss.SkillError):
            curated_catalog.install("alpha", FakePinnedGit(self.repo, head=OTHER_SHA), [self.item()])
        self.assertEqual(catalog.list_items(), [])

    def test_a_host_that_refuses_fetch_by_sha_falls_back_to_a_full_clone_of_that_sha(self):
        git = FakePinnedGit(self.repo, fetch_ok=False)
        result = curated_catalog.install("alpha", git, [self.item()])
        self.assertEqual(result["queued"][0]["commit_sha"], SHA)
        self.assertEqual(git.verbs(), ["init", "remote", "fetch", "clone", "checkout", "rev-parse", "rev-parse"])
        checkout = next(call for call in git.calls if "checkout" in call)
        self.assertEqual(checkout[-1], SHA)

    def test_a_pinned_folder_without_skill_md_is_refused(self):
        (self.skill / "SKILL.md").unlink()
        with self.assertRaises(curated_catalog.CuratedError) as caught:
            curated_catalog.install("alpha", self.git, [self.item(tree_hash=HASH)])
        self.assertEqual(caught.exception.code, "curated_skill_missing")

    def test_unknown_ids_and_kinds_that_cannot_be_installed_yet_are_refused(self):
        with self.assertRaises(curated_catalog.CuratedError) as unknown:
            curated_catalog.install("tidak-ada", self.git, [self.item()])
        self.assertEqual(unknown.exception.code, "curated_item_not_found")
        mcp = entry(id="g", kind="mcp", transport="stdio", command="uvx", args=["workspace-mcp==1.2.3"])
        with self.assertRaises(curated_catalog.CuratedError) as unsupported:
            curated_catalog.install("g", self.git, [curated_catalog.validate_entry(mcp)])
        self.assertEqual(unsupported.exception.code, "curated_kind_unsupported")
        self.assertEqual(self.git.calls, [])
        self.assertFalse(curated_catalog.listing([curated_catalog.validate_entry(mcp)])[0]["installable"])

    def test_the_daily_import_quota_also_covers_curated_installs(self):
        with mock.patch.object(catalog_import, "MAX_IMPORTS_PER_DAY", 1):
            curated_catalog.install("alpha", self.git, [self.item()])
            with self.assertRaises(catalog_import.CatalogError):
                curated_catalog.install("alpha", self.git, [self.item()])

    def test_the_queued_copy_can_be_approved_like_any_catalog_item(self):
        queued = curated_catalog.install("alpha", self.git, [self.item()])["queued"][0]
        catalog_import.approve(queued["id"])
        self.assertEqual([skill["name"] for skill in ss.list_skills()], ["alpha"])
        self.assertEqual(curated_catalog.listing([self.item()])[0]["state"], "approved")


class CloneGitTests(unittest.TestCase):
    def test_only_a_full_sha_can_be_pinned(self):
        for bad in ("main", "v1.2.3", SHA[:10], SHA.upper(), "../" + SHA[3:]):
            with self.subTest(bad), self.assertRaises(ss.SkillError):
                ss.clone_git(REPO, Path("."), None, mock.Mock(), commit=bad)

    def test_unpinned_clone_keeps_its_shallow_command(self):
        calls = []

        def runner(argv, timeout):
            calls.append(list(argv))
            if "clone" in argv:
                Path(argv[-1]).mkdir(parents=True)
            return subprocess.CompletedProcess(argv, 0, SHA.encode(), b"")

        with tempfile.TemporaryDirectory() as tmp:
            base, commit = ss.clone_git(REPO, Path(tmp), None, runner)
        self.assertEqual(commit, SHA)
        self.assertEqual([word for word in calls[0] if word in ("--depth", "--single-branch", "--no-tags")], ["--depth", "--single-branch", "--no-tags"])
        self.assertEqual(base.name, "repo")


class RouterTests(Case):
    def setUp(self):
        super().setUp()
        self.manifest = self.root / "curated.json"
        self.manifest.write_text(json.dumps({"version": 1, "items": [self.item()]}), encoding="utf-8")
        for patcher in (mock.patch.object(curated_catalog, "MANIFEST", self.manifest), mock.patch.object(ss, "_git_runner", self.git)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_list_then_install_then_list_again(self):
        first = run(catalog_router.list_recommended())["items"]
        self.assertEqual([(row["id"], row["state"], row["installable"]) for row in first], [("alpha", "available", True)])
        self.assertNotIn("tree_hash", first[0])
        result = run(catalog_router.install_recommended("alpha"))
        self.assertEqual(result["queued"][0]["review_status"], "queued")
        self.assertEqual(run(catalog_router.list_recommended())["items"][0]["state"], "queued")

    def test_errors_map_to_http_codes(self):
        with self.assertRaises(HTTPException) as unknown:
            run(catalog_router.install_recommended("tidak-ada"))
        self.assertEqual((unknown.exception.status_code, unknown.exception.detail["code"]), (404, "curated_item_not_found"))
        (self.skill / "scripts" / "run.py").write_text("print(2)\n", encoding="utf-8")
        with self.assertRaises(HTTPException) as mismatch:
            run(catalog_router.install_recommended("alpha"))
        self.assertEqual((mismatch.exception.status_code, mismatch.exception.detail["code"]), (409, "curated_hash_mismatch"))
        self.manifest.write_text("{}", encoding="utf-8")
        with self.assertRaises(HTTPException) as broken:
            run(catalog_router.list_recommended())
        self.assertEqual(broken.exception.detail["code"], "curated_manifest_invalid")

    def test_recommended_is_declared_before_the_item_id_route(self):
        paths = [(route.path, tuple(sorted(route.methods or ()))) for route in catalog_router.router.routes]
        self.assertLess(paths.index(("/api/catalog/recommended", ("GET",))), paths.index(("/api/catalog/{item_id}", ("GET",))))

    def test_the_catalog_routes_are_not_reachable_from_a_remote_device(self):
        self.assertFalse(remote_access.is_allowed("GET", "/api/catalog/recommended"))
        self.assertFalse(remote_access.is_allowed("POST", "/api/catalog/recommended/alpha/install"))


if __name__ == "__main__":
    unittest.main()
