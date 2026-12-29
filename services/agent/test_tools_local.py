"""Fase 4: tool lokal (baca/tulis/shell) dengan izin folder, persetujuan lewat jeda, audit, dan data tidak tepercaya."""

import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import executor
import gemini_client
import approval_policy
import resume_guard
import run_context
import tools_local as tl
import untrusted
from ask_user_args import validate_ask_args
from resume_guard import validate_resumable_state
from store import audit, db, app_settings

MODEL = "gemini-3.1-flash-lite"


def python_command(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class LocalToolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        app_settings.set_outside_access(False)  # kasus lama menguji mode tertutup; akses luar folder (16b) diuji di OutsideAccessTests
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.work = self.root / "kerja"
        self.work.mkdir()
        self.outside = self.root / "luar"
        self.outside.mkdir()
        audit.add_folder(str(self.work), "readwrite")

    def audit_rows(self, tool=None):
        return [(r["tool"], r["decision"]) for r in reversed(audit.recent(50, tool))]


class ReadToolTests(LocalToolCase):
    def test_list_and_read_inside_allowed_folder_are_automatic_and_marked_untrusted(self):
        (self.work / "a.txt").write_text("halo dunia", encoding="utf-8")
        (self.work / "sub").mkdir()
        listing, _ = tl.dispatch_local_tool_call("list_dir", {"path": str(self.work)})
        self.assertEqual([(e["name"], e["type"]) for e in listing["entries"]], [("sub", "dir"), ("a.txt", "file")])
        self.assertTrue(untrusted.is_marked(listing))
        read, _ = tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "a.txt")})
        self.assertEqual(read["content"], "halo dunia")
        self.assertTrue(untrusted.is_marked(read))
        self.assertEqual(self.audit_rows(), [("list_dir", "allowed"), ("read_file", "allowed")])

    def test_outside_paths_are_blocked_and_audited(self):
        (self.outside / "rahasia.txt").write_text("x")
        for path in (str(self.outside / "rahasia.txt"), str(self.work / ".." / "luar" / "rahasia.txt")):
            response, _ = tl.dispatch_local_tool_call("read_file", {"path": path})
            self.assertEqual(response["error"], "permission_denied")
        self.assertEqual(self.audit_rows("read_file"), [("read_file", "blocked")] * 2)

    def test_read_missing_path_is_not_found(self):
        self.assertEqual(tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "tidak_ada.txt")})[0]["error"], "not_found")

    def test_read_limits_and_binary(self):
        (self.work / "besar.txt").write_text("a" * 100, encoding="utf-8")
        response, _ = tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "besar.txt"), "max_chars": 10})
        self.assertEqual((len(response["content"]), response["truncated"], response["total_chars"]), (10, True, 100))
        (self.work / "bin.dat").write_bytes(b"\x00\x01\x02")
        self.assertEqual(tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "bin.dat")})[0]["error"], "binary_file")
        self.assertEqual(tl.dispatch_local_tool_call("read_file", {"path": str(self.work)})[0]["error"], "not_a_file")

    def numbered_file(self, name: str, lines: int) -> Path:
        path = self.work / name
        path.write_bytes(("\n".join(f"baris {i}" for i in range(1, lines + 1)) + "\n").encode("utf-8"))  # byte persis: write_text di Windows mengubah \n jadi \r\n
        return path

    def read(self, path: Path, **args):
        return tl.dispatch_local_tool_call("read_file", {"path": str(path), **args})[0]

    def test_offset_and_limit_return_numbered_lines_and_next_offset(self):  # C7-04
        path = self.numbered_file("lima_ribu.txt", 5000)
        response = self.read(path, offset=1001, limit=50)
        self.assertEqual((response["start_line"], response["end_line"], response["total_lines"], response["next_offset"]), (1001, 1050, 5000, 1051))
        lines = response["content"].split("\n")
        self.assertEqual(len(lines), 50)
        self.assertEqual(lines[0], "  1001\tbaris 1001")
        self.assertEqual(lines[-1], "  1050\tbaris 1050")
        self.assertTrue(response["truncated"])
        self.assertTrue(untrusted.is_marked(response))

    def test_last_page_has_no_next_offset(self):
        path = self.numbered_file("sepuluh.txt", 10)
        response = self.read(path, offset=6, limit=50)
        self.assertEqual((response["start_line"], response["end_line"], response["total_lines"]), (6, 10, 10))
        self.assertNotIn("next_offset", response)
        self.assertFalse(response["truncated"])

    def test_legacy_calls_keep_raw_content_and_default_to_400_lines(self):  # C7-05
        path = self.numbered_file("seribu.txt", 1000)
        response = self.read(path)
        self.assertEqual((response["start_line"], response["end_line"], response["next_offset"], response["truncated"]), (1, 400, 401, True))
        self.assertTrue(response["content"].startswith("baris 1\nbaris 2\n"))
        self.assertNotIn("\t", response["content"])
        (self.work / "satu.txt").write_text("a" * 100, encoding="utf-8")
        legacy = self.read(self.work / "satu.txt", max_chars=10)
        self.assertEqual((legacy["content"], legacy["truncated"], legacy["total_chars"]), ("a" * 10, True, 100))

    def test_limit_is_clamped_to_2000_and_offset_past_the_end_is_an_error(self):  # C7-06
        response = self.read(self.numbered_file("tigaribu.txt", 3000), limit=5000)
        self.assertEqual((response["end_line"], response["next_offset"]), (2000, 2001))
        small = self.read(self.numbered_file("sepuluh2.txt", 10), offset=99999)
        self.assertEqual((small["error"], small["total_lines"]), ("offset_out_of_range", 10))

    def test_invalid_offset_and_limit_fall_back_to_defaults(self):
        path = self.numbered_file("dua_puluh.txt", 20)
        response = self.read(path, offset="abc", limit=-3)
        self.assertEqual(response["start_line"], 1)
        self.assertGreaterEqual(response["end_line"], 1)

    def test_char_cap_inside_a_page_reports_where_to_continue(self):
        path = self.work / "panjang.txt"
        path.write_text("\n".join("x" * 100 for _ in range(10)), encoding="utf-8")
        response = self.read(path, offset=1, limit=10, max_chars=250)
        self.assertTrue(response["truncated"])
        self.assertLess(response["end_line"], 10)
        self.assertIn(response["next_offset"], (response["end_line"], response["end_line"] + 1))

    def test_crlf_files_are_numbered_without_carriage_returns_and_read_raw_when_unpaged(self):
        path = self.work / "crlf.txt"
        path.write_bytes(b"satu\r\ndua\r\ntiga\r\n")
        paged = self.read(path, offset=2, limit=2)
        self.assertEqual(paged["content"], "     2\tdua\n     3\ttiga")
        self.assertEqual(self.read(path)["content"], "satu\r\ndua\r\ntiga\r\n")

    def test_empty_file_reads_as_empty_content(self):
        (self.work / "kosong.txt").write_text("", encoding="utf-8")
        response = self.read(self.work / "kosong.txt")
        self.assertEqual((response["content"], response["total_lines"], response["truncated"]), ("", 0, False))

    def test_paginated_read_keeps_the_audit_and_permission_rules(self):
        (self.outside / "x.txt").write_text("rahasia")
        self.assertEqual(self.read(self.outside / "x.txt", offset=1, limit=5)["error"], "permission_denied")
        self.numbered_file("ok.txt", 3)
        self.read(self.work / "ok.txt", offset=2, limit=1)
        self.assertEqual(self.audit_rows("read_file"), [("read_file", "blocked"), ("read_file", "allowed")])


