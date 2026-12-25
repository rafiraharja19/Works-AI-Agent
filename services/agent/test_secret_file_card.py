"""Kartu izin berkas rahasia: pencocokan nama dan kartu sekali jalan untuk tool Works."""

import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import permissions
import run_context
import tools_local as tl
import work_mode
from chat_pipeline import helpers
from cli_engine import permissions as cli_permissions
from store import app_settings, audit, db, remote


class NameMatching(unittest.TestCase):
    SECRET = (".env", ".ENV.local", ".env.", ".env ", ".env::$DATA", "server.key:stream", "id_rsa", "credentials.json",
              "secret.txt", "secrets.yaml", "secretKey.json", "secretsauce.txt", "cert.PEM")
    PLAIN = ("environment.ts", "keyboard.md", "secretary.txt", "Secretariat.docx", "notes.txt")

    def test_names(self):
        for name in self.SECRET:
            with self.subTest(name=name):
                self.assertTrue(permissions.is_secret_filename(name))
        for name in self.PLAIN:
            with self.subTest(name=name):
                self.assertFalse(permissions.is_secret_filename(name))

    def test_paths_and_cli_use_the_same_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name in self.SECRET:
                path = os.path.join(tmp, name)
                with self.subTest(name=name):
                    self.assertTrue(permissions.is_secret_path(path))
                    self.assertTrue(cli_permissions._is_secret(path))
            for name in self.PLAIN:
                with self.subTest(name=name):
                    self.assertFalse(permissions.is_secret_path(os.path.join(tmp, name)))

    def test_real_target_of_a_link_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp, ".env")
            target.write_text("A=1", encoding="utf-8")
            link = Path(tmp, "notes.txt")
            try:
                os.symlink(target, link)
            except OSError:
                self.skipTest("symlink butuh hak khusus di mesin ini")
            self.assertTrue(permissions.is_secret_path(str(link)))



if __name__ == "__main__":
    unittest.main()
