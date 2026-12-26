"""Curator memori mingguan (Fase 15.4-c).

Berjalan seminggu sekali saat aplikasi idle (>= 10 menit tanpa tugas chat) atau manual dari Settings. Tugasnya merapikan, bukan menghapus:

* memori buatan agent (sumber ``agent``/``extraction``, penting < 5) yang tidak dipakai 14 hari ditandai ``stale``; hanya ``episode`` yang
  diarsipkan setelah 30 hari (31e.9a: fakta, preferensi, dan prosedur tidak terlupa karena umur);
  memori buatan pengguna dan yang berpenting 5 tidak pernah disentuh. Memori ``stale`` yang dipakai lagi kembali ``active``; yang ``archived``
  tidak ikut pencarian dan penyisipan otomatis, tetapi tetap ada dan bisa dipulihkan.
* memori yang sering dipakai (>= 5 kali, dan dipakai dalam 7 hari terakhir) dipromosikan: penting naik satu tingkat (maks 5, tingkat yang tidak pernah
  diumurkan); perubahan ini ikut tercatat di snapshot sehingga bisa dibatalkan;
* setiap putaran menyimpan snapshot keadaan sebelumnya (``curator_runs.snapshot``) sehingga seluruh putaran bisa dibatalkan (``restore``);
* memori yang hampir sama (kata sama >= 70%, jenis sama) hanya DIUSULKAN untuk digabung (``curator_merges``); penggabungan baru terjadi
  setelah pengguna menyetujui, dan salinan memori yang dibuang disimpan di usulan itu.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import agent_memory
from store import app_settings, db

logger = logging.getLogger(__name__)

STALE_DAYS = 14
ARCHIVE_DAYS = 30
INTERVAL_DAYS = 7
IDLE_SECONDS = 600
MERGE_SIMILARITY = 0.7
MAX_PENDING_MERGES = 10
MAX_MERGE_SCAN = 400
PROMOTE_USES = 5
PROMOTE_RECENT_DAYS = 7
TOP_IMPORTANCE = 5
AUTO_SOURCES = ("agent", "extraction")
SETTING_ENABLED = "curator_enabled"
SETTING_LAST = "curator_last_run"
SETTING_REPAIRED = "curator_age_archive_repaired"
_WORDS = re.compile(r"\w+", re.UNICODE)


class CuratorError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# --- pengaturan -------------------------------------------------------------------------------------------------------


def _setting(key: str) -> Any:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None:
        return None
    try:
        return json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return None


def _save_setting(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), db.now_iso()),
    )


def enabled() -> bool:
    return _setting(SETTING_ENABLED) is not False  # bawaan nyala: hanya merapikan, tidak menghapus, dan bisa dipulihkan


def set_enabled(value: bool) -> None:
    _save_setting(SETTING_ENABLED, bool(value))


def _parse(stamp: Any) -> Optional[datetime]:
    try:
        parsed = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def due(now: Optional[datetime] = None) -> bool:
    if not enabled():
        return False
    last = _parse(_setting(SETTING_LAST)) if _setting(SETTING_LAST) else None
    return last is None or (now or datetime.now(timezone.utc)) - last >= timedelta(days=INTERVAL_DAYS)


def should_run(now: datetime, *, idle_seconds: float, busy: bool) -> bool:
    if app_settings.automation_paused():  # henti darurat (22.6-b)
        return False
    if repair_age_archive(now):
        return False
    return not busy and idle_seconds >= IDLE_SECONDS and due(now)


# --- putaran ----------------------------------------------------------------------------------------------------------


def _set_state(memory_id: str, state: str, stamp: str) -> None:
    db.execute("UPDATE agent_memories SET state = ?, state_changed_at = ? WHERE id = ?", (state, stamp, memory_id))


def repair_age_archive(now: datetime) -> int:
    """31e.9a, SEKALI: pulihkan fakta/preferensi/prosedur yang dulu diarsipkan karena umur. Hanya curator yang bisa menulis ``archived``
    (pemilik hanya menghapus atau memulihkan), jadi semua baris ``archived`` berasal dari umur. Tercatat sebagai satu putaran agar bisa
    dibatalkan (``restore``); putaran mingguan ditunda agar "Undo last run" tetap menunjuk ke pemulihan ini."""
    if _setting(SETTING_REPAIRED):
        return 0
    stamp = now.strftime("%Y-%m-%dT%H:%M:%S.000000+00:00")
    with db.transaction():
        snapshot = [{"id": row["id"], "before": "archived", "after": "active"} for row in db.rows("SELECT id FROM agent_memories WHERE state = 'archived' AND kind != 'episode'")]
        if snapshot:
            db.execute(
                "INSERT INTO curator_runs (started_at, manual, stale_count, archived_count, promoted_count, snapshot) VALUES (?, 0, 0, 0, 0, ?)",
                (stamp, json.dumps(snapshot)),
            )
            for entry in snapshot:
                _set_state(entry["id"], "active", stamp)
            _save_setting(SETTING_LAST, stamp)
        _save_setting(SETTING_REPAIRED, stamp)
    return len(snapshot)


def _promotion_candidates(now: datetime) -> list[dict[str, Any]]:
    """Memori aktif yang sering dipakai dan baru-baru ini dipakai: penting naik satu tingkat."""
    candidates: list[dict[str, Any]] = []
    for row in db.rows("SELECT id, importance, last_used_at FROM agent_memories WHERE state = 'active' AND importance < ? AND use_count >= ?", (TOP_IMPORTANCE, PROMOTE_USES)):
        used = _parse(row["last_used_at"])
        if used is not None and (now - used) <= timedelta(days=PROMOTE_RECENT_DAYS):
            candidates.append({"id": row["id"], "promote": True, "importance_before": int(row["importance"]), "importance_after": int(row["importance"]) + 1})
    return candidates


def run(now: Optional[datetime] = None, *, manual: bool = False) -> dict[str, Any]:
    """Satu putaran: tandai basi/arsip (dengan snapshot), lalu usulkan penggabungan. Mengembalikan ringkasan."""
    now = now or datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%S.000000+00:00")
    rows = db.rows(
        f"SELECT id, kind, state, created_at, last_used_at FROM agent_memories WHERE source IN ({','.join('?' for _ in AUTO_SOURCES)}) AND importance < ? AND state != 'archived'",
        (*AUTO_SOURCES, TOP_IMPORTANCE),
    )
    snapshot: list[dict[str, Any]] = []
    stale = archived = 0
    for row in rows:
        reference = _parse(row["last_used_at"] or row["created_at"])
        if reference is None:
            continue
        age = (now - reference).total_seconds() / 86400
        if age >= ARCHIVE_DAYS and row["kind"] == "episode":
            target = "archived"
        elif age >= STALE_DAYS and row["state"] == "active":
            target = "stale"
        else:
            continue
        snapshot.append({"id": row["id"], "before": row["state"], "after": target})
        stale += target == "stale"
        archived += target == "archived"
    promotions = _promotion_candidates(now)
    with db.transaction():
        cursor = db.execute(
            "INSERT INTO curator_runs (started_at, manual, stale_count, archived_count, promoted_count, snapshot) VALUES (?, ?, ?, ?, ?, ?)",
            (stamp, int(manual), stale, archived, len(promotions), json.dumps(snapshot + promotions)),
        )
        run_id = int(cursor.lastrowid)
        for entry in snapshot:
            _set_state(entry["id"], entry["after"], stamp)
        for entry in promotions:
            db.execute("UPDATE agent_memories SET importance = ? WHERE id = ?", (entry["importance_after"], entry["id"]))
    proposed = _propose_merges(run_id)
    db.execute("UPDATE curator_runs SET merges_proposed = ? WHERE id = ?", (proposed, run_id))
    _save_setting(SETTING_LAST, stamp)
    return {"run_id": run_id, "stale": stale, "archived": archived, "promoted": len(promotions), "merges_proposed": proposed}


def restore(run_id: int) -> dict[str, Any]:
    """Batalkan satu putaran: keadaan sebelumnya dikembalikan (memori yang sudah dihapus dilewati). Sekali per putaran."""
    row = db.row("SELECT * FROM curator_runs WHERE id = ?", (run_id,))
    if row is None:
        raise CuratorError(404, "run_not_found", "Run not found.")
    if row["restored_at"]:
        raise CuratorError(409, "already_restored", "This run was already restored.")
    stamp = db.now_iso()
    restored = 0
    with db.transaction():
        for entry in json.loads(row["snapshot"] or "[]"):
            if db.row("SELECT 1 AS x FROM agent_memories WHERE id = ?", (entry["id"],)):
                if entry.get("promote"):
                    db.execute("UPDATE agent_memories SET importance = ? WHERE id = ?", (entry["importance_before"], entry["id"]))
                else:
                    _set_state(entry["id"], entry["before"], stamp)
                restored += 1
        db.execute("UPDATE curator_runs SET restored_at = ? WHERE id = ?", (stamp, run_id))
    return {"run_id": run_id, "restored": restored}


# --- penggabungan -----------------------------------------------------------------------------------------------------


def _words(text: str) -> set[str]:
    return {word for word in _WORDS.findall((text or "").lower()) if len(word) >= 3}


def _better(a: dict[str, Any], b: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """(dipertahankan, dibuang): isi lebih baru (31e.9a), lalu penting lebih tinggi, lalu lebih sering dipakai."""
    ranked = sorted((a, b), key=lambda m: (str(m["created_at"]), int(m["importance"]), int(m["use_count"])), reverse=True)
    return ranked[0], ranked[1]


def _propose_merges(run_id: int) -> int:
    pending = pending_merge_count()
    if pending >= MAX_PENDING_MERGES:
        return 0
    rows = db.rows(
        f"SELECT id, kind, content, importance, use_count, created_at, source_conversation_id FROM agent_memories WHERE state != 'archived' AND {agent_memory.current_sql()} ORDER BY created_at DESC LIMIT ?",
        (MAX_MERGE_SCAN,),
    )
    words = {row["id"]: _words(row["content"]) for row in rows}
    scopes = {row["id"]: agent_memory.scope_of(row["source_conversation_id"]) for row in rows}
    proposed = 0
    for index, left in enumerate(rows):
        for right in rows[index + 1 :]:
            if pending + proposed >= MAX_PENDING_MERGES:
                return proposed
            if scopes[left["id"]] != scopes[right["id"]]:  # gabungan lintas Team/Bot menghapus memori dari scope lain
                continue
            if left["kind"] != right["kind"] or not words[left["id"]] or not words[right["id"]]:
                continue
            union = words[left["id"]] | words[right["id"]]
            similarity = len(words[left["id"]] & words[right["id"]]) / len(union)
            if similarity < MERGE_SIMILARITY:
                continue
            keep, drop = _better(left, right)
            if db.row("SELECT 1 AS x FROM curator_merges WHERE (keep_id = ? AND drop_id = ?) OR (keep_id = ? AND drop_id = ?)", (keep["id"], drop["id"], drop["id"], keep["id"])):
                continue
            db.execute(
                "INSERT INTO curator_merges (run_id, keep_id, drop_id, similarity, keep_text, drop_text) VALUES (?, ?, ?, ?, ?, ?)",
                (run_id, keep["id"], drop["id"], round(similarity, 3), keep["content"][:400], drop["content"][:400]),
            )
            proposed += 1
    return proposed


def _crosses_scope(merge: dict[str, Any]) -> bool:
    keep, drop = agent_memory.get(merge["keep_id"]), agent_memory.get(merge["drop_id"])
    return keep is not None and drop is not None and agent_memory.scope_of(keep["source_conversation_id"]) != agent_memory.scope_of(drop["source_conversation_id"])


def _outdated(merge: dict[str, Any]) -> bool:
    """31e.9b: salah satunya sudah diganti atau kedaluwarsa; menggabungkannya akan membuang fakta yang berlaku atau riwayat."""
    return bool(db.scalar(f"SELECT COUNT(*) FROM agent_memories WHERE id IN (?, ?) AND NOT ({agent_memory.current_sql()})", (merge["keep_id"], merge["drop_id"])))


def _dismiss(merge_id: int) -> None:
    db.execute("UPDATE curator_merges SET status = 'rejected', decided_at = ? WHERE id = ?", (db.now_iso(), merge_id))


def pending_merge_count() -> int:
    """Jumlah usulan menunggu; usulan lintas scope dari versi lama dibatalkan di sini."""
    count = 0
    for row in db.rows("SELECT id, keep_id, drop_id FROM curator_merges WHERE status = 'pending'"):
        if _crosses_scope(row) or _outdated(row):
            _dismiss(row["id"])
        else:
            count += 1
    return count


def list_merges(status: str = "pending", limit: int = 50) -> list[dict[str, Any]]:
    if status == "pending":
        pending_merge_count()
    return db.rows("SELECT * FROM curator_merges WHERE status = ? ORDER BY id DESC LIMIT ?", (status, limit))


def _pending_merge(merge_id: int) -> dict[str, Any]:
    row = db.row("SELECT * FROM curator_merges WHERE id = ?", (merge_id,))
    if row is None:
        raise CuratorError(404, "merge_not_found", "Suggestion not found.")
    if row["status"] != "pending":
        raise CuratorError(409, "already_decided", "This suggestion was already decided.")
    return row


def reject_merge(merge_id: int) -> dict[str, Any]:
    _pending_merge(merge_id)
    db.execute("UPDATE curator_merges SET status = 'rejected', decided_at = ? WHERE id = ?", (db.now_iso(), merge_id))
    return db.row("SELECT * FROM curator_merges WHERE id = ?", (merge_id,))  # type: ignore[return-value]


def approve_merge(merge_id: int) -> dict[str, Any]:
    """Gabungkan: yang dipertahankan mendapat penting tertinggi dan jumlah pemakaian keduanya; yang dibuang disalin ke usulan lalu dihapus."""
    merge = _pending_merge(merge_id)
    keep, drop = agent_memory.get(merge["keep_id"]), agent_memory.get(merge["drop_id"])
    if keep is None or drop is None:
        _dismiss(merge_id)
        raise CuratorError(409, "memory_missing", "One of the memories no longer exists, so the suggestion was dismissed.")
    if _crosses_scope(merge):
        _dismiss(merge_id)
        raise CuratorError(409, "cross_scope", "These memories belong to different scopes, so the suggestion was dismissed.")
    if _outdated(merge):
        _dismiss(merge_id)
        raise CuratorError(409, "memory_replaced", "One of the memories has been replaced or has expired, so the suggestion was dismissed.")
    snapshot = {key: drop.get(key) for key in ("content", "kind", "importance", "source", "created_at", "use_count")}
    with db.transaction():
        db.execute(
            "UPDATE agent_memories SET importance = ?, use_count = ?, updated_at = ? WHERE id = ?",
            (max(int(keep["importance"]), int(drop["importance"])), int(keep["use_count"]) + int(drop["use_count"]), db.now_iso(), keep["id"]),
        )
        db.execute("UPDATE agent_memories SET superseded_by = ? WHERE superseded_by = ?", (keep["id"], drop["id"]))  # riwayat ikut yang dipertahankan
        agent_memory.delete(drop["id"])
        db.execute("UPDATE curator_merges SET status = 'approved', decided_at = ?, dropped = ? WHERE id = ?", (db.now_iso(), json.dumps(snapshot, ensure_ascii=False), merge_id))
    return db.row("SELECT * FROM curator_merges WHERE id = ?", (merge_id,))  # type: ignore[return-value]


# --- tampilan ---------------------------------------------------------------------------------------------------------


def recent_runs(limit: int = 10) -> list[dict[str, Any]]:
    return db.rows("SELECT id, started_at, manual, stale_count, archived_count, promoted_count, merges_proposed, restored_at FROM curator_runs ORDER BY id DESC LIMIT ?", (limit,))


def overview() -> dict[str, Any]:
    counts = {row["state"]: int(row["n"]) for row in db.rows("SELECT state, COUNT(*) AS n FROM agent_memories WHERE superseded_by IS NULL GROUP BY state")}
    runs = recent_runs(1)
    return {
        "enabled": enabled(),
        "last_run": runs[0] if runs else None,
        "counts": {state: counts.get(state, 0) for state in ("active", "stale", "archived")},
        "pending_merges": pending_merge_count(),
    }
