"""Pembersih penyimpanan (36.12c bagian 1). Aturan: ``docs/design/rencana-storage.md`` bagian 3 dan 4.

Klien hanya mengirim id dari pemindaian selesai TERAKHIR, plus id yang kehilangannya disetujui. Tepat sebelum tiap penghapusan, butir
dipindai ulang dengan kode pemindai yang sama (``Scanner.only``); yang lebih ketat, berubah, atau tidak bisa diperiksa dilewati.
Bukan tool agent dan tidak ada di akses jarak jauh.
"""

from __future__ import annotations

import contextlib
import logging
import os
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable, Optional

import browser_control
import file_removal
import local_models
import storage_scan
import worktrees
from store import audit, checkpoints, db

logger = logging.getLogger(__name__)

RANK = {storage_scan.SAFE: 0, storage_scan.CHECK: 1, storage_scan.KEEP: 2}
GONE = "It is no longer there, or Works no longer recognizes it."
CHANGED = "This changed after the scan. Scan again."
CANCELLED = "Cancelled."
NO_WAY = "Works has no safe way to remove this."
IN_USE = "Some files could not be removed (they may be in use), so they were left."


class Rejected(Exception):
    """Permintaan ditolak seluruhnya; tidak ada yang dihapus."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code = status, code


_thread: Optional[threading.Thread] = None
_cancel = threading.Event()
_state: dict[str, Any] = {"state": "idle", "started_at": None, "progress": {}, "result": None}


def _alive() -> bool:
    return _thread is not None and _thread.is_alive()


storage_scan.cleaning = _alive  # pemindaian tidak boleh jalan selagi membersihkan
compacting: Callable[[], bool] = lambda: False  # dipasang ``storage_compact``


def view() -> dict[str, Any]:
    with storage_scan._lock:
        return {**_state, "progress": dict(_state["progress"])}


def start(ids: list[str], accept_loss: list[str]) -> dict[str, Any]:
    global _thread, _cancel
    with storage_scan._lock:  # kunci yang sama dengan pemindai: keduanya tidak pernah jalan bersamaan
        if _alive():
            raise Rejected(409, "clean_running", "A cleanup is already running.")
        if compacting():
            raise Rejected(409, "compact_busy", "Wait for the database compaction to finish.")
        if storage_scan._thread is not None and storage_scan._thread.is_alive():
            raise Rejected(409, "scan_running", "Wait for the scan to finish.")
        result = storage_scan._state["result"]
        leaves = {leaf["id"]: leaf for node in (result or {}).get("tree", []) for leaf in storage_scan.leaves(node)}
        wanted = list(dict.fromkeys(ids))
        if not wanted:
            raise Rejected(400, "nothing_selected", "Select at least one item.")
        if any(item_id not in leaves for item_id in wanted):
            raise Rejected(400, "unknown_item", "The list is out of date. Scan again.")
        targets = [leaves[item_id] for item_id in wanted]
        if any(item["status"] == storage_scan.KEEP or not (item["_paths"] or item.get("_model")) for item in targets):
            raise Rejected(400, "kept_item", "Works keeps that item.")
        if any(item["loses"] and item["id"] not in accept_loss for item in targets):
            raise Rejected(400, "loss_not_accepted", "Confirm what you lose before cleaning this.")
        _cancel = threading.Event()
        _state.update(state="running", started_at=db.now_iso(), progress={"done": 0, "total": len(targets), "current": None}, result=None)
        _thread = threading.Thread(target=_work, args=(targets, _cancel), name="storage-clean", daemon=True)
        _thread.start()
    return view()


def cancel() -> dict[str, Any]:
    _cancel.set()
    return view()


def wait(timeout: float) -> bool:
    thread = _thread
    if thread is not None:
        thread.join(timeout)
    return thread is None or not thread.is_alive()


def reset() -> None:
    global _thread
    _cancel.set()
    wait(30)
    with storage_scan._lock:
        _thread = None
        _state.update(state="idle", started_at=None, progress={}, result=None)


def _work(targets: list[dict[str, Any]], cancel_event: threading.Event) -> None:
    rows: list[dict[str, Any]] = []
    state = "error"
    try:
        for item in targets:
            with storage_scan._lock:
                _state["progress"].update(done=len(rows), current=item["name"])
            rows.append(_clean(item, cancel_event))
        state = "cancelled" if cancel_event.is_set() else "done"
    finally:
        with storage_scan._lock:
            _state["progress"].update(done=len(rows), current=None)
            _state.update(state=state, result={"items": rows, "freed_bytes": sum(row["freed"] for row in rows),
                                               "recycled_bytes": sum(row["recycled"] for row in rows), "finished_at": db.now_iso()})


def _clean(item: dict[str, Any], cancel_event: threading.Event) -> dict[str, Any]:
    targets = item["_paths"] or [item["_model"]]
    row = {"id": item["id"], "name": item["name"], "outcome": "cleaned", "reason": None, "freed": 0, "recycled": 0}
    reasons: list[str] = []
    failed = False
    for target in targets:
        if cancel_event.is_set():
            reasons.append(CANCELLED)
            break
        try:
            reason = _one(item, target, cancel_event, row)
        except file_removal.Refused as exc:
            reason, failed = str(exc), failed or not os.path.lexists(target)  # sudah tidak ada padahal ditolak = gagal, bukan dilewati
        except worktrees.WorktreeError as exc:
            reason, failed = str(exc), True
        except storage_scan.Cancelled:
            reason = CANCELLED
        except Exception as exc:  # noqa: BLE001 - satu butir gagal tidak menghentikan yang lain
            logger.warning("bersihkan penyimpanan gagal: %s", type(exc).__name__)
            reason, failed = "Works could not remove this.", True
        if reason:
            reasons.append(reason)
    if reasons:
        first = reasons[0] if len(targets) == 1 else f"{len(reasons)} of {len(targets)} were left. {reasons[0]}"
        row.update(outcome="failed" if failed else "skipped", reason=first)
    audit.record_quietly("storage_clean", "exec", "approved", actor="user", summary=f"storage {row['outcome']}: {item['name']}",
                         detail={"section": item["_section"], "status": item["status"], **{key: row[key] for key in ("outcome", "reason", "freed", "recycled")}})
    return row


def _recheck(section: str, target: str, cancel_event: threading.Event) -> Optional[dict[str, Any]]:
    """Butir yang sama, dinilai ulang sekarang oleh pemindai."""
    scanner = storage_scan.Scanner(cancel_event)
    scanner.only = {target}
    node = getattr(scanner, storage_scan.STEPS[section])()
    return next((leaf for leaf in storage_scan.leaves(node) if target in leaf["_paths"] or leaf.get("_model") == target), None) if node else None


def _one(item: dict[str, Any], target: str, cancel_event: threading.Event, row: dict[str, Any]) -> Optional[str]:
    """Hapus satu path (atau model) setelah memeriksanya ulang. Mengembalikan alasan bila tidak (semua) terhapus."""
    section = item["_section"]
    # Catatan salinan sebelum diubah: snapshot baru tidak boleh masuk di antara pemeriksaan dan penghapusan.
    guard = checkpoints.lock if section == "Works data" and Path(target).name == "checkpoints" else contextlib.nullcontext()
    with guard:
        now = _recheck(section, target, cancel_event)
        if now is None:
            return "Ollama is not running, or the model is already gone." if section == "Local models" else GONE
        if now["status"] == storage_scan.KEEP or RANK[now["status"]] > RANK[item["status"]]:
            return now["reason"]
        if (now["loses"] and now["_loss"] != item["_loss"]) or now["_stamps"].get(target) != item["_stamps"].get(target):
            return CHANGED
        return _remove(item, target, cancel_event, row)


def _remove(item: dict[str, Any], target: str, cancel_event: threading.Event, row: dict[str, Any]) -> Optional[str]:
    section, size = item["_section"], item["_stamps"][target][0]
    if section == "Local models":
        if not local_models.delete_model(target):
            return "Ollama did not remove the model."
        row["freed"] += size
        return None
    path = Path(target)
    if section == "Coding task copies":
        repo = path.parent.parent
        with file_removal.pinned(path.parent, repo):
            if not worktrees.remove(str(repo), path.name):
                return GONE
        if os.path.lexists(path):
            return IN_USE
        row["freed"] += size
        return None
    if section == "Temporary files":
        return _delete(path, Path(tempfile.gettempdir()), cancel_event, row)
    data, files = db.data_dir(), db.files_dir()
    if path.parent.parent == files / "ai-generated":
        file_removal.recycle(path, files)
        row["recycled"] += size
        return None
    if path == files / "checkpoints":
        checkpoints.clear()  # catatan dulu: blob yang tertinggal disapu retensi, sebaliknya catatan menunjuk berkas yang hilang
        return _delete(path, files, cancel_event, row)
    top = path.relative_to(data).parts[0] if path.is_relative_to(data) else ""
    if top == "backups":
        file_removal.recycle(path, data)
        row["recycled"] += size
        return None
    if top == "browser-profile" and browser_control.running():
        return "The agent browser is open."
    if top in ("browser-profile", "desktop", "tools", "tool-deps"):
        return _delete(path, data, cancel_event, row)
    return NO_WAY


def _delete(path: Path, anchor: Path, cancel_event: threading.Event, row: dict[str, Any]) -> Optional[str]:
    freed, left = file_removal.delete_tree(path, anchor, cancel_event.is_set)
    row["freed"] += freed
    if cancel_event.is_set() and os.path.lexists(path):
        return CANCELLED
    return IN_USE if left else None
