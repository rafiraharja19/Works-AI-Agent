"""Worker asyncio tahan restart untuk job riset ber-lease dan fencing token."""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from typing import Any

from .budget import ResearchBudget
from .jobs import ResearchJobsRepository
from conversations import persist_research_report
from request_context import begin_provider_call_count, provider_call_counts

from .stages import STAGES, ResearchStages, ResearchStage, next_stage

logger = logging.getLogger(__name__)
DEFAULT_LEASE_SECONDS = 30
POLL_SECONDS = 1.0


class _FenceLost(RuntimeError):
    """Checkpoint parsial ditolak; pemilik lease baru mungkin sudah mengambil job."""


def research_enabled() -> bool:
    return os.getenv("AI_DEEP_RESEARCH", "off").strip().lower() in ("1", "true", "yes", "on")


class ResearchWorker:
    def __init__(self, repository: ResearchJobsRepository | None = None, stages: ResearchStage | None = None, *, owner: str | None = None, lease_seconds: int = DEFAULT_LEASE_SECONDS) -> None:
        self.repository = repository or ResearchJobsRepository()
        self.stages = stages or ResearchStages(persist_fn=persist_research_report)
        self.owner = owner or f"research-{os.getpid()}-{uuid.uuid4().hex[:12]}"
        self.lease_seconds = max(3, lease_seconds)

    async def run_claimed(self, job: dict[str, Any]) -> bool:
        job_id, fence = str(job["id"]), int(job["fence"])
        begin_provider_call_count()
        initial_material = (job.get("checkpoint") or {}).get("material") or {}
        initial_telemetry = initial_material.get("telemetry") or {}
        call_baseline = dict(initial_telemetry.get("provider_calls") or {})
        # Claim juga mengambil job yang sudah dibatalkan agar tidak tertinggal
        # queued selamanya. Jangan heartbeat atau jalankan tahap untuk job itu;
        # tutup langsung memakai fence yang baru diperoleh.
        if job.get("cancel_requested"):
            return await asyncio.to_thread(
                self.repository.finish, job_id, fence, "cancelled", None, None
            )
        # Tidak ada stage dijalankan sebelum fence dikonfirmasi kembali.
        if not await asyncio.to_thread(self.repository.heartbeat, job_id, fence, self.lease_seconds):
            return False
        lost = asyncio.Event()

        async def heartbeat_loop() -> None:
            while not lost.is_set():
                await asyncio.sleep(max(1.0, self.lease_seconds / 3))
                if not await asyncio.to_thread(self.repository.heartbeat, job_id, fence, self.lease_seconds):
                    lost.set()
                    return

        task = asyncio.create_task(heartbeat_loop())
        try:
            while not lost.is_set():
                # Baca ulang flag cancel sebelum tahap berikutnya; pekerja tidak
                # meneruskan job yang dibatalkan setelah checkpoint sebelumnya.
                fresh = await asyncio.to_thread(self.repository.get, job_id)
                if fresh is None:
                    return False
                job = fresh
                if job.get("cancel_requested"):
                    return await asyncio.to_thread(self.repository.finish, job_id, fence, "cancelled", None, None)
                stage = next_stage(job.get("checkpoint"))
                if stage is None:
                    message_id = str(((job.get("checkpoint") or {}).get("material") or {}).get("result_message_id") or "") or None
                    return await asyncio.to_thread(self.repository.finish, job_id, fence, "done", message_id, None)
                budget = ResearchBudget(job.get("budget"))
                checkpoint = dict(job.get("checkpoint") or {})
                def attach_provider_telemetry(material: dict[str, Any]) -> None:
                    current = provider_call_counts() or {}
                    merged = {key: int(value) for key, value in call_baseline.items() if key != "total"}
                    for key, value in current.items():
                        if key != "total":
                            merged[key] = merged.get(key, 0) + int(value)
                    telemetry = dict(material.get("telemetry") or {})
                    telemetry["provider_calls"] = {"total": sum(merged.values()), **dict(sorted(merged.items()))}
                    material["telemetry"] = telemetry

                def checkpoint_partial(material: dict[str, Any]) -> None:
                    """Commit hasil tiap panggilan mahal sebelum operasi berikutnya."""
                    attach_provider_telemetry(material)
                    partial = {**checkpoint, "material": material}
                    if not self.repository.checkpoint(
                        job_id, fence, stage, partial,
                        {"stage": stage, "completed": len(partial.get("completed_stages") or []), "total": len(STAGES)},
                        budget.snapshot(),
                    ):
                        raise _FenceLost()

                result = await asyncio.to_thread(self.stages.run, stage, job, budget, checkpoint=checkpoint_partial)
                if lost.is_set():
                    return False
                checkpoint.update(result)
                attach_provider_telemetry(checkpoint.setdefault("material", {}))
                terminal_error = checkpoint.pop("terminal_error", None)
                completed = list(checkpoint.get("completed_stages") or [])
                if stage not in completed:
                    completed.append(stage)
                checkpoint["completed_stages"] = completed
                # RPC checkpoint hanya menerima state nonterminal. Setelah
                # tahap terakhir, simpan checkpoint tetap pada `persisting`;
                # iterasi berikutnya melihat seluruh tahap selesai lalu RPC
                # finish menulis `done` beserta completed_at secara atomik.
                next_status = next_stage(checkpoint) or stage
                if not await asyncio.to_thread(
                    self.repository.checkpoint, job_id, fence, next_status, checkpoint,
                    {"stage": stage, "completed": len(completed), "total": len(STAGES)}, budget.snapshot(),
                ):
                    return False
                if terminal_error:
                    return await asyncio.to_thread(self.repository.finish, job_id, fence, "failed", None, terminal_error)
                job = {**job, "checkpoint": checkpoint, "budget": budget.snapshot(), "status": next_status}
            return False
        except _FenceLost:
            return False
        except Exception as exc:
            logger.warning("stage job riset gagal: %s", type(exc).__name__)
            # Hasil False juga berarti fence/DB mungkin kalah: jangan anggap selesai.
            return await asyncio.to_thread(self.repository.finish, job_id, fence, "failed", None, {"code": "stage_failed", "type": type(exc).__name__})
        finally:
            lost.set()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def run_once(self) -> bool:
        job = await asyncio.to_thread(self.repository.claim, self.owner, self.lease_seconds)
        return bool(job and await self.run_claimed(job))

    async def loop(self) -> None:
        while True:
            await self.run_once()
            await asyncio.sleep(POLL_SECONDS)
