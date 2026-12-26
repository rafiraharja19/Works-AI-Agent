"""31e.1 (T1): pustaka ekspor PDF/Word/Excel hanya dimuat saat dipakai, bukan saat `import main`."""

import os
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent
EXPORT_LIBS = ("xhtml2pdf", "openpyxl", "docx", "htmldocx", "reportlab", "pypdf")

_CHILD_CHECK = textwrap.dedent(
    """
    import sys
    libs = {libs!r}
    loaded = sorted(m for m in sys.modules if m.split(".")[0] in libs)
    print("LOADED", loaded)
    """
)


def _child_env(data_dir: str) -> dict[str, str]:
    env = dict(os.environ)
    env.update(
        {
            "WORKS_DATA_DIR": data_dir,
            "WORKS_DB_PATH": ":memory:",
            "WORKS_DISABLE_LOCAL_ACCESS": "1",
            "GEMINI_API_KEY": "offline-dummy-key",
            "RETENTION_SWEEP_ENABLED": "false",
            "AI_CANARY_MODE": "off",
            "AI_CONVERSATION_TREE": "off",
            "NO_PROXY": "",
            "PYTHONDONTWRITEBYTECODE": "1",
            "PYTHON_DOTENV_DISABLED": "1",
        }
    )
    return env


def _run_child(code: str) -> subprocess.CompletedProcess:
    with tempfile.TemporaryDirectory(prefix="works-31e1-") as data_dir:
        return subprocess.run(
            [sys.executable, "-c", code],
            cwd=AGENT_DIR,
            env=_child_env(data_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=300,
        )


class LazyExportLibrariesTests(unittest.TestCase):
    def test_import_main_does_not_load_export_libraries(self) -> None:
        code = "import main\n" + _CHILD_CHECK.format(libs=EXPORT_LIBS)
        result = _run_child(code)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn("LOADED []", result.stdout, result.stdout[-2000:])

    def test_export_formats_still_work_and_load_on_first_use(self) -> None:
        code = textwrap.dedent(
            """
            import sys, zipfile, io
            sys.path.insert(0, ".")
            import document_export as de
            import table_export as te
            libs = {libs!r}
            assert not [m for m in sys.modules if m.split(".")[0] in libs], "loaded at import"
            pdf = de.markdown_to_pdf_bytes("Judul", "# Isi\\n\\nteks")
            docx = de.markdown_to_docx_bytes("Judul", "isi")
            xlsx = te.table_to_xlsx_bytes("Tabel", ["a", "b"], [["1", "=x"]])
            assert pdf.startswith(b"%PDF"), pdf[:8]
            assert zipfile.ZipFile(io.BytesIO(docx)).namelist()
            assert zipfile.ZipFile(io.BytesIO(xlsx)).namelist()
            assert {{"xhtml2pdf", "docx", "openpyxl"}} <= {{m.split(".")[0] for m in sys.modules}}
            print("OK")
            """
        ).format(libs=EXPORT_LIBS)
        result = _run_child(code)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn("OK", result.stdout)

    def test_first_concurrent_exports_are_safe(self) -> None:
        code = textwrap.dedent(
            """
            import sys, threading
            sys.path.insert(0, ".")
            import document_export as de
            import table_export as te
            barrier = threading.Barrier(4)
            results, errors = [], []
            def work(i):
                try:
                    barrier.wait()
                    if i % 2:
                        results.append(len(te.table_to_xlsx_bytes("T", ["a"], [[str(i)]])))
                    else:
                        results.append(len(de.markdown_to_docx_bytes("T", "isi " + str(i))))
                except Exception as exc:
                    errors.append(repr(exc))
            threads = [threading.Thread(target=work, args=(i,)) for i in range(4)]
            [t.start() for t in threads]
            [t.join() for t in threads]
            assert not errors, errors
            assert len(results) == 4 and all(results), results
            print("OK")
            """
        )
        result = _run_child(code)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn("OK", result.stdout)

    def test_missing_library_gives_clear_import_error(self) -> None:
        code = textwrap.dedent(
            """
            import sys
            sys.path.insert(0, ".")
            sys.modules["openpyxl"] = None
            import table_export as te
            try:
                te.table_to_xlsx_bytes("T", ["a"], [["1"]])
            except ImportError as exc:
                print("MSG", exc)
            """
        )
        result = _run_child(code)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn("openpyxl", result.stdout)


if __name__ == "__main__":
    unittest.main()
