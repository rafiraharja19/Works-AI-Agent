"""Kartu berkas (7.8): write_file menyalin hasilnya ke ai-generated/ dan mengeluarkan artifact `file`."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from pydantic import ValidationError


import run_context
import tools_local as tl
from schemas import FileArtifact
from store import app_settings, audit, db


class FileArtifactTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        app_settings.set_outside_access(False)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        self.work = root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def write(self, name, content="# Laporan\n"):
        card = tl.dispatch_local_tool_call("write_file", {"path": str(self.work / name), "content": content})[0]["__approval__"]
        return tl.run_approval(card, True)

    def test_write_returns_a_validated_file_artifact_with_a_stored_copy(self):
        result = self.write("ci-report.md")
        artifact = result.pop("__artifact__")
        model = FileArtifact.model_validate(artifact)
        self.assertEqual((model.name, model.size, model.mime_type), ("ci-report.md", 10, "text/markdown"))
        self.assertRegex(model.storage_path, r"^ai-generated/c1/[0-9a-f-]+\.md$")
        self.assertEqual((Path(self.tmp.name) / "files" / model.storage_path).read_text(encoding="utf-8"), "# Laporan\n")

    def test_no_extension_or_odd_extension_gives_no_card_but_the_write_still_succeeds(self):
        for name in ("Makefile", "a.b-c"):
            result = self.write(name)
            self.assertTrue(result["ok"])
            self.assertNotIn("__artifact__", result)

    def test_storage_path_must_stay_inside_ai_generated(self):
        good = {"type": "file", "name": "a.md", "size": 1, "storage_path": "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.md"}
        FileArtifact.model_validate(good)
        for bad in ("../x.md", "ai-generated/../x.md", "chat-uploads/c1/x.md", "/etc/passwd", "ai-generated/c1/x", "http://evil.test/x.md"):
            with self.assertRaises(ValidationError, msg=bad):
                FileArtifact.model_validate({**good, "storage_path": bad})


if __name__ == "__main__":
    unittest.main()
