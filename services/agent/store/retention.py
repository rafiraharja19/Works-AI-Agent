"""Retensi data otomatis (Fase 12.3): tabel log/riwayat tidak tumbuh tanpa batas, backup dan sisa berkas sementara dibersihkan.

Batas bisa diubah pengguna (``app_settings.retention``); bawaan: log/notifikasi/riwayat 90 hari, audit 365 hari, 10 backup terakhir,
2 versi tool tidak aktif. Dijalankan saat aplikasi mulai dan setiap hari (``main.py``), atau manual lewat ``POST /api/maintenance/prune``.

Yang TIDAK pernah disentuh: baris yang masih berjalan (status ``running``), permintaan skill/tool yang belum selesai, versi tool aktif,
dan percakapan/pesan/memori pengguna (itu data pengguna, bukan log).
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Optional

import permissions
from store import agent_runs, checkpoints, db

logger = logging.getLogger(__name__)

SETTING_KEY = "retention"
DEFAULTS: dict[str, int] = {"log_days": 90, "audit_days": 365, "backups_keep": 10, "tool_versions_keep": 2}
LIMITS: dict[str, tuple[int, int]] = {"log_days": (31, 3650), "audit_days": (30, 3650), "backups_keep": (1, 100), "tool_versions_keep": (0, 20)}
BACKUP_NAME = re.compile(r"^works-\d{8}-\d{6}(-\d+)?(-before-restore|-before-compact|-pre-migrate-v\d+)?\.(db|zip)$")
# Semua awalan folder/berkas sementara yang dibuat APLIKASI (backend dan desktop). Awalan pengujian dan skrip manual sengaja tidak ada.
TEMP_PREFIXES = (
    "works-agent-import-", "works-alias-", "works-bundle-", "works-cases-", "works-catalog-", "works-code-", "works-curated-", "works-deps-", "works-env-", "works-export-",
    "works-fix-", "works-fixed-", "works-judge-", "works-learn-", "works-plugin-", "works-propose-", "works-restore-", "works-run-", "works-skill-", "works-tool-",
)
TEMP_MAX_AGE_SECONDS = 86400
_temp_lock = threading.Lock()  # penyapu kedua tidak boleh mengklaim ulang folder yang sedang dihapus yang pertama


def get_settings() -> dict[str, int]:
    settings = dict(DEFAULTS)
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if row:
        try:
            stored = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
        except ValueError:
            stored = {}
        for key, value in (stored or {}).items():
            if key in DEFAULTS and isinstance(value, int) and not isinstance(value, bool):
                low, high = LIMITS[key]
                settings[key] = min(max(value, low), high)
    return settings


def update_settings(changes: dict[str, Any]) -> dict[str, int]:
    clean: dict[str, int] = {}
    for key, value in changes.items():
        if key not in DEFAULTS:
            raise ValueError(f"unknown setting: {key}")
        low, high = LIMITS[key]
        if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
            raise ValueError(f"{key} must be an integer from {low} to {high}")
        clean[key] = value
    merged = {**get_settings(), **clean}
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(merged), db.now_iso()),
    )
    return get_settings()


def _cutoff(days: int, now: Optional[datetime]) -> str:
    moment = (now or datetime.now(timezone.utc)) - timedelta(days=days)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def _delete(sql: str, params: tuple) -> int:
    return int(db.execute(sql, params).rowcount or 0)


def prune_tables(settings: dict[str, int], now: Optional[datetime] = None) -> dict[str, int]:
    """Hapus baris log/riwayat yang lebih tua dari batas. Tidak pernah menyentuh baris yang masih berjalan."""
    log_cut, audit_cut = _cutoff(settings["log_days"], now), _cutoff(settings["audit_days"], now)
    today_cut = (now or datetime.now(timezone.utc)) - timedelta(days=settings["log_days"])
    removed: dict[str, int] = {}
    removed["notifications"] = _delete("DELETE FROM notifications WHERE created_at < ?", (log_cut,))
    removed["job_runs"] = _delete("DELETE FROM job_runs WHERE status != 'running' AND created_at < ?", (log_cut,))
    removed["subagent_runs"] = _delete("DELETE FROM subagent_runs WHERE status NOT IN ('running', 'waiting') AND created_at < ?", (log_cut,))
    removed["background_runs"] = _delete("DELETE FROM background_runs WHERE status IN ('completed', 'failed', 'cancelled') AND created_at < ?", (log_cut,))
    removed["workflow_runs"] = _delete("DELETE FROM workflow_runs WHERE status IN ('completed', 'failed', 'cancelled') AND created_at < ?", (log_cut,))
    removed["agent_runs"] = _prune_agent_runs(log_cut)
    removed["judge_usage"] = _delete("DELETE FROM judge_usage WHERE created_at < ?", (log_cut,))
    removed["provider_usage"] = _delete("DELETE FROM provider_usage WHERE day < ?", (today_cut.strftime("%Y-%m-%d"),))
    removed["model_usage"] = _delete("DELETE FROM model_usage WHERE day < ?", (today_cut.strftime("%Y-%m-%d"),))
    removed["usage_calls"] = _delete("DELETE FROM usage_calls WHERE day < ?", (today_cut.strftime("%Y-%m-%d"),))
    removed["learning_usage"] = _delete("DELETE FROM learning_usage WHERE day < ?", (today_cut.strftime("%Y-%m-%d"),))
    removed["tool_compression_stats"] = _delete("DELETE FROM tool_compression_stats WHERE day < ?", (today_cut.strftime("%Y-%m-%d"),))
    removed["pending_tool_call_receipts"] = _delete("DELETE FROM pending_tool_call_receipts WHERE created_at < ?", (log_cut,))
    removed["skill_requests"] = _prune_skill_requests(log_cut)
    removed["audit_log"] = _prune_audit(audit_cut)
    return removed


def _copy_is_gone(row: dict) -> bool:
    """``True`` hanya bila salinan PASTI sudah tidak ada. Repo atau drive yang tidak terbaca = belum pasti."""
    if not row["worktree_path"]:
        return True
    try:
        os.lstat(row["worktree_path"])
    except FileNotFoundError:
        return os.path.isdir(row["repo"])
    except OSError:
        return False
    return False


def _prune_agent_runs(cutoff: str) -> int:
    """Catatan run bertahan selama salinannya ada: tombol hapus salinan memakai id catatan itu."""
    rows = db.rows("SELECT id, repo, worktree_path FROM agent_runs WHERE status != 'running' AND created_at < ?", (cutoff,))
    return sum(_delete("DELETE FROM agent_runs WHERE id = ?", (row["id"],)) for row in rows if _copy_is_gone(row))


def _prune_skill_requests(cutoff: str) -> int:
    """Hanya permintaan yang sudah selesai/ditolak/gagal; folder calon miliknya ikut dibuang."""
    rows = db.rows("SELECT id, folder FROM skill_requests WHERE status IN ('ditolak', 'selesai', 'gagal') AND updated_at < ?", (cutoff,))
    from store import skill_requests

    base = skill_requests.requests_dir().resolve()
    for row in rows:
        if row["folder"]:
            container = Path(row["folder"]).resolve().parent  # <data>/skill-requests/<id>/<nama>
            if container.parent == base:  # hanya wadah di bawah folder permintaan; jalur lain (baris rusak/diubah) tidak disentuh (21.7-2, G-10)
                shutil.rmtree(container, ignore_errors=True)
    if not rows:
        return 0
    marks = ",".join("?" * len(rows))
    return _delete(f"DELETE FROM skill_requests WHERE id IN ({marks})", tuple(row["id"] for row in rows))


def _prune_audit(cutoff: str) -> int:
    """``audit_log`` hanya-tambah (pemicu menolak DELETE). Pemangkasan umur adalah SATU-SATUNYA jalan menghapus: pemicu dicopot dan
    dipasang kembali dalam transaksi yang sama, sehingga tidak ada saat di mana tabel terbuka untuk penulis lain."""
    if not db.scalar("SELECT 1 FROM audit_log WHERE created_at < ? LIMIT 1", (cutoff,)):
        return 0
    with db.transaction() as conn:
        trigger = conn.execute("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'audit_log_no_delete'").fetchone()
        conn.execute("DROP TRIGGER IF EXISTS audit_log_no_delete")
        removed = conn.execute("DELETE FROM audit_log WHERE created_at < ?", (cutoff,)).rowcount
        if trigger and trigger["sql"]:
            conn.execute(trigger["sql"])
    return int(removed or 0)


def prune_backups(settings: dict[str, int], backups_dir: Optional[Path] = None) -> int:
    """Simpan ``backups_keep`` backup terbaru (semua jenis: manual, sebelum-pulih, pra-migrasi); sisanya dihapus."""
    folder = backups_dir or db.data_dir() / "backups"
    if not folder.is_dir():
        return 0
    files = sorted((p for p in folder.iterdir() if p.is_file() and BACKUP_NAME.match(p.name)), key=lambda p: (p.stat().st_mtime, p.name), reverse=True)
    removed = 0
    # AB-11-03: antrean terpisah per jenis (.db / .zip). Satu antrean membuat bundel baru menyingkirkan semua backup .db yang sehat.
    for suffix in (".db", ".zip"):
        for path in [p for p in files if p.suffix.lower() == suffix][settings["backups_keep"]:]:
            try:
                path.unlink()
                removed += 1
            except OSError as exc:
                logger.warning("backup lama tidak terhapus: %s", type(exc).__name__)
    return removed


def prune_temp(now: Optional[float] = None, temp_dir: Optional[Path] = None) -> int:
    with _temp_lock:
        return _sweep_temp(now, temp_dir)


def _sweep_temp(now: Optional[float], temp_dir: Optional[Path]) -> int:
    """Folder/berkas sementara Works yang tertinggal (proses mati di tengah jalan) dan sudah lewat sehari.

    Tiap entri diganti namanya dulu: di Windows itu gagal selama sebuah proses masih memakainya (cwd atau berkas terbuka), dan dari dua
    penyapu hanya satu yang berhasil. Symlink/junction tidak diikuti dan tidak disentuh."""
    # shortcut: di POSIX rename tidak gagal untuk folder yang dipakai; tambah pemeriksaan proses bila Works dirilis di luar Windows.
    import skills_store

    base = temp_dir or Path(tempfile.gettempdir())
    cutoff = (now if now is not None else time.time()) - TEMP_MAX_AGE_SECONDS
    removed = 0
    try:
        entries = list(base.iterdir())
    except OSError:
        return 0
    for entry in entries:
        if not entry.name.startswith(TEMP_PREFIXES):
            continue
        try:
            if permissions.is_link_like(entry) or entry.stat().st_mtime >= cutoff:
                continue
            claimed = entry.rename(entry.with_name(entry.name + ".sweep"))
            skills_store._rmtree(claimed) if claimed.is_dir() else claimed.unlink()
            removed += 1
        except OSError:
            continue
    return removed


def _expire_chat_files() -> int:
    import chat_files

    return chat_files.expire_due()


def run_all(tool_gc: Optional[Callable[[int], dict]] = None, now: Optional[datetime] = None) -> dict[str, Any]:
    """Jalankan semua pemangkasan; tiap bagian terisolasi (satu gagal tidak menghentikan yang lain). ``tool_gc(keep)`` dari supervisor."""
    settings = get_settings()
    report: dict[str, Any] = {"settings": settings}
    steps: list[tuple[str, Callable[[], Any]]] = [
        ("tables", lambda: prune_tables(settings, now)),
        ("backups", lambda: prune_backups(settings)),
        ("temp", prune_temp),
        ("orphan_copies", agent_runs.adopt_all_orphans),
        ("checkpoints", checkpoints.prune),
        ("chat_files", _expire_chat_files),
    ]
    if tool_gc is not None:
        steps.append(("tool_versions", lambda: tool_gc(settings["tool_versions_keep"])))
    for name, step in steps:
        try:
            report[name] = step()
        except Exception as exc:  # noqa: BLE001 - perawatan tidak boleh menjatuhkan aplikasi
            logger.warning("retensi %s gagal: %s", name, type(exc).__name__)
            report[name] = {"error": type(exc).__name__}
    return report
