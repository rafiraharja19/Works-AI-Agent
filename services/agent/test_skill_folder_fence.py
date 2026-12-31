"""Penghapusan folder calon skill hanya berlaku di dalam folder permintaan milik Works. Semua sasaran ada di folder sementara tes."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from store import skill_requests
from supervisor import skill_worker


class FolderFenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.base = self.root / "data" / "skill-requests"
        self.base.mkdir(parents=True)
        # Jalur relatif diselesaikan terhadap cwd: cwd WAJIB di dalam folder sementara supaya tes tidak pernah menyentuh repo.
        cwd = self.root / "cwd"
        cwd.mkdir()
        previous = os.getcwd()
        os.chdir(cwd)
        self.addCleanup(os.chdir, previous)
        for patcher in (mock.patch.object(skill_requests, "requests_dir", return_value=self.base), mock.patch.object(skill_requests, "update", return_value={})):
            patcher.start()
            self.addCleanup(patcher.stop)

    def victim(self, *parts: str) -> Path:
        folder = self.root.joinpath(*parts)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "keep.txt").write_text("x", encoding="utf-8")
        return folder

    def finish(self, folder: str) -> None:
        skill_worker._finish({"id": 1, "folder": folder, "report": {}}, "selesai")

    def test_a_request_folder_is_removed(self):
        folder = self.victim("data", "skill-requests", "7", "demo")
        self.finish(str(folder))
        self.assertFalse(folder.parent.exists())
        self.assertTrue(self.base.exists())

    def test_anything_else_is_left_alone_with_a_warning(self):
        outside = self.victim("elsewhere", "demo")
        direct = self.victim("data", "skill-requests", "loose")  # induknya = folder permintaan itu sendiri
        deep = self.victim("data", "skill-requests", "8", "x", "demo")
        relative = self.victim("cwd", "rel", "demo")
        dotted = f"{self.base}{os.sep}9{os.sep}..{os.sep}..{os.sep}demo"
        self.victim("data", "skill-requests", "9")
        for folder in (str(outside), str(direct), str(deep), os.path.join("rel", "demo"), dotted):
            with self.subTest(folder=folder), self.assertLogs(skill_worker.logger, "WARNING"):
                self.finish(folder)
        for kept in (outside, direct, deep, relative):
            self.assertTrue((kept / "keep.txt").is_file(), kept)

    @unittest.skipUnless(sys.platform == "win32", "junction Windows")
    def test_junctions_are_not_followed(self):
        import _winapi

        other = self.victim("data", "skill-requests", "3", "demo")
        link = self.base / "4"
        _winapi.CreateJunction(str(other.parent), str(link))  # menunjuk permintaan LAIN: lolos pemeriksaan letak setelah diselesaikan
        with self.assertLogs(skill_worker.logger, "WARNING"):
            self.finish(str(link / "demo"))
        self.assertTrue((other / "keep.txt").is_file())

    def test_tool_processing_stops_before_touching_a_foreign_folder(self):
        outside = self.victim("elsewhere", "tool")
        deps = self.victim("elsewhere", "deps")
        with self.assertLogs(skill_worker.logger, "WARNING"):
            skill_worker._process_tool({"id": 1, "name": "demo", "folder": str(outside), "report": {}}, None, None, None)
        self.assertEqual(skill_requests.update.call_args.kwargs["status"], "gagal")
        self.assertTrue((deps / "keep.txt").is_file())


if __name__ == "__main__":
    unittest.main()
