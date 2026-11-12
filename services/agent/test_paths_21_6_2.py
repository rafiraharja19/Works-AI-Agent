"""Fase 21.6-2 (B-F2, B-F4, B-F7, B-F10): jalur di luar folder selalu kartu, huruf asli nama berkas, variabel shell di amplop jadwal, hash hook yang konsisten."""

import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import approval_policy
import job_envelope
import smart_approval
import test_tools_local as base
import tool_hooks
import tools_local as tl
from store import app_settings, audit, db


class MoveFilesOutsideTests(base.LocalToolCase):
    """B-F2: allow rule dan smart approval tidak boleh melewati kartu untuk pemindahan yang menyentuh jalur di luar folder izin."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        (self.work / "a.txt").write_text("a", encoding="utf-8")
        (self.outside / "b.txt").write_text("b", encoding="utf-8")
        approval_policy.add_rule("allow", "file", ".*", "semua berkas")

    def moves(self, source, dest):
        return {"moves": [{"from": str(source), "to": str(dest)}]}

    def test_inside_only_move_may_follow_the_allow_rule(self):
        verdict = approval_policy.evaluate("move_files", self.moves(self.work / "a.txt", self.work / "b.txt"))
        self.assertEqual(verdict.kind, "allow")

    def test_any_outside_path_forces_a_card_even_with_a_matching_allow_rule(self):
        for args in (self.moves(self.outside / "b.txt", self.work / "x.txt"), self.moves(self.work / "a.txt", self.outside / "y.txt")):
            with self.subTest(args=args):
                self.assertEqual(approval_policy.evaluate("move_files", args).kind, "ask")

    def test_smart_approval_never_waves_through_outside_paths(self):
        with mock.patch.object(smart_approval, "_light_model", return_value="m"), mock.patch.object(smart_approval, "_generate", return_value='{"risk": "low"}'):
            inside = smart_approval.allows("move_files", self.moves(self.work / "a.txt", self.work / "c.txt"))
            outside = smart_approval.allows("move_files", self.moves(self.outside / "b.txt", self.work / "d.txt"))
        self.assertTrue(inside[0])
        self.assertFalse(outside[0])
        self.assertIn("outside", outside[1])


class OriginalCaseTests(base.LocalToolCase):
    """B-F4: nama berkas baru mempertahankan huruf aslinya (dulu menjadi huruf kecil di Windows)."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)

    def test_write_file_inside_keeps_the_case(self):
        card = tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "Catatan Kuliah BARU.txt"), "content": "x"})[0]["__approval__"]
        tl.run_approval(card, True)
        self.assertIn("Catatan Kuliah BARU.txt", [p.name for p in self.work.iterdir()])

    def test_move_to_a_new_name_keeps_the_case_inside_and_outside(self):
        (self.work / "lama.txt").write_text("a", encoding="utf-8")
        (self.outside / "luar.txt").write_text("b", encoding="utf-8")
        moves = [
            {"from": str(self.work / "lama.txt"), "to": str(self.work / "Judul Baru.TXT")},
            {"from": str(self.outside / "luar.txt"), "to": str(self.outside / "Hasil_Akhir.Txt")},
        ]
        card = tl.dispatch_local_tool_call("move_files", {"moves": moves})[0]["__approval__"]
        result = tl.run_approval(card, True)
        self.assertNotIn("error", result)
        self.assertIn("Judul Baru.TXT", [p.name for p in self.work.iterdir()])
        self.assertIn("Hasil_Akhir.Txt", [p.name for p in self.outside.iterdir()])

    def test_resolve_path_returns_the_original_spelling_but_checks_with_the_canonical_one(self):
        import permissions

        resolved = permissions.resolve_path(str(self.work / "Campur Huruf.md"), "readwrite")
        self.assertEqual(resolved.name, "Campur Huruf.md")


class EnvelopeShellVariableTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        folder = audit.normalize(self.tmp.name)
        self.envelope = job_envelope.RunEnvelope(
            job_id="j", read_folders=(folder,), write_folders=(folder,), tools=frozenset({"run_shell"}),
            patterns=(re.compile(r"^(mkdir|dir|echo) "),), max_actions=5,
        )
        self.cwd = self.tmp.name

    def ok(self, command):
        return job_envelope._shell_ok(self.envelope, {"command": command, "cwd": self.cwd})[0]

    def test_variable_references_are_rejected(self):
        for command in (
            "dir $HOME",
            "dir $env:USERPROFILE",
            "dir $env:APPDATA\\x",
            "mkdir $HOME/ssh-copy",
            "echo $PATH",
            "dir $x",
            "dir ${HOME}",
            "dir $(pwd)",
            "dir %USERPROFILE%",
        ):
            with self.subTest(command=command):
                self.assertFalse(self.ok(command))

    def test_plain_commands_inside_the_folder_still_pass(self):
        self.assertTrue(self.ok(f'mkdir "{self.tmp.name}\\baru"'))
        self.assertTrue(self.ok("dir ."))
        self.assertTrue(self.ok("echo halo"))

    def test_a_dollar_sign_that_is_not_a_variable_is_allowed(self):
        self.assertTrue(self.ok("echo harga 5$"))


class HookHashTests(unittest.TestCase):
    def test_relative_script_is_hashed_where_it_will_run(self):
        # hook dijalankan dengan cwd = folder temp; hash harus diambil dari berkas yang sama, bukan dari cwd backend.
        script = Path(tempfile.gettempdir()) / "works_hook_test_21_6_2.py"
        script.write_text("print('a')", encoding="utf-8")
        self.addCleanup(script.unlink)
        hashes = tool_hooks.script_hashes(["python", script.name])
        self.assertIn(os.path.abspath(script), hashes)

    def test_same_script_by_absolute_and_relative_name_hash_identically(self):
        script = Path(tempfile.gettempdir()) / "works_hook_test_21_6_2b.py"
        script.write_text("print('b')", encoding="utf-8")
        self.addCleanup(script.unlink)
        self.assertEqual(tool_hooks.script_hashes([str(script)]), tool_hooks.script_hashes([script.name]))

    def test_missing_relative_script_is_not_hashed_from_the_backend_cwd(self):
        here = Path.cwd() / "works_hook_only_in_cwd_21_6_2.py"
        here.write_text("x", encoding="utf-8")
        self.addCleanup(here.unlink)
        self.assertEqual(tool_hooks.script_hashes([here.name]), {})  # tidak ada di folder eksekusi (temp)

    def test_more_matches_than_the_limit_are_reported_not_silently_dropped(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        hooks = [{"enabled": True, "event": "pre_tool", "tools": ["*"], "id": str(i)} for i in range(tool_hooks.MAX_MATCHED + 2)]
        with mock.patch.object(tool_hooks, "enabled", return_value=True), mock.patch.object(tool_hooks, "list_hooks", return_value=hooks):
            with self.assertLogs(tool_hooks.logger, level="WARNING") as logs:
                matched = tool_hooks.matching("pre_tool", "run_shell")
        self.assertEqual(len(matched), tool_hooks.MAX_MATCHED)
        self.assertTrue(any(str(len(hooks)) in line for line in logs.output))


if __name__ == "__main__":
    unittest.main()
