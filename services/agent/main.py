"""
Works - FastAPI AI Orchestration Layer

File ini hanya merakit aplikasi (Phase 266): membuat `app`, memasang router, middleware, siklus hidup (penyapu latar),
dan titik masuk `python main.py`. Logika per endpoint ada di `routers/*`, alur chat di `chat_pipeline/*`
(lihat Docs/architecture.md dan Docs/code-map.md).

File ini sengaja TIDAK memuat:
- routing AI berbasis kata kunci (router.py)
- akses database (store/)
- pemilihan model Gemini (gemini_client.py, model_registry.py)
- penyusunan prompt (prompt_builder.py)
- deteksi topik percakapan (context_manager.py)
"""

if __name__ == "__main__":  # 31e.1b: minta kecepatan penuh sebelum impor berat; dilepas lifespan
    import full_speed as _full_speed_early

    _full_speed_early.hold_startup()

import asyncio
import inspect
import logging
import os
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from typing import Any, Optional

from config import CORS_ALLOWED_ORIGINS, is_production_environment
from file_uri_tokens import warn_if_unsafe as warn_file_uri_signing
import full_speed
import parent_watch
from remote_server import RemoteListener
from telegram_gateway import TelegramService
from email_gateway import EmailService
from whatsapp_gateway import WhatsAppService

from conversation_status import (
    stale_sweeper_loop,
    sweep_enabled as ai_status_sweep_enabled,
)
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException
from local_access import LocalAccessMiddleware, configured_token, disabled as local_access_disabled
from memory_routes import router as memory_router
from request_context import RequestIdMiddleware, install_log_record_factory
from storage_utils import purge_incognito_images
import gemini_client
import secret_store
import mcp_manager
import browser_control
import mcp_serve
import model_catalog
import process_manager
import pending_expiry
import scheduler as scheduler_module
import webhooks
import background
import workflows
import side_proposals
import storage_compact
from agent_context import lookup, registry
from run_manager import manager as run_manager, task_retention_days
from store import db as store_db
from store import bot_teams as bot_teams_store
from store import subagents as subagent_store
from store import bot_items as bot_items_store
from store import recovery as db_recovery
from store.migrate import SchemaTooNew
from store import agent_runs as agent_run_store
from store import auto_continue as auto_continue_store
from store import tasks as task_store
from store import retention as retention_store
from store.maintenance import sweep_backup_partials, sweep_orphan_blobs
from routers.admin import router as admin_router
from routers.chat_actions import router as chat_actions_router
from routers.chat_resume import router as chat_resume_router
from routers.chat_steer import router as chat_steer_router
from routers.chat_stream import router as chat_stream_router
from routers.conversation_tree import router as conversation_tree_router
from routers.conversations import router as conversations_router
from routers.plugins import router as plugins_router
from routers.providers import router as providers_router
from api_errors import api_error, normalize_http_exception
from routers.inbox import router as inbox_router
from routers.approvals import router as approvals_router
from routers.work_mode import router as work_mode_router
from routers.checkpoints import router as checkpoints_router
from routers.shell_output import router as shell_output_router
from routers.usage import router as usage_router
from routers.tool_steps import router as tool_steps_router
from routers.favicon import router as favicon_router
from routers.web_images import router as web_images_router
from routers.learning import router as learning_router
from routers.curator import router as curator_router
from routers.personal import router as personal_router
from routers.goal import router as goal_router
from routers.session_state import router as session_state_router
from routers.proactive import router as proactive_router
from routers.hooks import router as hooks_router
from routers.background import router as background_router
from routers.resources import router as resources_router
from routers.catalog import router as catalog_router
from routers.workflows import router as workflows_router
from routers.tool_hooks import router as tool_hooks_router
from routers.project_instructions import router as project_instructions_router
from routers.retention import router as retention_router
from routers.storage import router as storage_router
from routers.supervisor import prune_tool_versions, router as supervisor_router, start_worker as start_supervisor_worker, stop_worker as stop_supervisor_worker
from routers.backups import router as backups_router
from routers.budget import router as budget_router
from routers.exports import router as exports_router
from routers.files import router as files_router
from routers.health import router as health_router
from routers.reminders import router as reminders_router
from routers.remote import router as remote_router
from routers.telegram import router as telegram_router
from routers.email import router as email_router
from routers.google import router as google_router
from routers.google_drive import router as google_drive_router
from routers.whatsapp import router as whatsapp_router
from routers.side_chat import router as side_chat_router
from routers.ui_settings import router as ui_settings_router
from routers.schedule import router as schedule_router
from routers.subagents import router as subagents_router
from routers.bot_avatars import router as bot_avatars_router
from routers.bot_items import router as bot_items_router
from routers.bot_teams import router as bot_teams_router
from routers.bots import router as bots_router
from routers.secrets import router as secrets_router
from routers.search_memory import router as search_memory_router
from routers.skills import router as skills_router
from routers.activity import router as activity_router
from routers.agent_runs import router as agent_runs_router
from routers.vault import router as vault_router
from routers.browser import router as browser_router
from routers.mcp_serve import router as mcp_serve_router
from routers.agent_instructions import router as agent_instructions_router
from routers.execute_code import router as execute_code_router
from routers.recovery import router as recovery_router
from routers.skill_sources import router as skill_sources_router
from routers.agent_import import router as agent_import_router
from routers.plugin_commands import router as plugin_commands_router
from routers.tools_catalog import router as tools_catalog_router
from routers.external_agents import router as external_agents_router
from routers.engines import router as engines_router
from routers.project_trust import router as project_trust_router
from cli_engine.session_manager import sessions as cli_sessions
from routers.prompt_rules import router as prompt_rules_router
from routers.tasks import router as tasks_router
from routers.stt import router as stt_router
from routers.tts import router as tts_router
from upload_limits import BodySizeLimitMiddleware, UploadSizeLimitMiddleware

