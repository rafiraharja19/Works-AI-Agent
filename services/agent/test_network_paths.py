"""Works tidak menghubungi komputer lain sebelum kartu izin disetujui. Tidak ada tes di sini yang menyentuh jaringan: fungsi sistem
diganti pencatat yang gagal bila dipanggil dengan jalur jaringan."""

import builtins
import contextlib
import io
import os
import re
import unittest
from pathlib import Path
from unittest import mock

import permissions
import test_full_access
import tools_local
from store import audit, chat_data, db

SHARE = "\\\\nas.invalid\\share"
FAKE_DRIVE = "Q:"


@contextlib.contextmanager
def no_network(*links):
    """Catat (dan gagalkan) tiap panggilan sistem yang akan membuka jaringan: UNC, drive ``Q:`` palsu, atau lewat ``links`` (tautan lokal ke UNC)."""
    calls = []
    links = [str(link).lower() for link in links]

    def remote(value, follows):
        if not isinstance(value, (str, os.PathLike)):
            return False
        text = str(os.fspath(value)).replace("/", "\\").lower()
        if text.startswith("\\\\") and not re.match(r"\\\\[?.]\\[a-z]:", text):
            return True
        if text.startswith(FAKE_DRIVE.lower()):
            return True
        return any(text.startswith(link + "\\") or (follows and text == link) for link in links)

    def guard(real, follows):
        def wrapper(path=".", *args, **kwargs):
            if remote(path, follows and kwargs.get("follow_symlinks", True)):
                calls.append((real.__name__, str(path)))
                raise OSError("network access")
            return real(path, *args, **kwargs)

        return wrapper

    targets = [(os, "stat", True), (os, "lstat", False), (os, "scandir", True), (os, "listdir", True), (os, "open", True), (os, "readlink", False),
               (os.path, "exists", True), (os.path, "isdir", True), (os.path, "isfile", True), (os.path, "getsize", True), (os.path, "realpath", True),
               (os.path, "islink", False), (os.path, "isjunction", False), (builtins, "open", True), (io, "open", True)]
    patchers = [mock.patch.object(owner, name, guard(getattr(owner, name), follows)) for owner, name, follows in targets]
    for patcher in patchers:
        patcher.start()
    try:
        yield calls
    finally:
        for patcher in reversed(patchers):
            patcher.stop()


