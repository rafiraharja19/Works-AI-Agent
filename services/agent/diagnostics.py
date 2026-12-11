"""Health checks (Fase 32.4, M-82): pemeriksaan hanya-baca untuk `GET /api/diagnostics`.

Tiap pemeriksaan mengembalikan `(status, code, data)`; `status` salah satu `ok|warn|fail`, `code` pendek dan stabil, `data` angka/id
saja (teks dibuat klien). Tidak ada rahasia: nilai kunci, token, dan pesan galat mentah TIDAK pernah masuk `data`. Tiap pemeriksaan
berjalan di thread sendiri dengan batas waktu sendiri; yang macet menjadi `warn/timeout` dan tidak menahan yang lain. Tanpa perbaikan otomatis.
"""

import asyncio
import json
import os
import shutil
import sqlite3
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Callable, Optional

OK, WARN, FAIL = "ok", "warn", "fail"
Result = tuple[str, str, dict[str, Any]]

BACKUP_MAX_AGE_DAYS = 7  # lebih tua dari ini: peringatan
DISK_WARN_BYTES = 2 * 1024**3
DISK_FAIL_BYTES = 512 * 1024**2
PROBE_WORKERS = 4

# Pool sendiri: satu pemeriksaan yang macet tidak menghabiskan pool bawaan event loop. Thread macet berakhir sendiri oleh batas subprocess/jaringan.
_POOL = ThreadPoolExecutor(max_workers=16, thread_name_prefix="diagnostics")


def provider_keys(_state: Any) -> Result:
    import provider_admin

    rows = [p for p in provider_admin.list_providers() if p["enabled"]]
    if not rows:
        return OK, "none", {"providers": []}

    def one(p: dict[str, Any]) -> dict[str, Any]:
        if not p["has_key"] and p["kind"] != "openai_compat":
            return {"provider_id": p["id"], "result": "no_key"}  # openai_compat tanpa kunci = server lokal: tetap diprobe
        try:
            result = provider_admin.probe(p["kind"], p.get("base_url"), secret_name=p.get("api_key_ref"))
            return {"provider_id": p["id"], "result": str(result.get("status") or ("ok" if result.get("ok") else "error"))}
        except Exception:  # noqa: BLE001  # pesan galat bisa memuat URL/kunci: hanya kode
            return {"provider_id": p["id"], "result": "error"}

    with ThreadPoolExecutor(max_workers=PROBE_WORKERS) as pool:
        found = list(pool.map(one, rows))
    results = {item["result"] for item in found}
    if results & {"key_rejected", "no_key"}:
        return FAIL, "key_problem", {"providers": found}
    if results - {"ok", "no_model_list", "rate_limited"}:
        return WARN, "unreachable", {"providers": found}
    return OK, "all_ok", {"providers": found}


def role_routes(_state: Any) -> Result:
    import provider_admin

    enabled = {p["id"] for p in provider_admin.list_providers() if p["enabled"]}
    provider_of = {m["model_id"]: m["provider_id"] for m in provider_admin.list_models()}
    roles = provider_admin.list_roles()
    if not roles:
        return OK, "none", {"roles": 0, "broken": [], "degraded": []}
    broken, degraded = [], []
    for role, model_ids in roles.items():
        usable = [m for m in model_ids if provider_of.get(m) in enabled]
        if not usable:
            broken.append(role)
        elif len(usable) < len(model_ids):
            degraded.append(role)
    data = {"roles": len(roles), "broken": broken, "degraded": degraded}
    if broken:
        return FAIL, "role_unroutable", data
    if degraded:
        return WARN, "role_degraded", data
    return OK, "all_ok", data


def docker(_state: Any) -> Result:
    import executor

    if shutil.which("docker") is None:
        return WARN, "not_installed", {}
    if executor.docker_available():
        return OK, "available", {}
    return WARN, "not_running", {}


def tailscale_serve(state: Any) -> Result:
    from store import remote

    if not remote.get_settings()["remote_enabled"]:
        return OK, "remote_off", {}
    listener = getattr(state, "remote_listener", None)
    port = getattr(listener, "port", None)
    exe = shutil.which("tailscale")
    if exe is None:
        return FAIL, "not_installed", {}
    try:
        done = subprocess.run([exe, "serve", "status", "--json"], capture_output=True, text=True, timeout=8)
    except subprocess.TimeoutExpired:
        return WARN, "timeout", {}
    if done.returncode != 0:
        return WARN, "not_ready", {}
    try:
        json.loads(done.stdout or "{}")
    except ValueError:
        return WARN, "not_ready", {}
    if port is not None and f"127.0.0.1:{port}" in done.stdout:
        return OK, "serving", {"port": port}
    return WARN, "not_serving", {"port": port}