class SearchToolTests(LocalToolCase):
    def search(self, **args):
        return tl.dispatch_local_tool_call("search_files", {"path": str(self.work), **args})[0]

    @unittest.skipUnless(os.name == "nt", "junction hanya ada di Windows")
    def test_a_junction_pointing_outside_the_allowed_folder_is_not_followed(self):  # C7-07
        (self.outside / "luar.txt").write_text("tagihan RAHASIA-DI-LUAR", encoding="utf-8")
        (self.work / "dalam.txt").write_text("tagihan biasa", encoding="utf-8")
        made = subprocess.run(["cmd", "/c", "mklink", "/J", str(self.work / "pintasan"), str(self.outside)], capture_output=True)
        if made.returncode != 0:
            self.skipTest("junction tidak bisa dibuat")
        found = self.search(query="tagihan")
        paths = " ".join(hit["path"] for hit in found["results"])
        self.assertIn("dalam.txt", paths)
        self.assertNotIn("luar.txt", paths)
        self.assertNotIn("RAHASIA-DI-LUAR", str(found))
        by_name = self.search(name="luar.txt")
        self.assertEqual(by_name["results"], [])

    def test_name_and_content_matches_skip_binary_files(self):  # C7-07
        (self.work / "tagihan_mei.txt").write_text("isi apa saja", encoding="utf-8")
        (self.work / "catatan.txt").write_bytes(b"satu\ndua\nlunasi tagihan listrik\nempat\n")
        (self.work / "sub").mkdir()
        (self.work / "sub" / "data.bin").write_bytes(b"\x00tagihan\x00")
        result = self.search(query="tagihan")
        found = sorted((Path(hit["path"]).name, hit["match"], hit.get("line")) for hit in result["results"])
        self.assertEqual(found, [("catatan.txt", "content", 3), ("tagihan_mei.txt", "name", None)])
        self.assertTrue(untrusted.is_marked(result))
        self.assertFalse(result["truncated"])
        self.assertEqual(self.audit_rows("search_files"), [("search_files", "allowed")])
        detail = audit.recent(5, "search_files")[0]["detail"]
        self.assertNotIn("lunasi", str(detail))
        self.assertNotIn("tagihan", str(detail))

    def test_content_hit_reports_line_number_and_trimmed_text(self):
        (self.work / "panjang.txt").write_text("kosong\n" + "kata " * 100 + "KUNCI " + "z" * 400 + "\n", encoding="utf-8")
        hit = self.search(query="kunci", **{"in": "content"})["results"][0]
        self.assertEqual((hit["match"], hit["line"]), ("content", 2))
        self.assertLessEqual(len(hit["text"]), 200)

    def test_name_glob_filters_files_and_names_only_mode(self):
        for name in ("a.py", "b.txt", "c.py"):
            (self.work / name).write_text("def hasil(): pass", encoding="utf-8")
        by_glob = self.search(name="*.py")
        self.assertEqual(sorted(Path(hit["path"]).name for hit in by_glob["results"]), ["a.py", "c.py"])
        content_in_py = self.search(query="hasil", name="*.py", **{"in": "content"})
        self.assertEqual(sorted(Path(hit["path"]).name for hit in content_in_py["results"]), ["a.py", "c.py"])
        names_only = self.search(query="b", **{"in": "names"})
        self.assertEqual([Path(hit["path"]).name for hit in names_only["results"]], ["b.txt"])

    def test_outside_folder_is_blocked_and_audited(self):  # C7-08
        (self.outside / "tagihan.txt").write_text("tagihan")
        for path in (str(self.outside), str(self.work / ".." / "luar")):
            response, _ = tl.dispatch_local_tool_call("search_files", {"path": path, "query": "tagihan"})
            self.assertEqual(response["error"], "permission_denied")
            self.assertNotIn("results", response)
        self.assertEqual(self.audit_rows("search_files"), [("search_files", "blocked")] * 2)

    def test_symlink_leaving_the_folder_is_not_followed(self):
        (self.outside / "rahasia.txt").write_text("tagihan rahasia", encoding="utf-8")
        link = self.work / "pintasan.txt"
        try:
            link.symlink_to(self.outside / "rahasia.txt")
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak bisa dibuat di lingkungan ini")
        self.assertEqual(self.search(query="tagihan")["results"], [])

    def test_simulated_link_pointing_outside_is_skipped_but_one_inside_is_kept(self):
        # Pembuatan symlink butuh hak khusus di Windows, jadi tautan disimulasikan: islink() benar dan jalur kanoniknya di luar / di dalam folder.
        (self.work / "keluar.txt").write_text("tagihan dari luar", encoding="utf-8")
        (self.work / "dalam.txt").write_text("tagihan dari dalam", encoding="utf-8")
        real_normalize = audit.normalize
        outside_target = str(self.outside / "rahasia.txt")

        def fake_normalize(path):
            return real_normalize(outside_target) if str(path).endswith("keluar.txt") else real_normalize(path)

        with mock.patch.object(tl.os.path, "islink", side_effect=lambda path: str(path).endswith(("keluar.txt", "dalam.txt"))), mock.patch.object(tl.os, "readlink", return_value="asli.txt"), mock.patch.object(tl.audit, "normalize", side_effect=fake_normalize):
            result = self.search(query="tagihan", **{"in": "content"})
        self.assertEqual([Path(hit["path"]).name for hit in result["results"]], ["dalam.txt"])

    def test_result_cap_of_200_and_files_over_1mb_are_skipped(self):  # C7-09
        for index in range(300):
            (self.work / f"f{index:03d}.txt").write_text("kata kunci unik", encoding="utf-8")
        (self.work / "a_raksasa.txt").write_bytes(b"kata kunci unik\n" + b"x" * 1_200_000)
        result = self.search(query="kunci unik", **{"in": "content"})
        self.assertEqual(len(result["results"]), 200)
        self.assertTrue(result["truncated"])
        self.assertEqual(result["skipped_large"], 1)
        self.assertNotIn("a_raksasa.txt", [Path(hit["path"]).name for hit in result["results"]])

    def test_invalid_arguments(self):
        self.assertEqual(self.search()["error"], "invalid_arguments")
        self.assertEqual(self.search(query="x", **{"in": "everything"})["error"], "invalid_arguments")
        (self.work / "f.txt").write_text("x")
        response, _ = tl.dispatch_local_tool_call("search_files", {"path": str(self.work / "f.txt"), "query": "x"})
        self.assertEqual(response["error"], "not_a_directory")

    def test_noise_directories_are_not_scanned(self):
        (self.work / ".git").mkdir()
        (self.work / ".git" / "config").write_text("kunci unik", encoding="utf-8")
        (self.work / "node_modules").mkdir()
        (self.work / "node_modules" / "paket.js").write_text("kunci unik", encoding="utf-8")
        self.assertEqual(self.search(query="kunci unik")["results"], [])

    def test_is_offered_as_a_read_tier_local_tool(self):
        self.assertIn("search_files", tl.LOCAL_TOOL_NAMES)
        self.assertEqual(tl.TIERS["search_files"], "read")
        self.assertIn("search_files", [declaration.name for declaration in tl.LOCAL_TOOL.function_declarations])


