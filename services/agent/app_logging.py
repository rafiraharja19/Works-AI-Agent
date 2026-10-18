"""Utilitas logging aplikasi (Phase 266): traceback tanpa pesan exception."""

import logging
import sys
import traceback

logger = logging.getLogger(__name__)


def _log_exception_frames() -> None:
    """Catat frame traceback (file, baris, fungsi) TANPA teks pesan exception, yang dapat memuat data pengguna/penyedia."""
    exc = sys.exc_info()[1]
    if exc is None:
        return
    frames = "".join(traceback.format_tb(exc.__traceback__)).rstrip()
    logger.error("traceback (frame saja): %s", frames)
