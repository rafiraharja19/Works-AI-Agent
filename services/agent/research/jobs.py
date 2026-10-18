"""Repositori pekerjaan riset: semua operasi lease harus lewat RPC berpagar."""

from __future__ import annotations

import logging
from typing import Any

from config import RESEARCH_GLOBAL_CONCURRENCY
from rag import supabase

logger = logging.getLogger(__name__)
_MISSING_MARKERS = ("PGRST202", "42883", "Could not find the function", "does not exist")


class ResearchJobsRepository:
    """Adapter sinkron Supabase yang gagal-tertutup untuk operasi worker."""

    def __init__(self, client: Any = None) -> None:
        self.client = client or supabase
        self._capable: bool | None = None

    @staticmethod
    def _is_missing(exc: Exception) -> bool:
        text = str(exc)
        return any(marker in text for marker in _MISSING_MARKERS)

    def available(self) -> bool:
        """Probe tabel tanpa pernah mengklaim job; galat berarti tidak aman."""
        if self._capable is not None:
            return self._capable
        try:
            self.client.table("research_jobs").select("id").limit(1).execute()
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
            result = self.client.rpc("research_job_claim", {
                "p_owner": owner, "p_lease_seconds": lease_seconds,
                "p_global_concurrency": RESEARCH_GLOBAL_CONCURRENCY,
            }).execute()
        except Exception as exc:
            # Gagal-tertutup untuk klaim INI; hanya fungsi/tabel yang hilang menonaktifkan worker sampai restart
            # (galat sementara tidak boleh mematikan riset permanen -- audit Claude 293).
            if self._is_missing(exc):
                self._capable = False
            logger.warning("claim job riset ditolak fail-closed: %s", type(exc).__name__)
            return None
        data = result.data
        if isinstance(data, list):
            return data[0] if data else None
        return data if isinstance(data, dict) else None

    def _fenced(self, name: str, params: dict[str, Any]) -> bool:
        if not self.available():
            return False
        try:
            result = self.client.rpc(name, params).execute()
        except Exception as exc:
            if self._is_missing(exc):
                self._capable = False
            logger.warning("%s job riset ditolak fail-closed: %s", name, type(exc).__name__)
            return False
        return result.data is True

    def heartbeat(self, job_id: str, fence: int, lease_seconds: int) -> bool:
        return self._fenced("research_job_heartbeat", {"p_id": job_id, "p_fence": fence, "p_lease_seconds": lease_seconds})

    def checkpoint(self, job_id: str, fence: int, status: str, checkpoint: dict[str, Any], progress: dict[str, Any], budget: dict[str, Any]) -> bool:
        return self._fenced("research_job_checkpoint", {
            "p_id": job_id, "p_fence": fence, "p_status": status, "p_checkpoint": checkpoint,
            "p_progress": progress, "p_budget": budget,
        })

    def finish(self, job_id: str, fence: int, status: str, result_message_id: str | None = None, error: dict[str, Any] | None = None) -> bool:
        return self._fenced("research_job_finish", {
            "p_id": job_id, "p_fence": fence, "p_status": status,
            "p_result_message_id": result_message_id, "p_error": error,
        })

    def get_owned(self, job_id: str, user_id: str) -> dict[str, Any] | None:
        result = self.client.table("research_jobs").select("*").eq("id", job_id).eq("user_id", user_id).limit(1).execute()
        return result.data[0] if result.data else None

    def get(self, job_id: str) -> dict[str, Any] | None:
        result = self.client.table("research_jobs").select("*").eq("id", job_id).limit(1).execute()
        return result.data[0] if result.data else None

    def list_owned(self, conversation_id: str, user_id: str) -> list[dict[str, Any]]:
        """Discovery terbatas: job aktif serta terminal terbaru untuk reload hasil."""
        active = ("queued", "planning", "searching", "reading", "noting", "reconciling", "synthesizing", "quality", "persisting")
        rows: list[dict[str, Any]] = []
        for statuses, limit in ((active, 4), (("done", "failed", "cancelled"), 1)):
            result = (self.client.table("research_jobs").select("*")
                      .eq("conversation_id", conversation_id).eq("user_id", user_id)
                      .in_("status", statuses).order("created_at", desc=True).limit(limit).execute())
            rows.extend(result.data or [])
        # Job dapat selesai di antara dua SELECT; snapshot terminal yang dibaca
        # terakhir menang dan tidak boleh muncul dua kali pada discovery.
        unique = {str(row["id"]): row for row in rows}
        return sorted(unique.values(), key=lambda row: str(row.get("created_at") or ""), reverse=True)

    def get_existing(self, user_id: str, idempotency_key: str) -> dict[str, Any] | None:
        result = self.client.table("research_jobs").select("*").eq("user_id", user_id).eq("idempotency_key", idempotency_key).limit(1).execute()
        return result.data[0] if result.data else None

    def create(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Buat lewat RPC agar idempotensi dan batas aktif terserialisasi DB."""
        result = self.client.rpc("research_job_create", {
            "p_user_id": payload["user_id"], "p_conversation_id": payload["conversation_id"],
            "p_request_message_id": payload.get("request_message_id"), "p_query": payload["query"],
            "p_options": payload.get("options") or {}, "p_idempotency_key": payload["idempotency_key"],
            "p_max_active": 2, "p_budget": payload.get("budget") or {},
        }).execute()
        return result.data[0] if isinstance(result.data, list) else result.data

    def request_cancel(self, job_id: str, user_id: str) -> bool:
        result = self.client.table("research_jobs").update({"cancel_requested": True}).eq("id", job_id).eq("user_id", user_id).execute()
        return bool(result.data)
