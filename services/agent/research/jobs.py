"""Repositori pekerjaan riset: semua operasi lease lewat fungsi berpagar fence di ``store.rpc`` (SQLite lokal)."""

from __future__ import annotations

import logging
from typing import Any

from config import RESEARCH_GLOBAL_CONCURRENCY
from store import db, rpc

logger = logging.getLogger(__name__)

ACTIVE_STATUSES = ("queued", "planning", "searching", "reading", "noting", "reconciling", "synthesizing", "quality", "persisting")
TERMINAL_STATUSES = ("done", "failed", "cancelled")
MAX_ACTIVE_JOBS = 2


class ResearchJobsRepository:
    """Adapter sinkron yang gagal-tertutup untuk operasi worker.

    Parameter ``user_id`` pada metode baca dipertahankan untuk pemanggil, tetapi tidak dipakai (satu pengguna).
    """

    def __init__(self) -> None:
        self._capable: bool | None = None

    def available(self) -> bool:
        """Probe tabel tanpa pernah mengklaim job; galat berarti tidak aman."""
        if self._capable is not None:
            return self._capable
        try:
            db.scalar("SELECT id FROM research_jobs LIMIT 1")
        except Exception as exc:
            self._capable = False
            logger.warning("research job capability tidak tersedia: %s", type(exc).__name__)
        else:
            self._capable = True
        return self._capable

    def claim(self, owner: str, lease_seconds: int) -> dict[str, Any] | None:
        if not self.available():
            return None
        try:
            return rpc.research_job_claim(owner, lease_seconds, RESEARCH_GLOBAL_CONCURRENCY)
        except Exception as exc:
            # Gagal-tertutup untuk klaim INI; galat sementara tidak mematikan worker.
            logger.warning("claim job riset ditolak fail-closed: %s", type(exc).__name__)
            return None

    def _fenced(self, name: str, *args: Any) -> bool:
        if not self.available():
            return False
        try:
            return getattr(rpc, name)(*args) is True
        except Exception as exc:
            logger.warning("%s job riset ditolak fail-closed: %s", name, type(exc).__name__)
            return False

    def heartbeat(self, job_id: str, fence: int, lease_seconds: int) -> bool:
        return self._fenced("research_job_heartbeat", job_id, fence, lease_seconds)

    def checkpoint(self, job_id: str, fence: int, status: str, checkpoint: dict[str, Any], progress: dict[str, Any], budget: dict[str, Any]) -> bool:
        return self._fenced("research_job_checkpoint", job_id, fence, status, checkpoint, progress, budget)

    def finish(self, job_id: str, fence: int, status: str, result_message_id: str | None = None, error: dict[str, Any] | None = None) -> bool:
        return self._fenced("research_job_finish", job_id, fence, status, result_message_id, error)

    def get_owned(self, job_id: str, user_id: str) -> dict[str, Any] | None:
        return db.row("SELECT * FROM research_jobs WHERE id = ?", (job_id,))

    def get(self, job_id: str) -> dict[str, Any] | None:
        return db.row("SELECT * FROM research_jobs WHERE id = ?", (job_id,))

    def list_owned(self, conversation_id: str, user_id: str) -> list[dict[str, Any]]:
        """Discovery terbatas: job aktif serta terminal terbaru untuk reload hasil."""
        rows: list[dict[str, Any]] = []
        for statuses, limit in ((ACTIVE_STATUSES, 4), (TERMINAL_STATUSES, 1)):
            marks = ", ".join("?" for _ in statuses)
            rows.extend(db.rows(
                f"SELECT * FROM research_jobs WHERE conversation_id = ? AND status IN ({marks}) "
                "ORDER BY created_at DESC LIMIT ?", (conversation_id, *statuses, limit)))
        # Job dapat selesai di antara dua SELECT; snapshot terminal yang dibaca
        # terakhir menang dan tidak boleh muncul dua kali pada discovery.
        unique = {str(row["id"]): row for row in rows}
        return sorted(unique.values(), key=lambda row: str(row.get("created_at") or ""), reverse=True)

    def get_existing(self, user_id: str, idempotency_key: str) -> dict[str, Any] | None:
        return db.row("SELECT * FROM research_jobs WHERE idempotency_key = ?", (idempotency_key,))

    def create(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Buat satu transaksi agar idempotensi dan batas job aktif terserialisasi DB."""
        return rpc.research_job_create(
            payload["conversation_id"], payload.get("request_message_id"), payload["query"],
            payload.get("options") or {}, payload["idempotency_key"], MAX_ACTIVE_JOBS, payload.get("budget") or {},
        )

    def request_cancel(self, job_id: str, user_id: str) -> bool:
        return db.execute("UPDATE research_jobs SET cancel_requested = 1 WHERE id = ?", (job_id,)).rowcount > 0
