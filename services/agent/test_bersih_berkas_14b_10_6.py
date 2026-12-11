"""14b 10.6: berkas sementara buatan agen dideteksi, dihapus di akhir tugas hanya lewat kartu + checkpoint; execute_code dan run_skill_script ikut memindai cwd."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import rollback
import run_context
import tools_local as tl
import tools_skills
from store import audit, chat_data, db


class CleanupBase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve() / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def write(self, name, text="x"):
        """Berkas dibuat agen lewat write_file (kartu disetujui) sehingga tercatat checkpoint existed=0."""
        card = tl.dispatch_local_tool_call("write_file", {"path": str(self.work / name), "content": text})[0]["__approval__"]
        self.assertNotIn("error", tl.run_approval(card, True))
        return self.work / name

    def cleanup_card(self):
        return tl.dispatch_local_tool_call("cleanup_temp_files", {})[0]


class DetectionTests(CleanupBase):
    def test_positive_and_negative_names(self):
        for name in ("tmp_a.py", "scratch.txt", "out.tmp", "run_temp.log", "notes.bak", "debug.txt"):
            self.assertTrue(tl.is_temp_name(self.work / name), name)
        for name in ("template.docx", "tempo.txt", "report.docx", "attempt.md"):
            self.assertFalse(tl.is_temp_name(self.work / name), name)
        self.assertTrue(tl.is_temp_name(self.work / "scratch" / "data.csv"))

    def test_only_files_made_in_this_task_are_listed(self):
        (self.work / "tmp_lama.txt").write_text("milik pengguna")  # ada sebelum tugas, namanya mirip
        mine = self.write("tmp_baru.py")
        self.write("laporan.docx")  # dibuat tugas ini tetapi bukan sementara
        self.assertEqual(tl.temp_candidates(), [mine])

    def test_other_task_files_are_not_listed(self):
        self.write("tmp_a.py")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t2", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(tl.temp_candidates(), [])

    def test_no_task_id_lists_nothing(self):
        self.write("tmp_a.py")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id=None, conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(tl.temp_candidates(), [])


class CleanupFlowTests(CleanupBase):
    def test_nothing_to_clean_means_no_card(self):
        result = self.cleanup_card()
        self.assertNotIn("__approval__", result)
        self.assertEqual(result["found"], 0)

    def test_card_lists_files_and_deletes_nothing_before_approval(self):
        temp = self.write("tmp_a.py")
        self.write("laporan.docx")
        card = self.cleanup_card()["__approval__"]
        self.assertEqual(card["tool"], "cleanup_temp_files")
        self.assertEqual(card["args"]["paths"], [str(temp)])
        self.assertTrue(temp.exists())

    def test_approve_deletes_and_checkpoint_restores(self):
        temp = self.write("tmp_a.py", "isi penting")
        keep = self.write("laporan.docx")
        result = tl.run_approval(self.cleanup_card()["__approval__"], True)
        self.assertEqual(result["deleted"], 1)
        self.assertFalse(temp.exists())
        self.assertTrue(keep.exists())
        ids = [row["id"] for row in db.rows("SELECT id FROM checkpoints WHERE tool = 'cleanup_temp_files'")]
        self.assertEqual(len(ids), 1)
        self.assertEqual(len(rollback.restore(ids)["restored"]), 1)
        self.assertEqual(temp.read_text(), "isi penting")
        self.assertEqual(tl.temp_candidates(), [])  # sudah pernah dibersihkan: tidak ditawarkan lagi

    def test_deny_keeps_the_file(self):
        temp = self.write("tmp_a.py")
        result = tl.run_approval(self.cleanup_card()["__approval__"], False)
        self.assertEqual(result["error"], "denied_by_user")
        self.assertTrue(temp.exists())

    def test_forged_paths_are_not_deleted(self):
        self.write("tmp_a.py")
        lama = self.work / "tmp_lama.txt"
        lama.write_text("milik pengguna")
        approval = self.cleanup_card()["__approval__"]
        approval["args"]["paths"].append(str(lama))
        self.assertEqual(tl.run_approval(approval, True)["error"], "hook_changed_after_approval")  # 26.1: sidik kartu
        approval["args_sha"] = tl._args_sha(approval["tool"], approval["args"])  # lapisan kedua: sidik dipalsukan, daftar tetap diperiksa
        tl.run_approval(approval, True)
        self.assertTrue(lama.exists())

    def test_modified_by_user_file_gone_before_approval_is_safe(self):
        temp = self.write("tmp_a.py")
        approval = self.cleanup_card()["__approval__"]
        temp.unlink()
        self.assertEqual(tl.run_approval(approval, True)["error"], "nothing_to_delete")

    def test_session_allowance_never_applies(self):
        self.write("tmp_a.py")
        card = self.cleanup_card()["__approval__"]
        tl.run_approval(card, True, remember_for_session=True)
        self.write("tmp_b.py")
        self.assertIn("__approval__", self.cleanup_card())


class ScanCwdTests(CleanupBase):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(chat_data, "get_work_folder", return_value=str(self.work))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_execute_code_new_files_in_cwd_become_candidates(self):
        import tools_execute_code

        def fake_apply(args):
            (self.work / "tmp_dari_kode.txt").write_text("a")
            return {"ok": True}

        with mock.patch.object(tools_execute_code, "apply", fake_apply):
            tl._execute_approved("execute_code", {"code": "print(1)"})
        self.assertEqual([p.name for p in tl.temp_candidates()], ["tmp_dari_kode.txt"])

    def test_run_skill_script_new_files_in_cwd_become_candidates(self):
        import skill_sandbox

        def fake_run(name, script, args=None, **_):
            (self.work / "out.tmp").write_text("a")
            (self.work / "lama.txt").write_text("a")
            return {"ok": True}

        with mock.patch.object(skill_sandbox, "run_script", fake_run):
            tools_skills.dispatch_skill_tool_call("run_skill_script", {"name": "s", "script": "scripts/a.py"})
        self.assertEqual([p.name for p in tl.temp_candidates()], ["out.tmp"])

    def test_preexisting_user_file_is_not_a_candidate(self):
        (self.work / "tmp_lama.txt").write_text("pengguna")

        def run():
            (self.work / "tmp_lama.txt").write_text("diubah")
            return 1

        tl.scan_new_files("execute_code", run)
        self.assertEqual(tl.temp_candidates(), [])

    def test_no_work_folder_just_runs(self):
        with mock.patch.object(chat_data, "get_work_folder", return_value=None):
            self.assertEqual(tl.scan_new_files("execute_code", lambda: 7), 7)


if __name__ == "__main__":
    unittest.main()
