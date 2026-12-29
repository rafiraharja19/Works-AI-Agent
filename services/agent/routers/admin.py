"""Pengaturan izin dan server MCP (Fase 4): folder yang diizinkan, log audit, dan persetujuan pemasangan server MCP.

Semua rute ini memerlukan token sesi desktop. Agent tidak punya tool untuk memanggilnya: menyetujui folder atau server MCP hanya
dapat dilakukan pengguna lewat UI/API, bukan oleh model dan bukan lewat kanal chat.
"""

import asyncio
import logging
import os
import sqlite3
import threading
from typing import Any, Literal, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field, field_validator

import folder_gate
import job_envelope
import mcp_import
import mcp_manager
import mcp_oauth
import mcp_secrets
import osv_check
import permissions
import secret_store
from store import audit, chat_data, db
from store import mcp as mcp_store

logger = logging.getLogger(__name__)
router = APIRouter()


class FolderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=1024)
    access: Literal["read", "readwrite"] = "read"
    proof: Optional[dict[str, Any]] = None


class CardConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scope: Literal["once", "session"] = "once"
    proof: Optional[dict[str, Any]] = None


class FolderCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=2000)
    access: Literal["read", "readwrite"] = "read"
    kind: Literal["allowed", "work"] = "allowed"
    conversation_id: Optional[str] = Field(default=None, max_length=64)


class FileAccessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=4096)
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    access: Literal["read", "readwrite"] = "read"


class McpServerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=32)
    transport: Literal["stdio", "http"]
    command: Optional[str] = Field(default=None, max_length=1024)
    args: list[str] = Field(default_factory=list, max_length=64)
    cwd: Optional[str] = Field(default=None, max_length=1024)
    url: Optional[str] = Field(default=None, max_length=2048)
    env_refs: dict[str, str] = Field(default_factory=dict)
    trust: Literal["read", "ask"] = "ask"
    auth: Literal["none", "oauth"] = "none"

    @field_validator("env_refs")
    @classmethod
    def _bounded_env_refs(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 32 or any(len(key) > 128 or len(ref) > 128 for key, ref in value.items()):
            raise ValueError("env_refs terlalu besar")  # 21.7-1, H-36
        return value


class McpImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    config: dict[str, Any]


class McpEnvValue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str = Field(min_length=1, max_length=secret_store.MAX_VALUE_CHARS)


def _record(*args: Any, **kwargs: Any) -> None:
    """``audit.record`` untuk aksi yang SUDAH berhasil: audit yang gagal dicatat di log dan tidak mengubah hasil menjadi galat (21.6-11, H-33)."""
    try:
        audit.record(*args, **kwargs)
    except Exception as exc:  # noqa: BLE001
        logger.warning("audit admin gagal: %s", type(exc).__name__)



@router.get("/api/permissions/folders")
async def list_folders() -> dict:
    return {"folders": await asyncio.to_thread(audit.list_folders)}


@router.post("/api/permissions/folders/prepare")
async def prepare_folder(body: FolderCheckRequest) -> dict:
    """Jalur akhir untuk ditampilkan di dialog Windows, dan apakah dialog itu perlu. Tidak mengubah apa pun."""

    def work() -> dict:
        real = chat_data.check_work_folder_path(body.path) if body.kind == "work" else body.path
        real = folder_gate.resolve(real)
        return {"path": real, "subject": audit.normalize(real), "needs_confirmation": folder_gate.needs_confirmation(body.kind, real, body.access)}

    try:
        return await asyncio.to_thread(work)
    except chat_data.WorkFolderError as exc:
        raise api_error(400, "work_folder_invalid", str(exc)) from None
    except folder_gate.GateError as exc:
        await asyncio.to_thread(_record, "work_folder" if body.kind == "work" else "allowed_folders", "admin", "denied", summary=f"folder ditolak: {exc.message}", detail={"path": body.path[:500]}, actor="user")
        raise api_error(exc.status, exc.code, exc.message) from None


@router.post("/api/permissions/folders/declined")
async def declined_folder(body: FolderCheckRequest) -> dict:
    await asyncio.to_thread(folder_gate.declined, body.kind, body.path, body.access, body.conversation_id or "")
    return {"ok": True}


def _waiting_card(pending_id: str) -> tuple[dict, str]:
    from cli_engine import live_cards
    from pending_tool_calls import load_pending_tool_call
    from resume_guard import validate_resumable_state

    card = live_cards.get(pending_id)  # kartu mesin CLI yang masih hidup: hanya di memori
    if card is not None:
        return card.approval, card.run.conversation_id
    row = load_pending_tool_call(pending_id)
    try:
        approval = validate_resumable_state(row["state"]).get("approval") if row else None
    except ValueError:
        approval = None
    if not isinstance(approval, dict):
        raise api_error(404, "card_not_found", "This card is no longer waiting.")
    return approval, row["conversation_id"]


@router.get("/api/permissions/cards/{pending_id}")
async def card_to_confirm(pending_id: str) -> dict:
    """Isi dialog Windows untuk kartu akses luar folder. Tidak mengubah apa pun."""

    def work() -> dict:
        return folder_gate.dialog_info(*_waiting_card(pending_id))

    try:
        return await asyncio.to_thread(work)
    except folder_gate.GateError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None


@router.post("/api/permissions/cards/{pending_id}/confirm")
async def confirm_card(pending_id: str, body: CardConfirmRequest) -> dict:
    def work() -> None:
        folder_gate.confirm_card(pending_id, *_waiting_card(pending_id), body.scope, body.proof)

    try:
        await asyncio.to_thread(work)
    except folder_gate.GateError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None
    return {"ok": True}


@router.post("/api/permissions/folders")
async def add_folder(body: FolderRequest) -> dict:
    try:
        real = await asyncio.to_thread(folder_gate.authorize, "allowed", body.path, body.access, body.proof)
        narrowed = body.access == "read" and any(row["path"] == audit.normalize(real) and row["access"] == "readwrite" for row in await asyncio.to_thread(audit.list_folders))
        folder = await asyncio.to_thread(audit.add_folder, real, body.access)
        if narrowed:
            await asyncio.to_thread(job_envelope.revoke, folder["path"])  # izin tulis dicabut
    except folder_gate.GateError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(_record, "allowed_folders", "admin", "approved", summary=f"izinkan folder ({body.access})", detail={"path": folder["path"]}, actor="user")
    return folder


@router.delete("/api/permissions/folders")
async def remove_folder(path: str = Query(min_length=1)) -> dict:
    removed = await asyncio.to_thread(audit.remove_folder, path)
    if not removed:
        raise api_error(404, "folder_not_found", "That folder is not on the allowed list.")
    await asyncio.to_thread(db.execute, "DELETE FROM instruction_folders WHERE path = ?", (audit.normalize(path),))  # instruksi proyek ikut mati (15.4-f)
    await asyncio.to_thread(job_envelope.revoke, path)
    await asyncio.to_thread(_record, "allowed_folders", "admin", "denied", summary="cabut izin folder", detail={"path": path}, actor="user")
    return {"removed": True}


def _file_access(path: str, conversation_id: Optional[str], access: str) -> dict:
    canonical = audit.normalize(path)
    return {
        "inside": permissions.inside_allowed(canonical, access, conversation_id),
        # 34.19c: berkas penjaga agent boleh dilihat, tidak boleh ditulis.
        "forbidden": permissions.forbidden_reason(canonical) is not None or (access == "readwrite" and permissions.is_protected(canonical)),
        # False = jalur masih lewat tautan/``..`` atau berubah sejak diselesaikan proses utama: keputusan ini bukan untuk berkas yang akan dibuka.
        "canonical": os.path.normcase(path) == canonical,
        "network": audit.is_network(canonical),  # proses utama menolak sebelum ``lstat``/``realpath`` menghubungi server
    }


@router.post("/api/permissions/file-access")
async def file_access(body: FileAccessRequest) -> dict:
    """34.18a/34.19c: keputusan saja untuk pratinjau dan simpan berkas; isi dibaca dan ditulis proses utama Electron. Tidak ada di daftar putih perangkat remote."""
    if "\x00" in body.path:
        raise api_error(400, "invalid_path", "That path is not valid.")
    return await asyncio.to_thread(_file_access, body.path, body.conversation_id, body.access)


@router.get("/api/audit")
async def get_audit(limit: int = Query(default=100, ge=1, le=500), tool: Optional[str] = Query(default=None)) -> dict:
    return {"entries": await asyncio.to_thread(audit.recent, limit, tool)}


class DesktopActionRequest(BaseModel):
    """Catatan aksi desktop (34.7b): whitelist tetap, tanpa command line, tanpa judul halaman. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    tool: Literal["local_app:stop"]
    process: str = Field(min_length=1, max_length=64, pattern=r"^[^\x00-\x1f\x7f]+$")
    port: int = Field(ge=1, le=65535)
    result: Literal["stopped", "refused", "failed"]


@router.post("/api/audit/desktop-action")
async def post_desktop_action(body: DesktopActionRequest) -> dict:
    """Satu baris audit untuk Stop aplikasi lokal (34.7b). Hanya dipanggil proses main desktop; tidak ada tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh.
    Siapa pun yang memegang token sesi lokal dapat menulis entri ini (pemalsuan entri audit): dicatat sebagai risiko di docs/status/fase-34-7b-local-apps.md."""
    entry_id = await asyncio.to_thread(
        audit.record, body.tool, "admin", "executed" if body.result == "stopped" else "denied",
        summary=f"stop {body.process} di port {body.port}: {body.result}",
        detail={"process": body.process, "port": body.port, "result": body.result}, actor="user",
    )
    return {"id": entry_id}


class CodeRunRequest(BaseModel):
    """Catatan Run code block (34.11): hanya metadata. Isi kode TIDAK dikirim; hanya hash-nya. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    language: Literal["python", "javascript", "powershell", "bash", "cmd"]
    interpreter: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._ -]+$")
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    result: Literal["allowed", "denied", "always_allowed", "preapproved", "failed"]


