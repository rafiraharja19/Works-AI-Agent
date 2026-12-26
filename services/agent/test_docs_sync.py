"""Penegakan sinkronisasi dokumentasi (Docs/README.md): kode berubah → dokumen wajib ikut berubah.

Yang diperiksa hanya KEBERADAAN (modul, endpoint, variabel environment, tautan); isi dokumen tetap tanggung jawab pengubah kode.
"""

import os
import re
import unittest
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parent
DOCS_DIR = AI_DIR / "docs"

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}
_fake_gemini = mock.Mock(name="gemini_offline")

# Impor aplikasi asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main

_NOT_APP_MODULES = {"run_offline_tests.py"}


_APP_PACKAGES = ("routers", "chat_pipeline", "store", "providers", "supervisor", "cli_engine", "cli_engine/transport", "cli_engine/testing", "agent_context")  # paket aplikasi


def _app_modules() -> set[str]:
    """Modul aplikasi: berkas top-level + isi paket (path relatif, mis. `routers/health.py`); `__init__.py` dikecualikan."""
    modules = {
        path.name
        for path in AI_DIR.glob("*.py")
        if not path.name.startswith("test_") and path.name not in _NOT_APP_MODULES
    }
    for package in _APP_PACKAGES:
        modules |= {
            f"{package}/{path.name}" for path in (AI_DIR / package).glob("*.py") if path.name != "__init__.py"
        }
    return modules


def _read(name: str) -> str:
    return (DOCS_DIR / name).read_text(encoding="utf-8")


class DocsSyncTests(unittest.TestCase):
    def test_every_app_module_is_in_code_map_and_no_stale_entries(self) -> None:
        documented = set(re.findall(r"^\| `([a-z0-9_/]+\.py)` \|", _read("code-map.md"), flags=re.M))
        modules = _app_modules()
        self.assertEqual(
            modules - documented,
            set(),
            "Modul belum tercatat di Docs/code-map.md (tambahkan satu baris dengan perannya).",
        )
        self.assertEqual(
            documented - modules,
            set(),
            "Docs/code-map.md memuat modul yang sudah tidak ada (hapus/ganti barisnya).",
        )

    def test_every_route_is_in_api_endpoints_and_no_stale_entries(self) -> None:
        paths = main.app.openapi()["paths"]
        routes = {
            f"{method.upper()} {path}"
            for path, operations in paths.items()
            for method in operations
            if method.lower() in {"get", "post", "put", "patch", "delete"}
        }
        documented = set(
            f"{method} {path}"
            for method, path in re.findall(
                r"`(GET|POST|PUT|PATCH|DELETE) (/[^`\s]*)`", _read("api-endpoints.md")
            )
        )
        # Endpoint lama yang dihapus disebut di prosa dengan bentuk yang sama; kecualikan dari pemeriksaan basi.
        removed = {"POST /api/chat-v2", "POST /api/chat"}
        self.assertEqual(
            routes - documented,
            set(),
            "Endpoint belum tercatat di Docs/api-endpoints.md.",
        )
        self.assertEqual(
            documented - routes - removed,
            set(),
            "Docs/api-endpoints.md memuat endpoint yang tidak ada lagi.",
        )

    def test_every_environment_variable_is_in_environment_doc(self) -> None:
        pattern = re.compile(
            r"(?:getenv|environ\.get|\w*_env\w*)\(\s*\"([A-Z][A-Z0-9_]+)\""  # os.getenv(...), helper _env_*(...)
            r"|environ\[\s*\"([A-Z][A-Z0-9_]+)\"\s*\]"
            r"|[A-Z_]*ENV\s*(?::\s*\w+\s*)?=\s*\"([A-Z][A-Z0-9_]{3,})\""  # konstanta nama env: FLAG_ENV = "AI_..."
        )
        names: set[str] = set()
        for module in _app_modules():
            text = (AI_DIR / module).read_text(encoding="utf-8")
            for first, second, third in pattern.findall(text):
                names.add(first or second or third)
        doc = _read("environment.md")
        missing = sorted(name for name in names if f"`{name}`" not in doc)
        self.assertEqual(
            missing,
            [],
            "Variabel environment belum tercatat di Docs/environment.md (tulis default dan artinya).",
        )

    def test_doc_links_in_index_files_resolve(self) -> None:
        link = re.compile(r"\]\(([^)#\s]+\.md)(?:#[^)]*)?\)")
        for name in ("README.md", "code-map.md"):
            for target in link.findall(_read(name)):
                self.assertTrue(
                    (DOCS_DIR / target).resolve().exists(),
                    f"Tautan rusak di Docs/{name}: {target}",
                )


if __name__ == "__main__":
    unittest.main()
