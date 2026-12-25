"""Akses tabel ``scheduled_jobs``, ``job_runs``, dan ``notifications`` (Fase 5)."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any, Optional

import schedule
from store import app_settings, db

JOB_FIELDS = ("name", "instruction", "schedule_kind", "schedule_spec", "catch_up", "max_seconds", "max_steps", "notify", "mode", "team_id", "bot_id")
logger = logging.getLogger(__name__)

JOB_MODES = ("manual", "plan", "auto", "full_access")

NOTIFY_CHANNELS_AVAILABLE = ("history", "desktop", "telegram")  # telegram: dikirim gateway ke ID yang diizinkan (Fase 12.5)
NOTIFY_CHANNELS_PLANNED: tuple = ()
NOTIFY_EVENTS = ("completed", "failed", "needs_approval", "missed")
DEFAULT_NOTIFY = {"channels": ["history"], "on": ["completed", "failed", "needs_approval"]}


class JobError(ValueError):
    """Permintaan tugas terjadwal tidak valid (pesan aman ditampilkan)."""


def normalize_notify(value: Any) -> dict[str, Any]:
    if value is None:
        return json.loads(json.dumps(DEFAULT_NOTIFY))
    if not isinstance(value, dict):
        raise JobError("'notify' must be an object {channels, on}.")
    channels = value.get("channels", DEFAULT_NOTIFY["channels"])
    events = value.get("on", DEFAULT_NOTIFY["on"])
    if not isinstance(channels, list) or not isinstance(events, list):
        raise JobError("'notify.channels' and 'notify.on' must be lists.")
    for channel in channels:
        if channel in NOTIFY_CHANNELS_PLANNED:
            raise JobError(f"The channel '{channel}' is not available yet.")
        if channel not in NOTIFY_CHANNELS_AVAILABLE:
            raise JobError(f"Unknown notification channel: {channel}")
    for event in events:
        if event not in NOTIFY_EVENTS:
            raise JobError(f"Unknown notification event: {event}")
    return {"channels": list(dict.fromkeys(channels)), "on": list(dict.fromkeys(events))}


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key in ("schedule_spec", "notify", "envelope"):
        if isinstance(row.get(key), str):
            row[key] = json.loads(row[key])
    return row


def _validated(fields: dict[str, Any]) -> dict[str, Any]:
    """Validasi semua kolom yang diberikan; mengembalikan nilai siap simpan."""
    out: dict[str, Any] = {}
    if "name" in fields:
        name = str(fields["name"] or "").strip()
        if not 1 <= len(name) <= 120:
            raise JobError("The name must be 1-120 characters.")
        out["name"] = name
    if "instruction" in fields:
        text = str(fields["instruction"] or "").strip()
        if not 1 <= len(text) <= 8000:
            raise JobError("The instructions must be 1-8000 characters.")
        out["instruction"] = text
    if "mode" in fields:
        if fields["mode"] not in JOB_MODES:
            raise JobError("mode must be manual, plan, auto or full_access.")
        out["mode"] = fields["mode"]
    if "catch_up" in fields:
        if fields["catch_up"] not in ("skip", "run_once"):
            raise JobError("catch_up must be 'skip' or 'run_once'.")
        out["catch_up"] = fields["catch_up"]
    for key, low, high in (("max_seconds", 10, 3600), ("max_steps", 1, 50)):
        if key in fields:
            value = fields[key]
            if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
                raise JobError(f"{key} must be an integer from {low} to {high}.")
            out[key] = value
    if "notify" in fields:
        out["notify"] = normalize_notify(fields["notify"])
    return out


def _next_after(kind: str, spec: dict[str, Any], after: datetime) -> Optional[str]:
    try:
        return schedule.iso(schedule.next_run(kind, spec, after))
    except schedule.ScheduleError as exc:
        raise JobError(str(exc)) from None


def bot_mode(team_id: Optional[str], bot_id: Optional[str]) -> Optional[str]:
    """Mode efektif Bot pemilik jadwal di kanal penjadwal; None = jadwal tanpa Bot, gagal membaca = manual."""
    if not bot_id:
        return None
    import bot_policy

    try:
        return bot_policy.resolve(team_id, bot_id, "scheduler").work_mode
    except bot_policy.BotPolicyError:
        return "manual"


def create_job(
    name: str,
    instruction: str,
    schedule_kind: str,
    schedule_spec: dict[str, Any],
    *,
    catch_up: str = "run_once",
    max_seconds: int = 600,
    max_steps: int = 4,
    notify: Optional[dict[str, Any]] = None,
    mode: Optional[str] = None,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    import team_runtime

    try:
        resolved_team, resolved_bot = team_runtime.normalize_scope(team_id, bot_id)
    except ValueError as exc:
        raise JobError(str(exc)) from None
    if mode is None:  # jadwal baru Bot mulai dari mode Bot-nya; Full access selalu pilihan pemilik sendiri
        own = bot_mode(resolved_team, resolved_bot) or "manual"
        mode = "auto" if own == "full_access" else own
    values = _validated({"name": name, "instruction": instruction, "catch_up": catch_up, "max_seconds": max_seconds, "max_steps": max_steps, "notify": notify, "mode": mode})
    try:
        spec = schedule.validate(schedule_kind, schedule_spec)
    except schedule.ScheduleError as exc:
        raise JobError(str(exc)) from None
    moment = now or datetime.now(timezone.utc)
    next_run_at = _next_after(schedule_kind, spec, moment)
    if next_run_at is None:
        raise JobError("The scheduled time has already passed.")
    row = db.insert(
        "scheduled_jobs",
        {
            **values,
            "notify": json.dumps(values["notify"]),
            "schedule_kind": schedule_kind,
            "schedule_spec": json.dumps(spec),
            "next_run_at": next_run_at,
            "team_id": resolved_team,
            "bot_id": resolved_bot,
        },
    )
    return get_job(row["id"])  # type: ignore[return-value]


def get_job(job_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM scheduled_jobs WHERE id = ?", (job_id,)))


def list_jobs(status: Optional[str] = None, *, team_id: Optional[str] = None, bot_id: Optional[str] = None) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if status:
        clauses.append("status = ?")
        params.append(status)
    if team_id:
        clauses.append("team_id = ?")
        params.append(team_id)
    if bot_id:
        clauses.append("bot_id = ?")
        params.append(bot_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.rows(f"SELECT * FROM scheduled_jobs {where} ORDER BY created_at, id", tuple(params))
    return [_decode(row) for row in rows]  # type: ignore[misc]


def update_job(job_id: str, changes: dict[str, Any], now: Optional[datetime] = None) -> Optional[dict[str, Any]]:
    """Ubah sebagian kolom. Mengubah jadwal menghitung ulang ``next_run_at`` dan mengaktifkan kembali tugas sekali yang sudah selesai."""
    job = get_job(job_id)
    if job is None:
        return None
    unknown = set(changes) - set(JOB_FIELDS)
    if unknown:
        raise JobError(f"Unknown fields: {', '.join(sorted(unknown))}")
    values = _validated({k: v for k, v in changes.items() if k not in ("schedule_kind", "schedule_spec", "team_id", "bot_id")})
    sets: dict[str, Any] = dict(values)
    if "team_id" in changes or "bot_id" in changes:
        import team_runtime

        target_team = changes.get("team_id", job.get("team_id"))
        target_bot = changes.get("bot_id", job.get("bot_id"))
        if "team_id" in changes and "bot_id" not in changes and changes["team_id"] != job.get("team_id"):
            target_bot = None
        try:
            resolved_team, resolved_bot = team_runtime.normalize_scope(target_team, target_bot)
        except ValueError as exc:
            raise JobError(str(exc)) from None
        sets["team_id"] = resolved_team
        sets["bot_id"] = resolved_bot
    if "notify" in sets:
        sets["notify"] = json.dumps(sets["notify"])
    if "schedule_kind" in changes or "schedule_spec" in changes:
        kind = changes.get("schedule_kind", job["schedule_kind"])
        try:
            spec = schedule.validate(kind, changes.get("schedule_spec", job["schedule_spec"]))
        except schedule.ScheduleError as exc:
            raise JobError(str(exc)) from None
        next_run_at = _next_after(kind, spec, now or datetime.now(timezone.utc))
        if next_run_at is None:
            raise JobError("The scheduled time has already passed.")
        sets.update(schedule_kind=kind, schedule_spec=json.dumps(spec), next_run_at=next_run_at)
        if job["status"] == "done":
            sets["status"] = "active"
    if sets:
        assignments = ", ".join(f"{column} = ?" for column in sets)
        db.execute(f"UPDATE scheduled_jobs SET {assignments}, updated_at = ? WHERE id = ?", (*sets.values(), db.now_iso(), job_id))
    return get_job(job_id)


def set_status(job_id: str, status: str, now: Optional[datetime] = None) -> Optional[dict[str, Any]]:
    """``paused`` menahan jadwal; ``active`` melanjutkan dan menghitung ulang waktu berikutnya dari sekarang (tanpa mengejar yang terlewat)."""
    job = get_job(job_id)
    if job is None:
        return None
    if status not in ("active", "paused"):
        raise JobError("Status must be 'active' or 'paused'.")
    if status == "active":
        next_run_at = _next_after(job["schedule_kind"], job["schedule_spec"], now or datetime.now(timezone.utc))
        if next_run_at is None:
            raise JobError("The scheduled time has already passed; change the schedule first.")
        db.execute("UPDATE scheduled_jobs SET status = 'active', next_run_at = ?, updated_at = ? WHERE id = ?", (next_run_at, db.now_iso(), job_id))
    else:
        db.execute("UPDATE scheduled_jobs SET status = 'paused', updated_at = ? WHERE id = ?", (db.now_iso(), job_id))
    return get_job(job_id)


def delete_job(job_id: str) -> bool:
    return db.execute("DELETE FROM scheduled_jobs WHERE id = ?", (job_id,)).rowcount > 0


def due_jobs(now_iso: str) -> list[dict[str, Any]]:
    rows = db.rows("SELECT * FROM scheduled_jobs WHERE status = 'active' AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at", (now_iso,))
    due: list[dict[str, Any]] = []
    for row in rows:
        try:
            due.append(_decode(row))  # type: ignore[arg-type]
        except ValueError:  # satu baris rusak tidak boleh menahan seluruh antrean (35.9 D1)
            logger.warning("jadwal %s dilewati: data tersimpan rusak", row["id"])
    return due


def advance(job_id: str, next_run_at: Optional[str], last_run_at: Optional[str] = None) -> None:
    """Majukan jadwal setelah satu firing; ``next_run_at=None`` menandai tugas selesai (``done``)."""
    if next_run_at is None:
        db.execute("UPDATE scheduled_jobs SET status = 'done', next_run_at = NULL, last_run_at = COALESCE(?, last_run_at), updated_at = ? WHERE id = ?", (last_run_at, db.now_iso(), job_id))
    else:
        db.execute("UPDATE scheduled_jobs SET next_run_at = ?, last_run_at = COALESCE(?, last_run_at), updated_at = ? WHERE id = ?", (next_run_at, last_run_at, db.now_iso(), job_id))


# --- riwayat eksekusi ----------------------------------------------------------------------------------------------


def create_run(job_id: str, trigger: str, scheduled_for: Optional[str], status: str = "running", error: Optional[str] = None) -> dict[str, Any]:
    started = db.now_iso() if status == "running" else None
    return db.insert("job_runs", {"job_id": job_id, "trigger": trigger, "scheduled_for": scheduled_for, "status": status, "started_at": started, "error": error, "finished_at": None if status == "running" else db.now_iso()})


def attach_task(run_id: str, task_id: str) -> None:
    db.execute("UPDATE job_runs SET task_id = ? WHERE id = ?", (task_id, run_id))


def finish_run(run_id: str, status: str, *, result_text: Optional[str] = None, error: Optional[str] = None, conversation_id: Optional[str] = None) -> None:
    db.execute(
        "UPDATE job_runs SET status = ?, finished_at = ?, result_text = ?, error = ?, conversation_id = COALESCE(?, conversation_id) WHERE id = ?",
        (status, db.now_iso(), (result_text or "")[:4000] or None, error, conversation_id, run_id),
    )


def get_run(run_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM job_runs WHERE id = ?", (run_id,))


def list_runs(job_id: str, limit: int = 50) -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM job_runs WHERE job_id = ? ORDER BY created_at DESC, id DESC LIMIT ?", (job_id, limit))


def running_run(job_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM job_runs WHERE job_id = ? AND status = 'running' ORDER BY created_at DESC LIMIT 1", (job_id,))


def mark_interrupted_runs() -> int:
    """Saat backend mulai: eksekusi yang masih 'running' dari proses lama tidak dapat dilanjutkan."""
    now = db.now_iso()
    return db.execute("UPDATE job_runs SET status = 'interrupted', finished_at = ?, error = 'backend_restarted' WHERE status = 'running'", (now,)).rowcount


# --- notifikasi ----------------------------------------------------------------------------------------------------


def add_notification(
    channel: str,
    event: str,
    title: str,
    body: str,
    job_id: Optional[str] = None,
    run_id: Optional[str] = None,
    dedupe_key: Optional[str] = None,
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    conversation_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> int:
    """Tulis satu notifikasi. Dengan ``dedupe_key`` (lihat ``run_status.dedupe_key``) kunci yang sama pada kanal yang sama tidak ditulis dua kali dan hasilnya 0.
    Kanal ``telegram`` dilewati (hasil 0) bila saklar global Telegram mati (14b.21k); pilihan per tugas tidak berubah.
    Setelan ``muted`` / ``quiet_hours`` per Team menahan push latar/proaktif/ringkasan kecuali eskalasi penting (Fase 35.4)."""
    if channel == "telegram" and not app_settings.telegram_notifications_enabled():
        return 0
    import team_runtime

    if bot_id is None and conversation_id:  # pemanggil yang hanya tahu percakapannya: setelan Bot-nya tetap berlaku (35.7b)
        bot_id = db.scalar("SELECT bot_id FROM conversations WHERE id = ?", (conversation_id,))
    disposition = team_runtime.notification_disposition(team_id, event, channel, now=now, bot_id=bot_id)
    if disposition == "suppress":
        return 0
    delivered_at = db.now_iso() if disposition == "quiet" else None
    cursor = db.execute(
        "INSERT INTO notifications (job_id, run_id, event, channel, title, body, dedupe_key, delivered_at, team_id, bot_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT (dedupe_key, channel) WHERE dedupe_key IS NOT NULL DO NOTHING",  # hanya bentrok kunci yang diabaikan; pelanggaran lain tetap galat
        (job_id, run_id, event, channel, title[:200], body[:1000], dedupe_key, delivered_at, team_id, bot_id),
    )
    if not cursor.rowcount:
        return 0
    if disposition == "send":
        import push_web  # impor lambat: push_web memakai store.remote dan secret_store
        push_web.notify_event(channel, event, dedupe_key)
    return int(cursor.lastrowid)


def list_notifications(
    channel: Optional[str] = None,
    unread_only: bool = False,
    limit: int = 100,
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> list[dict[str, Any]]:
    # conversation_id (dari eksekusi terkait) memungkinkan UI menautkan notifikasi ke percakapan hasilnya
    sql, params = "SELECT n.*, r.conversation_id AS conversation_id FROM notifications n LEFT JOIN job_runs r ON r.id = n.run_id WHERE 1 = 1", []
    if channel:
        sql += " AND n.channel = ?"
        params.append(channel)
    if unread_only:
        sql += " AND n.read_at IS NULL"
    if team_id:
        sql += " AND n.team_id = ?"
        params.append(team_id)
    if bot_id:
        sql += " AND n.bot_id = ?"
        params.append(bot_id)
    return db.rows(sql + " ORDER BY n.id DESC LIMIT ?", (*params, limit))


def notifications_after(channel: str, after_id: int, limit: int = 100) -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM notifications WHERE channel = ? AND id > ? ORDER BY id LIMIT ?", (channel, max(after_id, 0), limit))


def list_undelivered(channel: str, limit: int = 20) -> list[dict[str, Any]]:
    """Notifikasi kanal ``channel`` yang belum dikirim, terlama dulu (dipakai gateway Telegram)."""
    return db.rows("SELECT * FROM notifications WHERE channel = ? AND delivered_at IS NULL ORDER BY id LIMIT ?", (channel, limit))


def mark_delivered(notification_id: int) -> None:
    db.execute("UPDATE notifications SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL", (db.now_iso(), notification_id))


def mark_read(notification_id: Optional[int] = None) -> int:
    """Tandai satu notifikasi (atau semuanya bila ``None``) sudah dibaca."""
    now = db.now_iso()
    if notification_id is None:
        return db.execute("UPDATE notifications SET read_at = ? WHERE read_at IS NULL", (now,)).rowcount
    return db.execute("UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL", (now, notification_id)).rowcount