@unittest.skipUnless(os.name == "nt", "jalur jaringan Windows")
class Base(test_full_access.Base):
    def setUp(self):
        super().setUp()
        real = audit._drive_target if hasattr(audit, "_drive_target") else None
        patcher = mock.patch.object(audit, "_drive_target", lambda drive: f"\\Device\\LanmanRedirector\\;{drive}000000000001\\nas.invalid\\share" if drive == FAKE_DRIVE else (real(drive) if real else ""), create=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def link(self):
        """Folder biasa yang dilaporkan ``islink``/``readlink`` sebagai symlink ke share (symlink asli butuh Developer Mode)."""
        link = self.folder / "to-nas"
        link.mkdir(exist_ok=True)
        real_islink, real_readlink, name = os.path.islink, os.readlink, os.path.normcase(str(link))
        for patcher in (mock.patch.object(os.path, "islink", lambda p: os.path.normcase(str(p)) == name or real_islink(p)),
                        mock.patch.object(os, "readlink", lambda p: "\\\\?\\UNC\\nas.invalid\\share" if os.path.normcase(str(p)) == name else real_readlink(p))):
            patcher.start()
            self.addCleanup(patcher.stop)
        return link

    def call(self, name, args):
        return self.turn(lambda: tools_local.dispatch_local_tool_call(name, args)[0], conversation=self.new_conversation("ask"))


def calls_for(path):
    return (("list_dir", {"path": path}), ("read_file", {"path": path + "\\a.txt"}), ("search_files", {"path": path, "query": "x"}),
            ("write_file", {"path": path + "\\a.txt", "content": "x"}), ("edit", {"path": path + "\\a.txt", "old_text": "a", "new_text": "b"}),
            ("apply_patch", {"changes": [{"path": path + "\\a.txt", "old_text": "a", "new_text": "b"}]}),
            ("move_files", {"moves": [{"from": path + "\\a.txt", "to": path + "\\b.txt"}]}), ("view_image", {"path": path + "\\a.png"}))


class NetworkTests(Base):
    def check_cards(self, path, links=()):
        for name, args in calls_for(path):
            with self.subTest(name=name, args=args), no_network(*links) as calls:
                result = self.call(name, args)
                self.assertEqual(calls, [])
                self.assertIn("__approval__", result, result)
                self.assertIn("another computer on the network", result["__approval__"]["summary"])

    def test_unc_path_becomes_a_card_without_contact(self):
        self.check_cards(SHARE)
        self.check_cards("\\\\?\\UNC\\nas.invalid\\share")

    def test_mapped_drive_becomes_a_card_without_contact(self):
        with no_network() as calls:
            self.assertEqual(audit.normalize(FAKE_DRIVE + "\\dir\\a.txt"), SHARE + "\\dir\\a.txt")
        self.assertEqual(calls, [])
        self.check_cards(FAKE_DRIVE + "\\dir")

    def test_local_link_to_a_share_becomes_a_card_without_contact(self):
        link = self.link()
        with no_network(link) as calls:
            self.assertEqual(audit.normalize(str(link / "a.txt")), SHARE + "\\a.txt")
        self.assertEqual(calls, [])
        self.check_cards(str(link), links=(link,))

    def test_device_alias_of_a_share_is_not_touched(self):
        path = "\\\\?\\GLOBALROOT\\Device\\Mup\\nas.invalid\\share\\a.txt"
        with no_network() as calls:
            self.assertFalse(permissions.is_secret_path(path))
            self.assertFalse(permissions.is_protected(path))
        self.assertEqual(calls, [])

    def test_secret_name_on_a_share_is_refused_without_contact(self):
        with no_network() as calls:
            result = self.call("read_file", {"path": SHARE + "\\.env"})
        self.assertEqual(calls, [])
        self.assertEqual(result.get("error"), "permission_denied", result)

    def test_full_access_denies_without_contact(self):
        for name, args in calls_for(SHARE):
            with self.subTest(name=name), no_network() as calls:
                result = self.turn(lambda: tools_local.dispatch_local_tool_call(name, args)[0])
                self.assertEqual(calls, [])
                self.assertIn(result.get("error"), ("permission_denied", "denied_in_full_access"), result)

    def test_checks_around_a_path_do_not_contact(self):
        import job_envelope

        path = SHARE + "\\a.key"
        with no_network() as calls:
            permissions.is_protected(path)
            self.assertTrue(permissions.is_secret_path(path))
            self.assertFalse(permissions.is_secret_path(SHARE + "\\a.txt"))
            self.assertFalse(permissions.inside_allowed(path, "read"))
            self.assertIsNone(job_envelope._grant_folder("read_file", path))  # berkas rahasia
            self.assertEqual(job_envelope._grant_folder("read_file", SHARE + "\\a.txt"), SHARE + "\\")
            envelope = job_envelope.RunEnvelope(job_id="j", read_folders=(), write_folders=(audit.normalize(str(self.folder)),), tools=frozenset({"run_shell"}), patterns=(re.compile("type"),), max_actions=1)
            self.assertFalse(job_envelope._shell_ok(envelope, {"command": f'type "{path}"', "cwd": audit.normalize(str(self.folder))})[0])
            self.call("run_shell", {"command": f'type "{path}"', "cwd": str(self.folder)})
        self.assertEqual(calls, [])

    def test_network_work_folder_and_allowed_folder_are_refused_without_contact(self):
        import folder_gate

        link = self.link()
        for path in (SHARE, FAKE_DRIVE + "\\dir", str(link)):
            with self.subTest(path), no_network(link) as calls:
                with self.assertRaises(chat_data.WorkFolderError):
                    chat_data.check_work_folder_path(path)
                with self.assertRaises(Exception):
                    folder_gate.resolve(path)
                self.assertEqual(calls, [])

    def test_approved_network_path_is_opened(self):
        with no_network() as calls, permissions.grant_once([SHARE + "\\a.txt"]):
            self.assertEqual(permissions.resolve_path(SHARE + "\\a.txt", "readwrite"), Path(SHARE + "\\a.txt"))
        self.assertTrue(calls, "sesudah disetujui, pemeriksaan identitas boleh menghubungi server")

    def test_stored_network_folder_stays_inside(self):
        db.execute("INSERT INTO allowed_folders (path, access) VALUES (?, 'readwrite')", (SHARE + "\\dir",))
        with no_network() as calls:
            self.assertTrue(permissions.inside_allowed(SHARE + "\\dir\\a.txt", "read"))
            self.assertTrue(permissions.inside_allowed(FAKE_DRIVE + "\\dir\\a.txt", "read"))
        self.assertEqual(calls, [])

    def test_checkpoint_list_and_file_access_do_not_contact(self):
        import rollback
        from routers.admin import _file_access

        db.execute("INSERT INTO checkpoints (conversation_id, task_id, tool, path, existed, blob_hash, size) VALUES ('c', 't', 'write_file', ?, 0, NULL, 0)", (SHARE + "\\a.txt",))
        with no_network() as calls:
            self.assertEqual(rollback.list_turns("c")[0]["files"][0]["status"], "changed")
            self.assertTrue(_file_access(FAKE_DRIVE + "\\a.txt", None, "read")["network"])
            self.assertFalse(_file_access(str(self.folder / "a.txt"), None, "read")["network"])
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