class EditToolTests(LocalToolCase):
    def write(self, name: str, data: bytes) -> Path:
        path = self.work / name
        path.write_bytes(data)
        return path

    def edit(self, path: Path, old: str, new: str, **extra):
        return tl.dispatch_local_tool_call("edit", {"path": str(path), "old_text": old, "new_text": new, **extra})[0]

    def approve(self, response: dict, approved: bool = True) -> dict:
        approval = dict(response["__approval__"])
        approval.pop("question", None)
        return tl.run_approval(approval, approved=approved)

    def test_edit_waits_for_approval_and_card_carries_a_unified_diff(self):  # C7-10
        path = self.write("a.txt", b"satu\ndua\ntiga\n")
        response = self.edit(path, "dua", "DUA BARU")
        approval = response["__approval__"]
        self.assertEqual((approval["tool"], approval["tier"]), ("edit", "write"))
        self.assertEqual(path.read_bytes(), b"satu\ndua\ntiga\n")
        question = approval["question"]["questions"][0]
        self.assertIsNone(validate_ask_args(approval["question"]))
        self.assertIn("--- a/a.txt", question["diff"])
        self.assertIn("+++ b/a.txt", question["diff"])
        self.assertIn("-dua", question["diff"])
        self.assertIn("+DUA BARU", question["diff"])
        self.assertIn("DUA BARU", question["question"])  # fallback teks untuk kanal tanpa kartu diff (Telegram)
        self.assertNotIn("diff", approval)
        self.assertEqual(self.audit_rows("edit"), [("edit", "asked")])
        self.assertNotIn("DUA BARU", str(audit.recent(5)))
        result = self.approve(response)
        self.assertTrue(result["ok"])
        self.assertEqual(path.read_bytes(), b"satu\nDUA BARU\ntiga\n")
        self.assertEqual(self.audit_rows("edit"), [("edit", "asked"), ("edit", "approved"), ("edit", "executed")])

    def test_denied_edit_leaves_the_file_alone(self):
        path = self.write("tolak.txt", b"halo")
        result = self.approve(self.edit(path, "halo", "dunia"), approved=False)
        self.assertEqual(result["error"], "denied_by_user")
        self.assertEqual(path.read_bytes(), b"halo")

    def test_edit_fails_when_text_is_not_unique_unless_replace_all(self):  # C7-11
        path = self.write("dua.txt", b"x = 1\ny = 2\nx = 1\n")
        response = self.edit(path, "x = 1", "x = 9")
        self.assertEqual((response["error"], response["matches"]), ("not_unique", 2))
        self.assertNotIn("__approval__", response)
        self.assertEqual(path.read_bytes(), b"x = 1\ny = 2\nx = 1\n")
        result = self.approve(self.edit(path, "x = 1", "x = 9", replace_all=True))
        self.assertEqual(result["replacements"], 2)
        self.assertEqual(path.read_bytes(), b"x = 9\ny = 2\nx = 9\n")

    def test_edit_reports_text_not_found(self):
        path = self.write("a.txt", b"isi")
        response = self.edit(path, "tidak ada", "x")
        self.assertEqual(response["error"], "not_found")
        self.assertEqual(path.read_bytes(), b"isi")

    def test_normalized_match_handles_smart_quotes_trailing_spaces_nbsp_and_crlf(self):  # C7-12
        path = self.write("norm.txt", "kata \u201cpertama\u201d   \r\nkedua\u00a0baris  \r\nketiga\r\n".encode("utf-8"))
        response = self.edit(path, 'kata "pertama"\nkedua baris', "diganti")
        self.assertIn("__approval__", response, response)
        self.approve(response)
        # Hanya teks yang cocok yang berubah: spasi akhir baris di luar kecocokan dibiarkan, akhir baris CRLF tetap CRLF.
        self.assertEqual(path.read_bytes().decode("utf-8"), "diganti  \r\nketiga\r\n")

    def test_new_text_follows_the_files_newline_style(self):
        path = self.write("crlf.txt", b"a\r\nb\r\nc\r\n")
        self.approve(self.edit(path, "b", "b1\nb2"))
        self.assertEqual(path.read_bytes(), b"a\r\nb1\r\nb2\r\nc\r\n")

    def test_unicode_composition_difference_still_matches(self):
        path = self.write("uni.txt", "caf\u00e9 enak".encode("utf-8"))  # e + aksen sebagai satu titik kode
        response = self.edit(path, "cafe\u0301", "kopi")  # e + aksen gabung
        self.assertIn("__approval__", response, response)
        self.approve(response)
        self.assertEqual(path.read_bytes().decode("utf-8"), "kopi enak")

    def test_invalid_arguments_and_unsuitable_files(self):
        path = self.write("a.txt", b"isi")
        self.assertEqual(self.edit(path, "", "x")["error"], "invalid_arguments")
        self.assertEqual(self.edit(path, "isi", "isi")["error"], "no_change")
        self.assertEqual(tl.dispatch_local_tool_call("edit", {"path": str(path), "old_text": 5, "new_text": "x"})[0]["error"], "invalid_arguments")
        self.assertEqual(self.edit(self.work / "tidak_ada.txt", "a", "b")["error"], "not_a_file")
        binary = self.write("b.bin", b"\x00\x01isi")
        self.assertEqual(self.edit(binary, "isi", "x")["error"], "binary_file")
        self.assertEqual(self.edit(path, "isi", "a" * (tl.MAX_WRITE_CHARS + 1))["error"], "too_large")
        self.assertEqual(path.read_bytes(), b"isi")

    def test_edit_respects_folder_permissions_and_audit(self):
        outside = self.outside / "x.txt"
        outside.write_text("rahasia")
        self.assertEqual(self.edit(outside, "rahasia", "x")["error"], "permission_denied")
        ro = self.root / "baca"
        ro.mkdir()
        audit.add_folder(str(ro), "read")
        (ro / "r.txt").write_text("isi")
        self.assertEqual(self.edit(ro / "r.txt", "isi", "x")["error"], "permission_denied")
        self.assertEqual(self.audit_rows("edit"), [("edit", "blocked")] * 2)
        self.assertEqual(outside.read_text(), "rahasia")

    def test_file_changed_between_card_and_approval_is_not_overwritten(self):
        path = self.write("berubah.txt", b"awal dan akhir")
        response = self.edit(path, "awal", "baru")
        path.write_bytes(b"sudah diubah orang lain")
        result = self.approve(response)
        self.assertEqual(result["error"], "not_found")
        self.assertEqual(path.read_bytes(), b"sudah diubah orang lain")

    def test_permission_is_rechecked_at_execution_time(self):
        path = self.write("telat.txt", b"isi")
        response = self.edit(path, "isi", "x")
        audit.remove_folder(str(self.work))
        self.assertEqual(self.approve(response)["error"], "permission_denied")
        self.assertEqual(path.read_bytes(), b"isi")

    def test_apply_patch_shows_one_diff_for_all_files_and_applies_them_together(self):  # C7-13
        one = self.write("satu.txt", b"alfa\nbeta\n")
        two = self.write("dua.txt", b"gamma\ndelta\n")
        response, _ = tl.dispatch_local_tool_call(
            "apply_patch",
            {"changes": [{"path": str(one), "old_text": "alfa", "new_text": "ALFA"}, {"path": str(two), "old_text": "delta", "new_text": "DELTA"}]},
        )
        approval = response["__approval__"]
        self.assertEqual(approval["tool"], "apply_patch")
        diff = approval["question"]["questions"][0]["diff"]
        for fragment in ("--- a/satu.txt", "+++ b/dua.txt", "-alfa", "+ALFA", "-delta", "+DELTA"):
            self.assertIn(fragment, diff)
        self.assertEqual(one.read_bytes(), b"alfa\nbeta\n")
        result = self.approve(response)
        self.assertEqual(result["files"], 2)
        self.assertEqual((one.read_bytes(), two.read_bytes()), (b"ALFA\nbeta\n", b"gamma\nDELTA\n"))

    def test_apply_patch_is_atomic_when_one_change_does_not_match(self):  # C7-13
        one = self.write("satu.txt", b"alfa\n")
        two = self.write("dua.txt", b"gamma\n")
        response, _ = tl.dispatch_local_tool_call(
            "apply_patch",
            {"changes": [{"path": str(one), "old_text": "alfa", "new_text": "ALFA"}, {"path": str(two), "old_text": "tidak ada", "new_text": "x"}]},
        )
        self.assertEqual(response["error"], "not_found")
        self.assertEqual(response["change"], 2)
        self.assertNotIn("__approval__", response)
        self.assertEqual((one.read_bytes(), two.read_bytes()), (b"alfa\n", b"gamma\n"))

    def test_apply_patch_is_atomic_when_a_file_changes_before_approval(self):
        one = self.write("satu.txt", b"alfa\n")
        two = self.write("dua.txt", b"gamma\n")
        response, _ = tl.dispatch_local_tool_call(
            "apply_patch",
            {"changes": [{"path": str(one), "old_text": "alfa", "new_text": "ALFA"}, {"path": str(two), "old_text": "gamma", "new_text": "GAMMA"}]},
        )
        two.write_bytes(b"orang lain")
        self.assertEqual(self.approve(response)["error"], "not_found")
        self.assertEqual((one.read_bytes(), two.read_bytes()), (b"alfa\n", b"orang lain"))

    def test_apply_patch_applies_several_changes_to_the_same_file_in_order(self):
        path = self.write("urut.txt", b"a\nb\nc\n")
        response, _ = tl.dispatch_local_tool_call(
            "apply_patch",
            {"changes": [{"path": str(path), "old_text": "a", "new_text": "A"}, {"path": str(path), "old_text": "c", "new_text": "C"}]},
        )
        self.approve(response)
        self.assertEqual(path.read_bytes(), b"A\nb\nC\n")

    def test_apply_patch_validates_its_arguments(self):
        for bad in ({}, {"changes": []}, {"changes": "x"}, {"changes": [{"path": "x"}]}, {"changes": [5]}):
            self.assertEqual(tl.dispatch_local_tool_call("apply_patch", bad)[0]["error"], "invalid_arguments")

    def test_tools_are_registered_as_write_tier_and_resumable(self):
        for name in ("edit", "apply_patch"):
            self.assertIn(name, tl.LOCAL_TOOL_NAMES)
            self.assertEqual(tl.TIERS[name], "write")
            self.assertIn(name, [declaration.name for declaration in tl.LOCAL_TOOL.function_declarations])
            self.assertTrue(resume_guard._valid_approval({"tool": name, "args": {}, "slot": 0, "results": [None]}))


