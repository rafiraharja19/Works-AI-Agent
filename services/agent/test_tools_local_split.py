"""Pengunci 31e.13: nama internal tidak bisa diambil, pecahan ``tools_local`` tetap terlindung dan bisa ditambal lewat nama lama."""

import ast
import sys
import unittest
from pathlib import Path

import permissions
import tools_local
from supervisor import pipeline

ROOT = Path(__file__).resolve().parent
PARTS = ("tools_files.py", "tools_shell.py", "tools_cards.py", "tools_secret_files.py")


class ToolsLocalSplit(unittest.TestCase):
    def test_internal_names_cannot_be_taken(self):
        for kind in ("tool", "skill"):
            taken = pipeline.taken_names(kind)  # NAME_RE hari ini sudah menolak garis bawah; cadangan eksplisit tidak bergantung padanya
            for name in ("propose_plan", "send_to_main", "request_secret", "request_connection"):
                with self.subTest(kind=kind, name=name):
                    self.assertIn(name, taken)

    def test_parts_are_protected_from_agent_writes(self):
        for part in PARTS:
            with self.subTest(part=part):
                self.assertTrue(permissions.is_protected(str(ROOT / part)))

    def test_only_stdlib_from_imports_are_excused(self):
        tree = ast.parse("from pathlib import Path\nfrom permissions import is_protected")
        self.assertEqual(_stdlib_from_imports(tree), {"Path"})

    def test_parts_read_shared_names_through_the_old_module(self):
        """Nama yang dibaca telanjang di dalam fungsi pecahan lolos dari ``mock.patch("tools_local.X")``."""
        for part in PARTS:
            tree = ast.parse((ROOT / part).read_text(encoding="utf-8"))
            imported = {alias.asname or alias.name for node in tree.body if isinstance(node, ast.Import) for alias in node.names}
            for function in (node for node in ast.walk(tree) if isinstance(node, (ast.FunctionDef, ast.ClassDef))):
                bare = {
                    node.id for statement in function.body for node in ast.walk(statement)
                    if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load) and node.id in vars(tools_local) and node.id not in imported | {"core"}
                }
                with self.subTest(part=part, function=function.name):
                    self.assertEqual(sorted(bare - _annotation_names(function) - _stdlib_from_imports(tree)), [])


def _stdlib_from_imports(tree: ast.Module) -> set[str]:
    return {alias.asname or alias.name for node in tree.body if isinstance(node, ast.ImportFrom) and node.module.split(".")[0] in sys.stdlib_module_names for alias in node.names}


def _annotation_names(function: ast.AST) -> set[str]:
    annotations = [node.annotation for node in ast.walk(function) if isinstance(node, (ast.AnnAssign, ast.arg)) and node.annotation is not None]
    return {node.id for annotation in annotations for node in ast.walk(annotation) if isinstance(node, ast.Name)}


if __name__ == "__main__":
    unittest.main()
