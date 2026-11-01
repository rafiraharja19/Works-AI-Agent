"""Status supervisor dan registry untuk pemilik (Fase 9.2). Hanya lewat listener desktop (tidak ada di daftar putih remote); agent tidak punya
tool yang menyentuh modul ``supervisor`` (diuji sebagai batas impor)."""

import asyncio
from pathlib import Path

from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, Field

import skills_store
import secret_store
import tool_runtime
from store import audit
from store import skill_requests
from supervisor import host as worker_host, judge_runner, limits, manifest as manifest_view, pipeline, registry, skill_worker, tool_store

router = APIRouter()
worker = skill_worker.SkillWorker()  # mode inline (test, atau WORKS_SUPERVISOR_MODE=inline)
host = worker_host.WorkerHost()  # mode proses anak (bawaan untuk aplikasi nyata)


def start_worker() -> None:
    """Dipanggil lifespan: memproses permintaan skill dari agent di latar, sebagai proses anak terpisah (supervisor/host.py) atau inline."""
    if worker_host.process_mode():
        host.start()
    else:
        worker.start()


async def stop_worker() -> None:
    await host.stop()
    await worker.stop()


def worker_status() -> dict:
    if worker_host.process_mode():
        return host.status()
    return {"mode": "inline", "running": worker.task is not None and not worker.task.done(), "pid": None, "restarts": 0, "failed": False}


def prune_tool_versions(keep_inactive: int) -> dict:
    """Untuk retensi data: buang versi tool lama yang tidak aktif (lihat ``tool_store.gc_versions``)."""
    return tool_store.gc_versions(keep_inactive)


@router.get("/api/supervisor")
async def supervisor_status() -> dict:
    def collect() -> dict:
        return {
            "token_set": bool(judge_runner.resolve_token()),
            "limits": limits.status(),
            "judge": {"image": judge_runner.IMAGE, "timeout_seconds": judge_runner.TIMEOUT_SECONDS, "max_budget_usd": judge_runner.MAX_BUDGET_USD},
            "registry": registry.list_all(),
            "worker": worker_status(),
        }

    return await asyncio.to_thread(collect)


@router.post("/api/supervisor/registry/{name}/withdraw")
async def withdraw(name: str) -> dict:
    """Tarik versi aktif; versi sebelumnya (bila ada) aktif kembali."""
    try:
        restored = await asyncio.to_thread(registry.withdraw, name, actor="user")
    except registry.RegistryError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None
    return {"withdrawn": True, "restored": restored}


@router.get("/api/supervisor/skill-requests")
async def list_skill_requests(limit: int = 20) -> dict:
    return {"requests": await asyncio.to_thread(skill_requests.recent, max(1, min(limit, 100)))}


@router.post("/api/supervisor/skill-requests/process")
async def process_skill_request() -> dict:
    """Proses antrean sekarang (selain polling worker latar). Mode proses anak: anak dibangunkan dan hasilnya dilihat di daftar permintaan
    (`processed` null); mode inline: satu permintaan diproses di sini dan `processed` memuatnya."""
    if worker_host.process_mode():
        await asyncio.to_thread(host.nudge)
        return {"processed": None, "queued": True}
    handled = await asyncio.to_thread(skill_worker.process_one)
    return {"processed": handled}