class ApprovalFlowTests(LocalToolCase):
    def test_write_is_not_executed_until_approved(self):
        target = self.work / "baru.txt"
        response, _ = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "isi rahasia"})
        approval = response["__approval__"]
        self.assertFalse(target.exists())
        self.assertEqual((approval["tool"], approval["tier"]), ("write_file", "write"))
        self.assertIsNone(validate_ask_args(approval["question"]))  # kartu persetujuan lolos validasi ask_user_question
        self.assertEqual(self.audit_rows("write_file"), [("write_file", "asked")])
        self.assertNotIn("isi rahasia", str(audit.recent(5)))  # isi file tidak masuk audit
        approval.pop("question")
        result = tl.run_approval(approval, approved=True)
        self.assertEqual(target.read_text(encoding="utf-8"), "isi rahasia")
        self.assertTrue(result["ok"])
        self.assertEqual(self.audit_rows("write_file"), [("write_file", "asked"), ("write_file", "approved"), ("write_file", "executed")])

    def test_denied_write_does_nothing_and_tells_the_model(self):
        target = self.work / "tolak.txt"
        approval = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"]
        result = tl.run_approval(approval, approved=False)
        self.assertEqual(result["error"], "denied_by_user")
        self.assertFalse(target.exists())
        self.assertEqual(self.audit_rows("write_file")[-1], ("write_file", "denied"))

    def test_write_validations(self):
        existing = self.work / "ada.txt"
        existing.write_text("lama")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(existing), "content": "baru"})[0]["error"], "exists")
        self.assertIn("__approval__", tl.dispatch_local_tool_call("write_file", {"path": str(existing), "content": "baru", "overwrite": True})[0])
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "x"), "content": 5})[0]["error"], "invalid_arguments")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.outside / "x.txt"), "content": "x"})[0]["error"], "permission_denied")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "x"), "content": "a" * (tl.MAX_WRITE_CHARS + 1)})[0]["error"], "too_large")
        self.assertEqual(existing.read_text(), "lama")

    def test_read_only_folder_cannot_be_written(self):
        ro = self.root / "baca"
        ro.mkdir()
        audit.add_folder(str(ro), "read")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(ro / "x.txt"), "content": "x"})[0]["error"], "permission_denied")
        self.assertEqual(tl.dispatch_local_tool_call("run_shell", {"command": "echo", "cwd": str(ro)})[0]["error"], "permission_denied")

    def test_permission_is_rechecked_at_execution_time(self):
        target = self.work / "telat.txt"
        approval = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"]
        audit.remove_folder(str(self.work))  # izin dicabut antara permintaan dan persetujuan
        self.assertEqual(tl.run_approval(approval, approved=True)["error"], "permission_denied")
        self.assertFalse(target.exists())

    def test_tampered_approval_cannot_run_other_tools(self):
        self.assertEqual(tl.run_approval({"tool": "read_file", "args": {}}, True)["error"], "invalid_approval")
        self.assertEqual(tl.run_approval({"tool": "os_system", "args": {}}, True)["error"], "invalid_approval")

    def test_shell_runs_only_after_approval_and_output_is_untrusted(self):
        response, _ = tl.dispatch_local_tool_call("run_shell", {"command": python_command("print(40+2)"), "cwd": str(self.work)})
        approval = response["__approval__"]
        self.assertEqual(approval["tier"], "exec")
        self.assertEqual(self.audit_rows("run_shell"), [("run_shell", "asked")])
        result = tl.run_approval(approval, approved=True)
        self.assertEqual(result["stdout"].strip(), "42")
        self.assertTrue(untrusted.is_marked(result))
        self.assertEqual(self.audit_rows("run_shell")[-2:], [("run_shell", "approved"), ("run_shell", "executed")])

    def test_shell_in_telegram_is_denied_by_policy(self):
        token = run_context.set_current(run_context.RunContext(channel="telegram", task_id="t9"))
        self.addCleanup(run_context._current.reset, token)
        response, _ = tl.dispatch_local_tool_call("run_shell", {"command": "echo hi", "cwd": str(self.work)})
        self.assertEqual(response["error"], "denied_by_policy")
        row = audit.recent(1)[0]
        self.assertEqual((row["decision"], row["channel"]), ("blocked", "telegram"))

    def test_unavailable_docker_does_not_fall_back_to_host(self):
        approval = tl.dispatch_local_tool_call("run_shell", {"command": "echo hi", "cwd": str(self.work)})[0]["__approval__"]
        with mock.patch.dict(os.environ, {"WORKS_EXEC_BACKEND": "docker"}), mock.patch("executor._default_runner", side_effect=FileNotFoundError):
            result = tl.run_approval(approval, approved=True)
        self.assertEqual(result["error"], "executor_unavailable")

    def test_audit_uses_run_context(self):
        token = run_context.set_current(run_context.RunContext(channel="web-remote", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        tl.dispatch_local_tool_call("list_dir", {"path": str(self.work)})
        row = audit.recent(1)[0]
        self.assertEqual((row["channel"], row["task_id"], row["conversation_id"]), ("web-remote", "t1", "c1"))

    def test_is_approved_is_strict(self):
        yes = [{"question": "q", "selected": [tl.APPROVE_LABEL]}]
        self.assertTrue(tl.is_approved(yes))
        for bad in (None, [], "ya", [{"selected": []}], [{"selected": [tl.DENY_LABEL]}], [{"selected": [tl.APPROVE_LABEL, tl.DENY_LABEL]}], [{"selected": ["setujui"]}], yes + yes, [{"selected": [tl.APPROVE_LABEL], "other_text": "x"}] * 2):
            with self.subTest(bad=bad):
                self.assertFalse(tl.is_approved(bad))

    def test_local_tools_are_offered_only_with_a_granted_folder(self):
        self.assertTrue(tl.local_tools_available())
        audit.remove_folder(str(self.work))
        self.assertFalse(tl.local_tools_available())


# --- loop agent: jeda persetujuan lalu lanjut ----------------------------------------------------------------------


def chunk(*parts, finish=False):
    content = types.Content(role="model", parts=list(parts))
    text = "".join(p.text for p in parts if getattr(p, "text", None)) or None
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=content, finish_reason="STOP" if finish else None)])