lookup.catalog, lookup.reachable = registry.build, registry.reachable  # 31e.8b/8c1: disuntikkan supaya ``lookup`` tidak ikut lingkaran impor
install_log_record_factory()
logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO",
    format="%(asctime)s %(levelname)s %(name)s [%(request_id)s]: %(message)s",
)


# ============================================================
# SIKLUS HIDUP (PENYAPU LATAR)
# ============================================================


def api_docs_enabled() -> bool:
    """`/docs`, `/redoc`, `/openapi.json` (Phase 281): env `ENABLE_API_DOCS` menang; tanpa env, mati bila APP_ENV=production."""
    raw = (os.getenv("ENABLE_API_DOCS") or "").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    return not is_production_environment()


DEFAULT_IO_POOL_SIZE = 64


def io_pool_size() -> int:
    """Jumlah thread maksimum untuk `asyncio.to_thread` (env `ASYNC_THREAD_POOL_SIZE`, dijepit 4-256, default 64)."""
    try:
        value = int(os.getenv("ASYNC_THREAD_POOL_SIZE", "").strip() or DEFAULT_IO_POOL_SIZE)
    except ValueError:
        return DEFAULT_IO_POOL_SIZE
    return min(max(value, 4), 256)


logger = logging.getLogger(__name__)


RETENTION_INTERVAL_SECONDS = 86400


CURATOR_CHECK_SECONDS = 900


