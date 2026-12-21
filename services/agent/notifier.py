"""Pengiriman notifikasi tugas terjadwal ke kanal yang DIPILIH pengguna per tugas (Fase 5).

Satu notifikasi menjadi satu baris per kanal terpilih di tabel ``notifications``:

* ``history``: daftar di aplikasi (``GET /api/notifications``).
* ``desktop``: dikirim ke pelanggan ``GET /api/notifications/stream`` (Electron menampilkannya sebagai notifikasi OS).
* ``telegram`` (Fase 12.5): gateway Telegram mengambil baris ``delivered_at IS NULL`` miliknya dan mengirimnya ke ID yang diizinkan.

Tujuan baru ditambahkan dengan mendaftarkannya di ``store.jobs.NOTIFY_CHANNELS_AVAILABLE``; tugas yang sudah ada tidak berubah.
"""

from __future__ import annotations

import logging
from typing import Any

import run_status
from store import jobs as job_store

logger = logging.getLogger(__name__)


def notify(job: dict[str, Any], run: dict[str, Any], event: str, title: str, body: str = "") -> list[int]:
    """Catat notifikasi ``event`` untuk tiap kanal yang dipilih tugas bila ``event`` termasuk yang diminta. Mengembalikan id baris."""
    policy = job.get("notify") or job_store.DEFAULT_NOTIFY
    if event not in policy.get("on", []):
        return []
    ids: list[int] = []
    for channel in policy.get("channels", []):
        try:
            ids.append(job_store.add_notification(
                channel, event, title, body, job.get("id"), run.get("id"),
                dedupe_key=run_status.dedupe_key("job_run", run["id"], event) if run.get("id") else None,
                team_id=job.get("team_id"), bot_id=job.get("bot_id"),
            ))
        except Exception as exc:  # noqa: BLE001 - notifikasi gagal tidak boleh menjatuhkan scheduler
            logger.warning("notifikasi %s gagal: %s", channel, type(exc).__name__)
    return ids


def notify_budget(level: int, spent: float, limit: float, month: str) -> list[int]:
    """Notifikasi batas belanja bulanan (22.6-d) ke riwayat dan desktop; satu kali per bulan per tingkat (``dedupe_key``)."""
    if level >= 100:
        title, body = "Monthly budget reached", "Automatic tasks are waiting. Chat still works."
    else:
        title, body = f"{level}% of the monthly budget used", f"${spent:.2f} of ${limit:.2f} this month."
    ids: list[int] = []
    for channel in ("history", "desktop"):
        try:
            ids.append(job_store.add_notification(channel, "budget", title, body, dedupe_key=f"budget:{month}:{level}"))
        except Exception as exc:  # noqa: BLE001
            logger.warning("notifikasi batas belanja %s gagal: %s", channel, type(exc).__name__)
    return ids


def notify_team_budget(team_id: str, team_name: str, level: int, spent: float, limit: float, month: str) -> list[int]:
    """Notifikasi batas belanja bulanan per Team (Fase 35.4) ke riwayat dan desktop; deduplikasi per Team per bulan."""
    if level >= 100:
        title = f"Team {team_name}: monthly budget reached"
        body = f"Automatic tasks for {team_name} are waiting (${spent:.2f} of ${limit:.2f}). Chat still works."
    else:
        title = f"Team {team_name}: {level}% of monthly budget used"
        body = f"${spent:.2f} of ${limit:.2f} this month."
    ids: list[int] = []
    for channel in ("history", "desktop"):
        try:
            ids.append(job_store.add_notification(
                channel, "budget", title, body,
                dedupe_key=f"budget_team:{team_id}:{month}:{level}",
                team_id=team_id,
            ))
        except Exception as exc:  # noqa: BLE001
            logger.warning("notifikasi batas belanja team %s gagal: %s", channel, type(exc).__name__)
    return ids