class OutsideAccessTests(LocalToolCase):
    """Fase 16b: akses di luar folder yang diizinkan lewat kartu; jalur terlarang tidak pernah bisa."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        self.target = self.outside / "catatan.txt"
        self.target.write_text("isi luar", encoding="utf-8")

    def ask(self, name, args):
        response, _ = tl.dispatch_local_tool_call(name, args)
        return response

    def test_read_outside_needs_a_card_and_runs_only_after_approval(self):
        response = self.ask("read_file", {"path": str(self.target)})
        card = response["__approval__"]
        self.assertEqual(card["tool"], "outside_access")
        self.assertIn("outside your allowed folders", card["summary"])
        self.assertNotIn("isi luar", str(response))
        result = tl.run_approval(card, True)
        self.assertEqual(result["content"], "isi luar")
        self.assertIn("__approval__", self.ask("read_file", {"path": str(self.target)}))  # sekali saja: berikutnya tanya lagi

    def test_denied_card_does_nothing(self):
        card = self.ask("read_file", {"path": str(self.target)})["__approval__"]
        self.assertEqual(tl.run_approval(card, False)["error"], "denied_by_user")

    def test_write_outside_needs_a_card_and_creates_the_file_only_after(self):
        path = self.outside / "baru.txt"
        card = self.ask("write_file", {"path": str(path), "content": "x"})["__approval__"]
        self.assertEqual(card["tool"], "outside_access")
        self.assertFalse(path.exists())
        result = tl.run_approval(card, True)
        self.assertTrue(result["ok"])
        self.assertEqual(path.read_text(encoding="utf-8"), "x")

    def in_conversation(self, conversation_id):
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def test_session_grant_covers_the_folder_for_this_conversation_only(self):
        card = self.ask("list_dir", {"path": str(self.outside)})["__approval__"]
        self.in_conversation("c1")
        tl.run_approval(card, True, remember_for_session=True)
        self.assertEqual(self.ask("read_file", {"path": str(self.target)})["content"], "isi luar")
        self.in_conversation("c2")
        self.assertIn("__approval__", self.ask("read_file", {"path": str(self.target)}))
        self.in_conversation("c1")
        self.assertGreaterEqual(__import__("permissions").clear_session_grants(), 1)
        self.assertIn("__approval__", self.ask("read_file", {"path": str(self.target)}))

    def test_forbidden_paths_are_never_offered_a_card(self):
        for forbidden in (os.path.join(os.environ.get("SystemRoot", "C:/Windows"), "win.ini"), str(Path.home() / ".ssh" / "id_rsa"), str(self.outside / ".env"), str(self.outside / "kunci.pem")):
            with self.subTest(path=forbidden):
                response = self.ask("read_file", {"path": forbidden})
                self.assertEqual(response.get("error"), "permission_denied", response)
        write = self.ask("write_file", {"path": str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "x.txt"), "content": "x"})
        self.assertEqual(write.get("error"), "permission_denied")

    def test_works_data_dir_is_forbidden(self):
        from store import db as store_db

        target = Path(store_db.data_dir()) / "works.db"
        self.assertEqual(self.ask("read_file", {"path": str(target)}).get("error"), "permission_denied")

    def test_turning_the_setting_off_restores_the_closed_behaviour(self):
        app_settings.set_outside_access(False)
        self.assertEqual(self.ask("read_file", {"path": str(self.target)})["error"], "permission_denied")

    def test_patch_with_one_forbidden_path_is_refused_entirely(self):
        changes = [{"path": str(self.target), "old_text": "isi", "new_text": "x"}, {"path": str(Path.home() / ".ssh" / "config"), "old_text": "a", "new_text": "b"}]
        self.assertEqual(self.ask("apply_patch", {"changes": changes}).get("error"), "permission_denied")


class MoveFilesTests(LocalToolCase):
    """Fase 16b: pemindahan massal lewat satu kartu rencana, juga di luar folder izin; tidak menimpa dan tidak menghapus."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        self.src = self.outside / "Downloads"
        self.src.mkdir()
        for name in ("a.pdf", "b.jpg", "c.pdf"):
            (self.src / name).write_text(name, encoding="utf-8")

    def moves(self, folder):
        return [{"from": str(self.src / name), "to": str(folder / ext / name)} for name, ext in (("a.pdf", "pdf"), ("b.jpg", "jpg"), ("c.pdf", "pdf"))]

    def ask(self, moves):
        return tl.dispatch_local_tool_call("move_files", {"moves": moves})[0]

    def test_one_card_lists_the_plan_and_nothing_moves_before_approval(self):
        card = self.ask(self.moves(self.outside / "Terurut"))["__approval__"]
        self.assertEqual(card["tool"], "move_files")
        self.assertIn("outside your allowed folders", card["summary"])
        self.assertIn("a.pdf", card["preview"])
        self.assertTrue((self.src / "a.pdf").exists())
        result = tl.run_approval(card, True)
        self.assertEqual((result["ok"], result["moved"]), (True, 3))
        self.assertFalse((self.src / "a.pdf").exists())
        self.assertEqual((self.outside / "Terurut" / "pdf" / "a.pdf").read_text(encoding="utf-8"), "a.pdf")

    def test_denied_card_moves_nothing(self):
        card = self.ask(self.moves(self.outside / "Terurut"))["__approval__"]
        self.assertEqual(tl.run_approval(card, False)["error"], "denied_by_user")
        self.assertTrue((self.src / "a.pdf").exists())

    def test_never_overwrites_and_rejects_the_whole_plan(self):
        target = self.outside / "Terurut" / "pdf"
        target.mkdir(parents=True)
        (target / "a.pdf").write_text("sudah ada", encoding="utf-8")
        self.assertEqual(self.ask(self.moves(self.outside / "Terurut"))["error"], "exists")
        self.assertTrue((self.src / "b.jpg").exists())

    def test_forbidden_destination_or_source_refuses_the_whole_plan(self):
        bad = self.moves(self.outside / "Terurut") + [{"from": str(self.src / "a.pdf"), "to": str(Path.home() / ".ssh" / "a.pdf")}]
        self.assertEqual(self.ask(bad)["error"], "permission_denied")
        self.assertTrue((self.src / "a.pdf").exists())

    def test_duplicate_destination_and_bad_shapes_are_errors(self):
        dup = [{"from": str(self.src / "a.pdf"), "to": str(self.outside / "x.pdf")}, {"from": str(self.src / "c.pdf"), "to": str(self.outside / "x.pdf")}]
        self.assertEqual(self.ask(dup)["error"], "duplicate_destination")
        self.assertEqual(self.ask([])["error"], "invalid_arguments")
        self.assertEqual(self.ask([{"from": str(self.src / "tidak-ada.pdf"), "to": str(self.outside / "y.pdf")}])["error"], "source_missing")

    def test_inside_allowed_folder_also_uses_one_card(self):
        inside = self.work / "Downloads"
        inside.mkdir()
        (inside / "x.txt").write_text("x", encoding="utf-8")
        card = self.ask([{"from": str(inside / "x.txt"), "to": str(self.work / "Arsip" / "x.txt")}])["__approval__"]
        self.assertNotIn("outside your allowed folders", card["summary"])
        self.assertTrue(tl.run_approval(card, True)["ok"])
        self.assertTrue((self.work / "Arsip" / "x.txt").exists())

    def test_rollback_restores_the_moved_files(self):
        import rollback

        card = self.ask(self.moves(self.outside / "Terurut"))["__approval__"]
        token = run_context.set_current(run_context.RunContext(conversation_id="cm", task_id="tm"))
        self.addCleanup(run_context._current.reset, token)
        self.assertTrue(tl.run_approval(card, True)["ok"])
        turns = rollback.list_turns("cm")
        ids = [item["id"] for turn in turns for item in turn["files"]]
        self.assertTrue(ids)
        result = rollback.restore(ids)
        self.assertFalse(result["skipped"], result)
        self.assertEqual((self.src / "a.pdf").read_text(encoding="utf-8"), "a.pdf")
        self.assertFalse((self.outside / "Terurut" / "pdf" / "a.pdf").exists())