async def _curator_loop() -> None:
    """Curator memori (15.4-c): tiap 15 menit cek apakah sudah seminggu, aplikasi idle >= 10 menit, dan tidak ada tugas chat berjalan.
    Sekalian perapian (35.6c-1) dan look around (35.6c-2) per Bot yang jatuh tempo, bila tidak ada tugas chat berjalan."""
    import activity
    import bot_look_around
    import bot_upkeep
    import memory_curator
    from datetime import datetime, timezone

    while True:
        await asyncio.sleep(CURATOR_CHECK_SECONDS)
        try:
            busy = any(not run.finished for run in run_manager.runs.values())
            if await asyncio.to_thread(memory_curator.should_run, datetime.now(timezone.utc), idle_seconds=activity.idle_seconds(), busy=busy):
                await asyncio.to_thread(memory_curator.run)
        except Exception as exc:  # noqa: BLE001 - curator tidak boleh menjatuhkan aplikasi
            logger.warning("curator memori dilewati: %s", type(exc).__name__)
        try:
            if all(run.finished for run in run_manager.runs.values()):
                await asyncio.to_thread(bot_upkeep.run_due)
        except Exception as exc:  # noqa: BLE001
            logger.warning("perapian memori Bot dilewati: %s", type(exc).__name__)
        try:
            if all(run.finished for run in run_manager.runs.values()):
                await asyncio.to_thread(bot_look_around.run_due)
        except Exception as exc:  # noqa: BLE001
            logger.warning("look around Bot dilewati: %s", type(exc).__name__)


HABITS_CHECK_SECONDS = 1800


async def _habits_loop() -> None:
    """Tinjauan kebiasaan (1.9.0): tiap 30 menit cek apakah pembelajaran menyala, aplikasi idle, tidak ada tugas chat, dan cukup pesan baru."""
    import activity
    import learning_habits
    from datetime import datetime, timezone

    while True:
        await asyncio.sleep(HABITS_CHECK_SECONDS)
        try:
            busy = any(not run.finished for run in run_manager.runs.values())
            if await asyncio.to_thread(learning_habits.should_run, datetime.now(timezone.utc), idle_seconds=activity.idle_seconds(), busy=busy):
                await asyncio.to_thread(learning_habits.run, min_messages=learning_habits.needed_messages(activity.idle_seconds()))
        except Exception as exc:  # noqa: BLE001 - tidak boleh menjatuhkan aplikasi
            logger.warning("tinjauan kebiasaan dilewati: %s", type(exc).__name__)


LEARNING_CHECK_SECONDS = 60


async def _learning_loop() -> None:
    """Belajar per sesi (31e.9b): tinjau chat yang sudah diam 10 menit, termasuk antrean dari sebelum aplikasi ditutup."""
    import learning_turn

    while True:
        await asyncio.sleep(LEARNING_CHECK_SECONDS)
        await asyncio.to_thread(learning_turn.flush)  # tidak pernah melempar


PROACTIVE_CHECK_SECONDS = 300


async def _proactive_loop() -> None:
    """Proactive check (15.5-d): tiap 5 menit cek apakah menyala, di jam aktif, idle, dan sudah waktunya; mati bawaan."""
    import activity
    import proactive
    from datetime import datetime, timezone

    while True:
        await asyncio.sleep(PROACTIVE_CHECK_SECONDS)
        try:
            busy = any(not run.finished for run in run_manager.runs.values())
            if await asyncio.to_thread(proactive.should_run, datetime.now(timezone.utc), idle_seconds=activity.idle_seconds(), busy=busy):
                await asyncio.to_thread(proactive.run)
        except Exception as exc:  # noqa: BLE001 - tidak boleh menjatuhkan aplikasi
            logger.warning("proactive check dilewati: %s", type(exc).__name__)


async def _guarded(name: str, call: Any, *args: Any) -> None:
    """Satu langkah start/stop yang gagal tidak boleh menghentikan langkah berikutnya (start setengah jadi, proses anak yatim saat shutdown; 21.7-9, G-12)."""
    try:
        result = call(*args)
        if inspect.isawaitable(result):
            await result
    except Exception as exc:  # noqa: BLE001
        logger.warning("langkah %s gagal: %s", name, type(exc).__name__)


async def _guarded_thread(name: str, call: Any, *args: Any) -> None:
    await _guarded(name, asyncio.to_thread, call, *args)


