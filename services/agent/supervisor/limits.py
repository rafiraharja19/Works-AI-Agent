"""Pembatasan penilai Claude Code (Fase 9.2): batas harian, jeda saat batas paket tercapai, dan pencatatan pemakaian.

Angka awal dari audit 9.0 (docs/design/self-improvement.md bagian 10): maksimum 20 penilaian per 24 jam bergulir; satu sekaligus (ditegakkan
``JudgeRunner``); batas waktu 5 menit dan anggaran per panggilan (di ``judge_runner``). Bila CLI melapor batas paket/kuota, penilaian berhenti
selama ``PLAN_LIMIT_COOLDOWN_SECONDS`` dan pemanggil mendapat ``LimitReached`` (bukan vonis lolos). Yang tidak jalan karena token/Docker/image
tidak ada (``JudgeUnavailable``) tidak dihitung sebagai pemakaian.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Optional

import run_context
from store import audit, db
from supervisor import judge_runner as jr

MAX_JUDGE_PER_DAY = 20
WINDOW_SECONDS = 24 * 3600
PLAN_LIMIT_COOLDOWN_SECONDS = 3600
PLAN_LIMIT_PATTERN = re.compile(r"usage limit|rate limit|limit reached|quota|too many requests|\b429\b|overloaded_error|credit balance", re.IGNORECASE)


class LimitReached(Exception):
    """Batas harian atau jeda batas paket aktif. ``retry_after`` = waktu ISO paling cepat untuk mencoba lagi (bila diketahui)."""

    def __init__(self, reason: str, retry_after: Optional[str] = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.retry_after = retry_after


def used_in_window() -> int:
    return int(db.scalar("SELECT COUNT(*) FROM judge_usage WHERE kind = 'judge' AND created_at >= ?", (db.now_iso(-WINDOW_SECONDS),)))


def cooldown_until() -> Optional[str]:
    """Waktu ISO akhir jeda batas paket, atau None bila tidak sedang dalam jeda."""
    row = db.row("SELECT created_at FROM judge_usage WHERE kind = 'plan_limit' AND created_at >= ? ORDER BY id DESC LIMIT 1", (db.now_iso(-PLAN_LIMIT_COOLDOWN_SECONDS),))
    if row is None:
        return None
    from datetime import datetime, timedelta

    return (datetime.fromisoformat(row["created_at"]) + timedelta(seconds=PLAN_LIMIT_COOLDOWN_SECONDS)).isoformat()


def check() -> None:
    until = cooldown_until()
    if until is not None:
        raise LimitReached("Batas paket Claude tercapai; penilaian dijeda.", until)
    if used_in_window() >= MAX_JUDGE_PER_DAY:
        oldest = db.row("SELECT created_at FROM judge_usage WHERE kind = 'judge' AND created_at >= ? ORDER BY id LIMIT 1", (db.now_iso(-WINDOW_SECONDS),))
        raise LimitReached(f"Batas {MAX_JUDGE_PER_DAY} penilaian per 24 jam tercapai.", oldest["created_at"] if oldest else None)


def record(result: jr.JudgeResult, detail: Optional[str] = None) -> None:
    db.execute(
        "INSERT INTO judge_usage (kind, verdict, ok, cost_usd, duration_s, detail) VALUES ('judge', ?, ?, ?, ?, ?)",
        (result.verdict, 1 if result.ok else 0, result.cost_usd, result.duration_s, (detail or result.error or "")[:300] or None),
    )
    if not result.ok and result.error and PLAN_LIMIT_PATTERN.search(result.error):
        db.execute("INSERT INTO judge_usage (kind, ok, detail) VALUES ('plan_limit', 0, ?)", (result.error[:300],))


def status() -> dict[str, Any]:
    spent = db.scalar("SELECT COALESCE(SUM(cost_usd), 0) FROM judge_usage WHERE kind = 'judge' AND created_at >= ?", (db.now_iso(-WINDOW_SECONDS),))
    return {
        "used": used_in_window(),
        "limit": MAX_JUDGE_PER_DAY,
        "window_hours": WINDOW_SECONDS // 3600,
        "cost_usd_window": round(float(spent or 0), 4),  # biaya nosional dari CLI (bukan tagihan pada jalur langganan)
        "cooldown_until": cooldown_until(),
    }


class LimitedJudge:
    """Penilai dengan batas harian dan jeda; satu-satunya pintu yang dipakai pipeline supervisor."""

    def __init__(self, runner: Optional[jr.JudgeRunner] = None) -> None:
        self.runner = runner or jr.JudgeRunner()

    def judge(self, candidate_dir: Path, task: str, *, subject: str = "", supervisor_files: Optional[dict[str, str]] = None) -> jr.JudgeResult:
        if run_context.current().task_id is not None:
            raise PermissionError("Agent tidak boleh memanggil penilai langsung.")
        check()
        # JudgeUnavailable/JudgeBusy lewat apa adanya dan tidak dihitung
        result = self.runner.judge(candidate_dir, task, supervisor_files) if supervisor_files else self.runner.judge(candidate_dir, task)
        record(result)
        audit.record(
            "judge", "admin", "approved" if result.passed else "denied", summary=f"penilaian {subject or 'kandidat'}: {result.verdict}",
            detail={"ok": result.ok, "error": result.error, "cost_usd": result.cost_usd, "duration_s": round(result.duration_s, 1)}, actor="system",
        )
        return result


def record_fix(result: Any, detail: Optional[str] = None) -> None:
    """Panggilan fixer dihitung pada batas harian yang sama dengan penilai (``kind='judge'``, ``verdict='fix'``)."""
    db.execute(
        "INSERT INTO judge_usage (kind, verdict, ok, cost_usd, duration_s, detail) VALUES ('judge', 'fix', ?, ?, ?, ?)",
        (1 if result.ok else 0, result.cost_usd, result.duration_s, (detail or result.error or "")[:300] or None),
    )
    if not result.ok and result.error and PLAN_LIMIT_PATTERN.search(result.error):
        db.execute("INSERT INTO judge_usage (kind, ok, detail) VALUES ('plan_limit', 0, ?)", (result.error[:300],))


class LimitedFixer:
    """Fixer dengan batas harian dan jeda yang sama dengan penilai; satu-satunya pintu yang dipakai pipeline supervisor."""

    def __init__(self, runner: Optional[Any] = None) -> None:
        if runner is None:
            from supervisor import fixer_runner

            runner = fixer_runner.FixerRunner()
        self.runner = runner

    def fix(self, candidate_dir: Path, findings: Any, task: str, *, subject: str = "") -> Any:
        if run_context.current().task_id is not None:
            raise PermissionError("Agent tidak boleh memanggil fixer langsung.")
        check()
        result = self.runner.fix(candidate_dir, findings, task)
        record_fix(result)
        audit.record(
            "fixer", "admin", "approved" if result.ok and not result.unfixable else "denied", summary=f"perbaikan {subject or 'kandidat'}",
            detail={"ok": result.ok, "unfixable": result.unfixable, "error": result.error, "cost_usd": result.cost_usd, "duration_s": round(result.duration_s, 1)}, actor="system",
        )
        return result