@router.post("/api/audit/code-run")
async def post_code_run(body: CodeRunRequest) -> dict:
    """Satu baris audit untuk keputusan kartu izin Run code block (34.11). Hanya dari proses main desktop; bukan tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh."""
    entry_id = await asyncio.to_thread(
        audit.record, "code_run", "admin", "denied" if body.result == "denied" else "executed",
        summary=f"run {body.language} dengan {body.interpreter}: {body.result}",
        detail={"language": body.language, "interpreter": body.interpreter, "sha256": body.sha256, "result": body.result}, actor="user",
    )
    return {"id": entry_id}


class BookmarkImportAuditRequest(BaseModel):
    """Catatan impor bookmark (34.10): hanya jumlah. URL, judul, nama folder dan nama berkas TIDAK dikirim. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    action: Literal["import", "delete", "cancel", "rejected"]
    imported: int = Field(default=0, ge=0, le=5000)
    skipped: int = Field(default=0, ge=0, le=1_000_000)


@router.post("/api/audit/bookmark-import")
async def post_bookmark_import(body: BookmarkImportAuditRequest) -> dict:
    """Satu baris audit untuk impor/hapus bookmark (34.10). Hanya dari proses main desktop; bukan tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh."""
    entry_id = await asyncio.to_thread(
        audit.record, "bookmark_import", "admin", "denied" if body.action in ("cancel", "rejected") else "executed",
        summary=f"bookmark {body.action}: {body.imported} terimpor, {body.skipped} dilewati",
        detail={"action": body.action, "imported": body.imported, "skipped": body.skipped}, actor="user",
    )
    return {"id": entry_id}


class CookieImportAuditRequest(BaseModel):
    """Catatan impor cookie (34.14): hanya jumlah. Nilai, nama cookie, domain dan nama berkas TIDAK dikirim. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    action: Literal["import", "delete", "cancel", "rejected"]
    imported: int = Field(default=0, ge=0, le=5000)
    skipped: int = Field(default=0, ge=0, le=1_000_000)
    failed: int = Field(default=0, ge=0, le=5000)
    domains: int = Field(default=0, ge=0, le=200)


@router.post("/api/audit/cookie-import")
async def post_cookie_import(body: CookieImportAuditRequest) -> dict:
    """Satu baris audit untuk impor/hapus cookie (34.14). Hanya dari proses main desktop; bukan tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh."""
    entry_id = await asyncio.to_thread(
        audit.record, "cookie_import", "admin", "denied" if body.action in ("cancel", "rejected") else "executed",
        summary=f"cookie {body.action}: {body.imported} cookie, {body.domains} domain, {body.skipped} dilewati, {body.failed} gagal",
        detail={"action": body.action, "imported": body.imported, "skipped": body.skipped, "failed": body.failed, "domains": body.domains}, actor="user",
    )
    return {"id": entry_id}