def _log_apply_failure(future: Any) -> None:
    """Galat ``apply()`` kanal yang dijadwalkan dari thread lain dicatat, tidak hilang bersama future-nya (21.7-2b, G-24)."""
    try:
        error = future.exception()
    except BaseException:  # noqa: BLE001 - dibatalkan
        return
    if error is not None:
        logger.warning("menerapkan pengaturan kanal gagal: %s", type(error).__name__)


async def _retention_loop() -> None:
    while True:
        await asyncio.sleep(RETENTION_INTERVAL_SECONDS)
        try:
            await asyncio.to_thread(retention_store.run_all, prune_tool_versions)
        except Exception as exc:  # noqa: BLE001 - satu putaran gagal tidak boleh mematikan loop retensi sampai restart (21.7-1, A-L1-01)
            logger.warning("retensi dilewati: %s", type(exc).__name__)


def _start_browser_then_connect_mcp() -> None:
    """Browser Works menyala lagi setelah restart bila pemilik menyalakannya (15.7-a); lalu server MCP disambung. Tidak pernah melempar."""
    try:
        if browser_control.get_settings()["enabled"] and not (browser_control.start() and browser_control.wait_ready()):
            browser_control.update_settings(enabled=False)  # browser tidak bisa dijalankan: tetap mati dan tidak menggantung
    except Exception:  # noqa: BLE001
        pass
    mcp_manager.manager.connect_approved()


