"""Rollback giliran dari checkpoint (15.1-e): daftar giliran, diff, pemulihan satu atau semua berkas, dan API-nya."""

import io
import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import remote_access
import rollback
import run_context
import tools_local as tl
import upload_limits
from store import app_settings, audit, checkpoints, db


class RollbackCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(self.root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.work = self.root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")

    def in_turn(self, task_id: str, conversation_id: str = "c1"):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id=task_id, conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def approve(self, tool: str, args: dict) -> dict:
        response, _ = tl.dispatch_local_tool_call(tool, args)
        approval = dict(response["__approval__"])
        approval.pop("question", None)
        result = tl.run_approval(approval, approved=True)
        self.assertNotIn("error", result, result)
        return result

    def a_and_b_turn(self):
        """Satu giliran t1: menimpa a.txt (lama -> baru), mengedit a.txt lagi, dan membuat b.txt."""
        a, b = self.work / "a.txt", self.work / "b.txt"
        a.write_bytes(b"lama")
        self.in_turn("t1")
        self.approve("write_file", {"path": str(a), "content": "baru", "overwrite": True})
        self.approve("edit", {"path": str(a), "old_text": "baru", "new_text": "lebih baru"})
        self.approve("write_file", {"path": str(b), "content": "berkas baru"})
        return a, b

    def turn_ids(self, turn: dict) -> list[int]:
        return [item["id"] for item in turn["files"]]


class ListTurnsTests(RollbackCase):
    def test_a_turn_collapses_to_the_earliest_checkpoint_per_file(self):  # C7-19
        a, b = self.a_and_b_turn()
        turns = rollback.list_turns("c1")
        self.assertEqual(len(turns), 1)
        turn = turns[0]
        self.assertEqual(turn["id"], "t1")
        files = {Path(item["path"]).name: item for item in turn["files"]}
        self.assertEqual(sorted(files), ["a.txt", "b.txt"])
        self.assertEqual((files["a.txt"]["existed"], files["a.txt"]["status"], files["a.txt"]["tool"]), (True, "changed", "write_file"))
        self.assertEqual((files["b.txt"]["existed"], files["b.txt"]["status"]), (False, "changed"))
        self.assertEqual(checkpoints.read_blob(db.row("SELECT blob_hash FROM checkpoints WHERE id = ?", (files["a.txt"]["id"],))["blob_hash"]), b"lama")

    def test_turns_are_newest_first_and_scoped_to_the_conversation(self):
        a, _ = self.a_and_b_turn()
        self.in_turn("t2")
        c = self.work / "c.txt"
        c.write_bytes(b"c0")
        self.approve("write_file", {"path": str(c), "content": "c1", "overwrite": True})
        self.in_turn("t9", conversation_id="lain")
        self.approve("write_file", {"path": str(self.work / "z.txt"), "content": "z"})
        self.assertEqual([turn["id"] for turn in rollback.list_turns("c1")], ["t2", "t1"])
        self.assertEqual([turn["id"] for turn in rollback.list_turns("lain")], ["t9"])
        self.assertEqual(rollback.list_turns("tidak-ada"), [])

    def test_status_is_unchanged_when_the_file_already_matches_its_checkpoint(self):
        a, b = self.a_and_b_turn()
        a.write_bytes(b"lama")
        b.unlink()
        statuses = {Path(item["path"]).name: item["status"] for item in rollback.list_turns("c1")[0]["files"]}
        self.assertEqual(statuses, {"a.txt": "unchanged", "b.txt": "unchanged"})

    def test_unavailable_files_say_why(self):
        a, _ = self.a_and_b_turn()
        db.execute("UPDATE checkpoints SET blob_hash = NULL WHERE path LIKE '%a.txt' AND existed = 1")
        item = {Path(entry["path"]).name: entry for entry in rollback.list_turns("c1")[0]["files"]}["a.txt"]
        self.assertEqual((item["status"], item["reason"]), ("unavailable", "no_copy"))


class RestoreTests(RollbackCase):
    def test_restoring_a_whole_turn_brings_back_old_content_and_removes_new_files(self):  # C7-19
        a, b = self.a_and_b_turn()
        turn = rollback.list_turns("c1")[0]
        report = rollback.restore(self.turn_ids(turn))
        self.assertEqual(report["skipped"], [])
        self.assertEqual(sorted(item["action"] for item in report["restored"]), ["deleted", "restored"])
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertFalse(b.exists())
        row = audit.recent(5, "rollback")[0]
        self.assertEqual((row["decision"], row["actor"], row["tier"]), ("executed", "user", "write"))
        t1 = next(turn for turn in rollback.list_turns("c1") if turn["id"] == "t1")  # giliran rollback sendiri kini yang terbaru
        self.assertEqual({Path(item["path"]).name: item["status"] for item in t1["files"]}, {"a.txt": "unchanged", "b.txt": "unchanged"})
        self.assertEqual(rollback.list_turns("c1")[0]["tools"], ["rollback"])

    def test_restoring_one_file_leaves_the_others(self):  # C7-20
        a, b = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        rollback.restore([files["a.txt"]])
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertEqual(b.read_bytes(), b"berkas baru")

    def test_a_rollback_can_be_undone_because_it_makes_its_own_checkpoint(self):  # C7-20
        a, b = self.a_and_b_turn()
        rollback.restore(self.turn_ids(rollback.list_turns("c1")[0]))
        undo_ids = [row["id"] for row in db.rows("SELECT id FROM checkpoints WHERE tool = 'rollback' ORDER BY id")]
        self.assertEqual(len(undo_ids), 2)
        rollback.restore(undo_ids)
        self.assertEqual(a.read_bytes(), b"lebih baru")
        self.assertEqual(b.read_bytes(), b"berkas baru")

    def test_folder_no_longer_allowed_blob_gone_and_no_copy_are_skipped_with_reasons(self):  # C7-21
        app_settings.set_outside_access(False)  # folder yang dicabut dianggap di luar izin; dengan akses luar aktif (16b) pemulihan berkas yang dulu disetujui tetap boleh
        a, b = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        db.execute("UPDATE checkpoints SET blob_hash = NULL WHERE id = ?", (files["a.txt"],))
        report = rollback.restore([files["a.txt"]])
        self.assertEqual([(item["reason"]) for item in report["skipped"]], ["no_copy"])
        other = self.work / "c.txt"
        other.write_bytes(b"c0")
        self.approve("write_file", {"path": str(other), "content": "c1", "overwrite": True})
        row = db.rows("SELECT * FROM checkpoints WHERE path LIKE '%c.txt'")[0]
        checkpoints._blob_path(row["blob_hash"]).unlink()
        self.assertEqual([item["reason"] for item in rollback.restore([row["id"]])["skipped"]], ["blob_missing"])
        audit.remove_folder(str(self.work))
        self.assertEqual([item["reason"] for item in rollback.restore([files["b.txt"]])["skipped"]], ["folder_not_allowed"])
        self.assertEqual((a.read_bytes(), b.read_bytes(), other.read_bytes()), (b"lebih baru", b"berkas baru", b"c1"))

    def test_unknown_ids_are_skipped_and_an_empty_request_is_rejected(self):
        self.assertEqual(rollback.restore([999])["skipped"][0]["reason"], "not_found")
        with self.assertRaises(ValueError):
            rollback.restore([])

    def test_when_the_same_file_is_requested_twice_the_earliest_checkpoint_wins(self):
        a, _ = self.a_and_b_turn()
        ids = [row["id"] for row in db.rows("SELECT id FROM checkpoints WHERE path LIKE '%a.txt' ORDER BY id")]
        self.assertEqual(len(ids), 2)
        rollback.restore(list(reversed(ids)))
        self.assertEqual(a.read_bytes(), b"lama")

    def test_a_failed_pre_restore_snapshot_aborts_that_file(self):
        a, _ = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        with mock.patch.object(checkpoints, "_store_blob", side_effect=OSError("disk penuh")):
            report = rollback.restore([files["a.txt"]])
        self.assertEqual([item["reason"] for item in report["skipped"]], ["checkpoint_failed"])
        self.assertEqual(a.read_bytes(), b"lebih baru")


class DiffTests(RollbackCase):
    def test_diff_shows_current_content_as_removed_and_the_restored_content_as_added(self):  # C7-20
        a, _ = self.a_and_b_turn()
        files = {Path(item["path"]).name: item["id"] for item in rollback.list_turns("c1")[0]["files"]}
        result = rollback.diff_for(files["a.txt"])
        for fragment in ("--- a/a.txt", "+++ b/a.txt", "-lebih baru", "+lama"):
            self.assertIn(fragment, result["diff"])
        self.assertFalse(result["binary"])
        deletion = rollback.diff_for(files["b.txt"])
        self.assertIn("-berkas baru", deletion["diff"])

    def test_binary_files_have_no_diff(self):  # C7-20
        path = self.work / "d.bin"
        path.write_bytes(b"\x00\x01lama")
        self.in_turn("t1")
        self.approve("write_file", {"path": str(path), "content": "x", "overwrite": True})
        row = db.rows("SELECT id FROM checkpoints")[0]
        self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False})

    def test_unknown_checkpoint_raises_lookup_error(self):
        with self.assertRaises(LookupError):
            rollback.diff_for(12345)

    def test_reportlab_pdf_without_nul_is_detected_as_binary(self):
        from reportlab.pdfgen import canvas

        buf = io.BytesIO()
        pdf = canvas.Canvas(buf)
        pdf.drawString(72, 720, "Kalkulator Advance Python")
        pdf.showPage()
        pdf.save()
        pdf_bytes = buf.getvalue()
        self.assertNotIn(b"\x00", pdf_bytes)
        path = self.work / "Kalkulator_Advance_Python.pdf"
        path.write_bytes(pdf_bytes)
        checkpoints.record_created([path], tool="run_shell", conversation_id="c1", task_id="t1")
        row = db.rows("SELECT id FROM checkpoints")[0]
        self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False})

    def test_magic_bytes_without_known_extension_are_detected_as_binary(self):
        samples = [
            ("pdf_magic.dat", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"),
            ("png_magic.dat", b"\x89PNG\r\n\x1a\nIHDR"),
            ("jpg_magic.dat", b"\xff\xd8\xff\xe0JFIF"),
            ("zip_magic.dat", b"PK\x03\x04minimal"),
            ("gif_magic.dat", b"GIF89a12345"),
            ("riff_magic.dat", b"RIFF1234WAVE"),
            ("gz_magic.dat", b"\x1f\x8b\x08\x00gzip"),
            ("sqlite_magic.dat", b"SQLite format 3\x00header"),
        ]
        for filename, payload in samples:
            path = self.work / filename
            path.write_bytes(payload)
            checkpoints.record_created([path], tool="run_shell", conversation_id="c1", task_id="t1")
            row = db.row("SELECT id FROM checkpoints WHERE path = ?", (str(path),))
            self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False}, filename)

    def test_invalid_utf8_without_nul_is_detected_as_binary(self):
        path = self.work / "raw.txt"
        path.write_bytes(b"header \x80\xfe\xff tail")
        checkpoints.record_created([path], tool="run_shell", conversation_id="c1", task_id="t1")
        row = db.rows("SELECT id FROM checkpoints")[0]
        self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False})

    def test_utf8_text_with_emoji_and_non_ascii_across_sample_boundary_diffs_normally(self):
        # Uji 3 posisi potongan tepat di tengah emoji 4-byte pada batas sampel 8192 byte.
        for pad in (8189, 8190, 8191):
            path = self.work / f"catatan_{pad}.md"
            text = ("a" * pad) + "😀 Halo dunia — ringkasan café 日本語\nbaris baru\n"
            path.write_text(text, encoding="utf-8")
            checkpoints.record_created([path], tool="write_file", conversation_id="c1", task_id="t1")
            row = db.row("SELECT id FROM checkpoints WHERE path = ?", (str(path),))
            result = rollback.diff_for(row["id"])
            self.assertFalse(result["binary"], f"false positive binary pada pad={pad}")
            self.assertIsNotNone(result["diff"])
            self.assertIn("😀 Halo dunia", result["diff"])

    def test_large_known_binary_extension_returns_binary_instead_of_too_large(self):
        path = self.work / "besar.pdf"
        path.write_bytes(b"%PDF-1.4\n" + (b"x" * 64))
        checkpoints.record_created([path], tool="run_shell", conversation_id="c1", task_id="t1")
        row = db.rows("SELECT id FROM checkpoints")[0]
        with mock.patch.object(tl, "MAX_READ_BYTES", 16):
            self.assertEqual(rollback.diff_for(row["id"]), {"diff": None, "binary": True, "truncated": False})


