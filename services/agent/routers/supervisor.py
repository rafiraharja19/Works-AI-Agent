"""Status supervisor dan registry untuk pemilik (Fase 9.2). Hanya lewat listener desktop (tidak ada di daftar putih remote); agent tidak punya
tool yang menyentuh modul ``supervisor`` (diuji sebagai batas impor)."""

import asyncio

from fastapi import APIRouter, HTTPException

from supervisor import judge_runner, limits, registry

router = APIRouter()


@router.get("/api/supervisor")
async def supervisor_status() -> dict:
    def collect() -> dict:
        return {
            "token_set": bool(judge_runner.resolve_token()),
            "limits": limits.status(),
            "judge": {"image": judge_runner.IMAGE, "timeout_seconds": judge_runner.TIMEOUT_SECONDS, "max_budget_usd": judge_runner.MAX_BUDGET_USD},
            "registry": registry.list_all(),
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
