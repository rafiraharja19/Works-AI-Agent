"""Ejaan lain untuk jalur yang sama (``\\\\?\\``, UNC ke komputer ini, 8.3, subst, junction) tidak boleh lolos dari larangan. Folder sementara jadi pengganti jalur terlarang."""

import os
import socket
import subprocess
import unittest
from pathlib import Path
from unittest import mock

import permissions
import test_full_access
import tools_local
from store import audit, db

WINDOWS = os.name == "nt"


def admin_share(path, host="localhost"):
    drive, rest = os.path.splitdrive(str(path))
    return f"\\\\{host}\\{drive[0]}$" + rest


def spellings(path):
    path = str(path)
    drive, rest = os.path.splitdrive(path)
    found = [f"\\\\?\\{path}", f"\\??\\{path}", f"\\\\.\\{path}", "//?/" + path.replace("\\", "/"), f"\\\\?\\UNC\\localhost\\{drive[0]}${rest}"]
    hosts = ("localhost", "LOCALHOST", "localhost.", "127.0.0.1", "127.1", "127.8.9.1", "0.0.0.0", "--1.ipv6-literal.net", "::1", os.environ.get("COMPUTERNAME", "localhost"), socket.gethostname())
    found += [admin_share(path, host) for host in hosts]
    found.append(admin_share(path).replace("\\", "/"))
    return found


@unittest.skipUnless(WINDOWS, "ejaan jalur Windows")
class Base(test_full_access.Base):
    def setUp(self):
        super().setUp()
        self.secret = self.outside / "A long folder name"
        self.secret.mkdir()
        (self.secret / "note.txt").write_text("rahasia", encoding="utf-8")
        patcher = mock.patch.dict(os.environ, {"ProgramData": str(self.secret)})
        patcher.start()
        self.addCleanup(patcher.stop)

    def reason(self, path):
        return permissions.forbidden_reason(audit.normalize(str(path)))


class SpellingTests(Base):
    def test_every_spelling_of_a_forbidden_path_is_forbidden(self):
        for spelled in spellings(self.secret / "note.txt"):
            with self.subTest(spelled):
                self.assertIsNotNone(self.reason(spelled))

    def test_spelling_resolves_to_the_plain_path(self):
        target = self.secret / "note.txt"
        for spelled in spellings(target):
            with self.subTest(spelled):
                self.assertEqual(audit.normalize(spelled), os.path.normcase(str(target)))

    def test_names_windows_reads_as_the_same_file(self):
        import ctypes

        short = ctypes.create_unicode_buffer(1024)
        ctypes.windll.kernel32.GetShortPathNameW(str(self.secret), short, 1024)
        for spelled in (str(self.secret).upper(), str(self.secret) + ". ", str(self.secret / "note.txt") + "::$DATA", str(self.secret) + "::$INDEX_ALLOCATION", short.value, "\\\\?\\" + short.value):
            with self.subTest(spelled):
                self.assertIsNotNone(self.reason(spelled))

    def test_junction_and_subst_into_a_forbidden_folder(self):
        import _winapi

        link = self.folder / "link"
        _winapi.CreateJunction(str(self.secret), str(link))
        self.addCleanup(os.rmdir, link)
        self.assertIsNotNone(self.reason(link / "note.txt"))
        letter = next(f"{c}:" for c in "ZYXWVUTSRQ" if not os.path.exists(f"{c}:\\"))
        subprocess.run(["subst", letter, str(self.secret)], check=True)
        self.addCleanup(subprocess.run, ["subst", letter, "/d"], check=True)
        for spelled in (f"{letter}\\note.txt", f"\\\\?\\{letter}\\note.txt"):
            with self.subTest(spelled):
                self.assertIsNotNone(self.reason(spelled))

    def test_devices_and_other_shares_of_this_computer_are_refused(self):
        for spelled in (r"\\.\PhysicalDrive0", r"\\?\GLOBALROOT\Device\HarddiskVolume1", r"\\?\Volume{00000000-0000-0000-0000-000000000000}\x", r"\??\PhysicalDrive0",
                        r"\\localhost\share\a.txt", r"\\127.0.0.1\print$\x", r"\\localhost@8080\DavWWWRoot\x", r"\\.\pipe\x",
                        r"\\\localhost\C$\x", r"\\?\UNC\\localhost\C$\x"):
            with self.subTest(spelled):
                self.assertIsNotNone(self.reason(spelled))

    def test_a_path_that_cannot_be_resolved_is_denied_not_raised(self):
        with mock.patch.object(audit.os.path, "realpath", side_effect=OSError(6, "boom")):
            self.assertIsNotNone(self.reason(self.folder / "a.txt"))
            with self.assertRaises(permissions.PermissionDenied) as caught:
                permissions.resolve_path(str(self.folder / "a.txt"))
        self.assertNotIn("boom", str(caught.exception))

    def test_another_computer_is_left_as_before(self):
        with mock.patch.object(audit.os.path, "realpath", side_effect=lambda p, **_: p):
            for spelled in (r"\\fileserver\c$\Windows", r"\\10.20.30.40\share\a", r"\\wsl.localhost\Ubuntu\home\a"):
                with self.subTest(spelled):
                    self.assertEqual(audit.normalize(spelled), os.path.normcase(spelled))

    def test_secret_file_spelled_with_a_stream(self):
        self.assertTrue(permissions.is_secret_path(self.folder / ".env::$DATA"))