@router.post("/api/skill-proposals/{name}/approve")
async def approve_skill(name: str) -> dict:
    """Setujui usulan skill. Usulan buatan agent yang berasal dari pipeline supervisor hanya bisa disetujui bila SEMUA tahap wajib lulus; setelahnya
    versi registry diaktifkan. Usulan lain (dipasang pengguna sendiri) memakai alur lama."""

    def run() -> dict:
        link = skill_worker.link_for_proposal(name)
        if link is None:
            return skills_store.approve(name)
        blockers = pipeline.activation_blockers(name, link["version"], "skill")
        if blockers:
            raise skills_store.SkillError("The candidate has not passed the supervisor pipeline yet: " + ", ".join(blockers))
        pipeline.activate(name, link["version"], "skill", actor="user")  # dulu: bila gagal (balapan), usulan tetap menunggu (21.6-5, A-L1-03)
        try:
            result = skills_store.approve(name)
        except Exception:
            try:
                registry.withdraw(name, actor="user")  # kompensasi: jangan tinggalkan versi aktif tanpa skill terpasang
            except registry.RegistryError:
                pass
            raise
        skill_requests.update(link["request"]["id"], status="selesai")
        return result

    try:
        return await asyncio.to_thread(run)
    except (skills_store.SkillError, registry.RegistryError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/skill-proposals/{name}/reject")
async def reject_skill(name: str) -> dict:
    def run() -> bool:
        link = skill_worker.link_for_proposal(name)
        if link is not None:
            registry.reject(name, link["version"], "ditolak pengguna", actor="user")  # dulu, supaya galat registry tidak meninggalkan keadaan setengah jalan (H-37)
        removed = skills_store.reject(name)
        if removed and link is not None:
            skill_requests.update(link["request"]["id"], status="ditolak", report={**link["request"]["report"], "note": "ditolak pengguna"})
        return removed

    try:
        found = await asyncio.to_thread(run)
    except registry.RegistryError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None
    if not found:
        raise api_error(404, "skill_proposal_not_found", "There is no proposal for that skill.")
    return {"rejected": True}


# --- tool buatan agent (9.6a): tinjau izin, setujui, tolak ---------------------------------------------------------


def _tool_card(link: dict) -> dict:
    row = link["row"]
    active = registry.active(row["name"])
    return {
        "name": row["name"],
        "version": row["version"],
        "request_id": link["request"]["id"],
        "description": (row["manifest"] or {}).get("description"),
        "permissions": manifest_view.summary(row["manifest"]),
        "changes": manifest_view.diff(active["manifest"] if active else None, row["manifest"]),
        "active_version": active["version"] if active else None,
        "tests": [{"stage": t["stage"], "passed": t["passed"], "detail": (t["detail"] or "")[:300]} for t in row["tests"]],
        "blockers": pipeline.activation_blockers(row["name"], row["version"], "tool"),
        "runs_now": tool_runtime.unsupported(row["manifest"]) is None,  # 9.6b: bisa dijalankan kecuali manifest meminta mount/env (belum didukung)
        "unsupported": tool_runtime.unsupported(row["manifest"]),
        "env_set": tool_runtime.env_status(row["name"], row["manifest"]),  # hanya sudah/belum diisi, tidak pernah nilainya
    }


def waiting_tool_cards() -> list[dict]:
    """Kartu persetujuan kandidat tool yang menunggu pengguna (dipakai halaman Knowledge dan inbox; hanya router ini yang menyentuh paket supervisor)."""
    waiting = []
    for request in skill_requests.waiting("tool"):
        link = skill_worker.tool_link(request["name"])
        if link is not None and link["request"]["id"] == request["id"]:
            card = _tool_card(link)
            card["updated_at"] = request.get("updated_at")
            waiting.append(card)
    return waiting


@router.get("/api/supervisor/tools")
async def list_tools() -> dict:
    def collect() -> dict:
        waiting = waiting_tool_cards()
        tools = [item for item in registry.list_all() if item["kind"] == "tool"]
        return {"waiting": waiting, "tools": tools}

    return await asyncio.to_thread(collect)


@router.post("/api/supervisor/tools/{name}/approve")
async def approve_tool(name: str) -> dict:
    """Setujui kandidat tool: semua tahap wajib harus lulus; isi disimpan tak berubah (hash dicek) lalu versi diaktifkan di registry."""

    def run() -> dict:
        link = skill_worker.tool_link(name)
        if link is None:
            raise api_error(404, "tool_candidate_not_found", "No tool candidate is waiting for approval under that name.")
        card = _tool_card(link)
        if card["blockers"]:
            raise api_error(409, "pipeline_incomplete", "The candidate has not passed the supervisor pipeline yet: " + ", ".join(card["blockers"]))
        tool_store.store_version(name, link["version"], Path(link["request"]["folder"]))
        try:
            tool_store.store_deps(name, link["version"], Path(link["request"]["folder"]).parent / "deps")
            pipeline.activate(name, link["version"], "tool", actor="user")
        except BaseException:
            tool_store.discard(name, link["version"])  # jangan tinggalkan salinan yang memblokir persetujuan berikutnya (H-40)
            raise
        skill_requests.update(link["request"]["id"], status="selesai")
        return {**card, "approved": True, "blockers": [], "storage": tool_store.describe(name, link["version"])}

    try:
        return await asyncio.to_thread(run)
    except (registry.RegistryError, tool_store.ToolStoreError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/supervisor/tools/{name}/reject")
async def reject_tool(name: str) -> dict:
    def run() -> bool:
        link = skill_worker.tool_link(name)
        if link is None:
            return False
        registry.reject(name, link["version"], "ditolak pengguna", actor="user")
        skill_requests.update(link["request"]["id"], status="ditolak", report={**link["request"]["report"], "note": "ditolak pengguna"})
        return True

    if not await asyncio.to_thread(run):
        raise api_error(404, "tool_candidate_not_found", "No tool candidate is waiting for approval under that name.")
    return {"rejected": True}


class ToolEnvBody(BaseModel):
    value: str = Field(min_length=1, max_length=4096)


def _declared_env(name: str, variable: str) -> bool:
    """Variabel harus tercantum di manifest versi aktif atau kandidat yang menunggu; selain itu tidak ada tempat untuk menyimpannya."""
    manifests = [row["manifest"] for row in registry.versions(name) if row["status"] in ("aktif", "kandidat")]
    return any(variable in (manifest.get("env") or []) for manifest in manifests)


@router.put("/api/supervisor/tools/{name}/env/{variable}")
async def set_tool_env(name: str, variable: str, body: ToolEnvBody) -> dict:
    """Isi nilai variabel lingkungan yang diminta tool. Nilai disimpan terenkripsi (``secret_store``) dan hanya disuntikkan ke kontainer tool itu."""
    if not await asyncio.to_thread(_declared_env, name, variable):
        raise api_error(404, "env_variable_not_declared", "That variable is not requested by this tool.")
    try:
        await asyncio.to_thread(secret_store.put, tool_runtime.env_secret_name(name, variable), body.value)
    except secret_store.SecretError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from None
    await asyncio.to_thread(audit.record, f"tool:{name}", "admin", "approved", summary=f"isi env {variable}", actor="user")  # nama saja, tidak pernah nilainya (H-38)
    return {"name": name, "variable": variable, "set": True}


@router.delete("/api/supervisor/tools/{name}/env/{variable}")
async def clear_tool_env(name: str, variable: str) -> dict:
    secret_name = tool_runtime.env_secret_name(name, variable)
    declared = await asyncio.to_thread(_declared_env, name, variable)
    if not declared and await asyncio.to_thread(secret_store.get, secret_name) is None:
        raise api_error(404, "env_variable_not_declared", "That variable is not requested by this tool.")
    await asyncio.to_thread(secret_store.delete, secret_name)  # nilai yatim (tool sudah tidak meminta variabel itu) tetap bisa dihapus (H-38)
    await asyncio.to_thread(audit.record, f"tool:{name}", "admin", "denied", summary=f"hapus env {variable}", actor="user")
    return {"name": name, "variable": variable, "set": False}