def channels(state: Any) -> Result:
    from store import remote
    from store import whatsapp as wa_store

    def state_of(enabled: bool, service: Any) -> str:
        if not enabled:
            return "off"
        info = service.status() if service is not None else {}
        return "running" if info.get("running") else ("error" if info.get("error") else "stopped")

    data = {
        "telegram": state_of(bool(remote.get_settings()["telegram_enabled"]), getattr(state, "telegram_service", None)),
        "whatsapp": state_of(bool(wa_store.get_settings().get("whatsapp_enabled")), getattr(state, "whatsapp_service", None)),
    }
    if any(v in ("error", "stopped") for v in data.values()):
        return FAIL, "channel_down", data
    if all(v == "off" for v in data.values()):
        return OK, "none", data
    return OK, "all_ok", data


def mcp_pins(_state: Any) -> Result:
    from store import mcp as mcp_store

    approved = mcp_store.list_servers("approved")
    again = [s["id"] for s in approved if s.get("reapproval")]
    data = {"servers": len(approved), "reapproval": again}
    if again:
        return FAIL, "reapproval_needed", data
    return OK, ("all_ok" if approved else "none"), data


def db_quick_check(_state: Any) -> Result:
    from store import db

    path = db.db_path()
    if path == ":memory:" or not os.path.exists(path):  # hanya tes: tidak ada berkas untuk dibuka mode=ro
        rows = db.rows("PRAGMA quick_check")
    else:
        conn = sqlite3.connect(db.readonly_uri(path), uri=True, timeout=5)
        try:
            rows = [{"quick_check": r[0]} for r in conn.execute("PRAGMA quick_check")]
        finally:
            conn.close()
    values = [str(next(iter(r.values()))) for r in rows]
    if values == ["ok"]:
        return OK, "ok", {}
    return FAIL, "corrupt", {"problems": len(values)}


def backup_age(_state: Any) -> Result:
    from routers.backups import list_backups

    backups = list_backups()
    if not backups:
        return WARN, "none", {"limit_days": BACKUP_MAX_AGE_DAYS}
    newest = max(datetime.fromisoformat(b["created_at"]) for b in backups)
    days = (datetime.now(timezone.utc) - newest).days
    data = {"age_days": days, "limit_days": BACKUP_MAX_AGE_DAYS}
    return (WARN, "stale", data) if days > BACKUP_MAX_AGE_DAYS else (OK, "recent", data)


def disk_space(_state: Any) -> Result:
    from store import db

    folder = db.data_dir()
    free = shutil.disk_usage(folder if folder.exists() else folder.anchor or ".").free
    data = {"free_bytes": free}
    if free < DISK_FAIL_BYTES:
        return FAIL, "low", data
    return (WARN, "low", data) if free < DISK_WARN_BYTES else (OK, "enough", data)


# (id, fungsi, batas waktu detik). Urutan = urutan respons; klien mengurutkan tampilan (gagal dulu).
CHECKS: list[tuple[str, Callable[[Any], Result], float]] = [
    ("provider_keys", provider_keys, 30.0),
    ("role_routes", role_routes, 5.0),
    ("docker", docker, 15.0),
    ("tailscale_serve", tailscale_serve, 12.0),
    ("channels", channels, 5.0),
    ("mcp_pins", mcp_pins, 5.0),
    ("db_quick_check", db_quick_check, 30.0),
    ("backup_age", backup_age, 5.0),
    ("disk_space", disk_space, 5.0),
]


async def run_one(check_id: str, fn: Callable[[Any], Result], timeout: float, state: Any) -> dict[str, Any]:
    try:
        status, code, data = await asyncio.wait_for(asyncio.get_running_loop().run_in_executor(_POOL, fn, state), timeout)
    except asyncio.TimeoutError:
        status, code, data = WARN, "timeout", {"seconds": timeout}
    except Exception:  # noqa: BLE001  # tanpa pesan galat: bisa memuat rahasia
        status, code, data = WARN, "error", {}
    return {"id": check_id, "status": status, "code": code, "data": data}


async def run_all(state: Any, checks: Optional[list[tuple[str, Callable[[Any], Result], float]]] = None) -> list[dict[str, Any]]:
    return list(await asyncio.gather(*(run_one(cid, fn, t, state) for cid, fn, t in (checks or CHECKS))))
