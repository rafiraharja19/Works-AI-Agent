"""Phase 261: log aplikasi tidak memuat isi pengguna/rahasia, tidak ada print() tersisa, dan struktur memori per pengguna berbatas."""

import ast
import contextlib
import io
import logging
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import gemini_client
    import main
    import app_logging
    from chat_pipeline import files as file_helpers
    import response_habit
    import url_fetch

AI_DIR = Path(__file__).resolve().parent
SECRET = "RAHASIA-PENGGUNA-XYZ-123"
FILE_NAME = "nama-berkas-pribadi-ABC.pdf"
HOST = "host-pribadi-pengguna.invalid"


@contextlib.contextmanager
def capture_everything():
    """Tangkap semua log (level DEBUG, root) dan stdout/stderr selama blok berjalan."""
    root = logging.getLogger()
    records: list[logging.LogRecord] = []

    class Collector(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            records.append(record)

    handler = Collector(level=logging.DEBUG)
    previous_level = root.level
    root.addHandler(handler)
    root.setLevel(logging.DEBUG)
    out, err = io.StringIO(), io.StringIO()
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            yield lambda: "\n".join([record.getMessage() for record in records] + [out.getvalue(), err.getvalue()])
    finally:
        root.removeHandler(handler)
        root.setLevel(previous_level)


class NoPrintTests(unittest.TestCase):
    def test_no_print_calls_in_application_modules(self) -> None:
        offenders = []
        for path in sorted(AI_DIR.glob("*.py")):
            if path.name.startswith("test_") or path.name == "run_offline_tests.py":
                continue
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "print":
                    offenders.append(f"{path.name}:{node.lineno}")
        self.assertEqual(offenders, [], "Gunakan logging (logger = logging.getLogger(__name__)), bukan print().")


class LogPrivacyTests(unittest.TestCase):
    def assert_clean(self, text: str) -> None:
        for marker in (SECRET, FILE_NAME, HOST):
            self.assertNotIn(marker, text)

    def test_gemini_failure_logs_type_only(self) -> None:
        with capture_everything() as logs, mock.patch.object(
            gemini_client, "_generate_once", side_effect=RuntimeError(f"gagal {SECRET}")
        ):
            gemini_client.generate(contents=[{"role": "user", "text": SECRET}], model="m")
            text = logs()
        self.assertIn("RuntimeError", text)
        self.assert_clean(text)

    def test_file_url_rejection_does_not_log_host_or_filename(self) -> None:
        with capture_everything() as logs, mock.patch.dict(os.environ, {"FILE_URL_ALLOWED_HOSTS": ""}):
            with self.assertRaises(Exception):
                url_fetch.fetch_allowed_file(f"https://{HOST}/{FILE_NAME}")
            text = logs()
        self.assert_clean(text)

    def test_upload_failure_does_not_log_filename_or_error_text(self) -> None:
        upload = SimpleNamespace(filename=FILE_NAME, content_type="application/zip", file=io.BytesIO(b"isi"))
        failing_client = mock.Mock()
        failing_client.files.upload.side_effect = RuntimeError(f"upload {FILE_NAME} {SECRET}")
        with capture_everything() as logs, mock.patch.object(file_helpers, "client", failing_client):
            with self.assertRaises(Exception):
                file_helpers.prepare_file_contexts(files=[upload])
            text = logs()
        self.assert_clean(text)

    def test_exception_frames_helper_omits_message(self) -> None:
        with capture_everything() as logs:
            try:
                raise ValueError(f"pesan {SECRET}")
            except ValueError:
                app_logging._log_exception_frames()
            text = logs()
        self.assertIn("test_logging_privacy.py", text)  # frame tercatat
        self.assert_clean(text)

    def test_quick_add_key_is_not_in_response_log_audit_or_error(self) -> None:  # 22.2-c
        import secret_store
        from fastapi.testclient import TestClient
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        client = TestClient(main.app)
        body = {"preset_id": "groq", "api_key": SECRET, "models": [{"model_id": "m-1"}]}
        with capture_everything() as logs:
            ok = client.post("/api/providers/quick-add", json=body)
            conflict = client.post("/api/providers/quick-add", json=body)
            invalid = client.post("/api/providers/quick-add", json={**body, "preset_id": None, "api_key": SECRET + " x", "models": []})
            malformed = client.post("/api/providers/quick-add", json={"preset_id": "groq", "api_key": SECRET})  # 422: galat validasi tidak boleh memantulkan kunci
            text = logs()
        self.assertEqual((ok.status_code, conflict.status_code, invalid.status_code, malformed.status_code), (200, 409, 400, 422))
        self.assert_clean(text + ok.text + conflict.text + invalid.text + malformed.text)
        self.assert_clean(str(db.rows("SELECT * FROM audit_log")) + str(db.rows("SELECT * FROM providers")) + str(db.rows("SELECT * FROM provider_models")))
        self.assertEqual(secret_store.get("groq_api_key"), SECRET)

    def test_import_keys_never_leaks_to_response_log_audit_or_db_tables(self) -> None:  # 25.6
        import provider_router
        import secret_store
        from fastapi.testclient import TestClient
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        previous_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, previous_backend)
        provider_router.upsert_provider("pool", "openai_compat", "Pool", base_url="https://pool.test/v1", api_key_ref=None)
        client = TestClient(main.app)
        with capture_everything() as logs:
            ok = client.post("/api/providers/pool/keys/import", json={"text": SECRET})
            over = client.post("/api/providers/pool/keys/import", json={"text": "\n".join(f"{SECRET}-{i}" for i in range(55))})
            malformed = client.post("/api/providers/pool/keys/import", json={"text": [SECRET]})
            text = logs()
        self.assertEqual((ok.status_code, over.status_code, malformed.status_code), (200, 409, 422))
        self.assert_clean(text + ok.text + over.text + malformed.text)
        self.assert_clean(str(db.rows("SELECT * FROM audit_log")) + str(db.rows("SELECT * FROM providers")) + str(db.rows("SELECT * FROM provider_models")))


if __name__ == "__main__":
    unittest.main()
