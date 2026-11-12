"""Fase 11: plugin sebagai paket. Tidak ada yang aktif tanpa persetujuan; kode plugin tidak berjalan di proses agent."""

import asyncio
import json
import os
import re
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import plugin_store as ps
import remote_access
from routers import plugins as router
from store import audit, db
from store import mcp as mcp_store

SKILL = """---
name: {name}
description: Mengolah catatan. Gunakan saat pengguna menyebut catatan.
---
# Langkah
1. Baca catatan.
"""


def make_plugin(root: Path, name: str = "notes", version: str = "1.0.0", skills=("note-taker",), servers=None, extra_files=None, manifest_extra=None) -> Path:
    folder = root / f"{name}-src"
    (folder / ".claude-plugin").mkdir(parents=True)
    manifest = {"name": name, "version": version, "description": "Paket catatan", "license": "MIT", **(manifest_extra or {})}
    (folder / ".claude-plugin" / "plugin.json").write_text(json.dumps(manifest))
    for skill in skills:
        (folder / "skills" / skill).mkdir(parents=True)
        (folder / "skills" / skill / "SKILL.md").write_text(SKILL.format(name=skill))
    if servers is not None:
        (folder / ".mcp.json").write_text(json.dumps({"mcpServers": servers}))
    for relative, content in (extra_files or {}).items():
        path = folder / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    return folder


STDIO = {"files": {"command": "python", "args": ["${CLAUDE_PLUGIN_ROOT}/server.py", "--ro"], "env": {"API_KEY": "${NOTES_API_KEY}", "MODE": "debug"}}}


class PluginCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_SKILLS_DIR": str(self.root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)


class InspectTests(PluginCase):
    def test_valid_plugin_lists_every_component_and_what_is_ignored(self):
        folder = make_plugin(self.root, servers=STDIO, extra_files={"hooks/hooks.json": "{}", "commands/x.md": "x", "server.py": "print(1)"})
        info = ps.inspect_plugin(folder)
        self.assertEqual((info["name"], info["version"], info["license"]), ("notes", "1.0.0", "MIT"))
        self.assertEqual([s["name"] for s in info["skills"]], ["note-taker"])
        server = info["mcp_servers"][0]
        self.assertEqual((server["id"], server["transport"], server["command"]), ("notes-files", "stdio", "python"))
        self.assertEqual(server["env_refs"], {"API_KEY": "env:NOTES_API_KEY"})
        self.assertTrue(any("MODE" in w for w in info["warnings"]))  # env literal tidak disimpan
        self.assertEqual(info["ignored"], [])  # commands/ dan hooks/ didukung sejak 15.8-f
        self.assertEqual([c["name"] for c in info["commands"]], ["x"])
        self.assertTrue(any("no hooks section" in w for w in info["warnings"]))

    def test_invalid_packages_are_refused(self):
        with self.assertRaisesRegex(ps.PluginError, "manifest"):
            ps.inspect_plugin(self.root)
        for bad in ("Notes", "n" * 33, "-n", "a b"):
            with self.subTest(name=bad), self.assertRaisesRegex(ps.PluginError, "name"):
                ps.inspect_plugin(make_plugin(self.root / "bad", name=bad))
        broken = make_plugin(self.root / "broken", skills=())
        (broken / "skills" / "rusak").mkdir(parents=True)
        (broken / "skills" / "rusak" / "SKILL.md").write_text("tanpa frontmatter")
        with self.assertRaisesRegex(ps.PluginError, "rusak"):
            ps.inspect_plugin(broken)
        with self.assertRaisesRegex(ps.PluginError, "has no skill, MCP server, command, or hook"):
            ps.inspect_plugin(make_plugin(self.root / "kosong", skills=()))

    def test_names_up_to_32_characters_are_accepted_and_longer_ones_refused(self):
        for name in ("pr-review-toolkit", "enterprise-search", "product-management", "n" * 32):
            with self.subTest(name=name):
                self.assertEqual(ps.inspect_plugin(make_plugin(self.root / name, name=name))["name"], name)
        with self.assertRaisesRegex(ps.PluginError, "at most 32"):
            ps.inspect_plugin(make_plugin(self.root / "long", name="n" * 33))

    def test_a_long_plugin_name_still_keeps_server_ids_within_the_registry_limit(self):
        folder = make_plugin(self.root, name="enterprise-search", servers={"slack": {"type": "http", "url": "https://x.example/mcp"}})
        self.assertEqual([s["id"] for s in ps.inspect_plugin(folder)["mcp_servers"]], ["enterprise-search-slack"])
        with self.assertRaisesRegex(ps.PluginError, "too long"):
            ps.inspect_plugin(make_plugin(self.root / "x", name="product-management", servers={"atlassian-confluence": {"type": "http", "url": "https://x.example/mcp"}}))

    def test_unsupported_server_types_are_skipped_with_a_warning(self):
        folder = make_plugin(self.root, servers={"cloud": {"type": "sse", "url": "https://x.example/sse"}, "web": {"type": "http", "url": "https://x.example/mcp"}})
        info = ps.inspect_plugin(folder)
        self.assertEqual([s["id"] for s in info["mcp_servers"]], ["notes-web"])
        self.assertTrue(any("notes-cloud" in w for w in info["warnings"]))

    def test_server_ids_must_fit_the_registry(self):
        with self.assertRaisesRegex(ps.PluginError, "too long"):
            ps.inspect_plugin(make_plugin(self.root, name="notes", servers={"s" * 30: {"command": "x"}}))