class ContentEndpointTests(RollbackCase):
    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(False)
        self.client = TestClient(main.app)

    def _record(self, path: Path, conversation_id: str = "c1") -> int:
        checkpoints.record_created([path], tool="run_shell", conversation_id=conversation_id, task_id="t1")
        row = db.row("SELECT id FROM checkpoints WHERE path = ? ORDER BY id DESC LIMIT 1", (str(path),))
        return int(row["id"])

    def _make_symlink(self, link: Path, target: Path) -> None:
        try:
            os.symlink(target, link)
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak diizinkan di mesin ini")

    def test_content_returns_pdf_with_security_headers_and_allowlist_mime(self):
        target = self.work / "laporan.pdf"
        target.write_bytes(b"%PDF-1.4 isi")
        cp_id = self._record(target, "c1")
        resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.content, b"%PDF-1.4 isi")
        self.assertEqual(resp.headers["content-type"], "application/pdf")
        self.assertEqual(resp.headers["x-content-type-options"], "nosniff")
        self.assertEqual(resp.headers["content-security-policy"], "sandbox")
        self.assertEqual(resp.headers["cache-control"], "no-store")

    def test_content_rejects_other_conversation_and_missing_checkpoint(self):
        target = self.work / "milik_c1.pdf"
        target.write_bytes(b"%PDF-1.4 rahasia")
        cp_id = self._record(target, "c1")
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c2"}).status_code, 404)
        self.assertEqual(self.client.get(f"/api/checkpoints/99999/content", params={"conversation_id": "c1"}).status_code, 404)
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_id}/content").status_code, 422)
        db.execute("UPDATE checkpoints SET conversation_id = NULL WHERE id = ?", (cp_id,))
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"}).status_code, 404)

    def test_content_rejects_disallowed_folder_sensitive_name_disallowed_extension_and_missing_file(self):
        pdf = self.work / "ok.pdf"
        pdf.write_bytes(b"%PDF-1.4")
        cp_pdf = self._record(pdf, "c1")

        html = self.work / "page.html"
        html.write_text("<script>alert(1)</script>", encoding="utf-8")
        cp_html = self._record(html, "c1")
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_html}/content", params={"conversation_id": "c1"}).status_code, 415)

        svg = self.work / "icon.svg"
        svg.write_text("<svg></svg>", encoding="utf-8")
        cp_svg = self._record(svg, "c1")
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_svg}/content", params={"conversation_id": "c1"}).status_code, 415)

        secret = self.work / "credentials.json"
        secret.write_text('{"k":"v"}', encoding="utf-8")
        cp_secret = self._record(secret, "c1")
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_secret}/content", params={"conversation_id": "c1"}).status_code, 403)

        missing = self.work / "hilang.pdf"
        cp_missing = self._record(missing, "c1")
        self.assertEqual(self.client.get(f"/api/checkpoints/{cp_missing}/content", params={"conversation_id": "c1"}).status_code, 404)

        audit.remove_folder(str(self.work))
        resp = self.client.get(f"/api/checkpoints/{cp_pdf}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(resp.json()["detail"]["code"], "folder_not_allowed")

    def test_content_enforces_max_upload_file_bytes(self):
        small = self.work / "pas.pdf"
        small.write_bytes(b"a" * 16)
        cp_small = self._record(small, "c1")
        big = self.work / "besar.pdf"
        big.write_bytes(b"a" * 17)
        cp_big = self._record(big, "c1")
        with mock.patch.object(upload_limits, "MAX_UPLOAD_FILE_BYTES", 16):
            self.assertEqual(self.client.get(f"/api/checkpoints/{cp_small}/content", params={"conversation_id": "c1"}).status_code, 200)
            resp = self.client.get(f"/api/checkpoints/{cp_big}/content", params={"conversation_id": "c1"})
            self.assertEqual(resp.status_code, 413)
            self.assertEqual(resp.json()["detail"]["code"], "file_too_large")

    def test_content_rejects_symlink_to_outside(self):
        outside = self.root / "luar.pdf"
        outside.write_bytes(b"RAHASIA-LUAR")
        link = self.work / "tautan.pdf"
        self._make_symlink(link, outside)
        cp_id = self._record(link, "c1")
        resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 403)
        self.assertNotIn(b"RAHASIA-LUAR", resp.content)

    @unittest.skipUnless(os.name == "nt", "junction hanya di Windows")
    def test_content_rejects_windows_junction_parent(self):
        outside = self.root / "luar"
        outside.mkdir()
        (outside / "rahasia.pdf").write_bytes(b"RAHASIA-JUNCTION")
        junction = self.work / "sambungan"
        subprocess.run(["cmd", "/c", "mklink", "/J", str(junction), str(outside)], check=True, capture_output=True)
        self.addCleanup(os.rmdir, junction)
        cp_id = self._record(junction / "rahasia.pdf", "c1")
        resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 403)
        self.assertNotIn(b"RAHASIA-JUNCTION", resp.content)

    @unittest.skipUnless(os.name == "nt", "junction hanya di Windows")
    def test_content_toctou_parent_swapped_to_outside_junction_before_open(self):
        sub = self.work / "sub"
        sub.mkdir()
        target = sub / "laporan.pdf"
        target.write_bytes(b"%PDF-asli")
        outside = self.root / "luar"
        outside.mkdir()
        (outside / "laporan.pdf").write_bytes(b"RAHASIA-TOCTOU")
        cp_id = self._record(target, "c1")
        original_open = open
        swapped = False

        def swap_before_open(file, *args, **kwargs):
            nonlocal swapped
            mode = args[0] if args else kwargs.get("mode", "r")
            if not swapped and Path(file) == target and "r" in mode and "b" in mode:
                swapped = True
                target.unlink()
                os.rmdir(sub)
                subprocess.run(["cmd", "/c", "mklink", "/J", str(sub), str(outside)], check=True, capture_output=True)
            return original_open(file, *args, **kwargs)

        try:
            with mock.patch("builtins.open", swap_before_open):
                resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
            self.assertTrue(swapped)
            self.assertEqual(resp.status_code, 403)
            self.assertNotIn(b"RAHASIA-TOCTOU", resp.content)
        finally:
            if swapped and os.path.isjunction(sub):
                os.rmdir(sub)

    def test_content_toctou_file_replaced_between_stat_and_open(self):
        target = self.work / "laporan.pdf"
        target.write_bytes(b"%PDF-asli")
        replacement = self.work / "pengganti.pdf"
        replacement.write_bytes(b"RAHASIA-PENGGANTI")
        cp_id = self._record(target, "c1")
        original_open = open
        swapped = False

        def replace_before_open(file, *args, **kwargs):
            nonlocal swapped
            mode = args[0] if args else kwargs.get("mode", "r")
            if not swapped and Path(file) == target and "r" in mode and "b" in mode:
                swapped = True
                os.replace(replacement, target)
            return original_open(file, *args, **kwargs)

        with mock.patch("builtins.open", replace_before_open):
            resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertTrue(swapped)
        self.assertEqual(resp.status_code, 403)
        self.assertNotIn(b"RAHASIA-PENGGANTI", resp.content)

    def test_content_toctou_handle_redirected_outside_and_non_regular_handle(self):
        target = self.work / "laporan.pdf"
        target.write_bytes(b"%PDF-asli")
        outside = self.root / "rahasia.pdf"
        outside.write_bytes(b"RAHASIA-LUAR")
        cp_id = self._record(target, "c1")
        original_open = open

        def redirect_open(file, *args, **kwargs):
            mode = args[0] if args else kwargs.get("mode", "r")
            if Path(file) == target and "r" in mode and "b" in mode:
                return original_open(outside, *args, **kwargs)
            return original_open(file, *args, **kwargs)

        with mock.patch("builtins.open", redirect_open):
            resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 403)
        self.assertNotIn(b"RAHASIA-LUAR", resp.content)

        real_fstat = os.fstat

        def fake_fstat(fd):
            st = real_fstat(fd)
            fields = list(st)
            fields[0] = stat.S_IFIFO | 0o600
            return os.stat_result(fields)

        with mock.patch("os.fstat", fake_fstat):
            resp = self.client.get(f"/api/checkpoints/{cp_id}/content", params={"conversation_id": "c1"})
        self.assertEqual(resp.status_code, 403)

    def test_content_endpoint_is_not_exposed_on_remote_access(self):
        self.assertFalse(remote_access.is_allowed("GET", "/api/checkpoints/1/content"))


class ApiTests(RollbackCase):
    def test_endpoints_list_diff_and_restore(self):  # C7-19, C7-20
        a, b = self.a_and_b_turn()
        client = TestClient(main.app)
        turns = client.get("/api/checkpoints", params={"conversation_id": "c1"}).json()["turns"]
        self.assertEqual([turn["id"] for turn in turns], ["t1"])
        ids = [item["id"] for item in turns[0]["files"]]
        diff = client.get(f"/api/checkpoints/{ids[0]}/diff").json()
        self.assertIn("diff", diff)
        report = client.post("/api/checkpoints/restore", json={"checkpoint_ids": ids}).json()
        self.assertEqual(len(report["restored"]), 2)
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertFalse(b.exists())

    def test_endpoint_validation_and_errors(self):
        client = TestClient(main.app)
        self.assertEqual(client.get("/api/checkpoints").status_code, 422)
        self.assertEqual(client.get("/api/checkpoints/999/diff").status_code, 404)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": []}).status_code, 422)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": ["x"]}).status_code, 422)
        self.assertEqual(client.post("/api/checkpoints/restore", json={"checkpoint_ids": [1], "tambahan": 1}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
