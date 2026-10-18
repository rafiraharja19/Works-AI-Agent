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
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=mock.Mock(name="supabase_offline")),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import auth
    import gemini_client
    import main
    import app_logging
    from chat_pipeline import files as file_helpers
    import rag
    import response_habit
    import url_fetch
    import usage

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

    def test_auth_failure_logs_type_only(self) -> None:
        request = SimpleNamespace(headers={"Authorization": f"Bearer {SECRET}"})
        failing = mock.Mock()
        failing.auth.get_user.side_effect = RuntimeError(f"token {SECRET} ditolak")
        auth.clear_token_cache()
        with capture_everything() as logs, mock.patch.object(auth, "supabase_auth", failing):
            with self.assertRaises(Exception):
                auth.get_current_user(request)
            text = logs()
        self.assert_clean(text)

    def test_rag_failure_logs_type_only(self) -> None:
        failing = mock.Mock()
        failing.table.side_effect = RuntimeError(f"query {SECRET} gagal")
        with capture_everything() as logs, mock.patch.object(rag, "supabase", failing):
            rag.retrieve_tasks(query=SECRET, user_id="u1")
            text = logs()
        self.assertIn("retrieval failed", text)
        self.assert_clean(text)

    def test_file_url_rejection_does_not_log_host_or_filename(self) -> None:
        with capture_everything() as logs, mock.patch.dict(os.environ, {"FILE_URL_ALLOWED_HOSTS": ""}):
            with self.assertRaises(Exception):
                url_fetch.fetch_allowed_file(f"https://{HOST}/{FILE_NAME}")
            text = logs()
        self.assert_clean(text)

    def test_upload_failure_does_not_log_filename_or_error_text(self) -> None:
        upload = SimpleNamespace(filename=FILE_NAME, content_type="application/pdf", file=io.BytesIO(b"isi"))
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


class BoundedMemoryTests(unittest.TestCase):
    def test_burst_guard_tracking_is_bounded_and_still_blocks_recent_user(self) -> None:
        with mock.patch.object(usage, "MAX_TRACKED_USERS", 3), mock.patch.object(usage, "BURST_GUARD_SECONDS", 1000.0), \
                mock.patch.dict(usage._last_request_at, {}, clear=True):
            for index in range(6):
                self.assertTrue(usage.check_burst_guard(f"user-{index}"))
            self.assertLessEqual(len(usage._last_request_at), 3)
            self.assertFalse(usage.check_burst_guard("user-5"))  # pengguna terbaru tetap terblokir

    def test_burst_guard_drops_expired_entries_first(self) -> None:
        clock = {"now": 0.0}
        with mock.patch.object(usage, "MAX_TRACKED_USERS", 2), mock.patch.object(usage, "BURST_GUARD_SECONDS", 5.0), \
                mock.patch.object(usage.time, "monotonic", lambda: clock["now"]), \
                mock.patch.dict(usage._last_request_at, {}, clear=True):
            usage.check_burst_guard("a")
            usage.check_burst_guard("b")
            clock["now"] = 10.0  # a dan b sudah di luar jendela
            self.assertTrue(usage.check_burst_guard("c"))
            self.assertEqual(set(usage._last_request_at), {"c"})

    def test_habit_cache_is_bounded(self) -> None:
        with mock.patch.object(response_habit, "MAX_CACHE_ENTRIES", 3), mock.patch.dict(response_habit._cache, {}, clear=True):
            for index in range(6):
                response_habit._cache_put(f"u{index}", 1000.0 + index, True, 0.0)
            self.assertLessEqual(len(response_habit._cache), 3)
            self.assertIn("u5", response_habit._cache)


if __name__ == "__main__":
    unittest.main()
