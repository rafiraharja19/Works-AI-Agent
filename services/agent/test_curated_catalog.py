"""19.1: katalog terkurasi: manifes yang dipin ke SHA dan hash isi, pengambilan SHA tertentu, dan antrean tanpa aktivasi."""

import re
import asyncio
import json
import os
import shutil
import subprocess
import tempfile
import unittest

import offline_stubs
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import catalog_import
import curated_catalog
import mcp_manager
import plugin_store
import remote_access
import skill_format
import skills_store as ss
from routers import catalog as catalog_router
from store import audit, catalog, db
from store import mcp as mcp_store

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


def mcp_entry(**overrides):
    """Item MCP dengan ``tree_hash`` yang benar (hash definisi server). Nilai ``None`` pada override menghapus field."""
    base = {"id": "g", "kind": "mcp", "repo": REPO, "path": "", "commit_sha": SHA, "tree_hash": HASH, "license": "MIT", "tier": 1, "windows": "ok", "transport": "stdio", "command": "uvx", "args": ["workspace-mcp==1.2.3"]}
    base.update(overrides)
    base = {key: value for key, value in base.items() if value is not None}
    if "tree_hash" not in overrides:
        base["tree_hash"] = curated_catalog.manifest_hash(base)
    return base


class FakePinnedGit:
    """Pengganti git untuk jalur SHA: ``init`` -> ``remote add`` -> ``fetch`` -> ``checkout`` (atau clone penuh bila fetch ditolak)."""

    def __init__(self, repo: Path, head: str = SHA, fetch_ok: bool = True, filter_ok: bool = True):
        self.repo, self.head, self.fetch_ok, self.filter_ok = repo, head, fetch_ok, filter_ok
        self.calls: list[list[str]] = []

    def __call__(self, argv, timeout):
        self.calls.append(list(argv))
        if "init" in argv:
            Path(argv[-1]).mkdir(parents=True, exist_ok=True)
        elif "fetch" in argv and (not self.fetch_ok or ("--filter=blob:none" in argv and not self.filter_ok)):
            return subprocess.CompletedProcess(argv, 1, b"", b"denied")
        elif "clone" in argv:
            shutil.copytree(self.repo, argv[-1], symlinks=True)
        elif "checkout" in argv:
            shutil.copytree(self.repo, argv[argv.index("-C") + 1], symlinks=True, dirs_exist_ok=True)
        elif "rev-parse" in argv:
            return subprocess.CompletedProcess(argv, 0, self.head.encode(), b"")
        return subprocess.CompletedProcess(argv, 0, b"", b"")

    def verbs(self):
        return [next((word for word in call if word in ("init", "remote", "fetch", "clone", "sparse-checkout", "checkout", "rev-parse")), "") for call in self.calls]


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

    def test_the_github_entry_is_pinned_read_only_and_exposes_no_write_tool(self):
        item = curated_catalog.find("github", curated_catalog.load())
        args = item["args"]
        self.assertEqual(item["requires"]["env"], ["GITHUB_PERSONAL_ACCESS_TOKEN"])
        self.assertFalse([a for a in args if "ghp_" in a or "github_pat_" in a])  # token tidak pernah di argumen
        self.assertIn("--read-only", args)
        self.assertIn("GITHUB_READ_ONLY=1", args)
        self.assertIn("--toolsets=pull_requests", args)
        self.assertRegex(args[args.index("stdio") - 1], r"@sha256:[0-9a-f]{64}$")
        self.assertEqual(item["read_tools"], ["list_pull_requests", "pull_request_read"])
        self.assertFalse([t for t in item["read_tools"] if re.search(r"create|update|merge|delete|write|push|add|fork", t)])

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
        self.assertEqual(curated_catalog.load(self.write([mcp_entry()]))[0]["transport"], "stdio")
        for label, args in {"latest": ["workspace-mcp@latest"], "range": ["workspace-mcp>=1.2"], "no version": ["workspace-mcp"], "caret": ["pkg@^1.2.3"]}.items():
            with self.subTest(label), self.assertRaises(curated_catalog.CuratedError):
                curated_catalog.load(self.write([mcp_entry(args=args)]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([mcp_entry(id="h", transport="http", command=None, args=None, url="http://x.example/mcp")]))
        remote = mcp_entry(id="h", transport="http", command=None, args=None, url="https://mcp.notion.com/mcp", auth="oauth")
        self.assertEqual(curated_catalog.load(self.write([remote]))[0]["id"], "h")

    def test_the_mcp_hash_must_match_the_definition_so_a_changed_command_is_noticed(self):
        item = mcp_entry()
        tampered = {**item, "args": ["workspace-mcp==9.9.9"]}  # perintah diubah, hash lama dipertahankan
        with self.assertRaises(curated_catalog.CuratedError) as caught:
            curated_catalog.load(self.write([tampered]))
        self.assertIn(curated_catalog.manifest_hash(tampered), str(caught.exception))
        for field, value in {"env": ["TOKEN"], "hosts": ["evil.example"]}.items():
            changed = {**item, "requires": {"env": value}} if field == "env" else {**item, "api_hosts": value}
            with self.subTest(field), self.assertRaises(curated_catalog.CuratedError):
                curated_catalog.load(self.write([changed]))

    def test_mcp_ids_double_as_server_ids_and_mcp_fields_belong_to_mcp_items_only(self):
        for bad in (mcp_entry(id="x" * 33), mcp_entry(id="g", auth="basic"), mcp_entry(id="g", command="uvx", url="https://x.example/mcp"), mcp_entry(id="g", transport="smtp")):
            with self.subTest(bad.get("id")), self.assertRaises(curated_catalog.CuratedError):
                curated_catalog.load(self.write([bad]))
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.load(self.write([entry(command="uvx")]))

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
        offline_stubs.block(self, "osv")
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
        self.assertEqual(self.git.verbs(), ["init", "remote", "fetch", "sparse-checkout", "checkout", "rev-parse", "rev-parse"])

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
        self.assertEqual(git.verbs(), ["init", "remote", "fetch", "fetch", "clone", "checkout", "rev-parse", "rev-parse"])
        checkout = next(call for call in git.calls if "checkout" in call)
        self.assertEqual(checkout[-1], SHA)

    def test_the_fetch_is_blobless_and_only_the_skill_folder_is_checked_out(self):
        """Cepat (20.x): repo besar tidak diunduh penuh. Fetch tanpa blob lalu sparse-checkout hanya folder skill."""
        curated_catalog.install("alpha", self.git, [self.item()])
        fetch = next(call for call in self.git.calls if "fetch" in call)
        self.assertIn("--filter=blob:none", fetch)
        self.assertIn("--depth", fetch)
        sparse = next(call for call in self.git.calls if "sparse-checkout" in call)
        self.assertEqual(sparse[-1], "skills/alpha")
        self.assertIn("--no-cone", sparse)
        self.assertLess(self.git.verbs().index("sparse-checkout"), self.git.verbs().index("checkout"))  # sebelum blob diambil

    def test_a_host_without_filter_support_falls_back_to_a_plain_shallow_fetch(self):
        git = FakePinnedGit(self.repo, filter_ok=False)
        result = curated_catalog.install("alpha", git, [self.item()])
        self.assertEqual(result["queued"][0]["commit_sha"], SHA)
        fetches = [call for call in git.calls if "fetch" in call]
        self.assertEqual(len(fetches), 2)
        self.assertIn("--filter=blob:none", fetches[0])
        self.assertNotIn("--filter=blob:none", fetches[1])
        self.assertNotIn("clone", git.verbs())  # tidak perlu clone penuh

    def test_a_git_timeout_becomes_a_clean_skill_error_not_a_crash(self):
        import subprocess

        def hang(argv, timeout):
            raise subprocess.TimeoutExpired(argv, timeout)

        with mock.patch("subprocess.run", side_effect=lambda argv, **kw: hang(argv, kw.get("timeout"))):
            result = ss._git_runner(["git", "--version"], 1)
        self.assertEqual(result.returncode, 124)  # bukan TimeoutExpired yang lolos jadi galat 500
        with self.assertRaises(ss.SkillError):
            curated_catalog.install("alpha", lambda argv, timeout: subprocess.CompletedProcess(argv, 124, b"", b"git timed out"), [self.item()])

    def test_a_subdirectory_that_escapes_the_repository_is_refused_before_any_network_call(self):
        calls = []

        def spy(argv, timeout):
            calls.append(argv)
            return __import__("subprocess").CompletedProcess(argv, 0, b"", b"")

        for bad in ("../x", "/etc", "a/../../b"):
            with self.subTest(subdir=bad), self.assertRaises(ss.SkillError):
                ss.clone_git(REPO, self.root / "dest", bad, spy, commit=SHA)
        self.assertEqual(calls, [])

    def test_a_pinned_folder_without_skill_md_is_refused(self):
        (self.skill / "SKILL.md").unlink()
        with self.assertRaises(curated_catalog.CuratedError) as caught:
            curated_catalog.install("alpha", self.git, [self.item(tree_hash=HASH)])
        self.assertEqual(caught.exception.code, "curated_skill_missing")

    def test_unknown_ids_are_refused_before_anything_is_fetched(self):
        with self.assertRaises(curated_catalog.CuratedError) as unknown:
            curated_catalog.install("tidak-ada", self.git, [self.item()])
        self.assertEqual(unknown.exception.code, "curated_item_not_found")
        self.assertEqual(self.git.calls, [])

    def test_there_is_no_daily_limit_by_default(self):
        """Keputusan pemilik 2026-10-30: pasang item sebanyak apa pun per hari, impor repo juga tanpa batas harian."""
        self.assertEqual((catalog_import.MAX_IMPORTS_PER_DAY, catalog_import.CURATED_MAX_PER_DAY), (0, 0))
        for _ in range(25):
            audit.record("catalog_import", "admin", "executed", summary="1 diantrekan, 0 dilewati", actor="user")
            audit.record("catalog_import", "admin", "executed", summary="terkurasi x: 1 diantrekan", actor="user")
        catalog_import.check_quota()
        catalog_import.check_quota(curated=True)
        for index in range(12):
            curated_catalog.install("alpha", self.git, [self.item()])

    def test_the_queue_size_limit_still_applies(self):
        with mock.patch.object(catalog_import, "MAX_QUEUED", 1):
            curated_catalog.install("alpha", self.git, [self.item()])
            with self.assertRaises(catalog_import.CatalogError):
                curated_catalog.install("alpha", self.git, [self.item()])

    def test_curated_installs_have_their_own_generous_daily_cap(self):
        with mock.patch.object(catalog_import, "CURATED_MAX_PER_DAY", 1):
            curated_catalog.install("alpha", self.git, [self.item()])
            with self.assertRaises(catalog_import.CatalogError):
                curated_catalog.install("alpha", self.git, [self.item()])

    def test_curated_installs_do_not_use_up_the_arbitrary_repo_import_allowance(self):
        """Gejala 2026-10-30: memasang 10 item katalog menghabiskan jatah 10 impor repo per hari, dan item ke-11 ditolak."""
        with mock.patch.object(catalog_import, "MAX_IMPORTS_PER_DAY", 1):
            for _ in range(3):
                curated_catalog.install("alpha", self.git, [self.item()])
            catalog_import.check_quota()  # jatah impor repo sembarang masih utuh

    def test_arbitrary_repo_imports_do_not_use_up_the_curated_allowance(self):
        audit.record("catalog_import", "admin", "executed", summary="1 diantrekan, 0 dilewati", actor="user")
        with mock.patch.object(catalog_import, "CURATED_MAX_PER_DAY", 1):
            curated_catalog.install("alpha", self.git, [self.item()])

    def test_the_queued_copy_can_be_approved_like_any_catalog_item(self):
        queued = curated_catalog.install("alpha", self.git, [self.item()])["queued"][0]
        catalog_import.approve(queued["id"])
        self.assertEqual([skill["name"] for skill in ss.list_skills()], ["alpha"])
        self.assertEqual(curated_catalog.listing([self.item()])[0]["state"], "approved")


class McpInstallTests(Case):
    """19.2: server MCP dari katalog: tanpa folder, hash definisi, Approve mendaftarkan server yang dipin (trust=ask)."""

    def install(self, item=None):
        return curated_catalog.install("g", self.git, [curated_catalog.validate_entry(item or mcp_entry())])["queued"][0]

    def test_install_queues_a_medium_risk_definition_and_registers_no_server(self):
        item = curated_catalog.validate_entry(mcp_entry(requires={"env": ["GOOGLE_TOKEN"]}, api_hosts=["gmail.googleapis.com"]))
        queued = curated_catalog.install("g", self.git, [item])["queued"][0]
        self.assertEqual((queued["kind"], queued["name"], queued["review_status"], queued["risk"], queued["license"]), ("mcp", "g", "queued", "medium", "MIT"))
        self.assertEqual((queued["env_names"], queued["api_hosts"], queued["runtimes"]), (["GOOGLE_TOKEN"], ["gmail.googleapis.com"], ["python"]))
        self.assertEqual(queued["summary"], "MCP server over stdio: runs a command on this computer; needs GOOGLE_TOKEN.")  # perintah tidak diulang di ringkasan (L9.6c)
        self.assertNotIn("uvx", queued["summary"])
        self.assertEqual(mcp_store.list_servers(), [])  # belum ada server
        shown = catalog_import.detail(queued["id"])
        self.assertIn('"command": "uvx"', shown["content"])
        self.assertEqual(self.git.calls, [])  # tanpa jaringan
        self.assertEqual(curated_catalog.listing([item])[0]["state"], "queued")

    def test_installing_twice_keeps_one_row(self):
        self.install()
        self.install()
        self.assertEqual(len(catalog.list_items(kind="mcp")), 1)

    def test_approve_registers_the_pinned_server_with_ask_trust_and_connects_it(self):
        queued = self.install()
        with mock.patch.object(mcp_manager.manager, "connect", return_value=True) as connect:
            approved = catalog_import.approve(queued["id"])
        server = mcp_store.get("g")
        self.assertEqual((server["status"], server["trust"], server["transport"], server["command"], server["args"]), ("approved", "ask", "stdio", "uvx", ["workspace-mcp==1.2.3"]))
        self.assertEqual(server["pinned_version"], "1.2.3")
        self.assertTrue(server["pinned_command"])
        connect.assert_called_once_with("g")
        self.assertEqual((approved["review_status"], approved["connected"]), ("approved", True))
        self.assertFalse(catalog_import.cache_dir(queued["id"]).exists())
        self.assertEqual(audit.recent(1, "mcp:g")[0]["decision"], "approved")
        self.assertEqual(curated_catalog.listing([curated_catalog.validate_entry(mcp_entry())])[0]["state"], "approved")

    def test_an_http_oauth_server_registers_with_oauth(self):
        item = mcp_entry(id="notion", transport="http", command=None, args=None, url="https://mcp.notion.com/mcp", auth="oauth")
        queued = curated_catalog.install("notion", self.git, [curated_catalog.validate_entry(item)])["queued"][0]
        with mock.patch.object(mcp_manager.manager, "connect", return_value=False):
            catalog_import.approve(queued["id"])
        server = mcp_store.get("notion")
        self.assertEqual((server["transport"], server["url"], server["auth"], server["trust"]), ("http", "https://mcp.notion.com/mcp", "oauth", "ask"))

    def test_a_definition_changed_after_review_is_refused(self):
        queued = self.install()
        path = catalog_import.cache_dir(queued["id"]) / "mcp.json"
        document = json.loads(path.read_text(encoding="utf-8"))
        document["args"] = ["workspace-mcp==9.9.9"]
        path.write_text(json.dumps(document), encoding="utf-8")
        with self.assertRaises(catalog_import.CatalogError), mock.patch.object(mcp_manager.manager, "connect") as connect:
            catalog_import.approve(queued["id"])
        connect.assert_not_called()
        self.assertEqual(mcp_store.list_servers(), [])

    def test_a_missing_reviewed_definition_or_an_existing_server_blocks_approval(self):
        queued = self.install()
        mcp_store.add_server("g", "stdio", command="uvx", args=["other==1.0.0"])
        with self.assertRaises(catalog_import.CatalogError) as exists:
            catalog_import.approve(queued["id"])
        self.assertIn("already exists", str(exists.exception))
        mcp_store.delete("g")
        (catalog_import.cache_dir(queued["id"]) / "mcp.json").unlink()
        with self.assertRaises(catalog_import.CatalogError):
            catalog_import.approve(queued["id"])

    def test_reject_removes_the_reviewed_definition(self):
        queued = self.install()
        catalog_import.reject(queued["id"])
        self.assertEqual(catalog.get(queued["id"])["review_status"], "rejected")
        self.assertFalse(catalog_import.cache_dir(queued["id"]).exists())

    def test_a_row_needs_either_a_folder_or_a_prepared_scan(self):
        with self.assertRaises(ValueError):
            catalog.record("mcp", "g", None, source="git", tree_hash=HASH)


class PluginInstallTests(Case):
    """19.2: plugin dari katalog masuk antrean usulan plugin (satu-satunya kartu persetujuan); baris Catalog hanya mengikuti."""

    def setUp(self):
        super().setUp()
        self.plugin = self.repo / "plugins" / "notes"
        (self.plugin / ".claude-plugin").mkdir(parents=True)
        (self.plugin / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "notes", "version": "1.0.0", "description": "Paket catatan", "license": "MIT"}), encoding="utf-8")
        skill = self.plugin / "skills" / "note-taker"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text("---\nname: note-taker\ndescription: Take notes. Use when asked.\n---\n\n# note-taker\nSteps.\n", encoding="utf-8")

    def item(self, **overrides):
        return curated_catalog.validate_entry(entry(id="notes", kind="plugin", path="plugins/notes", tree_hash=skill_format.tree_hash(self.plugin), **overrides))

    def test_install_stages_a_proposal_and_activates_nothing(self):
        item = self.item()
        result = curated_catalog.install("notes", self.git, [item])
        queued = result["queued"][0]
        self.assertEqual((queued["kind"], queued["name"], queued["review_status"]), ("plugin", "notes", "queued"))
        self.assertEqual([proposal["name"] for proposal in plugin_store.list_proposals()], ["notes"])
        self.assertEqual((plugin_store.list_plugins(), ss.list_skills(), mcp_store.list_servers()), ([], [], []))
        self.assertIn("Plugins & skills", result["next"])
        self.assertEqual(curated_catalog.listing([item])[0]["state"], "queued")

    def test_the_catalog_cannot_approve_a_plugin_but_follows_the_plugin_decision(self):
        queued = curated_catalog.install("notes", self.git, [self.item()])["queued"][0]
        with self.assertRaises(catalog_import.CatalogError) as caught:
            catalog_import.approve(queued["id"])
        self.assertIn("Plugins & skills", str(caught.exception))
        self.assertEqual(plugin_store.list_plugins(), [])
        plugin_store.approve("notes")
        self.assertEqual(catalog.get(queued["id"])["review_status"], "approved")
        self.assertEqual([plugin["name"] for plugin in plugin_store.list_plugins()], ["notes"])

    def test_rejecting_the_proposal_marks_the_catalog_row_and_rejecting_the_row_drops_the_proposal(self):
        queued = curated_catalog.install("notes", self.git, [self.item()])["queued"][0]
        plugin_store.reject("notes")
        self.assertEqual(catalog.get(queued["id"])["review_status"], "rejected")
        again = curated_catalog.install("notes", self.git, [self.item()])["queued"][0]
        self.assertEqual((again["id"], again["review_status"]), (queued["id"], "queued"))
        catalog_import.reject(queued["id"])
        self.assertEqual((plugin_store.list_proposals(), catalog.get(queued["id"])["review_status"]), ([], "rejected"))

    def test_changed_upstream_content_or_an_invalid_package_is_refused(self):
        item = self.item()
        (self.plugin / "skills" / "note-taker" / "SKILL.md").write_text("---\nname: note-taker\ndescription: Berubah. Use when asked.\n---\n\n# x\n", encoding="utf-8")
        with self.assertRaises(curated_catalog.CuratedError) as mismatch:
            curated_catalog.install("notes", self.git, [item])
        self.assertEqual(mismatch.exception.code, "curated_hash_mismatch")
        shutil.rmtree(self.plugin / ".claude-plugin")
        with self.assertRaises(curated_catalog.CuratedError) as invalid:
            curated_catalog.install("notes", self.git, [self.item()])
        self.assertEqual(invalid.exception.code, "curated_plugin_invalid")
        self.assertEqual((plugin_store.list_proposals(), catalog.list_items()), ([], []))

    def test_an_already_installed_identical_plugin_is_marked_approved(self):
        curated_catalog.install("notes", self.git, [self.item()])
        plugin_store.approve("notes")
        result = curated_catalog.install("notes", self.git, [self.item()])
        self.assertEqual((result["queued"][0]["review_status"], result["next"]), ("approved", None))