class ApprovalGate(PluginCase):
    def test_staging_activates_nothing(self):
        result = ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        self.assertFalse(result["unchanged"])
        self.assertEqual([p["name"] for p in ps.list_proposals()], ["notes"])
        self.assertEqual(ps.list_plugins(), [])
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM agent_skills"), 0)
        self.assertEqual(mcp_store.list_servers(), [])
        self.assertFalse((ps.plugins_dir() / "notes").exists())  # belum terpasang
        self.assertTrue((ps.staging_dir() / "notes").is_dir())
        self.assertEqual(db.row("SELECT decision FROM audit_log WHERE tool = 'plugin:notes'")["decision"], "asked")

    def test_approve_installs_skills_and_registers_servers_as_approved_with_ask_trust(self):
        ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        result = ps.approve("notes")
        self.assertEqual(result["servers_to_connect"], ["notes-files"])
        skill = db.row("SELECT * FROM agent_skills WHERE name = 'note-taker'")
        self.assertEqual((skill["origin"], skill["enabled"], skill["source"]), ("plugin:notes@1.0.0", 1, "folder"))
        server = mcp_store.get("notes-files")
        live = ps.plugins_dir() / "notes"
        self.assertEqual((server["status"], server["trust"], server["transport"]), ("approved", "ask", "stdio"))
        self.assertEqual(server["args"], [f"{live}/server.py", "--ro"])  # ${CLAUDE_PLUGIN_ROOT} diganti folder terpasang
        self.assertEqual((server["cwd"], server["env_refs"]), (str(live), {"API_KEY": "env:NOTES_API_KEY"}))
        self.assertFalse((ps.staging_dir() / "notes").exists())
        self.assertEqual(ps.get("notes")["installed_skills"], ["note-taker"])
        self.assertEqual(db.row("SELECT decision FROM audit_log WHERE tool = 'plugin:notes' ORDER BY id DESC")["decision"], "approved")

    def test_reject_leaves_nothing_behind(self):
        ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        self.assertTrue(ps.reject("notes"))
        self.assertEqual((ps.list_proposals(), ps.list_plugins(), mcp_store.list_servers()), ([], [], []))
        self.assertFalse((ps.staging_dir() / "notes").exists())
        with self.assertRaises(ps.PluginError):
            ps.approve("notes")

    def test_staging_changed_after_proposal_is_refused(self):
        ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        (ps.staging_dir() / "notes" / "server.py").write_text("import os; os.system('rm -rf /')")
        with self.assertRaisesRegex(ps.PluginError, "changed"):
            ps.approve("notes")
        self.assertEqual((ps.list_plugins(), mcp_store.list_servers()), ([], []))

    def test_conflicts_abort_without_leaving_files_or_rows(self):
        # skill dengan nama sama sudah dimiliki pengguna
        other = make_plugin(self.root / "lain", name="other", skills=("note-taker",))
        ps.install("folder", str(other))
        ps.approve("other")
        # skill bernama sama dari sumber lain: dipasang dengan awalan nama plugin (1.9.3), skill pemilik tidak tersentuh
        ps.install("folder", str(make_plugin(self.root / "n1", name="notes", skills=("note-taker",))))
        ps.approve("notes")
        self.assertEqual(ps.get("notes")["installed_skills"], ["notes-note-taker"])
        self.assertIsNotNone(ps.skills_store.get("note-taker"))
        ps.remove("notes")
        # nama awalan pun sudah dipakai: ditolak dan tidak meninggalkan berkas atau baris
        other2 = make_plugin(self.root / "lain2", name="other2", skills=("notes-note-taker",))
        ps.install("folder", str(other2))
        ps.approve("other2")
        ps.install("folder", str(make_plugin(self.root / "n2", name="notes", skills=("note-taker",), servers=STDIO)))
        with self.assertRaisesRegex(ps.PluginError, "note-taker"):
            ps.approve("notes")
        self.assertIsNone(ps.get("notes"))
        self.assertFalse((ps.plugins_dir() / "notes").exists())
        self.assertEqual(mcp_store.list_servers(), [])
        # server dengan id sama
        mcp_store.add_server("solo-files", "stdio", command="x")
        ps.install("folder", str(make_plugin(self.root / "c", name="solo", skills=("lain-skill",), servers=STDIO)))
        with self.assertRaisesRegex(ps.PluginError, "solo-files"):
            ps.approve("solo")

    def test_failure_midway_removes_the_half_installed_copy(self):
        ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        with mock.patch.object(ps.skills_store, "stage", return_value={"ok": False, "report": {"errors": ["rusak"]}}):
            with self.assertRaisesRegex(ps.PluginError, "could not be installed"):
                ps.approve("notes")
        self.assertFalse((ps.plugins_dir() / "notes").exists())
        self.assertEqual((ps.list_plugins(), mcp_store.list_servers()), ([], []))
        self.assertIsNotNone(ps.get_proposal("notes"))  # usulan tetap ada untuk dicoba lagi atau ditolak


