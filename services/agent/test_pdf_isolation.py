"""Phase 269: render PDF dijalankan di subproses dengan batas waktu, konkurensi, ukuran konten, dan lingkungan aman."""

import os
import subprocess
import tempfile
import threading
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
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
    import main
    import pdf_isolation
    from document_export import DocumentExportError

from fastapi.testclient import TestClient

SECRET = "RAHASIA-DOKUMEN-XYZ-789"


class RenderTests(unittest.TestCase):
    def test_renders_a_valid_pdf_in_a_subprocess(self) -> None:
        pdf = pdf_isolation.render_pdf_isolated("Laporan — Akhir 😀", "# Isi\n\nParagraf uji dengan **tebal**.")
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertGreater(len(pdf), 500)

    def test_render_runs_outside_this_process(self) -> None:
        with mock.patch.object(pdf_isolation.subprocess, "run", wraps=subprocess.run) as run:
            pdf_isolation.render_pdf_isolated("Judul", "Isi")
        self.assertEqual(run.call_count, 1)
        self.assertIn("pdf_worker.py", run.call_args.args[0][-1])

    def test_timeout_kills_the_worker_and_reports_a_friendly_error(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            slow = Path(directory) / "slow_worker.py"
            slow.write_text("import time\ntime.sleep(60)\n", encoding="utf-8")
            started = time.monotonic()
            with mock.patch.object(pdf_isolation, "_WORKER", slow), mock.patch.object(pdf_isolation, "_timeout_seconds", return_value=0.5):
                with self.assertRaises(pdf_isolation.PdfRenderTimeout) as caught:
                    pdf_isolation.render_pdf_isolated("Judul", "Isi")
            elapsed = time.monotonic() - started
        self.assertLess(elapsed, 10)
        self.assertIn("Word", str(caught.exception))

    def test_worker_failure_is_generic_and_does_not_leak_content(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            failing = Path(directory) / "failing_worker.py"
            failing.write_text("import sys\nsys.stderr.write('ValueError')\nsys.exit(3)\n", encoding="utf-8")
            with mock.patch.object(pdf_isolation, "_WORKER", failing), self.assertLogs("pdf_isolation", "ERROR") as logs:
                with self.assertRaises(DocumentExportError) as caught:
                    pdf_isolation.render_pdf_isolated(SECRET, SECRET)
        self.assertNotIn(SECRET, str(caught.exception))
        self.assertNotIn(SECRET, "\n".join(logs.output))
        self.assertIn("ValueError", "\n".join(logs.output))

    def test_non_pdf_output_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            liar = Path(directory) / "liar_worker.py"
            liar.write_text("import sys\nsys.stdout.buffer.write(b'bukan pdf')\n", encoding="utf-8")
            with mock.patch.object(pdf_isolation, "_WORKER", liar), self.assertLogs("pdf_isolation", "ERROR"):
                with self.assertRaises(DocumentExportError):
                    pdf_isolation.render_pdf_isolated("Judul", "Isi")


class LimitTests(unittest.TestCase):
    def test_content_over_pdf_limit_is_rejected_before_spawning(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_MAX_CONTENT_CHARS": "1000"}), \
                mock.patch.object(pdf_isolation.subprocess, "run", side_effect=AssertionError("tidak boleh memulai proses")):
            with self.assertRaises(pdf_isolation.PdfContentTooLarge) as caught:
                pdf_isolation.render_pdf_isolated("Judul", "x" * 1001)
        self.assertIn("Word", str(caught.exception))

    def test_content_at_limit_is_accepted(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_MAX_CONTENT_CHARS": "1000"}):
            pdf = pdf_isolation.render_pdf_isolated("Judul", "x" * 1000)
        self.assertTrue(pdf.startswith(b"%PDF"))

    def test_invalid_environment_values_fall_back_to_defaults(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_RENDER_TIMEOUT_SECONDS": "abc", "PDF_RENDER_MAX_CONCURRENCY": "", "PDF_MAX_CONTENT_CHARS": "-5"}):
            self.assertEqual(pdf_isolation._timeout_seconds(), 20.0)
            self.assertEqual(pdf_isolation._max_concurrency(), 2)
            self.assertEqual(pdf_isolation._max_content_chars(), 1000)  # nilai ekstrem dijepit ke batas bawah

    def test_full_slots_report_busy_instead_of_queueing_forever(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_RENDER_MAX_CONCURRENCY": "1"}), mock.patch.object(pdf_isolation, "_BUSY_WAIT_SECONDS", 0.05):
            slots = pdf_isolation._slot_semaphore()
            self.assertTrue(slots.acquire(timeout=1))
            try:
                with self.assertRaises(pdf_isolation.PdfRenderBusy):
                    pdf_isolation.render_pdf_isolated("Judul", "Isi")
            finally:
                slots.release()

    def test_slot_is_released_after_timeout_and_failure(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_RENDER_MAX_CONCURRENCY": "1"}), mock.patch.object(pdf_isolation, "_BUSY_WAIT_SECONDS", 0.05):
            with mock.patch.object(pdf_isolation.subprocess, "run", side_effect=subprocess.TimeoutExpired("x", 1)):
                with self.assertRaises(pdf_isolation.PdfRenderTimeout):
                    pdf_isolation.render_pdf_isolated("Judul", "Isi")
            with mock.patch.object(pdf_isolation.subprocess, "run", side_effect=OSError("tidak ada")):
                with self.assertRaises(DocumentExportError):
                    pdf_isolation.render_pdf_isolated("Judul", "Isi")
            self.assertTrue(pdf_isolation.render_pdf_isolated("Judul", "Isi").startswith(b"%PDF"))

    def test_concurrent_renders_never_exceed_the_configured_slots(self) -> None:
        active = 0
        peak = 0
        lock = threading.Lock()
        real_run = subprocess.run

        def counting_run(*args, **kwargs):
            nonlocal active, peak
            with lock:
                active += 1
                peak = max(peak, active)
            try:
                time.sleep(0.2)
                return real_run(*args, **kwargs)
            finally:
                with lock:
                    active -= 1

        results: list[object] = []
        with mock.patch.dict(os.environ, {"PDF_RENDER_MAX_CONCURRENCY": "2"}), \
                mock.patch.object(pdf_isolation, "_BUSY_WAIT_SECONDS", 30.0), \
                mock.patch.object(pdf_isolation.subprocess, "run", side_effect=counting_run):
            threads = [
                threading.Thread(target=lambda: results.append(pdf_isolation.render_pdf_isolated("Judul", "Isi")))
                for _ in range(4)
            ]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=120)
        self.assertEqual(len(results), 4)
        self.assertLessEqual(peak, 2)


class WorkerEnvironmentTests(unittest.TestCase):
    def test_worker_does_not_inherit_service_secrets(self) -> None:
        with mock.patch.dict(os.environ, {**_OFFLINE_ENV, "OTHER_API_TOKEN": "t", "PATH": os.environ.get("PATH", "")}):
            env = pdf_isolation._worker_env()
        for key in ("SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY", "SUPABASE_URL", "OTHER_API_TOKEN"):
            self.assertNotIn(key, env)
        self.assertIn("PATH", env)
        self.assertEqual(env["PYTHONUTF8"], "1")


class EndpointMappingTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: lambda: {"user_id": "u1"}}))
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def post_pdf(self, error: Exception):
        from routers import exports as export_routes

        with mock.patch.object(export_routes, "render_pdf_isolated", side_effect=error):
            return self.client.post("/api/export/document", json={"title": "Judul", "content": "Isi", "format": "pdf"})

    def test_error_types_map_to_distinct_friendly_statuses(self) -> None:
        cases = (
            (pdf_isolation.PdfContentTooLarge("terlalu panjang"), 413),
            (pdf_isolation.PdfRenderTimeout("melewati batas waktu"), 504),
            (pdf_isolation.PdfRenderBusy("sibuk"), 503),
            (DocumentExportError("gagal"), 502),
        )
        for error, status in cases:
            with self.subTest(error=type(error).__name__):
                response = self.post_pdf(error)
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.json()["detail"], str(error))
        self.assertEqual(self.post_pdf(pdf_isolation.PdfRenderBusy("sibuk")).headers.get("retry-after"), "5")

    def test_pdf_endpoint_returns_a_real_pdf_and_docx_is_unaffected(self) -> None:
        pdf = self.client.post("/api/export/document", json={"title": "Judul", "content": "# Isi", "format": "pdf"})
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.content.startswith(b"%PDF"))
        docx = self.client.post("/api/export/document", json={"title": "Judul", "content": "# Isi", "format": "docx"})
        self.assertEqual(docx.status_code, 200)
        self.assertTrue(docx.content.startswith(b"PK"))

    def test_docx_keeps_the_larger_schema_limit(self) -> None:
        with mock.patch.dict(os.environ, {"PDF_MAX_CONTENT_CHARS": "1000"}):
            content = "kata " * 400  # 2000 karakter: di atas batas PDF uji, di bawah batas DOCX
            pdf = self.client.post("/api/export/document", json={"title": "J", "content": content, "format": "pdf"})
            docx = self.client.post("/api/export/document", json={"title": "J", "content": content, "format": "docx"})
        self.assertEqual(pdf.status_code, 413)
        self.assertEqual(docx.status_code, 200)


if __name__ == "__main__":
    unittest.main()
