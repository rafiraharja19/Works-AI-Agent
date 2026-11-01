"""Fase 21.6-5 (D1-13, D1-29, D1-36, D2-03, H-37, H-38, H-39, H-40, A-L1-03): penyimpanan atomik, persetujuan yang bisa diulang, urutan aktivasi, pemulihan berkas plugin."""

import asyncio
import os
import shutil
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import plugin_store as ps
import secret_store
import skills_store
import tool_runtime
from routers import supervisor as router
from store import audit, db
from store import mcp as mcp_store
from store import skill_requests
from supervisor import registry, skill_worker, tool_store
from test_plugins import STDIO, PluginCase, make_plugin
from test_tool_authoring import Case


class WaitingTool(Case):
    def waiting(self, name="penjumlah", **overrides):
        self.request(name=name, **overrides)
        done = self.process()
        self.assertEqual(done["status"], "menunggu_persetujuan", done)
        return skill_worker.tool_link(name)


class AtomicStoreTests(WaitingTool):
    """D1-13, H-40: salinan versi tool tidak boleh meninggalkan folder parsial, dan penyimpanan ulang aman."""

    def test_a_copy_that_fails_midway_leaves_no_partial_folder_and_can_be_retried(self):
        link = self.waiting()
        folder = Path(link["request"]["folder"])
        target = tool_store.version_dir("penjumlah", link["version"])
        real = shutil.copytree

        def broken(src, dst, *args, **kwargs):
            real(src, dst, *args, **kwargs)
            raise OSError("disk penuh")

        with mock.patch.object(tool_store.shutil, "copytree", side_effect=broken):
            with self.assertRaises(OSError):
                tool_store.store_version("penjumlah", link["version"], folder)
        self.assertFalse(target.exists())
        self.assertEqual(list(target.parent.glob(".tmp-*")) if target.parent.exists() else [], [])
        self.assertEqual(tool_store.store_version("penjumlah", link["version"], folder), target)

    def test_discard_removes_a_stored_version_so_it_can_be_stored_again(self):
        link = self.waiting()
        folder = Path(link["request"]["folder"])
        first = tool_store.store_version("penjumlah", link["version"], folder)
        with self.assertRaises(tool_store.ToolStoreError):
            tool_store.store_version("penjumlah", link["version"], folder)  # tetap tidak menimpa
        tool_store.discard("penjumlah", link["version"])
        self.assertFalse(first.exists())
        self.assertEqual(tool_store.store_version("penjumlah", link["version"], folder), first)

    def test_an_existing_folder_with_other_contents_is_still_refused(self):
        link = self.waiting()
        folder = Path(link["request"]["folder"])
        target = tool_store.store_version("penjumlah", link["version"], folder)
        (target / "server.py").write_text("print('diubah')", encoding="utf-8")
        with self.assertRaises(tool_store.ToolStoreError):
            tool_store.store_version("penjumlah", link["version"], folder)

    def test_approval_can_be_repeated_after_activation_failed(self):
        self.waiting()
        with mock.patch.object(router.pipeline, "activate", side_effect=registry.RegistryError("balapan")):
            with self.assertRaises(HTTPException):
                asyncio.run(router.approve_tool("penjumlah"))
        approved = asyncio.run(router.approve_tool("penjumlah"))
        self.assertTrue(approved["approved"])