class HistoryImportAuditRequest(BaseModel):
    """Catatan impor riwayat dari profil browser (34.14d): hanya jumlah. URL, judul, nama profil tidak dikirim. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    action: Literal["import", "delete", "cancel", "rejected"]
    imported: int = Field(default=0, ge=0, le=2000)
    skipped: int = Field(default=0, ge=0, le=1_000_000)


@router.post("/api/audit/history-import")
async def post_history_import(body: HistoryImportAuditRequest) -> dict:
    """Satu baris audit untuk impor/hapus riwayat (34.14d). Hanya dari proses main desktop; bukan tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh."""
    entry_id = await asyncio.to_thread(
        audit.record, "history_import", "admin", "denied" if body.action in ("cancel", "rejected") else "executed",
        summary=f"riwayat {body.action}: {body.imported} terimpor, {body.skipped} dilewati",
        detail={"action": body.action, "imported": body.imported, "skipped": body.skipped}, actor="user",
    )
    return {"id": entry_id}


class BrowserProfileAuditRequest(BaseModel):
    """Catatan pemindaian/snapshot profil browser (34.14b): hanya browser, kategori dan jumlah berkas. Path, nama profil dan isi TIDAK dikirim. Field tak dikenal ditolak."""

    model_config = ConfigDict(extra="forbid")
    action: Literal["snapshot", "denied", "locked", "rejected", "failed"]
    browser: Literal["chrome", "edge", "firefox"]
    category: Literal["bookmarks", "history", "cookies"]
    files: int = Field(default=0, ge=0, le=8)


@router.post("/api/audit/browser-import")
async def post_browser_import(body: BrowserProfileAuditRequest) -> dict:
    """Satu baris audit untuk snapshot profil browser (34.14b). Hanya dari proses main desktop; bukan tool agent dan tidak ada di ``ALLOWED`` akses jarak jauh."""
    entry_id = await asyncio.to_thread(
        audit.record, "browser_import", "admin", "executed" if body.action == "snapshot" else "denied",
        summary=f"profil {body.browser} {body.category} {body.action}: {body.files} berkas",
        detail={"action": body.action, "browser": body.browser, "category": body.category, "files": body.files}, actor="user",
    )
    return {"id": entry_id}


@router.get("/api/mcp/servers")
async def list_mcp_servers() -> dict:
    servers = await asyncio.to_thread(mcp_store.list_servers)
    runtime = {item["id"]: item for item in mcp_manager.manager.status()}
    return {"servers": [{**server, "runtime": runtime.get(server["id"]), "oauth": _oauth_view(server), "manifest": mcp_secrets.manifest(server)} for server in servers]}


def _oauth_view(server: dict) -> Optional[dict]:
    """Status masuk OAuth untuk UI (tanpa token). `authorization_url` hanya untuk tautan cadangan saat browser tidak terbuka sendiri."""
    if server.get("auth") != "oauth":
        return None
    flow = mcp_oauth.current(server["id"])
    waiting = flow is not None and not flow.expired and not flow.result.done()
    return {"signed_in": mcp_oauth.has_tokens(server["id"]), "waiting": waiting, "authorization_url": flow.authorization_url if waiting else None}


@router.post("/api/mcp/servers", status_code=201)
async def add_mcp_server(body: McpServerRequest) -> dict:
    """Daftarkan server (status ``pending``): belum dijalankan sampai disetujui lewat ``/approve``."""
    try:
        server = await asyncio.to_thread(
            mcp_store.add_server, body.id, body.transport, command=body.command, args=body.args, cwd=body.cwd, url=body.url, env_refs=body.env_refs, trust=body.trust, auth=body.auth
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except sqlite3.IntegrityError:  # hanya id ganda yang berarti konflik; galat lain tidak disamarkan (H-36)
        raise api_error(409, "mcp_server_exists", "A server with that id already exists.") from None
    return server


@router.post("/api/mcp/import")
async def import_mcp_config(body: McpImportRequest) -> dict:
    """Impor ``claude_desktop_config.json`` / ``.mcp.json`` (19.2): setiap server didaftarkan ``pending`` dan belum dijalankan; nilai env literal dibuang dan tidak dikembalikan."""
    try:
        return await asyncio.to_thread(mcp_import.import_config, body.config)
    except mcp_import.McpImportError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None


def _queued_catalog_mcp(server_id: str) -> Optional[dict]:
    """Definisi ``mcp.json`` item katalog yang sedang ``queued`` (hash dicocokkan dengan ``tree_hash``, 26c.2)."""
    if not mcp_store.valid_id(server_id):
        return None
    import json

    import catalog_import
    import curated_catalog
    from store import catalog

    item = catalog.latest("mcp", server_id)
    if item is None or item.get("review_status") != "queued":
        return None
    try:
        definition = json.loads((catalog_import.cache_dir(item["id"]) / catalog_import.MCP_DEFINITION).read_text(encoding="utf-8"))
        rebuilt = {**definition, "kind": "mcp", "requires": {"env": (definition.get("requires") or {}).get("env", [])}}
    except (OSError, ValueError, AttributeError, catalog_import.CatalogError):
        return None
    if curated_catalog.manifest_hash(rebuilt) != item["tree_hash"]:
        return None
    return definition


def _advisory_check(server_id: str, *, allow_queued: bool = False) -> dict:
    """Cek OSV untuk server ini (22.6-a) dan catat ke ``audit_log``. 404 bila tidak ada; ``skipped`` tanpa jaringan bila bukan npx/uvx.

    ``allow_queued=True`` (rute ``/advisory``) juga menerima item katalog MCP yang sedang ``queued`` (hash diverifikasi) untuk pratinjau kartu Connect (26c.2)."""
    target = mcp_store.get(server_id)
    if target is None and allow_queued:
        target = _queued_catalog_mcp(server_id)
    if target is None:
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    result = osv_check.check(target.get("command"), target.get("args") or []) if target["transport"] == "stdio" else osv_check.check(None, [])
    _record(f"mcp:{server_id}", "admin", osv_check.audit_decision(result), summary=osv_check.audit_summary(result), detail=osv_check.audit_detail(result), actor="user")
    return result


@router.post("/api/mcp/servers/{server_id}/advisory")
async def check_mcp_advisory(server_id: str) -> dict:
    """Hasil cek advisori untuk kartu izin pasang: ``status`` clean | advisories | malware | unchecked | skipped."""
    return await asyncio.to_thread(_advisory_check, server_id, allow_queued=True)


@router.post("/api/mcp/servers/{server_id}/approve")
async def approve_mcp_server(server_id: str) -> dict:
    advisory = await asyncio.to_thread(_advisory_check, server_id)
    if advisory["status"] == "malware":  # K-13: MAL- selalu menolak
        raise api_error(409, "package_malware", "This package version is reported as malware, so Works did not install it.")
    if not await asyncio.to_thread(mcp_store.set_status, server_id, "approved"):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "approved", summary="setujui pemasangan server MCP", detail={"osv": advisory["status"]}, actor="user")
    connected = await asyncio.to_thread(mcp_manager.manager.connect, server_id)
    return {"id": server_id, "status": "approved", "connected": connected}


@router.post("/api/mcp/servers/{server_id}/deny")
async def deny_mcp_server(server_id: str) -> dict:
    await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    if not await asyncio.to_thread(mcp_store.set_status, server_id, "denied"):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "denied", summary="tolak server MCP", actor="user")
    return {"id": server_id, "status": "denied"}


@router.put("/api/mcp/servers/{server_id}/env/{variable}")
async def put_mcp_env(server_id: str, variable: str, body: McpEnvValue) -> dict:
    """Simpan nilai satu variabel env milik server ini di brankas (tidak pernah dikembalikan; hanya status terisi/belum)."""
    try:
        env = await asyncio.to_thread(mcp_secrets.set_value, server_id, variable, body.value)
    except LookupError:
        raise api_error(404, "mcp_server_not_found", "Server not found.") from None
    except (ValueError, secret_store.SecretError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "approved", summary=f"isi env {variable} server MCP", detail={"variable": variable}, actor="user")  # tanpa nilai
    reconnected = False
    server = await asyncio.to_thread(mcp_store.get, server_id)
    if server and server["status"] == "approved":  # nilai baru hanya terbaca saat proses dimulai
        reconnected = await asyncio.to_thread(mcp_manager.manager.connect, server_id)
    return {"env": env, "reconnected": reconnected}


@router.delete("/api/mcp/servers/{server_id}/env/{variable}")
async def delete_mcp_env(server_id: str, variable: str) -> dict:
    """Cabut nilai env milik server ini (brankas dan pemetaan); server yang berjalan disambung ulang tanpa nilai itu."""
    try:
        removed = await asyncio.to_thread(mcp_secrets.clear_value, server_id, variable)
    except LookupError:
        raise api_error(404, "mcp_server_not_found", "Server not found.") from None
    except (ValueError, secret_store.SecretError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    if not removed:
        raise api_error(404, "mcp_env_not_found", "That server has no stored value for this variable.")
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "denied", summary=f"cabut env {variable} server MCP", detail={"variable": variable}, actor="user")
    server = await asyncio.to_thread(mcp_store.get, server_id)
    if server and server["status"] == "approved":
        await asyncio.to_thread(mcp_manager.manager.connect, server_id)
    return {"removed": True}


@router.delete("/api/mcp/servers/{server_id}")
async def delete_mcp_server(server_id: str) -> dict:
    await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    existing = await asyncio.to_thread(mcp_store.get, server_id)
    if existing is None:
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    failed = []
    for name in mcp_secrets.per_server_secret_names(server_id, existing.get("env_refs")):  # rahasia dulu, tiap item dicoba sendiri (21.6-11, H-34)
        try:
            await asyncio.to_thread(secret_store.delete, name)
        except Exception as exc:  # noqa: BLE001
            logger.warning("rahasia server MCP tidak bisa dihapus: %s", type(exc).__name__)
            failed.append(name)
    if failed:  # baris dibiarkan supaya penghapusan bisa diulang dan tidak ada rahasia yatim tanpa pemilik
        raise api_error(500, "mcp_secret_cleanup_failed", "Some stored values could not be removed. The server was kept; try again.")
    if not await asyncio.to_thread(mcp_store.delete, server_id):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(mcp_oauth.forget, server_id)
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "denied", summary="hapus server MCP", actor="user")
    return {"removed": True}


@router.post("/api/mcp/servers/{server_id}/oauth/start")
async def start_mcp_oauth(server_id: str, request: Request) -> dict:
    """Mulai masuk (sign in) ke server MCP OAuth: membuka browser sistem; hasilnya dibaca lewat `GET /api/mcp/servers`."""
    server = await asyncio.to_thread(mcp_store.get, server_id)
    if server is None:
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    if server.get("auth") != "oauth":
        raise api_error(400, "mcp_not_oauth", "This server does not use OAuth.")
    if server["status"] != "approved":
        raise api_error(409, "mcp_not_approved", "Approve the server before signing in.")
    try:
        flow = mcp_oauth.begin(server_id)
    except mcp_oauth.OAuthError as exc:
        raise api_error(409, "mcp_oauth_waiting", str(exc)) from None
    redirect_uri = str(request.base_url).rstrip("/") + mcp_oauth.CALLBACK_PATH

    def run() -> None:
        try:
            mcp_manager.manager.connect(server_id, flow=flow, redirect_uri=redirect_uri)
        except Exception as exc:  # noqa: BLE001 - thread latar: catat tipe galat, jangan hilang diam-diam (21.7-6, H-35)
            logger.warning("masuk OAuth server MCP gagal: %s", type(exc).__name__)
        finally:
            mcp_oauth.finish(server_id)

    threading.Thread(target=run, name=f"mcp-oauth-{server_id}", daemon=True).start()
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "approved", summary="mulai masuk OAuth server MCP", actor="user")
    return {"status": "started"}


@router.delete("/api/mcp/servers/{server_id}/oauth")
async def sign_out_mcp_oauth(server_id: str) -> dict:
    """Keluar: putuskan server dan hapus token serta data klien OAuth-nya."""
    if await asyncio.to_thread(mcp_store.get, server_id) is None:
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    await asyncio.to_thread(mcp_oauth.forget, server_id)
    await asyncio.to_thread(mcp_oauth.finish, server_id)
    await asyncio.to_thread(_record, f"mcp:{server_id}", "admin", "denied", summary="keluar dari OAuth server MCP", actor="user")
    return {"signed_out": True}


_PAGE = "<!doctype html><meta charset=utf-8><title>Works</title><body style=\"font-family:system-ui;margin:3rem\"><h1>{title}</h1><p>{text}</p></body>"


@router.get("/api/mcp/oauth/callback", response_class=HTMLResponse)
async def mcp_oauth_callback(code: Optional[str] = Query(default=None, max_length=4096), state: Optional[str] = Query(default=None, max_length=512), error: Optional[str] = Query(default=None, max_length=200)) -> HTMLResponse:
    """Tujuan pengalihan browser setelah login. Terbuka tanpa token sesi (browser tidak punya), tetapi hanya diterima bila `state` cocok
    dengan alur yang sedang menunggu; teks halaman statis (tidak memantulkan parameter apa pun)."""
    headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
    server_id = await asyncio.to_thread(mcp_oauth.deliver, code, state, error)
    if server_id is None:
        return HTMLResponse(_PAGE.format(title="Sign-in not recognized", text="Nothing is waiting for this sign-in. Start it again from Works."), status_code=400, headers=headers)
    return HTMLResponse(_PAGE.format(title="Signed in", text="You can close this tab and return to Works."), headers=headers)