class FakeModels:
    def __init__(self, streams):
        self.streams, self.received = list(streams), []

    def generate_content_stream(self, *, model, contents, config):
        self.received.append(list(contents))
        return iter(self.streams.pop(0))


def call_stream(*calls):
    parts = [types.Part(function_call=types.FunctionCall(name=name, args=args)) for name, args in calls]
    return [chunk(*parts), chunk(types.Part(text=""), finish=True)]


class AgentLoopApprovalTests(LocalToolCase):
    def install(self, streams):
        fake = FakeModels(streams)
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake))
        patcher.start()
        self.addCleanup(patcher.stop)
        return fake

    def run_loop(self, **kwargs):
        return list(gemini_client.generate_agentic_stream(
            contents=[{"role": "user", "text": "tulis file"}], model=MODEL, tool_dispatcher=tl_dispatch, tools=[tl.LOCAL_TOOL], **kwargs))

    def test_tool_call_pauses_with_approval_card_then_resume_executes_and_continues(self):
        target = self.work / "hasil.txt"
        fake = self.install([
            call_stream(("write_file", {"path": str(target), "content": "isi"}), ("list_dir", {"path": str(self.work)})),
            [chunk(types.Part(text="File sudah ditulis."), finish=True)],
        ])
        items = self.run_loop()
        paused = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"]
        self.assertEqual(len(paused), 1)
        _, tool_name, args, state = paused[0]
        self.assertEqual(tool_name, "ask_user_question")
        self.assertEqual(args["questions"][0]["header"], "Approval")
        self.assertFalse(target.exists())
        approval = state["approval"]
        self.assertEqual((approval["tool"], approval["slot"]), ("write_file", 0))
        self.assertIsNone(approval["results"][0])
        self.assertEqual(approval["results"][1]["response"]["error"], "deferred")  # panggilan lain di giliran yang sama ditunda
        self.assertEqual(state["ask_round"], 0)
        state["system_instruction"] = state["system_instruction"] or ""
        validated = validate_resumable_state(state)  # state persetujuan lolos validasi resume

        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": [tl.APPROVE_LABEL]}]}
        resumed = list(gemini_client.resume_agentic_stream(validated, answers, tl_dispatch, tools=[tl.LOCAL_TOOL]))
        self.assertEqual(target.read_text(encoding="utf-8"), "isi")
        self.assertIn("File sudah ditulis.", [i for i in resumed if isinstance(i, str)])
        # model menerima hasil tool yang benar pada slot yang benar
        last_user = fake.received[1][-1]
        self.assertEqual([p.function_response.name for p in last_user.parts], ["write_file", "list_dir"])
        self.assertTrue(last_user.parts[0].function_response.response["ok"])
        self.assertEqual(last_user.parts[1].function_response.response["error"], "deferred")

    def plan_dispatch(self, name, args):
        from chat_pipeline import helpers

        return helpers._dispatch_any_tool_call(name, args)

    def test_plan_card_pauses_then_run_in_manual_switches_mode_and_tells_the_model(self):  # 18.3
        import tools_plan
        import work_mode

        conversation = db.insert("conversations", {})["id"]
        work_mode.set_mode(conversation, "plan")
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation, task_id="tp"))
        self.addCleanup(run_context._current.reset, token)
        plan = {"goal": "Tulis catatan", "steps": [{"text": "Tulis hasil.txt", "paths": [str(self.work / "hasil.txt")]}]}
        fake = self.install([call_stream(("propose_plan", plan)), [chunk(types.Part(text="Mengeksekusi rencana."), finish=True)]])
        items = list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "rencanakan"}], model=MODEL, tool_dispatcher=self.plan_dispatch, tools=[tools_plan.PLAN_TOOL]))
        _, tool_name, args, state = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"][0]
        self.assertEqual((tool_name, args["questions"][0]["header"]), ("ask_user_question", "Plan"))
        self.assertEqual(state["approval"]["tool"], "propose_plan")
        self.assertEqual(work_mode.get(conversation), "plan")
        state["system_instruction"] = state["system_instruction"] or ""
        validated = validate_resumable_state(state)
        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": ["Run in Manual"]}]}
        resumed = list(gemini_client.resume_agentic_stream(validated, answers, self.plan_dispatch, tools=[tools_plan.PLAN_TOOL]))
        self.assertEqual(work_mode.get(conversation), "manual")
        self.assertIn("Mengeksekusi rencana.", [i for i in resumed if isinstance(i, str)])
        response = fake.received[1][-1].parts[0].function_response
        self.assertEqual((response.name, response.response["decision"], response.response["mode"]), ("propose_plan", "approved", "manual"))

    def test_plan_card_cancel_keeps_plan_mode(self):  # 18.3
        import tools_plan
        import work_mode

        conversation = db.insert("conversations", {})["id"]
        work_mode.set_mode(conversation, "plan")
        token = run_context.set_current(run_context.RunContext(conversation_id=conversation, task_id="tp"))
        self.addCleanup(run_context._current.reset, token)
        fake = self.install([call_stream(("propose_plan", {"goal": "x", "steps": [{"text": "a"}]})), [chunk(types.Part(text="Dibatalkan."), finish=True)]])
        items = list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "rencanakan"}], model=MODEL, tool_dispatcher=self.plan_dispatch, tools=[tools_plan.PLAN_TOOL]))
        _, _, args, state = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": ["Cancel"]}]}
        list(gemini_client.resume_agentic_stream(validate_resumable_state(state), answers, self.plan_dispatch, tools=[tools_plan.PLAN_TOOL]))
        self.assertEqual(work_mode.get(conversation), "plan")
        self.assertEqual(fake.received[1][-1].parts[0].function_response.response["decision"], "cancelled")

    def test_denial_is_reported_to_the_model_and_nothing_is_written(self):
        target = self.work / "tolak.txt"
        fake = self.install([
            call_stream(("write_file", {"path": str(target), "content": "x"})),
            [chunk(types.Part(text="Baik, tidak ditulis."), finish=True)],
        ])
        _, _, args, state = [i for i in self.run_loop() if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": [tl.DENY_LABEL]}]}
        list(gemini_client.resume_agentic_stream(validate_resumable_state(state), answers, tl_dispatch, tools=[tl.LOCAL_TOOL]))
        self.assertFalse(target.exists())
        self.assertEqual(fake.received[1][-1].parts[0].function_response.response["error"], "denied_by_user")

    def test_shadow_measurement_sees_the_approved_result_with_the_model_of_the_paused_turn(self):  # 15.10-b: jalur lanjutan setelah persetujuan
        target = self.work / "diukur.txt"
        self.install([
            call_stream(("write_file", {"path": str(target), "content": "isi"})),
            [chunk(types.Part(text="Selesai."), finish=True)],
        ])
        _, _, args, state = [i for i in self.run_loop() if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": [tl.APPROVE_LABEL]}]}
        with mock.patch.object(gemini_client.tool_compression, "measure") as measure:
            list(gemini_client.resume_agentic_stream(validate_resumable_state(state), answers, tl_dispatch, tools=[tl.LOCAL_TOOL]))
        measure.assert_called_once()
        name, result, model = measure.call_args.args
        self.assertEqual((name, model, result["ok"]), ("write_file", MODEL, True))

    def test_read_tool_runs_inline_without_pausing(self):
        (self.work / "a.txt").write_text("data", encoding="utf-8")
        self.install([
            call_stream(("read_file", {"path": str(self.work / "a.txt")})),
            [chunk(types.Part(text="Isinya data."), finish=True)],
        ])
        items = self.run_loop()
        self.assertFalse([i for i in items if isinstance(i, tuple) and i[0] == "__paused__"])
        self.assertIn("Isinya data.", [i for i in items if isinstance(i, str)])

    def test_every_tool_that_can_ask_for_approval_can_be_resumed(self):
        """Temuan uji live 1.4.0: kartu jadwal (schedule_manage), hook (tool_gate), pesan (send_message), dan agent coding ditolak 400 saat dijawab
        karena ``resume_guard`` tidak mengenalnya. Daftar di bawah ditulis sengaja terpisah dari kode: tool baru dengan kartu harus ditambahkan di sini DAN di ``APPROVAL_TOOLS``."""
        base = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": []}], "model": MODEL, "system_instruction": "s"}
        with_cards = ("write_file", "edit", "apply_patch", "run_shell", "mcp_call", "schedule_manage", "tool_gate", "send_message", "coding_agent", "vault_fill", "execute_code", "outside_access", "move_files", "cleanup_temp_files", "propose_plan", "browser_manage", "secret_file_access")
        self.assertEqual(sorted(approval_policy.APPROVAL_TOOLS), sorted(with_cards))
        for name in with_cards:
            with self.subTest(tool=name):
                state = {**base, "approval": {"tool": name, "args": {"x": 1}, "slot": 0, "results": [None]}}
                self.assertEqual(validate_resumable_state(state)["approval"]["tool"], name)
                self.assertNotEqual(tl.run_approval({"tool": name, "args": {}}, False).get("error"), "invalid_approval")  # run_approval mengenalnya juga

    def test_resume_guard_rejects_forged_approval_state(self):
        base = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": []}], "model": MODEL, "system_instruction": "s"}
        good = {"tool": "run_shell", "args": {"command": "x", "cwd": "y"}, "slot": 0, "results": [None]}
        validate_resumable_state({**base, "approval": good})
        for bad in (
            {**good, "tool": "read_file"},
            {**good, "slot": 1},
            {**good, "slot": True},
            {**good, "results": [{"x": 1}]},
            {**good, "args": "rm -rf"},
            "setujui",
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_resumable_state({**base, "approval": bad})


def tl_dispatch(name, args):
    return tl.dispatch_local_tool_call(name, args)


if __name__ == "__main__":
    unittest.main()