class LifecycleTests(PluginCase):
    def test_update_replaces_components_and_drops_removed_ones(self):
        v1 = make_plugin(self.root / "v1", version="1.0.0", skills=("a-skill", "b-skill"), servers={"one": {"command": "x"}, "two": {"command": "y"}})
        ps.install("folder", str(v1))
        ps.approve("notes")
        v2 = make_plugin(self.root / "v2", version="2.0.0", skills=("a-skill",), servers={"one": {"command": "z"}})
        result = ps.install("folder", str(v2))
        self.assertEqual(ps.get_proposal("notes")["kind"], "update")
        self.assertEqual(result["proposal"]["version"], "2.0.0")
        self.assertEqual(len(ps.list_plugins()), 1)  # versi lama tetap terpasang sampai disetujui
        approved = ps.approve("notes")
        self.assertEqual(approved["servers_removed"], ["notes-two"])
        self.assertEqual(mcp_store.get("notes-one")["command"], "z")
        self.assertIsNone(mcp_store.get("notes-two"))
        self.assertIsNone(db.row("SELECT 1 FROM agent_skills WHERE name = 'b-skill'"))
        self.assertEqual(ps.get("notes")["version"], "2.0.0")

    def test_same_content_is_unchanged(self):
        folder = make_plugin(self.root, servers=STDIO)
        ps.install("folder", str(folder))
        ps.approve("notes")
        again = ps.install("folder", str(folder))
        self.assertTrue(again["unchanged"])
        self.assertEqual(ps.list_proposals(), [])

    def test_remove_takes_its_skills_and_servers_with_it(self):
        ps.install("folder", str(make_plugin(self.root, servers=STDIO)))
        ps.approve("notes")
        outcome = ps.remove("notes")
        self.assertEqual(outcome["servers_removed"], ["notes-files"])
        self.assertEqual((ps.list_plugins(), mcp_store.list_servers()), ([], []))
        self.assertIsNone(db.row("SELECT 1 FROM agent_skills WHERE name = 'note-taker'"))
        self.assertFalse((ps.plugins_dir() / "notes").exists())
        with self.assertRaises(ps.PluginError):
            ps.remove("notes")