def _prebuild_route_contexts(app: FastAPI) -> None:
    """FastAPI 0.142 membangun konteks rute saat permintaan pertama dan menahan event loop; bangun sebelum siap."""
    try:
        from fastapi.routing import iter_route_contexts  # tergantung versi FastAPI

        for _ in iter_route_contexts(app.routes):
            pass
    except Exception as exc:  # noqa: BLE001 - hanya pemanasan, tidak boleh menghalangi start
        logger.warning("konteks rute tidak dibangun di awal: %s", type(exc).__name__)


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
    app.state.ai_status_sweeper = None
    mcp_connect: Optional[asyncio.Task] = None
    catalog_task: Optional[asyncio.Task] = None
    scheduler_task: Optional[asyncio.Task] = None
    retention_task: Optional[asyncio.Task] = None
    curator_task: Optional[asyncio.Task] = None
    proactive_task: Optional[asyncio.Task] = None
    habits_task: Optional[asyncio.Task] = None
    learning_task: Optional[asyncio.Task] = None
    expiry_task: Optional[asyncio.Task] = None
    secret_listener = None
    parent_watcher = parent_watch.start_from_env()  # aplikasi desktop: keluar sendiri bila Electron mati mendadak
    app.state.db_blocked = None
    _prebuild_route_contexts(app)

    # Sebelum membuka DB: sisa cadangan proses yang mati bisa menghabiskan ruang yang dibutuhkan cadangan pra-migrasi.
    await _guarded_thread("sweep_backup_partials", sweep_backup_partials)

    try:
        await asyncio.to_thread(store_db.connection)  # membuka DB + migrasi (dengan backup pra-migrasi)
    except Exception as exc:  # noqa: BLE001 - skema baru, berkas rusak, dan pembaruan data gagal mengunci aplikasi; selainnya dilempar ulang
        if isinstance(exc, SchemaTooNew):
            blocked = {"code": "db_newer", "found": exc.found, "supported": exc.supported}
            logger.error("database lebih baru dari aplikasi (versi %s > %s): mode terkunci", exc.found, exc.supported)
        elif db_recovery.is_damage(exc):
            logger.error("database rusak (%s): mode terkunci, pemulihan dari backup tersedia", type(exc).__name__)
            blocked = {"code": "db_corrupt", "backups": [p.name for p in await asyncio.to_thread(db_recovery.usable_backups)]}
        elif blocked := getattr(exc, "update_blocked", None):
            logger.error("pembaruan data gagal (%s): mode terkunci", blocked["code"], exc_info=exc)
        else:
            raise
        app.state.db_blocked = blocked
        full_speed.release_startup()
        try:
            yield
        finally:
            if parent_watcher is not None:
                parent_watcher.set()
            io_pool.shutdown(wait=False)
        return

    try:
        # Gambar incognito tidak boleh bertahan di disk: sapu yang melewati retensi setiap aplikasi mulai (best-effort).
        # Tiap langkah rumah tangga dijaga sendiri: satu yang gagal tidak membatalkan start (21.7-9, G-12).
        await _guarded_thread("purge_incognito_images", purge_incognito_images)
        # Blob tanpa baris DB (percakapan/lampiran sudah dihapus) disapu sekali per start, setelah masa tenggang.
        await _guarded_thread("sweep_orphan_blobs", sweep_orphan_blobs)
        # Tugas agent yang masih 'running' dari proses sebelumnya tidak bisa dilanjutkan; tandai, lalu buang log lama.
        await _guarded_thread("task_store.mark_interrupted", task_store.mark_interrupted)
        await _guarded_thread("subagent_store.mark_interrupted_runs", subagent_store.mark_interrupted_runs)
        await _guarded_thread("background.mark_interrupted", background.mark_interrupted)  # 15.5-f
        await _guarded_thread("agent_run_store.mark_interrupted", agent_run_store.mark_interrupted)  # 15.12-c
        await _guarded_thread("auto_continue_store.mark_orphaned_running_failed", auto_continue_store.mark_orphaned_running_failed)  # 31b.9b S-2
        await _guarded_thread("process_manager.reap_orphans", process_manager.reap_orphans)  # 15.13-d: sisa proses latar dari backend yang mati mendadak
        await _guarded_thread("workflows.recover", workflows.recover)  # 15.5-g: run yang terputus menjadi paused, bisa dilanjutkan
        await _guarded_thread("bot_items.recover_queue", bot_items_store.recover_queue)  # 35.5b: antrean ditahan setelah restart, tanpa kirim ganda
        await _guarded_thread("side_proposals.recover_queue", side_proposals.recover_queue)  # 34.2 D-6: antrean "From side chat" yang tertunda saat backend mati
        await _guarded_thread("bot_teams.ensure_all_team_bosses", bot_teams_store.ensure_all_team_bosses)  # 35.3c: pastikan tiap Team aktif punya tepat satu Boss
        # Kunci Gemini yang diisi lewat GUI baru terbaca setelah database siap: bangun ulang klien sekali saat start.
        await _guarded_thread("secret_store.warm", secret_store.warm)
        await _guarded_thread("gemini_client.refresh_client", gemini_client.refresh_client)
        await _guarded_thread("task_store.purge_older_than", task_store.purge_older_than, task_retention_days())
        # Retensi data (Fase 12.3): sekali saat start, lalu setiap hari. Gagal tidak menghalangi start.
        await _guarded_thread("retention_store.run_all", retention_store.run_all, prune_tool_versions)
        retention_task = asyncio.create_task(_retention_loop())
        scheduler_module.scheduler.bind_loop(asyncio.get_running_loop())  # 15.5-c: tool schedule_manage run_now
        curator_task = asyncio.create_task(_curator_loop())
        proactive_task = asyncio.create_task(_proactive_loop())
        habits_task = asyncio.create_task(_habits_loop())
        learning_task = asyncio.create_task(_learning_loop())
        expiry_task = asyncio.create_task(pending_expiry.expiry_loop(app.state.whatsapp_service.notify_conversation))  # 14c-4: izin kedaluwarsa ditutup tiap 30 dtk

        # Server MCP yang sudah disetujui disambungkan di latar belakang (maks 30 dtk per server); gagal tidak menghalangi start.
        mcp_connect = asyncio.create_task(asyncio.to_thread(_start_browser_then_connect_mcp))
        # Katalog model (25.4, D-1): sekali saat dibuka bila salinan > 24 jam, auto-refresh aktif, dan tidak sedang dijeda (K-14).
        if not store_db.under_test_runner():
            catalog_task = asyncio.create_task(asyncio.to_thread(model_catalog.maybe_auto_refresh))

        # Tugas terjadwal (Fase 5): scheduler berjalan selama aplikasi hidup; mati bila AGENT_SCHEDULER=off.
        if scheduler_module.enabled():
            scheduler_task = asyncio.create_task(scheduler_module.scheduler.loop())

        await app.state.remote_listener.apply()
        start_supervisor_worker()
        await app.state.telegram_service.apply()
        await app.state.whatsapp_service.apply()  # kanal WhatsApp (19.9): hanya jalan bila dinyalakan, diakui, dan komponen terpasang
        await app.state.email_service.apply()  # kanal Email (19.8): hanya jalan bila dinyalakan dan Gmail tersambung
        try:
            await app.state.mcp_serve.apply()  # server MCP read-only (15.8-a): menyala hanya bila diaktifkan dan punya token
        except Exception:  # noqa: BLE001 - tidak boleh menghalangi start
            logger.warning("server mcp-serve tidak dimulai")
        loop = asyncio.get_running_loop()

        def _secret_changed(name: str) -> None:  # token bot diisi/dihapus lewat GUI: nyalakan/matikan Telegram tanpa restart
            if name == "telegram_bot_token":
                asyncio.run_coroutine_threadsafe(app.state.telegram_service.apply(), loop).add_done_callback(_log_apply_failure)
            elif name == "gmail_refresh_token":  # Gmail tersambung/terputus: nyalakan/matikan kanal Email
                asyncio.run_coroutine_threadsafe(app.state.email_service.apply(), loop).add_done_callback(_log_apply_failure)

        secret_store.on_change(_secret_changed)
        secret_listener = _secret_changed

        if ai_status_sweep_enabled():
            app.state.ai_status_sweeper = asyncio.create_task(stale_sweeper_loop())
            tasks.append(app.state.ai_status_sweeper)

        full_speed.release_startup()  # 31e.1b: start selesai; selanjutnya hanya saat ada pekerjaan
        yield
    finally:
        if parent_watcher is not None:
            parent_watcher.set()
        if secret_listener is not None:  # loop ini akan tertutup; pendengar yang tersisa memanggil loop mati
            secret_store.off_change(secret_listener)
        # Shutdown: tiap langkah dijaga sendiri supaya satu kegagalan tidak meninggalkan proses anak atau server yatim (21.7-9, G-12).
        await _guarded("stop_supervisor_worker", stop_supervisor_worker)
        await _guarded("telegram_service.stop", app.state.telegram_service.stop)
        await _guarded("email_service.stop", app.state.email_service.stop)
        await _guarded("whatsapp_service.stop", app.state.whatsapp_service.stop)
        await _guarded("remote_listener.stop", app.state.remote_listener.stop)
        # Batalkan semuanya sebelum menunggu agar shutdown tidak saling mengunci.
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        if scheduler_task is not None:
            scheduler_task.cancel()
            await asyncio.gather(scheduler_task, return_exceptions=True)
        if retention_task is not None:
            retention_task.cancel()
            await asyncio.gather(retention_task, return_exceptions=True)
        if curator_task is not None:
            curator_task.cancel()
            await asyncio.gather(curator_task, return_exceptions=True)
        if proactive_task is not None:
            proactive_task.cancel()
            await asyncio.gather(proactive_task, return_exceptions=True)
        if habits_task is not None:
            habits_task.cancel()
            await asyncio.gather(habits_task, return_exceptions=True)
        if learning_task is not None:
            learning_task.cancel()
            await asyncio.gather(learning_task, return_exceptions=True)
        if expiry_task is not None:
            expiry_task.cancel()
            await asyncio.gather(expiry_task, return_exceptions=True)
        await _guarded("webhooks.shutdown", webhooks.shutdown)
        await _guarded("workflows.shutdown", workflows.shutdown)
        await _guarded("background.shutdown", background.shutdown)
        await _guarded("scheduler.shutdown", scheduler_module.scheduler.shutdown)
        await _guarded("run_manager.shutdown", run_manager.shutdown)
        if mcp_connect is not None:
            await asyncio.gather(mcp_connect, return_exceptions=True)
        if catalog_task is not None:
            catalog_task.cancel()
            await asyncio.gather(catalog_task, return_exceptions=True)
        await _guarded("mcp_serve.stop", app.state.mcp_serve.stop)
        await _guarded("cli_engine.stop_all", cli_sessions.stop_all)
        await _guarded_thread("process_manager.stop_all", process_manager.stop_all)
        await _guarded_thread("browser_control.stop", browser_control.stop)
        await _guarded_thread("mcp_manager.shutdown", mcp_manager.manager.shutdown)
        io_pool.shutdown(wait=False)