class ReplaceTreeTests(unittest.TestCase):
    """D1-29: hasil perbaikan fixer menggantikan kandidat tanpa jendela kosong."""

    def test_the_old_tree_survives_a_failed_replacement(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old, new = root / "old", root / "new"
            old.mkdir()
            (old / "a.txt").write_text("lama", encoding="utf-8")
            new.mkdir()
            (new / "a.txt").write_text("baru", encoding="utf-8")
            with mock.patch.object(skill_worker.shutil, "copytree", side_effect=OSError("gagal")):
                with self.assertRaises(OSError):
                    skill_worker._replace_tree(new, old)
            self.assertEqual((old / "a.txt").read_text(encoding="utf-8"), "lama")
            skill_worker._replace_tree(new, old)
            self.assertEqual((old / "a.txt").read_text(encoding="utf-8"), "baru")
            self.assertEqual([p.name for p in root.iterdir() if p.name.startswith(".")], [])


class RequestSymlinkTests(Case):
    """D1-36: tautan di folder permintaan disalin sebagai tautan (bukan isi targetnya) supaya gerbang menolaknya."""

    def test_a_symlink_is_copied_as_a_link(self):
        source = self.root / "src"
        source.mkdir()
        (source / "SKILL.md").write_text("x", encoding="utf-8")
        outside = self.root / "rahasia.txt"
        outside.write_text("isi rahasia", encoding="utf-8")
        try:
            os.symlink(outside, source / "tautan.txt")
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak bisa dibuat di lingkungan ini")
        row = skill_requests.create("nama-skill", "create", source_folder=source)
        copied = Path(row["folder"]) / "tautan.txt"
        self.assertTrue(copied.is_symlink())


class ActivationOrderTests(unittest.TestCase):
    """A-L1-03, H-37: aktivasi registry dulu baru persetujuan skill (dengan kompensasi); penolakan tidak boleh setengah jalan."""

    def link(self):
        return {"version": 3, "request": {"id": 9, "report": {}}}

    def test_a_failed_activation_leaves_the_proposal_pending(self):
        approve = mock.Mock(return_value={"name": "x"})
        with mock.patch.object(router.skill_worker, "link_for_proposal", return_value=self.link()), \
                mock.patch.object(router.pipeline, "activation_blockers", return_value=[]), \
                mock.patch.object(router.pipeline, "activate", side_effect=registry.RegistryError("tahap hilang")), \
                mock.patch.object(router.skills_store, "approve", approve):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(router.approve_skill("x"))
        self.assertEqual(caught.exception.status_code, 409)
        approve.assert_not_called()

    def test_a_failed_skill_approval_withdraws_the_activation(self):
        withdraw = mock.Mock()
        with mock.patch.object(router.skill_worker, "link_for_proposal", return_value=self.link()), \
                mock.patch.object(router.pipeline, "activation_blockers", return_value=[]), \
                mock.patch.object(router.pipeline, "activate"), \
                mock.patch.object(router.registry, "withdraw", withdraw), \
                mock.patch.object(router.skills_store, "approve", side_effect=skills_store.SkillError("rusak")):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(router.approve_skill("x"))
        self.assertEqual(caught.exception.status_code, 409)
        withdraw.assert_called_once()

    def test_a_registry_error_while_rejecting_is_a_conflict_not_a_crash(self):
        reject = mock.Mock(return_value=True)
        with mock.patch.object(router.skill_worker, "link_for_proposal", return_value=self.link()), \
                mock.patch.object(router.registry, "reject", side_effect=registry.RegistryError("sudah bukan kandidat")), \
                mock.patch.object(router.skills_store, "reject", reject):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(router.reject_skill("x"))
        self.assertEqual(caught.exception.status_code, 409)
        reject.assert_not_called()


class ToolListingAndEnvTests(WaitingTool):
    def test_a_waiting_tool_is_listed_even_behind_many_newer_requests(self):
        """H-39: kartu persetujuan tidak boleh hilang karena 50 permintaan terbaru."""
        self.waiting()
        for index in range(60):
            skill_requests.create(f"lain-{index}", "create")
        self.assertEqual([card["name"] for card in router.waiting_tool_cards()], ["penjumlah"])
        self.assertIsNotNone(skill_worker.tool_link("penjumlah"))

    def test_an_orphan_env_secret_can_be_cleared_and_changes_are_audited(self):
        """H-38: nilai env tool yang sudah tidak dideklarasikan tetap bisa dihapus; set dan hapus tercatat tanpa nilai."""
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        name = tool_runtime.env_secret_name("tool-yatim", "API_TOKEN")
        secret_store.put(name, "nilai-rahasia-0123456789")
        self.assertEqual(secret_store.get(name), "nilai-rahasia-0123456789")
        outcome = asyncio.run(router.clear_tool_env("tool-yatim", "API_TOKEN"))
        self.assertFalse(outcome["set"])
        self.assertIsNone(secret_store.get(name))
        rows = db.rows("SELECT * FROM audit_log WHERE tool = ? AND summary LIKE ?", ("tool:tool-yatim", "%API_TOKEN%"))
        self.assertTrue(rows)
        self.assertNotIn("nilai-rahasia", str(rows))

    def test_setting_an_env_value_is_audited(self):
        link = self.waiting(name="pakai-env")
        self.assertIsNotNone(link)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        with mock.patch.object(router, "_declared_env", return_value=True):
            asyncio.run(router.set_tool_env("pakai-env", "API_TOKEN", router.ToolEnvBody(value="nilai-rahasia-0123456789")))
        rows = db.rows("SELECT * FROM audit_log WHERE tool = ? AND summary LIKE ?", ("tool:pakai-env", "%API_TOKEN%"))
        self.assertTrue(rows)
        self.assertNotIn("nilai-rahasia", str(rows))


class PluginUpdateRollbackTests(PluginCase):
    """D2-03: update plugin yang gagal di tengah memulihkan folder terpasang dan folder skill, bukan hanya basis datanya."""

    def test_a_failed_update_restores_the_installed_files(self):
        v1 = make_plugin(self.root / "v1", version="1.0.0", skills=("a-skill",), servers={"one": {"command": "x"}}, extra_files={"marker.txt": "v1"})
        ps.install("folder", str(v1))
        ps.approve("notes")
        live = ps.plugins_dir() / "notes"
        skill_file = skills_store.skills_dir() / "a-skill" / "SKILL.md"
        skill_before = skill_file.read_text(encoding="utf-8")
        v2 = make_plugin(self.root / "v2", version="2.0.0", skills=("a-skill",), servers={"one": {"command": "z"}}, extra_files={"marker.txt": "v2"})
        ps.install("folder", str(v2))
        with mock.patch.object(mcp_store, "add_server", side_effect=RuntimeError("gagal di tengah")):
            with self.assertRaises(RuntimeError):
                ps.approve("notes")
        self.assertEqual((live / "marker.txt").read_text(encoding="utf-8"), "v1")
        self.assertEqual(skill_file.read_text(encoding="utf-8"), skill_before)
        self.assertEqual(ps.get("notes")["version"], "1.0.0")
        self.assertEqual(mcp_store.get("notes-one")["command"], "x")

    def test_a_failed_first_install_leaves_no_files_behind(self):
        ps.install("folder", str(make_plugin(self.root / "n", servers=STDIO)))
        with mock.patch.object(mcp_store, "add_server", side_effect=RuntimeError("gagal")):
            with self.assertRaises(RuntimeError):
                ps.approve("notes")
        self.assertFalse((ps.plugins_dir() / "notes").exists())
        self.assertFalse((skills_store.skills_dir() / "note-taker").exists())


if __name__ == "__main__":
    unittest.main()
