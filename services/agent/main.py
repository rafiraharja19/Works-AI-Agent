"""
TasKU Buddy - FastAPI AI Orchestration Layer

File ini hanya merakit aplikasi (Phase 266): membuat `app`, memasang router, middleware, siklus hidup (penyapu latar),
dan titik masuk `python main.py`. Logika per endpoint ada di `routers/*`, alur chat di `chat_pipeline/*`
(lihat Docs/architecture.md dan Docs/code-map.md).

File ini sengaja TIDAK memuat:
- routing AI berbasis kata kunci (router.py)
- fallback RAG Supabase (rag.py)
- pemilihan model Gemini (gemini_client.py, model_registry.py)
- penyusunan prompt (prompt_builder.py)
- deteksi topik percakapan (context_manager.py)
"""

import asyncio
import logging
import os
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

from config import AI_DEEP_RESEARCH, CORS_ALLOWED_ORIGINS, is_production_environment
from file_uri_tokens import warn_if_unsafe as warn_file_uri_signing

import retention_sweeper
from chat_files_sweeper import sweep_enabled, sweeper_loop
from conversation_status import (
    stale_sweeper_loop,
    sweep_enabled as ai_status_sweep_enabled,
)
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from memory_routes import router as memory_router
from request_context import RequestIdMiddleware, install_log_record_factory
from routers.chat_actions import router as chat_actions_router
from routers.chat_resume import router as chat_resume_router
from routers.chat_stream import router as chat_stream_router
from routers.conversation_tree import router as conversation_tree_router
from routers.exports import router as exports_router
from routers.health import router as health_router
from routers.reminders import router as reminders_router
from routers.side_chat import router as side_chat_router
from routers.research import router as research_router
from routers.tts import router as tts_router
from upload_limits import BodySizeLimitMiddleware, UploadSizeLimitMiddleware

install_log_record_factory()
logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO",
    format="%(asctime)s %(levelname)s %(name)s [%(request_id)s]: %(message)s",
)


# ============================================================
# SIKLUS HIDUP (PENYAPU LATAR)
# ============================================================


async def _start_ai_generated_sweeper(application: FastAPI | None = None) -> None:
    """Mulai penyapu gambar incognito bila sakelarnya aktif."""
    import ai_generated_sweeper

    if ai_generated_sweeper.sweep_enabled():
        target_app: FastAPI = application if application is not None else app
        target_app.state.ai_generated_sweeper = asyncio.create_task(ai_generated_sweeper.sweeper_loop())


def api_docs_enabled() -> bool:
    """`/docs`, `/redoc`, `/openapi.json` (Phase 281): env `ENABLE_API_DOCS` menang; tanpa env, mati di produksi (RENDER/APP_ENV=production)."""
    raw = (os.getenv("ENABLE_API_DOCS") or "").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    production = bool(os.getenv("RENDER")) or (os.getenv("APP_ENV") or "").strip().lower() == "production"
    return not production


DEFAULT_IO_POOL_SIZE = 64


