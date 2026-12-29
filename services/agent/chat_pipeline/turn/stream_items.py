"""Potongan yang sama di giliran baru dan lanjutan: terima item model, tutup segmen sebelum jeda (31e.5)."""

from chat_pipeline.helpers import WEB_SEARCH_TOOL_NAMES
from chat_pipeline.sse import _sse


def accept_item(finalizer, stages: list, telemetry, item):
    """Bingkai untuk satu item; sesudahnya pemanggil berhenti bila ``finalizer.halted``."""
    for event in finalizer.iter_accept_item(item):
        yield _sse(event)
    if isinstance(item, tuple) and item[0] == "__tool_call__" and item[1] in WEB_SEARCH_TOOL_NAMES:
        stages.append("tool_web_search")
    if isinstance(item, tuple) and item[0] == "__tool_result__" and isinstance(item[2], dict) and item[2].get("auto_source") and "auto_run" not in stages:
        stages.append("auto_run")  # 18.8: tercatat di ringkasan tahap pesan
    if finalizer.halted:
        telemetry.mark_application_stop()


def close_segments(finalizer, v2: bool):
    """Tutup semua segmen sebelum kartu jeda; resume nanti menegosiasikan versinya sendiri."""
    for event in finalizer.iter_end_text():
        yield _sse(event)
    if v2:
        for event in finalizer.streamer.finish():
            yield _sse(event)
    for event in finalizer.close_diagram():
        yield _sse(event)
