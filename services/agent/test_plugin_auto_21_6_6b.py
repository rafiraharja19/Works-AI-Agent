"""Fase 21.6-6b (D2-09, D2-10, D2-11, D2-13, D2-15, D2-17, D2-16, D2-18, D2-19): perintah hook Windows, matcher sebagian, substitusi argumen, plugin sumber lain tidak ditimpa otomatis, tanda auto-approve, pencabutan dan cadangan."""

import json
import unittest
from pathlib import Path
from unittest import mock

import auto_approve
import catalog_feed
import catalog_import
import curated_catalog
import plugin_extras as pe
import plugin_store as ps
import skills_store as ss
from store import catalog, db
from store import mcp as mcp_store
from test_auto_approve import Case
from test_curated_catalog import mcp_entry
from test_plugins import PluginCase, make_plugin


def hooks_file(root: Path, command: str, matcher: str = "Bash", timeout=None) -> Path:
    entry = {"type": "command", "command": command}
    if timeout is not None:
        entry["timeout"] = timeout
    (root / "hooks").mkdir(parents=True, exist_ok=True)
    (root / "hooks" / "hooks.json").write_text(json.dumps({"hooks": {"PreToolUse": [{"matcher": matcher, "hooks": [entry]}]}}), encoding="utf-8")
    return root


class HookParsingTests(unittest.TestCase):
    def setUp(self):
        import tempfile

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_windows_backslashes_survive_in_the_command(self):  # D2-09
        hooks_file(self.root, r"python C:\tools\guard.py --strict")
        argv = pe.read_hooks(self.root)[0]["argv"]
        self.assertEqual(argv, ["python", r"C:\tools\guard.py", "--strict"])

    def test_quoted_paths_with_spaces_are_one_argument(self):
        hooks_file(self.root, r'python "C:\Program Files\x\guard.py" --a')
        self.assertEqual(pe.read_hooks(self.root)[0]["argv"], ["python", r"C:\Program Files\x\guard.py", "--a"])

    def test_a_partly_mapped_matcher_widens_to_every_tool_instead_of_failing_open(self):  # D2-10
        hooks_file(self.root, "python g.py", matcher="Bash|NotebookEdit")
        notes: list[str] = []
        hooks = pe.read_hooks(self.root, notes)
        self.assertEqual(hooks[0]["tools"], ["*"])
        self.assertTrue(any("NotebookEdit" in note for note in notes))

    def test_a_fully_mapped_matcher_stays_narrow_and_a_fully_unknown_one_is_skipped(self):
        hooks_file(self.root, "python g.py", matcher="Bash|Write")
        self.assertEqual(pe.read_hooks(self.root)[0]["tools"], ["run_shell", "write_file"])
        hooks_file(self.root, "python g.py", matcher="NotebookEdit")
        self.assertEqual(pe.read_hooks(self.root), [])

    def test_a_boolean_timeout_is_not_one_second(self):  # D2-11
        hooks_file(self.root, "python g.py", timeout=True)
        self.assertEqual(pe.read_hooks(self.root)[0]["timeout"], 5)

    def test_hooks_beyond_the_limit_are_reported(self):
        groups = [{"matcher": "Bash", "hooks": [{"type": "command", "command": f"python h{i}.py"}]} for i in range(pe.MAX_HOOKS + 2)]
        (self.root / "hooks").mkdir()
        (self.root / "hooks" / "hooks.json").write_text(json.dumps({"hooks": {"PreToolUse": groups}}), encoding="utf-8")
        notes: list[str] = []
        self.assertEqual(len(pe.read_hooks(self.root, notes)), pe.MAX_HOOKS)
        self.assertTrue(any("limit" in note.lower() for note in notes))


class ExpandTests(unittest.TestCase):
    def test_arguments_are_not_expanded_twice(self):  # D2-11
        self.assertEqual(pe.expand("run $ARGUMENTS then $1", "echo $2 b"), "run echo $2 b then echo")

    def test_two_digit_placeholders_are_left_alone(self):
        self.assertEqual(pe.expand("x $10 y $1", "a b"), "x $10 y a")

    def test_existing_behaviour_is_kept(self):
        self.assertEqual(pe.expand("cek $ARGUMENTS", "a b"), "cek a b")
        self.assertEqual(pe.expand("cek", "a b"), "cek\n\na b")
        self.assertEqual(pe.expand("satu $1 dua $2", "x"), "satu x dua")


class SystemApprovalTests(PluginCase):
    """D2-13: persetujuan oleh kebijakan (``system``) tidak boleh mengganti plugin pemilik dari sumber lain."""

    def stage(self, folder, origin):
        return ps.stage(folder, source="git", origin=origin)

    def test_a_system_approval_refuses_to_replace_a_plugin_from_another_source(self):
        mine = make_plugin(self.root / "mine", version="1.0.0")
        ps.stage(mine, source="folder", origin=str(mine))
        ps.approve("notes")  # pemilik memasang sendiri
        theirs = make_plugin(self.root / "theirs", version="9.0.0", extra_files={"x.txt": "beda"})
        self.stage(theirs, "https://github.com/o/r@aaaa")
        with self.assertRaisesRegex(ps.PluginError, "(?i)another source"):
            ps.approve("notes", actor="system")
        self.assertEqual(ps.get("notes")["version"], "1.0.0")
        self.assertIsNotNone(ps.get_proposal("notes"))  # tetap menunggu persetujuan pemilik
        self.assertEqual(ps.approve("notes")["plugin"]["version"], "9.0.0")  # pemilik tetap boleh

    def test_a_system_update_from_the_same_repo_at_a_new_commit_is_allowed(self):
        v1 = make_plugin(self.root / "v1", version="1.0.0")
        self.stage(v1, "https://github.com/o/r@aaaa")
        ps.approve("notes", actor="system")
        v2 = make_plugin(self.root / "v2", version="2.0.0", extra_files={"x.txt": "baru"})
        self.stage(v2, "https://github.com/o/r@bbbb")
        self.assertEqual(ps.approve("notes", actor="system")["plugin"]["version"], "2.0.0")

    def test_a_system_first_install_is_unaffected(self):
        self.stage(make_plugin(self.root / "p"), "https://github.com/o/r@aaaa")
        self.assertEqual(ps.approve("notes", actor="system")["plugin"]["name"], "notes")


