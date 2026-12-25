"""34.19c: cadangan dan versi lama untuk simpan berkas. Rute ini hanya melayani proses utama desktop (bukti HMAC); ia tidak menulis berkas pengguna."""

import asyncio
import errno
import hashlib
import hmac
import os
import shutil
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

_TEMP = tempfile.mkdtemp(prefix="works-file-save-")
os.environ["WORKS_DATA_DIR"] = str(Path(_TEMP) / "data")

from fastapi import HTTPException  # noqa: E402

import folder_gate  # noqa: E402
import permissions  # noqa: E402
import remote_access  # noqa: E402
import rollback  # noqa: E402
from routers import admin, checkpoints as routes  # noqa: E402
from store import audit, chat_data, checkpoints, db  # noqa: E402

SECRET = "rahasia-uji"


def tearDownModule():
    db.close()
    shutil.rmtree(_TEMP, ignore_errors=True)


def proof(path: str, *, kind: str = "file_save", secret: str = SECRET) -> dict:
    exp, nonce = int(time.time()) + 60, os.urandom(12).hex()
    message = "\n".join([kind, "readwrite", path, "", str(exp), nonce])
    return {"exp": exp, "nonce": nonce, "mac": hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()}


def body(path, **extra):
    return routes.FileBody(path=str(path), proof=extra.pop("proof", None) or proof(str(path)), **extra)


class FileSaveRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base = Path(os.path.realpath(_TEMP))
        cls.folder = base / "docs"
        cls.folder.mkdir(exist_ok=True)

    def setUp(self):
        patcher = mock.patch.object(folder_gate, "_SECRET", SECRET)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.path = self.folder / f"{self.id().rsplit('.', 1)[-1]}.docx"
        self.path.write_bytes(b"isi lama")

    def refused(self, call, request, status, code):
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(call(request))
        self.assertEqual((caught.exception.status_code, caught.exception.detail["code"]), (status, code))

    def test_backup_list_and_content(self):
        first = asyncio.run(routes.file_backup(body(self.path)))
        self.assertEqual(first["hash"], hashlib.sha256(b"isi lama").hexdigest())
        self.path.write_bytes(b"isi baru")
        second = asyncio.run(routes.file_backup(body(self.path)))
        listed = asyncio.run(routes.file_versions(body(self.path)))["versions"]
        self.assertEqual([item["id"] for item in listed], [second["id"], first["id"]])
        self.assertEqual(set(listed[0]), {"id", "size", "created_at"})
        content = asyncio.run(routes.file_version(routes.FileVersionBody(path=str(self.path), proof=proof(str(self.path)), version_id=first["id"])))
        self.assertEqual(content.body, b"isi lama")

    def test_generic_rollback_cannot_use_these_backups(self):
        stored = asyncio.run(routes.file_backup(body(self.path)))
        self.path.write_bytes(b"isi baru")
        self.assertEqual(rollback.restore([stored["id"]])["restored"], [])
        with self.assertRaises(LookupError):
            rollback.diff_for(stored["id"])
        self.assertEqual(self.path.read_bytes(), b"isi baru")

    def test_version_of_another_file_is_not_served(self):
        other = self.folder / "lain.docx"
        other.write_bytes(b"milik lain")
        stored = asyncio.run(routes.file_backup(body(other)))
        self.refused(routes.file_version, routes.FileVersionBody(path=str(self.path), proof=proof(str(self.path)), version_id=stored["id"]), 404, "version_not_found")

    def test_without_a_valid_proof_nothing_is_copied(self):
        before = db.scalar("SELECT COUNT(*) FROM checkpoints")
        for bad in (None, proof(str(self.path), secret="salah"), proof(str(self.folder / "lain.docx")), proof(str(self.path), kind="allowed")):
            request = routes.FileBody(path=str(self.path), proof=bad)
            for call in (routes.file_backup, routes.file_versions):
                self.refused(call, request, 403, "desktop_confirmation_required")
        used = proof(str(self.path))
        asyncio.run(routes.file_versions(routes.FileBody(path=str(self.path), proof=used)))
        self.refused(routes.file_backup, routes.FileBody(path=str(self.path), proof=used), 403, "desktop_confirmation_required")
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM checkpoints"), before)

    def test_only_office_and_csv_and_never_forbidden_files(self):
        for name in ("catatan.txt", "makro.docm", "makro.xlsm", ".env", "kunci.pem"):
            target = self.folder / name
            target.write_bytes(b"x")
            self.refused(routes.file_backup, body(target), 403, "file_not_allowed")
        data = Path(db.data_dir()) / "rahasia.docx"
        data.write_bytes(b"x")
        self.refused(routes.file_backup, body(os.path.realpath(data)), 403, "file_not_allowed")
        self.refused(routes.file_backup, body(f"{self.folder}{os.sep}..{os.sep}docs{os.sep}{self.path.name}"), 403, "file_not_allowed")
        self.refused(routes.file_backup, body(self.folder / "tidak-ada.docx"), 404, "file_not_found")

    def test_backup_failure_and_full_disk_are_told_apart(self):
        for error, status, code in ((OSError(errno.EACCES, "tolak"), 500, "backup_failed"), (OSError(errno.ENOSPC, "penuh"), 507, "disk_full")):
            with mock.patch.object(checkpoints, "snapshot", side_effect=error):
                self.refused(routes.file_backup, body(self.path), status, code)
        with mock.patch.object(checkpoints, "snapshot", return_value=[{"id": 1, "existed": True, "blob_hash": None, "size": 9}]):
            self.refused(routes.file_backup, body(self.path), 500, "backup_failed")

    def test_write_access_is_separate_from_read_access(self):
        read_only, writable = self.folder.parent / "baca", self.folder.parent / "tulis"
        for folder, access in ((read_only, "read"), (writable, "readwrite")):
            folder.mkdir(exist_ok=True)
            (folder / "a.docx").write_bytes(b"x")
            audit.add_folder(str(folder), access)
        work = chat_data.create_conversation()["id"]
        chat_data.set_work_folder(work, str(self.folder))

        def ask(path, access, conversation=None):
            return asyncio.run(admin.file_access(admin.FileAccessRequest(path=str(path), access=access, conversation_id=conversation)))

        self.assertTrue(ask(read_only / "a.docx", "read")["inside"])
        self.assertFalse(ask(read_only / "a.docx", "readwrite")["inside"])
        self.assertTrue(ask(writable / "a.docx", "readwrite")["inside"])
        self.assertTrue(ask(self.path, "readwrite", work)["inside"])
        self.assertFalse(ask(self.path, "readwrite")["inside"])
        # Jalur terlindungi di luar folder kode agen (mis. folder katalog): boleh dilihat, tidak boleh ditulis.
        with mock.patch.object(permissions, "protected_paths", return_value=[self.path]):
            self.assertTrue(ask(self.path, "readwrite")["forbidden"])
            self.assertFalse(ask(self.path, "read")["forbidden"])

    def test_remote_devices_cannot_reach_these_routes(self):
        for route in ("file-backup", "file-versions", "file-version"):
            self.assertFalse(any(pattern.fullmatch(f"/api/checkpoints/{route}") for method, pattern in remote_access.ALLOWED if method == "POST"), route)


if __name__ == "__main__":
    unittest.main()
