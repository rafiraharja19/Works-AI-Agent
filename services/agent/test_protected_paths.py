"""Jalur terlindungi: bayangan impor, alias folder kode, dan modul pemutus izin. Tidak ada berkas yang ditulis di folder kode."""

import importlib.machinery
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import permissions
import tools_local

ROOT = Path(__file__).resolve().parent
SUFFIXES = importlib.machinery.all_suffixes()  # yang benar-benar dicari FileFinder pada interpreter ini


class ProtectedPaths(unittest.TestCase):
    def assert_protected(self, *names: str, expected: bool = True) -> None:
        for name in names:
            with self.subTest(name=name):
                self.assertEqual(permissions.is_protected(f"{ROOT}{os.sep}{name}"), expected)

    def test_import_shadows_of_protected_modules_are_refused(self):
        for module in ("permissions", "tools_cards", "store/audit", "supervisor", "agent_context"):
            self.assert_protected(module, f"{module}/__init__.py", f"{module}/sub/any.txt")
            self.assert_protected(*(f"{module}{suffix}" for suffix in SUFFIXES))
        self.assert_protected("permissions.pyd", "__pycache__/permissions.cpython-314.pyc", "__pycache__/permissions.cpython-314.opt-1.pyc", "store/__pycache__/audit.cpython-314.pyc")

    def test_parent_package_init_is_refused(self):
        for package in ("store", "cli_engine", "chat_pipeline"):
            self.assert_protected(*(f"{package}/__init__{suffix}" for suffix in SUFFIXES), f"{package}/__pycache__/__init__.cpython-314.pyc")

    def test_windows_spellings_are_refused(self):
        self.assert_protected("PERMISSIONS/__INIT__.PY", "Permissions.PYD", "permissions.pyd.", "permissions.pyd ", "permissions.pyd::$DATA", "__PYCACHE__/Permissions.cpython-314.PYC")

    def test_other_spellings_of_the_code_folder_are_refused(self):
        aliases = ["\\\\?\\" + str(ROOT), f"\\\\localhost\\{ROOT.drive[0]}$" + str(ROOT)[2:]]
        for alias in aliases:
            if not os.path.exists(alias):  # share admin bisa tidak tersedia
                continue
            for name in ("permissions.py", "tools_cards\\__init__.py", "supervisor\\gates.py"):
                with self.subTest(alias=alias, name=name):
                    self.assertTrue(permissions.is_protected(f"{alias}\\{name}"))

    def test_permission_deciding_modules_and_agent_context_are_refused(self):
        self.assert_protected(
            "tool_registry.py", "plan_mode.py", "auto_mode.py", "smart_approval.py", "job_envelope.py", "cli_engine/permissions.py", "chat_pipeline/helpers.py",
            "folder_gate.py", "approval_rule_card.py", "agent_context/loader.py", "agent_context/rules/core/base.md",
        )

    def test_neighbours_and_same_names_elsewhere_stay_writable(self):
        self.assert_protected(
            "permissions.md", "permissions_extra.py", "permissions.test.py", "__pycache__", "__pycache__/main.cpython-314.pyc", "store/db.py", "tools_memory.py",
            "cli_engine/process.py", "docs/permissions.py", expected=False,
        )
        with tempfile.TemporaryDirectory() as other:
            for name in ("permissions.py", "permissions/__init__.py", "permissions.pyd", "__pycache__/permissions.cpython-314.pyc", "agent_context/rules/a.md", "tool_registry.py"):
                with self.subTest(name=name):
                    self.assertFalse(permissions.is_protected(Path(other) / name))

    def test_reading_stays_allowed_and_writing_and_moving_are_refused(self):
        with tempfile.TemporaryDirectory() as other:
            folders = [{"path": permissions.audit.normalize(str(path)), "access": "readwrite"} for path in (ROOT, other)]
            source = Path(other) / "payload.py"
            source.write_text("x", encoding="utf-8")
            with mock.patch.object(permissions.audit, "list_folders", return_value=folders):
                for name in ("permissions/__init__.py", "agent_context/rules/a.md"):
                    target = str(ROOT / name)
                    with self.subTest(name=name):
                        permissions.resolve_path(target, "read")
                        with self.assertRaises(permissions.PermissionDenied):
                            permissions.resolve_path(target, "readwrite")
                        with self.assertRaises(permissions.PermissionDenied):
                            tools_local._plan_moves([{"from": str(source), "to": target}])
                with self.assertRaises(permissions.PermissionDenied):  # memindah KELUAR dari jalur terlindung juga ditolak
                    tools_local._plan_moves([{"from": str(ROOT / "permissions.py"), "to": str(Path(other) / "moved.py")}])


if __name__ == "__main__":
    unittest.main()