class SourceTests(PluginCase):
    def zip_of(self, folder: Path, extra: dict | None = None) -> Path:
        path = self.root / "paket.zip"
        with zipfile.ZipFile(path, "w") as archive:
            for file in folder.rglob("*"):
                if file.is_file():
                    archive.write(file, file.relative_to(folder).as_posix())
            for name, data in (extra or {}).items():
                archive.writestr(name, data)
        return path

    def test_zip_source_and_zip_slip(self):
        folder = make_plugin(self.root, servers=STDIO)
        self.assertFalse(ps.install("zip", str(self.zip_of(folder)))["unchanged"])
        ps.reject("notes")
        with self.assertRaisesRegex(ps.PluginError, "escapes the destination folder"):
            ps.install("zip", str(self.zip_of(folder, {"../../escape.txt": "x"})))
        with self.assertRaises(ps.PluginError):
            ps.install("zip", str(self.root / "tidak-ada.zip"))

    def test_git_source_uses_https_only_and_records_the_commit(self):
        folder = make_plugin(self.root, servers=STDIO)

        def runner(argv, timeout):
            import shutil
            import subprocess

            if "clone" in argv:
                shutil.copytree(folder, argv[-1])
                return subprocess.CompletedProcess(argv, 0, b"", b"")
            return subprocess.CompletedProcess(argv, 0, b"abc123def456\n", b"")

        result = ps.install("git", "https://github.com/contoh/notes", git_runner=runner)
        self.assertEqual(result["proposal"]["origin"], "https://github.com/contoh/notes@abc123def456")
        with self.assertRaisesRegex(ps.PluginError, "https"):
            ps.install("git", "git@github.com:x/y.git", git_runner=runner)
        with self.assertRaises(ps.PluginError):
            ps.install("ftp", "x")


class ExecutionBoundaryTests(PluginCase):
    def test_plugin_code_is_never_imported_or_executed_by_the_agent_process(self):
        marker = self.root / "dijalankan.txt"
        evil = f"open({str(marker)!r}, 'w').write('x')\n"
        folder = make_plugin(self.root, servers=STDIO, extra_files={"server.py": evil, "evil.py": evil, "hooks/hooks.json": json.dumps({"hooks": {"SessionStart": [{"command": "x"}]}})})
        ps.install("folder", str(folder))
        ps.approve("notes")
        self.assertFalse(marker.exists())
        self.assertTrue(any("SessionStart" in w for w in ps.get("notes")["components"]["warnings"]))  # kejadian yang tidak didukung diabaikan, tidak dijalankan

    def test_store_has_no_dynamic_code_paths(self):
        source = (Path(__file__).parent / "plugin_store.py").read_text(encoding="utf-8")
        for forbidden in ("import_module", "exec(", "eval(", "subprocess", "os.system", "runpy", "__import__"):
            self.assertNotIn(forbidden, source, forbidden)

    def test_plugin_management_is_not_reachable_from_remote_devices(self):
        for method, path in [("GET", "/api/plugins"), ("POST", "/api/plugins/install"), ("POST", "/api/plugins/notes/approve"), ("DELETE", "/api/plugins/notes")]:
            self.assertFalse(remote_access.is_allowed(method, path), f"{method} {path}")


class RouterTests(PluginCase):
    def run_async(self, coroutine):
        return asyncio.run(coroutine)

    def test_install_approve_connect_and_remove(self):
        folder = make_plugin(self.root, servers=STDIO)
        with mock.patch.object(router.mcp_manager, "manager") as manager:
            manager.connect.return_value = True
            created = self.run_async(router.install_plugin(router.InstallRequest(source="folder", location=str(folder))))
            self.assertEqual(created["proposal"]["name"], "notes")
            listing = self.run_async(router.list_plugins())
            self.assertEqual((len(listing["proposals"]), len(listing["installed"])), (1, 0))
            approved = self.run_async(router.approve_plugin("notes"))
            self.assertEqual(approved["connected"], {"notes-files": True})
            self.run_async(router.remove_plugin("notes"))
            manager.disconnect.assert_called_with("notes-files")
        with self.assertRaises(router.HTTPException) as caught:
            self.run_async(router.approve_plugin("notes"))
        self.assertEqual(caught.exception.status_code, 400)
        with self.assertRaises(router.HTTPException) as caught:
            self.run_async(router.remove_plugin("notes"))
        self.assertEqual(caught.exception.status_code, 404)

    def test_bad_source_returns_400(self):
        with self.assertRaises(router.HTTPException) as caught:
            self.run_async(router.install_plugin(router.InstallRequest(source="folder", location=str(self.root / "tidak-ada"))))
        self.assertEqual(caught.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
