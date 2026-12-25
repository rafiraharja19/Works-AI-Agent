"""36.10b: Stop satu baris panel resource, dan Stop all untuk "Not in use" (rencana-resource-manager RM-3, §5, §6).

Klien hanya mengirim id buram. Baris dicari ulang dari pembacaan baru, dan waktu mulai proses kepalanya diperiksa tepat sebelum dihentikan.
Tiap jenis memakai jalur Stop miliknya; tidak ada pembunuh proses sendiri di sini."""

import asyncio
import logging
from typing import Any, Optional

import browser_control
import browser_tab
import process_manager
import resource_usage
import tools_coding_agent
from cli_engine.session_manager import sessions
from run_manager import manager
from store import agent_runs, audit

logger = logging.getLogger(__name__)

_GONE = (404, "resource_not_found", "That process has already ended.")
_DESKTOP_STOP_TIMEOUT_SECONDS = 10.0  # taskkill pohon terminal di proses utama boleh sampai 5 detik


class Refused(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _find(resource_id: str, whatsapp: Any) -> Optional[tuple[resource_usage.Root, dict[str, Any], float]]:
    return next((item for item in resource_usage.current(whatsapp) if item[1]["id"] == resource_id), None)


def _stop_desktop(kind: str, target: str) -> None:
    try:
        result = browser_tab.rpc("process.stop", {"kind": kind, "id": target}, timeout=_DESKTOP_STOP_TIMEOUT_SECONDS)
    except browser_tab.TabError:
        raise Refused(503, "desktop_unavailable", "Works could not reach its window to stop this.") from None
    if not result.get("stopped"):
        raise Refused(*_GONE)


def _stop_background(process_id: str) -> None:
    info = process_manager.get(process_id)
    if info is None or info.status != "running":
        raise Refused(*_GONE)
    run = next((row for row in agent_runs.active() if row["process_id"] == info.id), None) if info.kind == "agent" else None
    if run is None or "error" in tools_coding_agent.stop_run(run["id"]):
        process_manager.stop(info)


async def _cancel_chat(conversation_id: str) -> None:
    """Jalur batal giliran yang ada, lalu tutup sesi CLI-nya (yang menganggur pun masih satu proses)."""
    for run in list(manager.runs.values()):
        if run.conversation_id == conversation_id and not run.is_side_chat and not run.finished:
            manager.stop(run.id)
    await sessions.cancel(conversation_id)


async def _end(root: resource_usage.Root, row: dict[str, Any], created: float) -> None:
    # Tepat sebelum berhenti: PID ini harus masih proses yang tadi dibaca, bukan PID yang dipakai ulang.
    started = process_manager._started_at(root.pid)
    if started is None or abs(started - created) > 0.5:
        raise Refused(*_GONE)
    kind, _, target = root.key.partition(":")
    if kind == "session":
        await _cancel_chat(target)
    elif kind in ("tab", "terminal"):
        await asyncio.to_thread(_stop_desktop, kind, target)
    elif kind == "process":
        await asyncio.to_thread(_stop_background, target)
    elif kind == "browser":
        await asyncio.to_thread(browser_control.stop_control)
    # Tanpa nama baris dan argumen perintah: nama proses latar bisa memuat potongan perintah.
    audit.record_quietly("resource_stop", "read", "executed", summary=f"stop {kind}", detail={"kind": kind, "target": target}, actor="user")


async def stop(resource_id: str, confirm: bool, whatsapp: Any = None) -> None:
    found = await asyncio.to_thread(_find, resource_id, whatsapp)
    if found is None:
        raise Refused(*_GONE)
    row = found[1]
    if not row["stoppable"]:
        raise Refused(403, "resource_not_stoppable", "Works can only stop chat agents, background processes, terminals, and browsers it started.")
    if row["confirm"] and not confirm:
        raise Refused(409, "confirmation_required", "This is still working. Confirm to stop it.")
    await _end(*found)


async def stop_unused(listed: list[str], whatsapp: Any = None) -> dict[str, int]:
    """Hanya irisan ``listed`` (yang disebut dialog) dengan "Not in use" saat ini."""
    wanted = set(listed)
    ids = [row["id"] for _, row, _ in await asyncio.to_thread(resource_usage.current, whatsapp) if row["unused"] and row["id"] in wanted]
    stopped = failed = 0
    for resource_id in ids:
        try:
            found = await asyncio.to_thread(_find, resource_id, whatsapp)  # diperiksa ulang tepat sebelum dihentikan
            if found is None or not found[1]["unused"]:
                continue
            await _end(*found)
            stopped += 1
        except Refused as exc:
            failed += exc.code != _GONE[1]  # sudah selesai sendiri bukan kegagalan
        except Exception as exc:  # noqa: BLE001 - satu baris gagal tidak boleh menahan yang lain
            logger.warning("Stop all gagal menghentikan satu proses: %s", type(exc).__name__)
            failed += 1
    return {"stopped": stopped, "failed": failed}
