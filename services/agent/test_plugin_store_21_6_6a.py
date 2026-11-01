"""Fase 21.6-6a (D2-01, D2-02, D2-05, D2-06, D2-07, D2-08, D2-12): validasi nama saat menolak, tautan junction, hook yang dilewati dilaporkan, katalog ikut saat plugin dilepas, spesifikasi server tak terduga, usulan atomik, kepemilikan skill menurut asal."""

import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

import plugin_store as ps
import skills_store
import tool_hooks
from store import catalog, db
from test_plugins import STDIO, PluginCase, make_plugin


class RejectNameTests(PluginCase):
    """D2-01: ``reject`` memvalidasi nama sebelum menyentuh sistem berkas."""

    def test_a_traversal_name_is_not_found_and_deletes_nothing(self):
        ps.install("folder", str(make_plugin(self.root / "p", servers=STDIO)))
        ps.approve("notes")
        live = ps.plugins_dir() / "notes"
        self.assertTrue(live.is_dir())
        for bad in ("..", "../notes", "a/b", "Notes", "", "x" * 40, ".staging"):
            with self.subTest(name=bad):
                self.assertFalse(ps.reject(bad))
        self.assertTrue(live.is_dir())
        self.assertTrue(ps.plugins_dir().is_dir())

    def test_rejecting_a_name_without_a_proposal_does_not_touch_the_staging_folder(self):
        ps.install("folder", str(make_plugin(self.root / "p")))
        staged = ps.staging_dir() / "notes"
        self.assertTrue(staged.is_dir())
        self.assertFalse(ps.reject("lain"))
        self.assertTrue(staged.is_dir())


class JunctionTests(PluginCase):
    """D2-02: junction/symlink ditolak di seluruh paket (bukan hanya ``is_symlink`` pada berkas)."""

    def make_link(self, link: Path, target: Path) -> None:
        target.mkdir(exist_ok=True)
        if sys.platform == "win32":
            done = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True)
            if done.returncode != 0:
                self.skipTest("junction tidak bisa dibuat")
        else:
            try:
                os.symlink(target, link, target_is_directory=True)
            except OSError:
                self.skipTest("symlink tidak bisa dibuat")

    def test_a_directory_link_inside_the_package_is_refused(self):
        folder = make_plugin(self.root / "p", servers=STDIO)
        self.make_link(folder / "tautan", self.root / "luar")
        with self.assertRaisesRegex(ps.PluginError, "(?i)link"):
            ps.inspect_plugin(folder)
        with self.assertRaises(ps.PluginError):
            ps.install("folder", str(folder))
        self.assertEqual(ps.list_proposals(), [])


class HookSkipTests(PluginCase):
    """D2-05: hook yang gagal dibuat dilaporkan, bukan ditelan; batas jumlah menghentikan sisanya dengan catatan."""

    hooks_json = '{"hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "python guard.py"}]}, {"matcher": "Write", "hooks": [{"type": "command", "command": "python other.py"}]}]}}'

    def plugin(self):
        return make_plugin(self.root / "h", extra_files={"hooks/hooks.json": self.hooks_json, "guard.py": "print(1)", "other.py": "print(2)"})

    def test_a_failing_hook_is_reported_in_the_result_and_the_audit(self):
        ps.install("folder", str(self.plugin()))
        error = tool_hooks.HookError(422, "invalid_argv", "argumen tidak valid")
        with mock.patch.object(tool_hooks, "create", side_effect=error):
            outcome = ps.approve("notes")
        skipped = outcome["hooks_skipped"]
        self.assertTrue(skipped)
        self.assertIn("argumen tidak valid", skipped[0]["reason"])
        detail = db.row("SELECT detail FROM audit_log WHERE tool = 'plugin:notes' AND decision = 'approved'")["detail"]
        self.assertIn("hooks_skipped", detail)
        self.assertIsNotNone(ps.get("notes"))  # plugin tetap terpasang

    def test_no_hooks_skipped_when_all_are_created(self):
        ps.install("folder", str(self.plugin()))
        outcome = ps.approve("notes")
        self.assertEqual(outcome["hooks_skipped"], [])


