"""Penjaga ketergantungan melingkar (31e.2, T5; aturan 17 di kontrak agent-context).

Graf impor dibaca dari AST (tanpa menjalankan kode), termasuk impor di dalam fungsi. Dua angka
tidak boleh naik dari catatan di ``import_cycle_baseline.json``: ukuran lingkaran terbesar dan
jumlah pasangan impor di dalam fungsi yang ada di dalam lingkaran itu. Setelah angkanya turun:
``python test_import_cycles.py --update``.
"""

from __future__ import annotations

import ast
import json
import os
import sys
import tempfile
import unittest
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BASELINE = ROOT / "import_cycle_baseline.json"
SKIP_DIRS = {"__pycache__", "tests", "fixtures", "node_modules", "build", "dist"}
# Lapisan bawah tidak boleh mengimpor lapisan atas, juga dari dalam fungsi.
LOWER = ("providers",)
UPPER = ("main", "routers", "chat_pipeline")


def _modules(root: Path) -> dict[str, Path]:
    found: dict[str, Path] = {}
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
        for name in files:
            if name.endswith(".py") and not name.startswith("test_"):
                path = Path(folder, name)
                parts = path.relative_to(root).with_suffix("").parts
                found[".".join(parts[:-1] if parts[-1] == "__init__" else parts)] = path
    return found


class _Imports(ast.NodeVisitor):
    def __init__(self, module: str, is_package: bool, known: dict[str, Path]) -> None:
        self.package = module if is_package else module.rpartition(".")[0]
        self.known = known
        self.depth = 0
        self.top: set[str] = set()
        self.lazy: set[str] = set()

    def _add(self, target: str) -> None:
        if target in self.known:
            (self.lazy if self.depth else self.top).add(target)

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            self._add(alias.name)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        base = node.module or ""
        if node.level:
            parents = self.package.split(".")
            parents = parents[: len(parents) - node.level + 1]
            base = ".".join([*parents, base] if base else parents)
        for alias in node.names:
            child = f"{base}.{alias.name}" if base else alias.name
            self._add(child if child in self.known else base)

    def visit_If(self, node: ast.If) -> None:
        if "TYPE_CHECKING" not in ast.dump(node.test):
            self.generic_visit(node)
            return
        for child in node.orelse:
            self.visit(child)

    def visit_FunctionDef(self, node: ast.AST) -> None:
        self.depth += 1
        self.generic_visit(node)
        self.depth -= 1

    visit_AsyncFunctionDef = visit_FunctionDef


def import_graph(root: Path) -> dict[str, tuple[set[str], set[str]]]:
    """``modul -> (impor tingkat modul, impor di dalam fungsi)``, hanya antar modul di ``root``."""
    known = _modules(root)
    graph = {}
    for module, path in sorted(known.items()):
        visitor = _Imports(module, path.name == "__init__.py", known)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", SyntaxWarning)
            visitor.visit(ast.parse(path.read_bytes(), filename=str(path)))
        graph[module] = (visitor.top - {module}, visitor.lazy - visitor.top - {module})
    return graph


def largest_cycle(graph: dict[str, tuple[set[str], set[str]]]) -> set[str]:
    """Komponen terhubung kuat terbesar (Tarjan tanpa rekursi); kosong bila tidak ada lingkaran."""
    edges = {m: sorted(top | lazy) for m, (top, lazy) in graph.items()}
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    stack: list[str] = []
    on_stack: set[str] = set()
    best: set[str] = set()
    for start in sorted(edges):
        if start in index:
            continue
        work = [(start, iter(edges[start]))]
        index[start] = low[start] = len(index)
        stack.append(start)
        on_stack.add(start)
        while work:
            node, children = work[-1]
            child = next(children, None)
            if child is None:
                work.pop()
                if work:
                    parent = work[-1][0]
                    low[parent] = min(low[parent], low[node])
                if low[node] == index[node]:
                    component = set()
                    while node not in component:
                        member = stack.pop()
                        on_stack.discard(member)
                        component.add(member)
                    if len(component) > max(1, len(best)):
                        best = component
            elif child not in index:
                index[child] = low[child] = len(index)
                stack.append(child)
                on_stack.add(child)
                work.append((child, iter(edges[child])))
            elif child in on_stack:
                low[node] = min(low[node], index[child])
    return best


def measure(root: Path, graph: dict[str, tuple[set[str], set[str]]] | None = None) -> dict[str, list[str]]:
    graph = graph or import_graph(root)
    cycle = largest_cycle(graph)
    lazy = [f"{m} -> {t}" for m in cycle for t in graph[m][1] if t in cycle]
    return {"modules": sorted(cycle), "function_imports": sorted(lazy)}


def regressions(current: dict[str, list[str]], recorded: dict[str, list[str]]) -> list[str]:
    problems = []
    for key, label, fix in (
        ("modules", "Largest import cycle grew", "Do not import a higher layer from a module that joined the cycle; move the shared part to a lower module or pass the dependency in."),
        ("function_imports", "Imports inside functions that hold the cycle grew", "Do not hide a cycle inside a function; use a lower layer or pass the dependency in as an argument or a registered callback."),
    ):
        now, before = len(current[key]), len(recorded[key])
        if now > before:
            added = "\n  ".join(sorted(set(current[key]) - set(recorded[key])))
            problems.append(f"{label}: {before} -> {now}. New:\n  {added}\nFix: {fix} (contract agent-context, rule 17)")
    return problems


class ImportCycleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.graph = import_graph(ROOT)  # sekali saja: parse seluruh pohon ~2,5 detik

    def test_cycle_does_not_grow(self) -> None:
        current = measure(ROOT, self.graph)
        recorded = json.loads(BASELINE.read_text(encoding="utf-8"))
        problems = regressions(current, recorded)
        self.assertFalse(problems, "\n\n".join(problems))
        if any(len(current[key]) < len(recorded[key]) for key in recorded):
            print("\nImport cycle shrank; lower the record: python test_import_cycles.py --update", file=sys.stderr)

    def test_lower_layers_do_not_import_upper_layers(self) -> None:
        wrong = [
            f"{module} -> {target}"
            for module, (top, lazy) in self.graph.items()
            if module.split(".")[0] in LOWER
            for target in sorted(top | lazy)
            if target.split(".")[0] in UPPER
        ]
        self.assertEqual(wrong, [], "A lower layer imports an upper layer; register a callback from the upper layer instead.")

    def test_guard_catches_a_new_cycle_import(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "pkg").mkdir()
            (root / "pkg" / "__init__.py").write_text("", encoding="utf-8")
            (root / "a.py").write_text("from pkg import b\n", encoding="utf-8")
            (root / "pkg" / "b.py").write_text("def f():\n    import a\n", encoding="utf-8")
            (root / "c.py").write_text("import a\n", encoding="utf-8")
            before = measure(root)
            self.assertEqual(before, {"modules": ["a", "pkg.b"], "function_imports": ["pkg.b -> a"]})
            self.assertEqual(regressions(before, before), [])
            (root / "a.py").write_text("from pkg import b\ndef g():\n    import c\n", encoding="utf-8")
            message = "\n".join(regressions(measure(root), before))
            self.assertIn("2 -> 3", message)
            self.assertIn("a -> c", message)


if __name__ == "__main__":
    if "--update" in sys.argv:
        BASELINE.write_text(json.dumps(measure(ROOT), indent=1) + "\n", encoding="utf-8", newline="\n")
    else:
        unittest.main()