# ============================================================
# APLIKASI DAN ROUTER
# ============================================================

app = FastAPI(
    title="Works API",
    version="2.0.0",
    description="AI orchestration backend for Works",
    lifespan=lifespan,
    docs_url="/docs" if api_docs_enabled() else None,
    redoc_url="/redoc" if api_docs_enabled() else None,
    openapi_url="/openapi.json" if api_docs_enabled() else None,
)
app.add_exception_handler(StarletteHTTPException, normalize_http_exception)  # galat API selalu {code, message}


@app.exception_handler(secret_store.SecretError)
async def secret_unavailable(request, exc):  # rute yang menyimpan rahasia tanpa menangkapnya tetap memberi pesan jelas, bukan 500
    return await normalize_http_exception(request, api_error(409, "secret_unavailable", str(exc)))

app.include_router(memory_router)
app.include_router(chat_resume_router)
app.include_router(chat_steer_router)
app.include_router(chat_stream_router)
app.include_router(conversations_router)
app.include_router(providers_router)
app.include_router(backups_router)
app.include_router(budget_router)
app.include_router(conversation_tree_router)
app.include_router(side_chat_router)
app.include_router(ui_settings_router)
app.include_router(chat_actions_router)
app.include_router(health_router)
app.include_router(stt_router)
app.include_router(tts_router)
app.include_router(exports_router)
app.include_router(files_router)
app.include_router(reminders_router)
app.include_router(tasks_router)
app.include_router(activity_router)
app.include_router(agent_runs_router)
app.include_router(vault_router)
app.include_router(browser_router)
app.include_router(mcp_serve_router)
app.include_router(execute_code_router)
app.include_router(agent_instructions_router)
app.include_router(skill_sources_router)
app.include_router(recovery_router)
app.include_router(agent_import_router)
app.include_router(plugin_commands_router)
app.include_router(tools_catalog_router)
app.include_router(external_agents_router)
app.include_router(engines_router)
app.include_router(project_trust_router)
app.include_router(prompt_rules_router)
app.include_router(admin_router)
app.include_router(schedule_router)
app.include_router(subagents_router)
app.include_router(bot_teams_router)
app.include_router(bots_router)
app.include_router(bot_avatars_router)
app.include_router(bot_items_router)
app.include_router(secrets_router)
app.include_router(search_memory_router)
app.include_router(skills_router)
app.include_router(remote_router)
app.include_router(plugins_router)
app.include_router(supervisor_router)
app.include_router(retention_router)
app.include_router(storage_router)
app.include_router(checkpoints_router)
app.include_router(shell_output_router)
app.include_router(usage_router)
app.include_router(tool_steps_router)
app.include_router(learning_router)
app.include_router(curator_router)
app.include_router(personal_router)
app.include_router(goal_router)
app.include_router(session_state_router)
app.include_router(proactive_router)
app.include_router(hooks_router)
app.include_router(background_router)
app.include_router(resources_router)
app.include_router(catalog_router)
app.include_router(workflows_router)
app.include_router(tool_hooks_router)
app.include_router(project_instructions_router)
app.include_router(approvals_router)
app.include_router(work_mode_router)
app.include_router(favicon_router)
app.include_router(web_images_router)
app.include_router(inbox_router)
app.include_router(telegram_router)
app.include_router(email_router)
app.include_router(google_router)
app.include_router(google_drive_router)
app.include_router(whatsapp_router)

