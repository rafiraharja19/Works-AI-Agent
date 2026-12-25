"""Henti darurat otomasi (Fase 22.6-b, M-80, K-14): satu pintu untuk menjeda dan melanjutkan, dipakai pane Settings, menu tray, dan perintah kanal.

Cakupan saat dijeda: jadwal jatuh tempo, proactive, webhook, belajar latar, dan pesan masuk kanal. Tugas yang sudah berjalan tidak dibunuh (K-14), kecuali yang sedang Full access: ia berjalan tanpa kartu, jadi dihentikan (31d.1). Program latar belakang yang dimulai saat Full access ikut dihentikan.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Optional

import schedule
from store import app_settings, audit
from store import jobs as job_store

logger = logging.getLogger(__name__)

PAUSED_REPLY = "Works is paused. Send /resume to continue."
PAUSE_ACK = "Works is paused. Schedules, checks, webhooks, and incoming messages wait. Send /resume to continue."


def paused() -> bool:
    return app_settings.automation_paused()


def catch_up_count(now: Optional[datetime] = None) -> int:
    """Jadwal jatuh tempo yang akan berjalan sekali setelah dilanjutkan (``catch_up=run_once``)."""
    due = job_store.due_jobs(schedule.iso(now or datetime.now(timezone.utc)))
    return sum(1 for job in due if job.get("catch_up") != "skip")


def set_paused(value: bool, *, channel: str, changes: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Simpan keadaan lalu catat di ``audit_log``. ``changes`` memuat kunci lain yang ikut diubah (dari PUT ui-settings)."""
    result = app_settings.update_ui_settings({**(changes or {}), "automation_paused": bool(value)})
    audit.record_quietly("automation_pause" if value else "automation_resume", "admin", "allowed", summary="otomasi dijeda" if value else "otomasi dilanjutkan", channel=channel, actor="user")
    if value:  # sesudah disimpan: kegagalan menghentikan tidak boleh membatalkan jeda
        try:
            import run_manager  # impor lokal: hindari siklus (budget_guard mengimpor modul ini)

            run_manager.manager.stop_full_access()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Hard Stop gagal menghentikan tugas Full access: %s", type(exc).__name__)
        try:  # terpisah: kegagalan di atas tidak boleh melewati program latar belakang
            import process_manager

            process_manager.stop_full_access()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Hard Stop gagal menghentikan proses latar Full access: %s", type(exc).__name__)
        try:  # sesi CLI menganggur masih bisa memegang anak yang dilepas
            from cli_engine import session_manager

            session_manager.sessions.stop_full_access()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Hard Stop gagal menutup sesi mesin Full access: %s", type(exc).__name__)
    return result


def command(name: str, channel: str) -> Optional[str]:
    """Balasan untuk ``/pause`` atau ``/resume``; None untuk perintah lain. Pemanggil WAJIB sudah memeriksa daftar izin pengirim."""
    if name == "/pause":
        set_paused(True, channel=channel)
        return PAUSE_ACK
    if name == "/resume":
        count = catch_up_count()
        set_paused(False, channel=channel)
        if not count:
            return "Works is running again."
        return f"Works is running again. {count} scheduled task{' that was' if count == 1 else 's that were'} due will run now."
    return None