def io_pool_size() -> int:
    """Jumlah thread maksimum untuk `asyncio.to_thread` (env `ASYNC_THREAD_POOL_SIZE`, dijepit 4-256, default 64)."""
    try:
        value = int(os.getenv("ASYNC_THREAD_POOL_SIZE", "").strip() or DEFAULT_IO_POOL_SIZE)
    except ValueError:
        return DEFAULT_IO_POOL_SIZE
    return min(max(value, 4), 256)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Kelola executor I/O dan penyapu aktif; tunggu pembatalan semuanya saat shutdown."""
    # Executor bawaan event loop hanya min(32, cpu+4) thread (5 pada 1 vCPU), padahal tiap pesan chat menjalankan belasan panggilan DB sinkron lewat
    # `asyncio.to_thread`; ukurannya dibuat eksplisit (Phase 275: TTFT 80 stream bersamaan 8,2 dtk dengan 4 thread vs 1,3 dtk dengan 64).
    io_pool = ThreadPoolExecutor(max_workers=io_pool_size(), thread_name_prefix="app-io")
    warn_file_uri_signing(is_production_environment())  # Phase 284 M4 (AUD-008)
    asyncio.get_running_loop().set_default_executor(io_pool)
    tasks: list[asyncio.Task[None]] = []
    app.state.sweeper_tasks = tasks
    app.state.chat_files_sweeper = None
    app.state.ai_generated_sweeper = None
    app.state.ai_status_sweeper = None
    app.state.retention_sweeper = None
    app.state.research_worker = None

    try:
        if sweep_enabled():
            app.state.chat_files_sweeper = asyncio.create_task(sweeper_loop())
            tasks.append(app.state.chat_files_sweeper)

        await _start_ai_generated_sweeper(app)
        if app.state.ai_generated_sweeper is not None:
            tasks.append(app.state.ai_generated_sweeper)

        if ai_status_sweep_enabled():
            app.state.ai_status_sweeper = asyncio.create_task(stale_sweeper_loop())
            tasks.append(app.state.ai_status_sweeper)

        if retention_sweeper.sweep_enabled():
            app.state.retention_sweeper = asyncio.create_task(retention_sweeper.sweeper_loop())
            tasks.append(app.state.retention_sweeper)

        # Riset tidak memakai lease penyapu yang fail-open: worker mengklaim
        # job dengan fence dan berhenti bila RPC/heartbeat gagal.
        if AI_DEEP_RESEARCH:
            from research.worker import ResearchWorker
            app.state.research_worker = asyncio.create_task(ResearchWorker().loop())
            tasks.append(app.state.research_worker)

        yield
    finally:
        # Batalkan semuanya sebelum menunggu agar shutdown tidak saling mengunci.
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        io_pool.shutdown(wait=False)


# ============================================================
# APLIKASI DAN ROUTER
# ============================================================

app = FastAPI(
    title="TasKU Buddy API",
    version="2.0.0",
    description="AI orchestration backend for TasKU Buddy",
    lifespan=lifespan,
    docs_url="/docs" if api_docs_enabled() else None,
    redoc_url="/redoc" if api_docs_enabled() else None,
    openapi_url="/openapi.json" if api_docs_enabled() else None,
)
app.include_router(memory_router)
app.include_router(chat_resume_router)
app.include_router(chat_stream_router)
app.include_router(conversation_tree_router)
app.include_router(side_chat_router)
app.include_router(chat_actions_router)
app.include_router(health_router)
app.include_router(tts_router)
app.include_router(exports_router)
app.include_router(reminders_router)
app.include_router(research_router)


# ============================================================
# BATAS UNGGAHAN
# ============================================================
# Dipasang SEBELUM CORS: middleware yang ditambahkan belakangan berada di luar,
# jadi respons 413 dari sini tetap memperoleh header CORS.

app.add_middleware(UploadSizeLimitMiddleware)
app.add_middleware(BodySizeLimitMiddleware)


# ============================================================
# CORS
# ============================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Header id request (Phase 272) harus terbaca dari JavaScript agar dapat ditampilkan di laporan bug pengguna.
    expose_headers=["X-Request-ID"],
)


# ============================================================
# ID REQUEST (KORELASI LOG)
# ============================================================
# Dipasang TERAKHIR = paling luar, agar semua respons (termasuk 413 dari middleware batas dan preflight CORS) membawa `X-Request-ID`
# dan seluruh log selama request memuat id yang sama (Phase 272).

app.add_middleware(RequestIdMiddleware)


# ============================================================
# RUN
# ============================================================

if __name__ == "__main__":

    import uvicorn

    uvicorn.run(
        "main:app",
        # Di Render (variabel RENDER diset) default 0.0.0.0 agar `python main.py` tetap terjangkau; lokal 127.0.0.1.
        host=os.getenv("HOST") or ("0.0.0.0" if os.getenv("RENDER") else "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=os.getenv("UVICORN_RELOAD", "0") == "1",
    )
