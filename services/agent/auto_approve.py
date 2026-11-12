"""Sinkronisasi folder manifes pemilik dan persetujuan otomatis item yang lolos verifikasi mesin (1.9.0).

Satu-satunya pemicu adalah klik "Sync now" pemilik di UI (``POST /api/catalog/sync``); tidak ada loop latar dan agent tidak punya tool untuk ini. Alurnya per item folder:

1. ``catalog_verify.verify_entry`` (sumber, lisensi, paket MCP dipin/umur/skrip pasang) dan bentrok nama. Gagal = tidak diunduh, dilaporkan.
2. ``curated_catalog.install`` (unduh tepat SHA, cocokkan hash, ``static_scan``) menaruh item di antrean ``queued``.
3. Gerbang isi (``verify_skill_copy`` / ``verify_plugin_info``). Lolos DAN sakelar menyala = disetujui lewat jalur yang sama dengan persetujuan pemilik
   (``catalog_import.approve`` / ``plugin_store.approve``) dengan pelaku ``system``, TANPA menyambungkan server MCP; selain itu tetap antre untuk persetujuan manual.
4. Item ditandai ``auto_approved`` dan hasil gerbang disimpan di ``verification``. ``revoke_all`` melepas hanya item bertanda itu yang isinya belum diubah pemilik.

Sebelum menyetujui apa pun, salinan DB dibuat (``<data>/backups``); gagal membuatnya = sinkronisasi dibatalkan.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import catalog_feed
import catalog_import
import catalog_verify
import curated_catalog
import plugin_store
import skills_store
from store import audit, catalog, db
from store import mcp as mcp_store

logger = logging.getLogger(__name__)
REVIEWABLE_STATUSES = ("new", "queued")  # status katalog yang boleh diproses auto-approve; selainnya sudah diputuskan (21.7-1, D2-20)

MAX_PER_SYNC = 25
KEEP_BACKUPS = 3
ACTOR = "system"

_lock = threading.Lock()
_state: dict[str, Any] = {"status": "idle", "started_at": None, "finished_at": None, "total": 0, "done": 0, "results": [], "error": None}


def job() -> dict[str, Any]:
    """Salinan keadaan sinkronisasi terakhir (untuk dipantau UI)."""
    with _lock:
        return {**_state, "results": list(_state["results"])}


def reset() -> None:
    """Kembalikan keadaan ke idle (dipakai uji)."""
    with _lock:
        _state.update({"status": "idle", "started_at": None, "finished_at": None, "total": 0, "done": 0, "results": [], "error": None})


def begin() -> bool:
    """Tandai sinkronisasi berjalan; ``False`` bila sudah ada yang berjalan."""
    with _lock:
        if _state["status"] == "running":
            return False
        _state.update({"status": "running", "started_at": datetime.now(timezone.utc).isoformat(), "finished_at": None, "total": 0, "done": 0, "results": [], "error": None})
        return True


def _finish(error: Optional[str] = None) -> None:
    with _lock:
        _state.update({"status": "failed" if error else "done", "finished_at": datetime.now(timezone.utc).isoformat(), "error": error})


def _record(result: dict[str, Any]) -> None:
    with _lock:
        _state["results"].append(result)
        _state["done"] = len(_state["results"])


def _backup() -> Path:
    folder = db.data_dir() / "backups"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    target = folder / f"works-{stamp}-pre-catalog-sync.db"
    counter = 1
    while target.exists():
        counter += 1
        target = folder / f"works-{stamp}-{counter}-pre-catalog-sync.db"
    db.connection().execute("VACUUM INTO ?", (str(target),))
    from store.maintenance import _strip_secrets  # impor lambat: maintenance mengimpor modul ini

    try:
        _strip_secrets(target)
    except BaseException:
        target.unlink(missing_ok=True)  # jangan tinggalkan salinan berisi tabel rahasia (21.6-6b, D2-19)
        raise
    old = sorted(folder.glob("works-*-pre-catalog-sync.db"), key=lambda path: (path.stat().st_mtime_ns, path.name))
    for stale in old[:-KEEP_BACKUPS]:
        try:
            stale.unlink()
        except OSError:
            pass
    return target


def _outcome(entry: dict[str, Any], status: str, detail: str, **extra: Any) -> dict[str, Any]:
    return {"id": entry["id"], "kind": entry["kind"], "status": status, "detail": detail[:500], **extra}


def _approve_installed(entry: dict[str, Any], installed: dict[str, Any], pre: catalog_verify.Report, auto: bool, registry: Any, now: Optional[datetime]) -> dict[str, Any]:
    """Verifikasi isi untuk hasil ``install`` dan setujui bila lolos. Mengembalikan hasil ringkas untuk satu item folder."""
    kind = entry["kind"]
    rows = [catalog.get(item["id"]) for item in installed["queued"]]
    rows = [row for row in rows if row is not None]
    if not rows:
        return _outcome(entry, "already_installed", "The content is already installed.")
    approved = 0
    verified = 0
    blocked = 0
    notes: list[str] = []
    for row in rows:
        if row["review_status"] == "approved":
            approved += 1
            continue
        if row["review_status"] not in REVIEWABLE_STATUSES:  # sudah diputuskan (mis. ditolak pemilik): jangan diproses ulang (21.7-1, D2-20)
            continue
        report = catalog_verify.Report(list(pre.gates))
        if kind == "skill":
            planned, problem = catalog_import.plan_install_name(row)
            report.add("G10", problem is None, problem or (f"installs as '{planned}' because the name '{row['name']}' is used by another source" if planned != row["name"] else "no name conflict with installed items"))
        else:
            conflict = catalog_verify.check_conflict(kind, row["name"], row["tree_hash"])
            report.add("G10", conflict is None, conflict or "no name conflict with installed items")
        if kind == "skill":
            report.merge(catalog_verify.verify_skill_copy(catalog_import.cache_dir(row["id"]), row, label=row["name"]))
        elif kind == "plugin":
            staged = plugin_store.staging_dir() / row["name"]
            try:
                info = plugin_store.inspect_plugin(staged)
                report.merge(catalog_verify.verify_plugin_info(info, staged, registry=registry, now=now))
                clash = plugin_store.conflicts(info)
                report.add("G10", not clash, "; ".join(clash) or "no skill or server name conflicts with installed items")
                if clash:  # bentrok nama tidak bisa diselesaikan lewat persetujuan (kartu plugin dan baris Catalog sama-sama menolak): jangan tinggalkan item buntu di antrean
                    proposal = plugin_store.get_proposal(row["name"])
                    if proposal is not None and proposal["content_hash"] == row["tree_hash"]:  # hanya usulan item INI, bukan usulan bernama sama dari sumber lain (D2-29)
                        plugin_store.reject(row["name"])
                    catalog.delete(row["id"])
                    notes.append(f"{row['name']}: not installed ({'; '.join(clash)})")
                    blocked += 1
                    continue
            except plugin_store.PluginError as exc:
                report.add("G9", False, f"the staged plugin could not be inspected: {exc}")
        catalog.set_verification(row["id"], report.to_json())
        if not report.passed:
            notes.append(f"{row['name']}: {report.summary()}")
            continue
        if not auto:
            verified += 1
            notes.append(f"{row['name']}: verified; waiting for your approval (auto-approve is off)")
            continue
        try:
            catalog.mark_auto_approved(row["id"], report.to_json())  # ditandai SEBELUM disetujui: crash di antaranya tidak meninggalkan item terpasang tanpa tanda (21.6-6b, D2-15)
            if kind == "plugin":
                plugin_store.approve(row["name"], actor=ACTOR)  # server MCP di dalamnya terdaftar tetapi TIDAK disambungkan di sini
            else:
                catalog_import.approve(row["id"], actor=ACTOR, connect=False)
            approved += 1
        except (catalog_import.CatalogError, plugin_store.PluginError, skills_store.SkillError, ValueError) as exc:
            catalog.clear_auto_approved(row["id"])
            notes.append(f"{row['name']}: not approved ({exc})")
        except BaseException:
            catalog.clear_auto_approved(row["id"])
            raise
    if approved == len(rows):
        return _outcome(entry, "approved" if auto else "verified", "Approved automatically." if auto else "Verified.", approved=approved)
    if blocked == len(rows):
        return _outcome(entry, "failed", "; ".join(notes))
    status = "verified" if approved + verified + blocked == len(rows) else "queued"
    return _outcome(entry, status, "; ".join(notes) or "Waiting for your approval.", approved=approved)


def sync(*, runner: Any = None, registry: Any = None, now: Optional[datetime] = None, limit: int = MAX_PER_SYNC, items: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    """Satu putaran sinkronisasi folder manifes. Dipanggil di thread latar oleh router setelah ``begin()``; tidak melempar ke pemanggil."""
    try:
        auto = catalog_feed.auto_enabled()
        entries, load_errors = catalog_feed.load_folder()
        todo = entries if items is None else items
        for error in load_errors:
            _record({"id": error["id"] or error["file"], "kind": "", "status": "invalid", "detail": error["message"][:500]})
        work: list[dict[str, Any]] = []
        for entry in todo:
            state = curated_catalog.state_of(entry)
            if state in ("approved", "rejected"):
                _record(_outcome(entry, "skipped", "Rejected earlier. Reset it in Catalog > Recommended to try again." if state == "rejected" else f"Already {state}."))
            else:
                work.append(entry)
        with _lock:
            _state["total"] = len(work) + len(_state["results"])
        deferred = work[limit:]
        work = work[:limit]
        if work and auto:
            _backup()
        registry = registry or catalog_verify.Registry()
        for entry in work:
            try:
                pre = catalog_verify.verify_entry(entry, registry=registry, now=now)
                name = entry["id"] if entry["kind"] == "mcp" else None
                conflict = catalog_verify.check_conflict("mcp", name, entry["tree_hash"]) if name else None
                if conflict:
                    pre.add("G10", False, conflict)
                if not pre.passed:
                    _record(_outcome(entry, "failed", pre.summary(), gates=[g.code for g in pre.failed()]))
                    continue
                installed = curated_catalog.install(entry["id"], runner, todo)
                _record(_approve_installed(entry, installed, pre, auto, registry, now))
            except (curated_catalog.CuratedError, catalog_import.CatalogError, skills_store.SkillError, plugin_store.PluginError, ValueError) as exc:
                _record(_outcome(entry, "failed", str(exc)))
            except Exception as exc:  # noqa: BLE001 - satu item rusak tidak boleh menghentikan sisanya
                logger.warning("sinkronisasi katalog: item %s gagal: %s", entry["id"], type(exc).__name__)
                _record(_outcome(entry, "failed", f"Unexpected error: {type(exc).__name__}"))
        for entry in deferred:
            _record(_outcome(entry, "deferred", f"Only {limit} items are processed per sync; sync again for the rest."))
        counts: dict[str, int] = {}
        for result in job()["results"]:
            counts[result["status"]] = counts.get(result["status"], 0) + 1
        audit.record("catalog_auto", "admin", "executed", summary=f"sinkronisasi folder manifes: {counts}", detail={"counts": counts, "auto": auto}, actor=ACTOR)
        _finish()
    except Exception as exc:  # noqa: BLE001
        logger.warning("sinkronisasi katalog dibatalkan: %s", type(exc).__name__)
        _finish(f"The sync stopped: {type(exc).__name__}: {exc}"[:300])
    return job()


# --- cabut ------------------------------------------------------------------------------------------------------------------


def _release(row: dict[str, Any], *, gone: bool) -> None:
    """Item yang tidak dicabut: bila sudah tidak terpasang baris katalog dibuang; bila diubah pemilik, hanya tanda otomatisnya dilepas."""
    if gone:
        catalog.delete(row["id"])
    else:
        catalog.clear_auto_approved(row["id"])


def _same_server(server: dict[str, Any], entry: dict[str, Any]) -> bool:
    args = server.get("args") or []
    return (
        server.get("transport") == entry.get("transport")
        and (server.get("command") or None) == (entry.get("command") or None)
        and list(args) == list(entry.get("args") or [])
        and (server.get("url") or None) == (entry.get("url") or None)
        and server.get("trust") == "ask"  # yang dibuat persetujuan otomatis (``catalog_import._approve_mcp``); berubah = disentuh pemilik (21.6-6b, D2-17)
        and not (server.get("env_refs") or {})
        and (server.get("auth") or "none") == (entry.get("auth") or "none")
        and not server.get("cwd")
    )


_revoke_lock = threading.Lock()


def revoke_all() -> dict[str, Any]:
    """Lepas semua item bertanda ``auto_approved`` yang isinya masih sama dengan yang disetujui otomatis; yang sudah diubah pemilik dibiarkan.

    Satu pencabutan pada satu waktu dan salinan basis data diambil dulu (21.6-6b, D2-18); item yang diubah pemilik tetap tercatat sebagai
    ``approved`` (hanya tandanya yang dilepas) supaya sinkronisasi berikutnya tidak memasang ulang di atas ubahan pemilik (D2-16)."""
    if not _revoke_lock.acquire(blocking=False):
        return {"revoked": [], "kept": [], "error": "busy"}
    try:
        return _revoke_all()
    finally:
        _revoke_lock.release()


def _revoke_all() -> dict[str, Any]:
    import mcp_manager

    if catalog.list_auto_approved():
        _backup()
    revoked: list[str] = []
    kept: list[dict[str, str]] = []
    by_id = {entry["id"]: entry for entry in catalog_feed.entries()}
    for row in catalog.list_auto_approved():
        name, kind = row["name"], row["kind"]
        try:
            if kind == "skill":
                name = row.get("install_as") or name
                skill = skills_store.get(name)
                if skill is None or skill.get("content_hash") != (row.get("installed_hash") or row["tree_hash"]):
                    kept.append({"name": name, "reason": "changed or already removed"})
                    _release(row, gone=skill is None)
                    continue
                skills_store.remove(name)
            elif kind == "mcp":
                server = mcp_store.get(name)
                entry = by_id.get(name)
                if server is None or entry is None or not _same_server(server, entry):
                    kept.append({"name": name, "reason": "changed or already removed"})
                    _release(row, gone=server is None)
                    continue
                mcp_manager.manager.disconnect(name)
                mcp_store.delete(name)
            else:
                plugin = plugin_store.get(name)
                if plugin is None or plugin.get("content_hash") != row["tree_hash"]:
                    kept.append({"name": name, "reason": "changed or already removed"})
                    _release(row, gone=plugin is None)
                    continue
                for server_id in plugin_store.remove(name)["servers_removed"]:
                    mcp_manager.manager.disconnect(server_id)
            catalog.delete(row["id"])
            revoked.append(name)
            audit.record(f"{kind}:{name}", "admin", "denied", summary="cabut persetujuan otomatis katalog", actor="user")
        except Exception as exc:  # noqa: BLE001 - satu item gagal tidak menghentikan sisanya
            kept.append({"name": name, "reason": f"error: {type(exc).__name__}"})
    return {"revoked": revoked, "kept": kept}
