"""Fase 1b: rute /api/files menyajikan hanya blob lokal yang sah."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from routers.files import router
from store import db


class FilesRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        root = Path(self.tmp.name)
        (root / "ai-generated" / "c1").mkdir(parents=True)
        (root / "ai-generated" / "c1" / "a.png").write_bytes(b"\x89PNG-data")
        (root / "chat-uploads" / "c1").mkdir(parents=True)
        (root / "chat-uploads" / "c1" / "f1").write_bytes(b"isi")
        (Path(self.tmp.name).parent / "rahasia.txt").write_text("rahasia", encoding="utf-8")
        (root / "works.db-note").write_text("bukan blob", encoding="utf-8")
        (root / "shell-output").mkdir()
        (root / "shell-output" / "x.txt").write_text("keluaran shell", encoding="utf-8")
        (root / "secrets").mkdir()
        (root / "secrets" / "k").write_text("kunci", encoding="utf-8")
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)

    def test_serves_ai_image_and_upload_with_safe_headers(self) -> None:
        response = self.client.get("/api/files/ai-generated/c1/a.png")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b"\x89PNG-data")
        self.assertEqual(response.headers["content-type"], "image/png")
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(self.client.get("/api/files/chat-uploads/c1/f1").content, b"isi")

    def test_traversal_and_other_roots_are_not_found(self) -> None:
        for path in (
            "ai-generated/../../rahasia.txt",
            "ai-generated/%2e%2e/%2e%2e/rahasia.txt",
            "..%2Frahasia.txt",
            "works.db-note",
            "chat-uploads/c1/hilang",
            "ai-generated/c1",
            "ai-generated/../shell-output/x.txt",  # E-12: awalan benar, tetapi mendarat di folder files yang tidak dilayani
            "ai-generated/../secrets/k",
            "chat-uploads/../shell-output/x.txt",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get("/api/files/" + path).status_code, 404)


if __name__ == "__main__":
    unittest.main()