class AutoApprovedMarkTests(Case):
    def test_the_row_is_marked_before_the_approval_runs_and_unmarked_when_it_fails(self):  # D2-15
        self.publish(self.skill_entry())
        catalog_feed.set_auto_enabled(True)
        seen = {}
        real = catalog_import.approve

        def spy(item_id, **kwargs):
            seen["flag"] = catalog.get(item_id)["auto_approved"]
            return real(item_id, **kwargs)

        with mock.patch.object(catalog_import, "approve", side_effect=spy):
            self.sync()
        self.assertEqual(seen["flag"], 1)
        self.assertEqual(catalog.list_items()[0]["auto_approved"], 1)

    def test_a_failed_approval_leaves_the_row_unmarked(self):
        self.publish(self.skill_entry())
        catalog_feed.set_auto_enabled(True)
        with mock.patch.object(catalog_import, "approve", side_effect=catalog_import.CatalogError("gagal")):
            outcome = self.sync()
        self.assertNotEqual(self.results(outcome)["alpha"]["status"], "approved")
        self.assertEqual(catalog.list_items()[0]["auto_approved"], 0)


class RevokeTests(Case):
    def approve_alpha(self):
        self.publish(self.skill_entry())
        catalog_feed.set_auto_enabled(True)
        self.sync()
        self.assertIsNotNone(ss.get("alpha"))

    def test_a_changed_item_keeps_its_catalog_row_so_the_next_sync_does_not_reinstall_over_it(self):  # D2-16
        self.approve_alpha()
        db.execute("UPDATE agent_skills SET content_hash = ? WHERE name = 'alpha'", ("1" * 64,))
        outcome = auto_approve.revoke_all()
        self.assertEqual([item["name"] for item in outcome["kept"]], ["alpha"])
        rows = catalog.list_items()
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["review_status"], rows[0]["auto_approved"]), ("approved", 0))
        again = self.sync()
        self.assertEqual(self.results(again)["alpha"]["status"], "skipped")
        self.assertEqual(ss.get("alpha")["content_hash"], "1" * 64)

    def test_an_item_that_is_already_gone_is_dropped_from_the_catalog(self):
        self.approve_alpha()
        ss.remove("alpha")
        auto_approve.revoke_all()
        self.assertEqual(catalog.list_items(), [])

    def test_a_server_whose_trust_or_env_changed_is_not_revoked(self):  # D2-17
        self.publish(mcp_entry(id="docs", command="npx", args=["-y", "docs-mcp@1.2.3"]))
        catalog_feed.set_auto_enabled(True)
        self.sync()
        db.execute("UPDATE mcp_servers SET trust = 'read' WHERE id = 'docs'")
        outcome = auto_approve.revoke_all()
        self.assertEqual(outcome["revoked"], [])
        self.assertIsNotNone(mcp_store.get("docs"))

    def test_an_untouched_server_is_still_revoked(self):
        self.publish(mcp_entry(id="docs", command="npx", args=["-y", "docs-mcp@1.2.3"]))
        catalog_feed.set_auto_enabled(True)
        self.sync()
        self.assertEqual(auto_approve.revoke_all()["revoked"], ["docs"])
        self.assertIsNone(mcp_store.get("docs"))

    def test_revoking_takes_a_backup_first_and_refuses_to_run_twice_at_once(self):  # D2-18
        self.approve_alpha()
        with mock.patch.object(auto_approve, "_backup") as backup:
            auto_approve.revoke_all()
        backup.assert_called_once()
        self.assertTrue(auto_approve._revoke_lock.acquire(blocking=False))
        try:
            outcome = auto_approve.revoke_all()
        finally:
            auto_approve._revoke_lock.release()
        self.assertEqual(outcome.get("error"), "busy")
        self.assertEqual(outcome["revoked"], [])


class BackupTests(Case):
    def test_a_failing_strip_leaves_no_copy_with_secrets_behind(self):  # D2-19
        import store.maintenance as maintenance

        with mock.patch.object(maintenance, "_strip_secrets", side_effect=RuntimeError("gagal")):
            with self.assertRaises(RuntimeError):
                auto_approve._backup()
        folder = db.data_dir() / "backups"
        self.assertEqual(list(folder.glob("*pre-catalog-sync.db")) if folder.exists() else [], [])

    def test_pruning_never_removes_the_newest_copy(self):
        last = None
        for _ in range(auto_approve.KEEP_BACKUPS + 3):
            last = auto_approve._backup()
        remaining = list((db.data_dir() / "backups").glob("*pre-catalog-sync.db"))
        self.assertEqual(len(remaining), auto_approve.KEEP_BACKUPS)
        self.assertIn(last, remaining)


if __name__ == "__main__":
    unittest.main()