class DependentTests(Base):
    def test_a_folder_saved_with_an_old_spelling_is_still_recognised_and_removable(self):
        other = self.outside / "saved"
        other.mkdir()
        old = os.path.normcase("\\\\?\\" + str(other))
        db.execute("INSERT INTO allowed_folders (id, path, access) VALUES ('old', ?, 'readwrite')", (old,))
        self.assertTrue(permissions.inside_allowed(str(other / "a.txt"), "readwrite"))
        self.assertIn(os.path.normcase(str(other)), [row["path"] for row in audit.list_folders()])
        self.assertTrue(audit.remove_folder(str(other)))
        self.assertFalse(permissions.inside_allowed(str(other / "a.txt")))

    def test_adding_a_folder_stores_the_plain_spelling_and_refuses_devices(self):
        other = self.outside / "added"
        other.mkdir()
        self.assertEqual(audit.add_folder("\\\\?\\" + str(other))["path"], os.path.normcase(str(other)))
        with self.assertRaises(ValueError):
            audit.add_folder(r"\\localhost\share")

    def test_job_envelope_and_bot_policy_refuse_the_spelling(self):
        import bot_policy
        import job_envelope

        spelled = admin_share(self.secret)
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope._folder(spelled, "read_folders")
        policy = bot_policy.EffectiveBotPolicy.__new__(bot_policy.EffectiveBotPolicy)
        self.assertFalse(policy.allows_path("\\\\?\\" + str(self.secret / "note.txt"), "read")[0])

    def test_shell_command_path_in_an_old_spelling_is_seen_as_the_plain_path(self):
        import job_envelope

        envelope = job_envelope.RunEnvelope(job_id="j", read_folders=(), write_folders=(audit.normalize(str(self.folder)),), tools=frozenset({"run_shell"}), patterns=(), max_actions=1)
        self.assertTrue(job_envelope.granted(envelope, audit.normalize("\\\\?\\" + str(self.folder / "a.txt")), "readwrite"))

    def test_approved_shell_pattern_does_not_cover_a_spelled_path_outside(self):
        import re

        import job_envelope

        folder = audit.normalize(str(self.folder))
        envelope = job_envelope.RunEnvelope(job_id="j", read_folders=(), write_folders=(folder,), tools=frozenset({"run_shell"}), patterns=(re.compile("type"),), max_actions=1)
        for spelled in spellings(self.secret / "note.txt"):
            with self.subTest(spelled):
                self.assertFalse(job_envelope._shell_ok(envelope, {"command": f'type "{spelled}"', "cwd": folder})[0])

    def test_remembered_fixed_paths_follow_the_data_folder_and_home(self):
        for variable in ("WORKS_DATA_DIR", "USERPROFILE"):
            for name in ("first", "second"):
                base = self.outside / variable / name
                (base / ".ssh").mkdir(parents=True)
                with self.subTest(variable=variable, name=name), mock.patch.dict(os.environ, {variable: str(base)}):
                    self.assertIsNotNone(self.reason(base / ".ssh" / "config.txt"))
                    if name == "second":
                        self.assertIsNone(self.reason(self.outside / variable / "first" / ".ssh" / "config.txt"))

    def test_full_access_denies_every_read_and_write_spelling(self):
        target = str(self.secret / "note.txt")
        new = str(self.secret / "new.txt")
        for spelled, written in zip(spellings(target), spellings(new)):
            calls = (("read_file", {"path": spelled}), ("write_file", {"path": written, "content": "x"}), ("edit", {"path": spelled, "old_text": "rahasia", "new_text": "y"}),
                     ("apply_patch", {"changes": [{"path": spelled, "old_text": "rahasia", "new_text": "y"}]}),
                     ("move_files", {"moves": [{"from": spelled, "to": str(self.folder / "moved.txt")}]}))
            for name, args in calls:
                with self.subTest(name=name, path=spelled):
                    result = self.turn(lambda: tools_local.dispatch_local_tool_call(name, args)[0])
                    self.assertEqual(result.get("error"), "permission_denied", result)
        self.assertEqual((self.secret / "note.txt").read_text(encoding="utf-8"), "rahasia")
        self.assertFalse((self.secret / "new.txt").exists())


if __name__ == "__main__":
    unittest.main()
