"""Render PDF di proses terpisah dengan batas waktu, konkurensi, dan ukuran konten (Phase 269).

Latar: render PDF dokumen ~157 KB memakan ~30 detik CPU murni Python (temuan V7). Di thread, render itu berebut GIL dengan event loop dan
tidak dapat dibatalkan. Di sini render dijalankan lewat `pdf_worker.py` sebagai subproses: tidak berebut GIL, dihentikan paksa saat melewati
`PDF_RENDER_TIMEOUT_SECONDS`, dan jumlah render bersamaan dibatasi `PDF_RENDER_MAX_CONCURRENCY`. Subproses hanya mewarisi variabel
lingkungan yang aman (tanpa kunci Gemini).

`document_export.markdown_to_pdf_bytes` tetap menjadi implementasi renderer (dipakai pekerja dan diuji langsung); endpoint memakai modul ini.
"""

import json
import logging
import os
import subprocess
import sys
import threading
from pathlib import Path

from document_export import DocumentExportError

logger = logging.getLogger(__name__)

_WORKER = Path(__file__).with_name("pdf_worker.py")
_AI_DIR = Path(__file__).resolve().parent
_BUSY_WAIT_SECONDS = 2.0
# Hanya variabel ini yang diteruskan ke pekerja (PATH/SYSTEMROOT dibutuhkan interpreter di Windows, TEMP untuk berkas sementara pustaka).
_SAFE_ENV_KEYS = (
    "PATH", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE",
    "LANG", "LC_ALL", "LD_LIBRARY_PATH", "VIRTUAL_ENV",
)

_slots_lock = threading.Lock()
_slots: dict[int, threading.BoundedSemaphore] = {}


class PdfRenderTimeout(DocumentExportError):
    """Render PDF melewati batas waktu dan dihentikan."""


class PdfRenderBusy(DocumentExportError):
    """Slot render PDF penuh; pengguna diminta mencoba lagi sebentar lagi."""


class PdfContentTooLarge(DocumentExportError):
    """Konten terlalu panjang untuk diekspor ke PDF (DOCX masih diizinkan sampai batas skema)."""


def _env_float(name: str, default: float, low: float, high: float) -> float:
    raw = os.getenv(name, "").strip()
    try:
        value = float(raw) if raw else default
    except ValueError:
        return default
    return min(max(value, low), high)


def _timeout_seconds() -> float:
    return _env_float("PDF_RENDER_TIMEOUT_SECONDS", 20.0, 1.0, 120.0)


def _max_concurrency() -> int:
    return int(_env_float("PDF_RENDER_MAX_CONCURRENCY", 2, 1, 8))


def _max_content_chars() -> int:
    return int(_env_float("PDF_MAX_CONTENT_CHARS", 100_000, 1_000, 200_000))


def _slot_semaphore() -> threading.BoundedSemaphore:
    size = _max_concurrency()
    with _slots_lock:
        if size not in _slots:
            _slots[size] = threading.BoundedSemaphore(size)
        return _slots[size]


def _worker_env() -> dict[str, str]:
    env = {key: os.environ[key] for key in _SAFE_ENV_KEYS if key in os.environ}
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def render_pdf_isolated(title: str, content: str) -> bytes:
    """Render markdown ke PDF di subproses; lempar `DocumentExportError` (atau subkelasnya) bila gagal."""
    limit = _max_content_chars()
    if len(content) > limit:
        formatted_limit = f"{limit:,}".replace(",", ".")
        raise PdfContentTooLarge(
            f"The document is too long to export to PDF (at most {formatted_limit} characters). "
            "Download it as Word or split the document into several parts."
        )

    slots = _slot_semaphore()
    if not slots.acquire(timeout=_BUSY_WAIT_SECONDS):
        raise PdfRenderBusy("The app is preparing another PDF. Try again in a few seconds.")
    try:
        timeout = _timeout_seconds()
        payload = json.dumps({"title": title, "content": content}).encode("utf-8")
        try:
            completed = subprocess.run(
                [sys.executable, "-X", "utf8", str(_WORKER)],
                input=payload,
                capture_output=True,
                timeout=timeout,
                env=_worker_env(),
                cwd=str(_AI_DIR),
                check=False,
            )
        except subprocess.TimeoutExpired:
            logger.warning("PDF render timeout after %.1fs (content_chars=%d)", timeout, len(content))
            raise PdfRenderTimeout(
                "The document is too large or complex to turn into a PDF within the time limit. "
                "Download it as Word or split the document into several parts."
            ) from None
        except OSError as exc:
            logger.error("PDF worker could not start: %s", type(exc).__name__)
            raise DocumentExportError("Could not create a PDF from the document content.") from None
    finally:
        slots.release()

    if completed.returncode != 0 or not completed.stdout.startswith(b"%PDF"):
        logger.error(
            "PDF worker failed (returncode=%s, error_type=%s)",
            completed.returncode,
            completed.stderr[-80:].decode("ascii", "ignore").strip() or "unknown",
        )
        raise DocumentExportError("Could not create a PDF from the document content.")
    return completed.stdout


DOCX_MAX_CONTENT_CHARS = 200_000  # sama dengan batas skema permintaan; pengaman bila skema dilonggarkan


def render_docx_guarded(title: str, content: str, builder=None) -> bytes:
    """DOCX dengan batas yang sama seperti PDF: panjang, jumlah bersamaan, dan waktu (21.7-4b, E-18).

    Pustaka DOCX berjalan di thread (tidak bisa dihentikan paksa); slot baru dilepas ketika thread selesai, jadi permintaan macet
    tidak bisa menumpuk tanpa batas dan pemanggil mendapat 504 tepat waktu."""
    if builder is None:
        from document_export import markdown_to_docx_bytes as builder
    limit = DOCX_MAX_CONTENT_CHARS
    if len(content) > limit:
        formatted_limit = f"{limit:,}".replace(",", ".")
        raise PdfContentTooLarge(f"The document is too long to export to Word (at most {formatted_limit} characters). Split the document into several parts.")
    slots = _slot_semaphore()
    if not slots.acquire(timeout=_BUSY_WAIT_SECONDS):
        raise PdfRenderBusy("The app is preparing another document. Try again in a few seconds.")
    outcome: dict[str, object] = {}

    def work() -> None:
        try:
            outcome["data"] = builder(title, content)
        except BaseException as exc:  # diteruskan ke pemanggil
            outcome["error"] = exc
        finally:
            slots.release()

    thread = threading.Thread(target=work, name="docx-export", daemon=True)
    try:
        thread.start()
    except BaseException:
        slots.release()
        raise
    thread.join(_timeout_seconds())
    if thread.is_alive():
        logger.warning("DOCX render timeout (content_chars=%d)", len(content))
        raise PdfRenderTimeout("The document is too large or complex to turn into a Word file within the time limit. Split the document into several parts.")
    error = outcome.get("error")
    if error is not None:
        raise error  # type: ignore[misc]
    return outcome["data"]  # type: ignore[return-value]