class UpdateCheckTests(unittest.TestCase):
    def runner(self, heads):
        calls = []

        def run_git(argv, timeout):
            calls.append(list(argv))
            repo = argv[argv.index("--") + 1]
            if repo not in heads:
                return subprocess.CompletedProcess(argv, 128, b"", b"unreachable")
            return subprocess.CompletedProcess(argv, 0, f"{heads[repo]}\tHEAD\n".encode(), b"")

        run_git.calls = calls
        return run_git

    def test_it_reports_which_pins_are_behind_without_changing_anything(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        items = [curated_catalog.validate_entry(item) for item in (entry(), entry(id="beta"), entry(id="gone", repo="https://github.com/acme/hilang"))]
        run_git = self.runner({REPO: OTHER_SHA})
        report = {row["id"]: row for row in curated_catalog.check_updates(run_git, items)}
        self.assertEqual((report["alpha"]["update_available"], report["alpha"]["upstream_commit"], report["alpha"]["pinned_commit"]), (True, OTHER_SHA, SHA))
        self.assertEqual((report["gone"]["update_available"], report["gone"]["error"]), (False, "unreachable"))
        self.assertEqual(len(run_git.calls), 2)  # satu panggilan per repo, bukan per item
        for call in run_git.calls:
            self.assertIn("ls-remote", call)
            self.assertIn("protocol.allow=never", call)
        self.assertEqual(catalog.list_items(), [])

    def test_a_pin_that_matches_upstream_is_current(self):
        report = curated_catalog.check_updates(self.runner({REPO: SHA}), [curated_catalog.validate_entry(entry())])
        self.assertEqual((report[0]["update_available"], report[0]["error"]), (False, None))

    def test_a_runner_that_raises_is_reported_as_unreachable(self):
        def broken(argv, timeout):
            raise subprocess.TimeoutExpired(argv, timeout)

        report = curated_catalog.check_updates(broken, [curated_catalog.validate_entry(entry())])
        self.assertEqual(report[0]["error"], "unreachable")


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

    def test_check_updates_route_reports_without_installing(self):
        def run_git(argv, timeout):
            return subprocess.CompletedProcess(argv, 0, f"{OTHER_SHA}\tHEAD\n".encode(), b"")

        with mock.patch.object(ss, "_git_runner", run_git):
            items = run(catalog_router.check_recommended_updates())["items"]
        self.assertEqual([(row["id"], row["update_available"]) for row in items], [("alpha", True)])
        self.assertEqual(catalog.list_items(), [])

    def test_approving_an_mcp_item_through_the_route_reports_the_connection(self):
        mcp = curated_catalog.validate_entry(mcp_entry())
        self.manifest.write_text(json.dumps({"version": 1, "items": [mcp]}), encoding="utf-8")
        queued = run(catalog_router.install_recommended("g"))["queued"][0]
        with mock.patch.object(mcp_manager.manager, "connect", return_value=True):
            body = run(catalog_router.approve_catalog_item(queued["id"]))
        self.assertEqual((body["review_status"], body["connected"]), ("approved", True))
        self.assertEqual(mcp_store.get("g")["status"], "approved")

    def test_approving_a_plugin_row_through_the_route_is_refused_with_a_pointer(self):
        plugin = self.repo / "plugins" / "notes"
        (plugin / ".claude-plugin").mkdir(parents=True)
        (plugin / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "notes", "version": "1.0.0", "description": "x", "license": "MIT"}), encoding="utf-8")
        skill = plugin / "skills" / "note-taker"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text("---\nname: note-taker\ndescription: Take notes. Use when asked.\n---\n\n# note-taker\n", encoding="utf-8")
        item = curated_catalog.validate_entry(entry(id="notes", kind="plugin", path="plugins/notes", tree_hash=skill_format.tree_hash(plugin)))
        self.manifest.write_text(json.dumps({"version": 1, "items": [item]}), encoding="utf-8")
        queued = run(catalog_router.install_recommended("notes"))
        self.assertIn("Plugins & skills", queued["next"])
        with self.assertRaises(HTTPException) as caught:
            run(catalog_router.approve_catalog_item(queued["queued"][0]["id"]))
        self.assertEqual(caught.exception.status_code, 409)

    def test_recommended_is_declared_before_the_item_id_route(self):
        paths = [(route.path, tuple(sorted(route.methods or ()))) for route in catalog_router.router.routes]
        self.assertLess(paths.index(("/api/catalog/recommended", ("GET",))), paths.index(("/api/catalog/{item_id}", ("GET",))))

    def test_the_catalog_routes_are_not_reachable_from_a_remote_device(self):
        self.assertFalse(remote_access.is_allowed("GET", "/api/catalog/recommended"))
        self.assertFalse(remote_access.is_allowed("POST", "/api/catalog/recommended/alpha/install"))
        self.assertFalse(remote_access.is_allowed("POST", "/api/catalog/recommended/check-updates"))


if __name__ == "__main__":
    unittest.main()


class CatalogGitPoolTests(unittest.TestCase):
    def test_catalog_git_work_does_not_use_the_main_thread_pool(self):
        """Menekan Install pada banyak item tidak boleh menghabiskan kolam thread utama aplikasi."""
        import asyncio

        from routers import catalog as catalog_router

        seen = []

        def work():
            import threading

            seen.append(threading.current_thread().name)
            return 1

        self.assertEqual(asyncio.run(catalog_router._in_git_pool(work)), 1)
        self.assertTrue(seen[0].startswith("catalog-git"), seen)
        self.assertEqual(catalog_router._GIT_POOL._max_workers, 2)