# Listener remote (Fase 10): menyala/mati mengikuti pengaturan; bind hanya 127.0.0.1 (lihat remote_access.py).
app.state.remote_listener = RemoteListener(app)
app.state.telegram_service = TelegramService()
app.state.email_service = EmailService()
app.state.whatsapp_service = WhatsAppService()
app.state.mcp_serve = mcp_serve.McpServeListener()


# ============================================================
# BATAS UNGGAHAN
# ============================================================
# Dipasang SEBELUM CORS: middleware yang ditambahkan belakangan berada di luar,
# jadi respons 413 dari sini tetap memperoleh header CORS.

app.add_middleware(UploadSizeLimitMiddleware)
app.add_middleware(BodySizeLimitMiddleware)

DB_NEWER_MESSAGE = "Your data was created by a newer version of Works. Install the latest version of Works to open it."
DB_CORRUPT_MESSAGE = "Works cannot read its database because the file is damaged. Nothing was deleted. Restore from the latest backup to continue."
BLOCKED_MESSAGES = {"db_newer": DB_NEWER_MESSAGE, "db_corrupt": DB_CORRUPT_MESSAGE}
RECOVERY_PATHS = frozenset({"/api/recovery", "/api/recovery/restore"})  # tetap hidup di mode db_corrupt (tetap butuh token sesi)