class RemoveCatalogTests(PluginCase):
    """D2-06: melepas plugin tidak boleh meninggalkan baris katalog berstatus ``approved``."""

    def test_removing_a_plugin_resets_its_catalog_row(self):
        folder = make_plugin(self.root / "c", servers=STDIO)
        info = ps.inspect_plugin(folder)
        catalog.record("plugin", "notes", folder, source="folder", tree_hash=info["hash"])
        ps.install("folder", str(folder))
        ps.approve("notes")
        self.assertEqual(catalog.by_hash("plugin", info["hash"])["review_status"], "approved")
        ps.remove("notes")
        self.assertEqual(catalog.by_hash("plugin", info["hash"])["review_status"], "rejected")


class ServerSpecTests(PluginCase):
    """D2-07: bentuk spesifikasi server yang tak terduga menjadi ``PluginError`` (bukan 500)."""

    def test_malformed_server_specs_are_plugin_errors(self):
        specs = {
            "env berupa daftar": {"command": "python", "env": ["A=B"]},
            "env berupa string": {"command": "python", "env": "A=B"},
            "args berupa string": {"command": "python", "args": "-m x"},
            "args berupa objek": {"command": "python", "args": {"a": 1}},
            "cwd berupa angka": {"command": "python", "cwd": 5},
            "cwd berupa daftar": {"command": "python", "cwd": ["/"]},
            "command berupa daftar": {"command": ["python"]},
        }
        for label, spec in specs.items():
            with self.subTest(case=label):
                folder = make_plugin(self.root / label.replace(" ", "_"), servers={"srv": spec})
                with self.assertRaises(ps.PluginError):
                    ps.inspect_plugin(folder)


class StageAtomicTests(PluginCase):
    """D2-08: mengganti usulan tidak boleh menghapus usulan lama bila penyimpanan yang baru gagal."""

    def test_a_failed_insert_keeps_the_previous_proposal(self):
        ps.install("folder", str(make_plugin(self.root / "v1", version="1.0.0", servers=STDIO)))
        self.assertEqual(ps.get_proposal("notes")["version"], "1.0.0")
        real = db.execute

        def flaky(sql, *args, **kwargs):
            if "INSERT INTO plugin_proposals" in sql:
                raise RuntimeError("disk penuh")
            return real(sql, *args, **kwargs)

        with mock.patch.object(ps.db, "execute", side_effect=flaky):
            with self.assertRaises(RuntimeError):
                ps.install("folder", str(make_plugin(self.root / "v2", version="2.0.0", servers=STDIO)))
        self.assertEqual(ps.get_proposal("notes")["version"], "1.0.0")


class OwnershipTests(PluginCase):
    """D2-12: skill milik plugin ditentukan oleh asalnya, bukan hanya namanya."""

    def take_over(self, name):
        """Pemilik memasang skill bernama sama sendiri (asal bukan plugin)."""
        folder = self.root / "milik-pemilik" / name
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text(f"---\nname: {name}\ndescription: Versi pemilik. Gunakan saat diminta.\n---\n# Langkah\n1. Lakukan.\n", encoding="utf-8")
        staged = skills_store.stage(folder, source="folder", origin="pemilik")
        self.assertTrue(staged["ok"], staged)
        skills_store.approve(name)

    def test_removing_a_plugin_keeps_a_skill_the_owner_took_over(self):
        ps.install("folder", str(make_plugin(self.root / "p", servers=STDIO)))
        ps.approve("notes")
        self.take_over("note-taker")
        ps.remove("notes")
        row = skills_store.get("note-taker")
        self.assertIsNotNone(row)
        self.assertEqual(row["origin"], "pemilik")

    def test_an_update_does_not_overwrite_a_skill_the_owner_took_over(self):
        ps.install("folder", str(make_plugin(self.root / "v1", version="1.0.0", servers=STDIO)))
        ps.approve("notes")
        self.take_over("note-taker")
        ps.install("folder", str(make_plugin(self.root / "v2", version="2.0.0", servers=STDIO)))
        ps.approve("notes")
        self.assertEqual(skills_store.get("note-taker")["origin"], "pemilik")  # milik pemilik tidak ditimpa
        self.assertIsNotNone(skills_store.get("notes-note-taker"))  # plugin memakai nama alternatif


if __name__ == "__main__":
    unittest.main()