class DbNewerGuard:
    """Mode terkunci (ASGI murni, tanpa ``BaseHTTPMiddleware`` agar stream SSE tidak melambat): database lebih baru dari aplikasi.

    Hanya ``/`` dan ``/health`` dijawab; rute lain 503 dengan kode ``db_newer``."""

    def __init__(self, asgi_app) -> None:
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        blocked = getattr(app.state, "db_blocked", None)
        open_paths = {"/", "/health"} | (RECOVERY_PATHS if blocked and blocked["code"] == "db_corrupt" else set())
        if blocked and scope["type"] == "http" and scope["path"] not in open_paths and scope["method"] != "OPTIONS":
            from fastapi.responses import JSONResponse

            response = JSONResponse(status_code=503, content={"detail": {"code": blocked["code"], "message": blocked.get("message") or BLOCKED_MESSAGES.get(blocked["code"], DB_CORRUPT_MESSAGE)}})
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


app.add_middleware(DbNewerGuard)
app.add_middleware(storage_compact.Gate)  # 36.12c2: permintaan menunggu selagi database dipadatkan; di dalam kunci akses


# Kunci akses (Fase 1b): di dalam CORS agar preflight dijawab CORS dan penolakan tetap membawa header CORS.
app.add_middleware(LocalAccessMiddleware, allowed_origins=CORS_ALLOWED_ORIGINS)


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
    expose_headers=["X-Request-ID", "X-Task-Id", "X-TTS-Truncated"],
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

    import sys

    import uvicorn

    if not configured_token() and not local_access_disabled():
        sys.exit("WORKS_API_TOKEN belum diset: backend menolak berjalan tanpa token sesi (lihat docs/PLAN.md, Fase 1b).")

    reload = os.getenv("UVICORN_RELOAD", "0") == "1"
    uvicorn.run(
        "main:app" if reload else app,  # objek langsung: string impor memuat main.py kedua kali (modul __main__ dan main); reload memang butuh string (21.7-6, G-24)
        # Selalu loopback; akses jarak jauh baru lewat listener terpisah (Fase 10), bukan lewat bind lain.
        host="127.0.0.1",
        port=int(os.getenv("PORT", "8000")),
        reload=reload,
    )
