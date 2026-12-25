"""Klien MCP (Fase 4): stdio dan Streamable HTTP lewat SDK resmi ``mcp``.

* Hanya server berstatus ``approved`` (persetujuan pemasangan oleh pengguna) yang dijalankan. Server stdio = eksekusi kode lokal:
  prosesnya mendapat environment minimal ditambah variabel yang dirujuk eksplisit lewat ``env_refs`` (``env:NAMA``).
* Tool dinamai ``<server>__<tool>`` (karakter selain huruf/angka/garis bawah diganti ``_``) agar tidak bentrok.
* Tool hanya-baca (``readOnlyHint``) dari server ber-``trust=read`` berjalan otomatis; selainnya lewat kartu persetujuan
  (``mcp_call`` di ``tools_local.run_approval``). Hasil selalu ditandai data tidak tepercaya.
* Loop agent bersifat sinkron (berjalan di thread), sedangkan SDK async: manager memiliki satu event loop di thread sendiri, dan
  tiap server hidup di task-nya sendiri (konteks anyio harus dibuka dan ditutup di task yang sama).
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import threading
from dataclasses import dataclass, field
from typing import AbstractSet, Any, Optional

import approval_policy
import browser_control
import executor
import mcp_pin
import run_context
import secret_patterns
import untrusted
import vault
from secret_redaction import redact_values
from providers.tools import FunctionDeclaration, Tool
from store import mcp as mcp_store

logger = logging.getLogger(__name__)

CONNECT_TIMEOUT_SECONDS = 30.0
CALL_TIMEOUT_SECONDS = 60.0
MAX_RESULT_CHARS = 20_000
MAX_TOOLS_PER_SERVER = 50
PING_TIMEOUT_SECONDS = 3.0
LAZY_THRESHOLD = 40  # tool MCP tersedia > ambang ini: model hanya melihat tiga tool katalog (15.8-b), bukan puluhan deklarasi
META_TOOL_NAMES = frozenset({"tool_search", "tool_describe", "dispatch_action"})
MAX_SEARCH_RESULTS = 10

# AB-03-18: padanan Indonesia -> kata yang lazim di nama/deskripsi tool (Inggris), agar "cari berkas" menemukan search_files.
_SEARCH_SYNONYMS = {
    "cari": ("search", "find", "lookup"), "carikan": ("search", "find"), "temukan": ("find", "search"),
    "baca": ("read", "get", "fetch"), "bacakan": ("read",), "buka": ("open", "read"),
    "tulis": ("write", "create", "save"), "buat": ("create", "make"), "simpan": ("save", "write", "store"),
    "hapus": ("delete", "remove"), "ubah": ("update", "edit", "modify"), "ganti": ("update", "replace"),
    "kirim": ("send", "post"), "daftar": ("list",), "berkas": ("file", "files"), "folder": ("directory", "dir"),
    "direktori": ("directory", "dir"), "pesan": ("message", "send"), "surel": ("email", "mail"), "email": ("mail",),
    "jadwal": ("calendar", "schedule", "event"), "kalender": ("calendar", "event"), "tugas": ("task", "issue", "todo"),
    "basis": ("database", "db"), "data": ("database", "record"), "unduh": ("download", "fetch"), "gambar": ("image", "picture"),
}


def expand_search_tokens(raw: list[str]) -> list[str]:
    """Kata pencarian + padanan; token sangat pendek dibuang, hasil unik dan dibatasi."""
    tokens: list[str] = []
    for token in raw:
        if len(token) <= 1:
            continue
        tokens.append(token)
        tokens.extend(_SEARCH_SYNONYMS.get(token, ()))
    return list(dict.fromkeys(tokens))[:24]
_NAME_SAFE = re.compile(r"[^A-Za-z0-9_]")
_SECRETISH_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSW|CRED|AUTH|COOKIE|PRIVATE", re.IGNORECASE)


@dataclass
class _Connection:
    server: dict[str, Any]
    client: Any = None
    tools: list[Any] = field(default_factory=list)
    task: Optional[asyncio.Task] = None
    ready: Optional[asyncio.Event] = None
    stop: Optional[asyncio.Event] = None
    error: Optional[str] = None
    warnings: list[str] = field(default_factory=list)  # ref env yang hilang dsb.; server tetap jalan
    flow: Any = None  # mcp_oauth.Flow saat masuk interaktif (satu-satunya keadaan yang boleh membuka browser)
    redirect_uri: Optional[str] = None


def _stdio_env(server: dict[str, Any]) -> tuple[dict[str, str], list[tuple[str, str]]]:
    """Nilai env yang dirujuk server stdio dan daftar ``(nama, ref)`` yang tidak ketemu. Ref ke rahasia Works tidak pernah diselesaikan."""
    from provider_router import resolve_secret

    values: dict[str, str] = {}
    missing: list[tuple[str, str]] = []
    for name, ref in (server.get("env_refs") or {}).items():
        if secret_patterns.denied_ref_reason(ref):
            continue
        value = resolve_secret(ref)
        if value is None:
            missing.append((name, ref))
        else:
            values[name] = value
    return values, missing


def missing_env(server: dict[str, Any]) -> list[str]:
    """Nama env server stdio yang belum punya nilai. Hanya nama, tidak pernah nilai atau ref."""
    if server.get("transport") != "stdio":
        return []
    return [name for name, _ in _stdio_env(server)[1]]


def _redaction_values(server: dict[str, Any]) -> list[str]:
    """Nilai yang tidak boleh kembali ke model: env milik server ini dan rahasia aplikasi."""
    import secret_store

    values: list[Optional[str]] = []
    if server.get("transport") == "stdio":
        refs = server.get("env_refs") or {}
        # Hanya nilai yang berupa rahasia (nama mengandung KEY/TOKEN/... atau ref ``secret:``); konfigurasi biasa (path, URL) tetap terbaca.
        values = [value for name, value in _stdio_env(server)[0].items() if _SECRETISH_NAME.search(name) or str(refs.get(name, "")).startswith("secret:")]
    for name in secret_store.KNOWN_SECRETS:
        values.append(secret_store.resolve_env(name.upper()))  # GUI lebih dulu, lalu .env/lingkungan; tidak pernah melempar
    return secret_patterns.secret_values_in(values) + secret_patterns.secret_values_in(vault.secret_values(), minimum=4)  # nilai brankas tidak boleh kembali dari server mana pun


def _redact_result(result: dict[str, Any], values: list[str]) -> dict[str, Any]:
    """Samarkan nilai env server (dan rahasia Works) yang ikut dikembalikan server; gambar tidak disentuh."""
    if not values:
        return result
    out = dict(result)
    if isinstance(out.get("content"), str):
        out["content"] = redact_values(out["content"], values)
    if "structured" in out:
        import json

        dumped = json.dumps(out["structured"], ensure_ascii=False, default=str)
        redacted = redact_values(dumped, values)
        if redacted != dumped:  # hanya ubah bila ada yang disamarkan; selain itu bentuk aslinya utuh
            try:
                out["structured"] = json.loads(redacted)
            except ValueError:
                out["structured"] = redacted
    return out


def _is_oauth_failure(exc: BaseException) -> bool:
    """Galat sign-in (juga yang terbungkus ExceptionGroup oleh anyio): perlu masuk lagi, bukan server rusak."""
    import mcp_oauth

    if isinstance(exc, mcp_oauth.OAuthError):
        return True
    return any(_is_oauth_failure(inner) for inner in getattr(exc, "exceptions", ()) or ())


class _OAuthTransport:
    """Transport Streamable HTTP dengan penyedia OAuth; klien httpx ditutup bersama koneksinya."""

    def __init__(self, url: str, provider: Any) -> None:
        self._url, self._provider = url, provider
        self._http: Any = None
        self._inner: Any = None

    async def __aenter__(self):  # noqa: ANN204
        import httpx2
        from mcp.client.streamable_http import streamable_http_client

        self._http = httpx2.AsyncClient(auth=self._provider, timeout=30.0)
        await self._http.__aenter__()
        try:
            self._inner = streamable_http_client(self._url, http_client=self._http)
            return await self._inner.__aenter__()
        except BaseException:
            await self._http.__aexit__(None, None, None)
            raise

    async def __aexit__(self, *exc_info):  # noqa: ANN002, ANN204
        try:
            if self._inner is not None:
                await self._inner.__aexit__(*exc_info)
        finally:
            if self._http is not None:
                await self._http.__aexit__(*exc_info)


def _declared_name(server_id: str, tool_name: str, taken: set[str]) -> str:
    base = _NAME_SAFE.sub("_", f"{server_id}__{tool_name}")[:60]
    name, counter = base, 1
    while name in taken:
        counter += 1
        name = f"{base}_{counter}"
    taken.add(name)
    return name


MAX_IMAGES = 4
MAX_IMAGE_BYTES = 3_000_000  # setelah decode; screenshot layar penuh jauh di bawah ini
IMAGE_MIME_TYPES = frozenset({"image/png", "image/jpeg", "image/webp", "image/gif"})


def _image_part(block: Any) -> Optional[dict[str, Any]]:
    """Part inline netral dari blok gambar MCP, atau None bila formatnya tidak dikenal, bukan base64 sah, atau terlalu besar."""
    import base64
    import binascii

    data = getattr(block, "data", None)
    mime = str(getattr(block, "mimeType", None) or getattr(block, "mime_type", None) or "").lower()
    if not isinstance(data, str) or mime not in IMAGE_MIME_TYPES or len(data) * 3 // 4 > MAX_IMAGE_BYTES + 3:
        return None
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        return None
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        return None
    return {"type": "inline", "mime_type": mime, "data": data}


def _result_to_dict(result: Any) -> dict[str, Any]:
    texts, other, images, omitted = [], 0, [], 0
    for block in getattr(result, "content", None) or []:
        text = getattr(block, "text", None)
        if isinstance(text, str):
            texts.append(text)
        elif getattr(block, "type", None) == "image":
            part = _image_part(block) if len(images) < MAX_IMAGES else None
            if part:
                images.append(part)
            else:
                omitted += 1
        else:
            other += 1
    content = "\n".join(texts)
    out: dict[str, Any] = {"is_error": bool(getattr(result, "is_error", False)), "content": content[:MAX_RESULT_CHARS], "truncated": len(content) > MAX_RESULT_CHARS}
    structured = getattr(result, "structured_content", None)
    if structured is not None:
        out["structured"] = structured
    if other:
        out["non_text_blocks"] = other
    if images:
        # Kunci internal: loop agent memindahkannya ke part multimodal dan membuangnya dari hasil tool (tidak disimpan/dikirim ke UI).
        out["__images__"] = images
        out["images_attached"] = len(images)
    if omitted:
        out["images_omitted"] = omitted
    return out


class McpManager:
    def __init__(self) -> None:
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.RLock()
        self._connections: dict[str, _Connection] = {}
        self._registry: dict[str, tuple[str, str]] = {}  # nama terdeklarasi -> (server_id, nama tool asli)
        self._read_only: dict[str, bool] = {}

    # --- thread/loop -----------------------------------------------------------------------------------------------

    def _ensure_loop(self) -> asyncio.AbstractEventLoop:
        with self._lock:
            if self._loop is None or self._loop.is_closed():
                loop = asyncio.new_event_loop()
                ready = threading.Event()

                def run() -> None:
                    asyncio.set_event_loop(loop)
                    loop.call_soon(ready.set)
                    loop.run_forever()

                self._thread = threading.Thread(target=run, name="mcp-loop", daemon=True)
                self._thread.start()
                ready.wait(5)
                self._loop = loop
            return self._loop

    def _submit(self, coro, timeout: float):
        return asyncio.run_coroutine_threadsafe(coro, self._ensure_loop()).result(timeout)

    # --- koneksi ---------------------------------------------------------------------------------------------------

    def _client_for(self, server: dict[str, Any], connection: Optional[_Connection] = None):
        from mcp.client.client import Client
        from mcp.client.stdio import StdioServerParameters

        if server["transport"] == "http":
            if server.get("auth") == "oauth":
                import mcp_oauth

                provider = mcp_oauth.build_provider(server, (connection.redirect_uri if connection else None) or "http://127.0.0.1/", connection.flow if connection else None)
                return Client(_OAuthTransport(server["url"], provider))
            return Client(server["url"])
        extra, _ = _stdio_env(server)
        args = list(server.get("args") or [])
        if server.get("id") == browser_control.SERVER_ID:  # browser Works berjalan: menempel lewat CDP (tidak mengubah argumen yang di-pin)
            args = browser_control.extra_args(args)
        params = StdioServerParameters(command=server["command"], args=args, env=executor.minimal_env(extra), cwd=server.get("cwd") or None)
        return Client(params)

    async def _serve(self, connection: _Connection) -> None:
        try:
            if connection.server["transport"] == "stdio":
                denied = secret_patterns.denied_env_refs(connection.server.get("env_refs"))
                if denied:  # baris lama atau diubah langsung di DB: server tidak dijalankan sama sekali
                    connection.error = "env_denied"
                    connection.warnings = [f"{name}: {reason}" for name, reason in sorted(denied.items())]
                    return
                _, missing = _stdio_env(connection.server)
                connection.warnings = [f"{name}: no value found for {ref}" for name, ref in missing]
            server = connection.server
            current = mcp_pin.canonical_command(server["transport"], server.get("command"), server.get("url"), server.get("args") or [])
            if server.get("pinned_command") is None:  # disetujui sebelum ada pin: pin saat sambungan pertama
                mcp_store.pin_command(server["id"], current, mcp_pin.pinned_version(server.get("command"), server.get("args") or []))
            elif server["pinned_command"] != current:
                mcp_store.set_reapproval(server["id"], True)
                connection.error = "command_changed"
                connection.warnings.append("The command or arguments changed since you approved this server; approve it again to run it.")
                return
            async with self._client_for(connection.server, connection) as client:
                connection.client = client
                listing = await client.list_tools()
                connection.tools = list(listing.tools)[:MAX_TOOLS_PER_SERVER]
                digest = mcp_pin.tools_hash(connection.tools)
                if server.get("tools_hash") is None:
                    mcp_store.pin_tools(server["id"], digest)
                elif server["tools_hash"] != digest:  # tool ditambah/dihapus/deskripsinya berubah: tidak ditawarkan sebelum disetujui lagi
                    mcp_store.set_reapproval(server["id"], True)
                    connection.error = "tools_changed"
                    connection.warnings.append("The tools this server offers changed since you approved it; approve it again to use them.")
                    connection.tools = []
                    return
                if server.get("reapproval"):  # kembali ke yang disetujui
                    mcp_store.set_reapproval(server["id"], False)
                connection.ready.set()  # type: ignore[union-attr]
                await connection.stop.wait()  # type: ignore[union-attr]
        except Exception as exc:  # noqa: BLE001 - server rusak tidak boleh menjatuhkan aplikasi
            if connection.error is None:  # jangan timpa alasan penolakan yang sudah ditetapkan (mis. tools_changed) bila teardown stdio melempar ExceptionGroup
                connection.error = "needs_sign_in" if _is_oauth_failure(exc) else type(exc).__name__
                logger.warning("server MCP %s gagal: %s", connection.server["id"], connection.error)
        finally:
            connection.client = None
            connection.ready.set()  # type: ignore[union-attr]

    async def _connect(self, server: dict[str, Any], flow: Any = None, redirect_uri: Optional[str] = None, timeout: float = CONNECT_TIMEOUT_SECONDS) -> _Connection:
        connection = _Connection(server=server, ready=asyncio.Event(), stop=asyncio.Event(), flow=flow, redirect_uri=redirect_uri)
        connection.task = asyncio.create_task(self._serve(connection))
        try:
            await asyncio.wait_for(connection.ready.wait(), timeout)
        except TimeoutError:
            connection.error = "timeout"
            connection.stop.set()
        return connection

    def connect(self, server_id: str, *, flow: Any = None, redirect_uri: Optional[str] = None) -> bool:
        """Jalankan satu server yang sudah ``approved``. False bila tidak disetujui atau gagal tersambung.

        Server OAuth tanpa token tersimpan TIDAK dihubungi dan tidak membuka browser (status "needs_sign_in") kecuali ada `flow`
        (masuk interaktif dari tombol Sign in).
        """
        server = mcp_store.get(server_id)
        if server is None or server["status"] != "approved":
            return False
        self.disconnect(server_id)
        if server.get("auth") == "oauth" and flow is None:
            import mcp_oauth

            if not mcp_oauth.has_tokens(server_id):
                with self._lock:
                    self._connections[server_id] = _Connection(server=server, error="needs_sign_in")
                return False
        timeout = CONNECT_TIMEOUT_SECONDS
        if flow is not None:
            import mcp_oauth

            timeout = mcp_oauth.FLOW_TIMEOUT_SECONDS + CONNECT_TIMEOUT_SECONDS
        try:
            connection = self._submit(self._connect(server, flow, redirect_uri, timeout), timeout + 5)
        except Exception as exc:  # noqa: BLE001
            logger.warning("tidak dapat menyambung server MCP %s: %s", server_id, type(exc).__name__)
            return False
        with self._lock:
            self._connections[server_id] = connection
            self._rebuild_registry()
        return connection.client is not None

    def disconnect(self, server_id: str) -> None:
        with self._lock:
            connection = self._connections.pop(server_id, None)
            self._rebuild_registry()
        if connection is None:
            return
        loop = self._loop

        async def stop() -> None:
            connection.stop.set()  # type: ignore[union-attr]
            if connection.task is not None:
                await asyncio.wait_for(asyncio.shield(connection.task), 10)

        if loop is not None and not loop.is_closed():
            try:
                self._submit(stop(), 15)
            except Exception as exc:  # noqa: BLE001
                logger.warning("gagal menutup server MCP %s: %s", server_id, type(exc).__name__)

    def connect_approved(self) -> dict[str, bool]:
        return {server["id"]: self.connect(server["id"]) for server in mcp_store.list_servers("approved")}

    def shutdown(self) -> None:
        for server_id in list(self._connections):
            self.disconnect(server_id)
        loop = self._loop
        if loop is not None and not loop.is_closed():
            loop.call_soon_threadsafe(loop.stop)

    # --- registri tool ---------------------------------------------------------------------------------------------

    def _rebuild_registry(self) -> None:
        taken: set[str] = set()
        registry: dict[str, tuple[str, str]] = {}
        read_only: dict[str, bool] = {}
        for server_id, connection in sorted(self._connections.items()):
            if connection.client is None:
                continue
            trusted = connection.server.get("trust") == "read"
            import curated_catalog  # impor malas: modul katalog memuat banyak modul lain

            reviewed = curated_catalog.reviewed_read_tools(connection.server)  # server dari katalog: daftar baca yang ditinjau, bukan anotasi server (20.2)
            for tool in connection.tools:
                declared = _declared_name(server_id, tool.name, taken)
                registry[declared] = (server_id, tool.name)
                annotations = getattr(tool, "annotations", None)
                if reviewed is not None:
                    read_only[declared] = bool(trusted and tool.name in reviewed)
                else:
                    read_only[declared] = bool(trusted and getattr(annotations, "read_only_hint", False))
        self._registry, self._read_only = registry, read_only

    def lazy_threshold(self) -> int:
        try:
            return max(int(os.getenv("WORKS_LAZY_TOOLS_THRESHOLD", "")), 1)
        except ValueError:
            return LAZY_THRESHOLD

    def lazy(self) -> bool:
        """Katalog tool malas (15.8-b): aktif bila tool MCP yang tersedia melebihi ambang."""
        with self._lock:
            return len(self._registry) > self.lazy_threshold()

    def tool(self, *, allowed_mcp: Optional[AbstractSet[str]] = None) -> Optional[Tool]:
        """Yang ditawarkan ke model: semua tool server (``full_tool``), atau tiga tool katalog bila terlalu banyak (``lazy``)."""
        if allowed_mcp is not None:
            return self.tool_for_policy(allowed_mcp)
        return META_TOOL if self.lazy() else self.full_tool()

    def tool_for_policy(self, allowed_mcp: AbstractSet[str]) -> Optional[Tool]:
        """``Tool`` MCP yang disaring ketat oleh ``EffectiveBotPolicy.allowed_mcp`` (server ID atau nama deklarasi)."""
        if not allowed_mcp:
            return None
        with self._lock:
            declarations = []
            for declared, (server_id, tool_name) in self._registry.items():
                if server_id not in allowed_mcp and declared not in allowed_mcp:
                    continue
                connection = self._connections[server_id]
                original = next((t for t in connection.tools if t.name == tool_name), None)
                if original is None:
                    continue
                description = f"[MCP:{server_id}] {(getattr(original, 'description', None) or '')}".strip()
                schema = getattr(original, "input_schema", None) or {"type": "object", "properties": {}}
                declarations.append(FunctionDeclaration(name=declared, description=description[:1000], parameters=schema))
        if not declarations:
            return None
        return META_TOOL if len(declarations) > self.lazy_threshold() else Tool(function_declarations=declarations)

    def search_tools(self, query: str, limit: int = 8) -> list[dict[str, str]]:
        import bot_policy

        policy = bot_policy.active_policy()
        tokens = expand_search_tokens(re.findall(r"\w+", str(query or "").lower()))
        with self._lock:
            entries = []
            for declared, (server_id, tool_name) in self._registry.items():
                if policy is not None and not policy.allows_mcp(server_id=server_id, declared_name=declared):
                    continue
                original = next((t for t in self._connections[server_id].tools if t.name == tool_name), None)
                text = f"{declared} {getattr(original, 'description', '') or ''}".lower()
                score = sum(text.count(token) for token in tokens)
                if tokens and score:
                    entries.append((score, declared, server_id, str(getattr(original, "description", "") or "")))
        entries.sort(key=lambda item: (-item[0], item[1]))
        top = max(1, min(int(limit) if isinstance(limit, int) else 8, MAX_SEARCH_RESULTS))
        return [{"name": name, "server": server, "description": " ".join(description.split())[:200]} for _, name, server, description in entries[:top]]

    def describe_tool(self, declared: str) -> Optional[dict[str, Any]]:
        import bot_policy

        policy = bot_policy.active_policy()
        with self._lock:
            target = self._registry.get(declared)
            if target is None:
                return None
            server_id, tool_name = target
            if policy is not None and not policy.allows_mcp(server_id=server_id, declared_name=declared):
                return None
            original = next((t for t in self._connections[server_id].tools if t.name == tool_name), None)
            if original is None:
                return None
            return {
                "name": declared,
                "server": server_id,
                "description": str(getattr(original, "description", "") or "")[:1000],
                "parameters": getattr(original, "input_schema", None) or {"type": "object", "properties": {}},
                "needs_approval": not self._read_only.get(declared, False),
            }

    def full_tool(self) -> Optional[Tool]:
        """Satu ``Tool`` netral berisi semua tool server yang tersambung (None bila tidak ada)."""
        with self._lock:
            declarations = []
            for declared, (server_id, tool_name) in self._registry.items():
                connection = self._connections[server_id]
                original = next((t for t in connection.tools if t.name == tool_name), None)
                if original is None:
                    continue
                description = f"[MCP:{server_id}] {(getattr(original, 'description', None) or '')}".strip()
                schema = getattr(original, "input_schema", None) or {"type": "object", "properties": {}}
                declarations.append(FunctionDeclaration(name=declared, description=description[:1000], parameters=schema))
        return Tool(function_declarations=declarations) if declarations else None

    def tool_names(self) -> set[str]:
        with self._lock:
            return set(self._registry) | (META_TOOL_NAMES if len(self._registry) > self.lazy_threshold() else frozenset())

    def status(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = [
                {"id": sid, "connected": c.client is not None, "tools": len(c.tools), "error": c.error, "warnings": list(c.warnings), "needs_sign_in": c.error == "needs_sign_in"}
                for sid, c in sorted(self._connections.items())
            ]
        for row in rows:  # di luar lock: membaca DB dan penyimpanan rahasia; baris segar agar kunci yang baru disimpan langsung terlihat
            server = mcp_store.get(row["id"])
            row["missing_env"] = missing_env(server) if server else []
        return rows

    def tools_of(self, server_id: str) -> list[str]:
        """Nama tool (seperti yang ditawarkan ke model) milik satu server yang tersambung."""
        with self._lock:
            return sorted(declared for declared, (sid, _) in self._registry.items() if sid == server_id)

    def forget_attempt(self, server_id: str) -> None:
        """Lupakan alur sign-in dari percobaan sambungan yang tidak berhasil."""
        with self._lock:
            connection = self._connections.get(server_id)
            if connection is not None and connection.client is None:
                connection.flow = None

    def failure(self, server_id: str, *, sign_in: bool = False) -> Optional[str]:
        """Kode percobaan sambungan terakhir yang gagal (ADR §13.6), atau None bila tidak ada. ``sign_in``: hanya percobaan ber-alur yang dihitung."""
        with self._lock:
            connection = self._connections.get(server_id)
            if connection is None or connection.client is not None:
                return None
            flow, error = connection.flow, connection.error
        if not sign_in:
            return "connect_failed" if error else None
        if flow is None:
            return None
        result = flow.result
        if result.cancelled():  # asyncio.wait_for di callback_handler membatalkannya saat habis waktu
            return "sign_in_timeout"
        if result.done() and result.exception() is not None:
            return "sign_in_denied"
        if error == "timeout" or (not result.done() and flow.expired):
            return "sign_in_timeout"
        return "connect_failed" if error else None

    # --- panggilan -------------------------------------------------------------------------------------------------

    def call(self, server_id: str, tool_name: str, arguments: dict[str, Any], timeout: float = CALL_TIMEOUT_SECONDS) -> dict[str, Any]:
        """Panggil tool pada server yang tersambung. Tidak pernah melempar; galat menjadi ``{"error": ...}``."""
        server = mcp_store.get(server_id)
        if server is None or server["status"] != "approved":
            return {"error": "server_not_approved", "message": "Server MCP tidak disetujui."}
        with self._lock:
            connection = self._connections.get(server_id)
        if connection is None or connection.client is None:
            return {"error": "server_unavailable", "message": "Server MCP tidak tersambung."}

        async def invoke() -> Any:
            return await connection.client.call_tool(tool_name, arguments)

        try:
            result = _result_to_dict(self._submit(invoke(), timeout))
        except Exception as exc:  # noqa: BLE001
            if not isinstance(exc, TimeoutError) and not self._alive(connection):  # proses server mati: tool-nya jangan tetap ditawarkan
                self._recover(server_id)
                return {"error": "server_connection_lost", "message": "The MCP server stopped. Works restarted it if it could; try again."}
            return {"error": "mcp_call_failed", "message": f"Panggilan MCP gagal: {type(exc).__name__}"}
        return _redact_result(result, _redaction_values(server))

    def _alive(self, connection: "_Connection") -> bool:
        """Masih menjawab ping? Dipakai hanya setelah panggilan gagal (kematian proses server tidak membatalkan ``_serve``)."""
        client = connection.client
        if client is None:
            return False

        async def ping() -> None:
            await asyncio.wait_for(client.send_ping(), PING_TIMEOUT_SECONDS)

        try:
            self._submit(ping(), PING_TIMEOUT_SECONDS + 2)
            return True
        except Exception:  # noqa: BLE001
            return False

    def _recover(self, server_id: str) -> None:
        """Putuskan sambungan yang mati (tool keluar dari daftar), lalu coba sambung ulang sekali. Panggilan yang gagal TIDAK diulang (bisa berefek samping)."""
        logger.warning("server MCP %s berhenti; mencoba menyambung ulang", server_id)
        self.disconnect(server_id)
        try:
            self.connect(server_id)
        except Exception as exc:  # noqa: BLE001
            logger.warning("sambung ulang server MCP %s gagal: %s", server_id, type(exc).__name__)

    def classify(self, declared_name: str) -> Optional[dict[str, Any]]:
        with self._lock:
            target = self._registry.get(declared_name)
            if target is None:
                return None
            server_id, tool_name = target
            return {"server": server_id, "tool": tool_name, "auto": self._read_only.get(declared_name, False), "transport": self._connections[server_id].server["transport"]}


manager = McpManager()


def call_browser(tool: str, arguments: dict[str, Any], *, approved: bool = False) -> dict[str, Any]:
    """Panggil tool browser Works; tolak hasil yang berasal dari situs di luar daftar putih. ``approved`` = kartu persetujuan sudah dijawab Setujui.
    Kartu hanya membebaskan SATU panggilan ini (``allow_host``); izin berikutnya harus dari kartu lagi atau izin situs per percakapan (19.10a)."""
    import browser_tab

    tab_mode = browser_control.get_settings()["mode"] == "tab"  # 34.9c: tool tetap bernama browser_*, tetapi dijalankan lewat API tab agen (bukan server Playwright)
    refused = browser_control.admit(tool, arguments, None if tab_mode else lambda: browser_control.count_tabs(manager.call(browser_control.SERVER_ID, "browser_tabs", {"action": "list"}, browser_control.ACTION_TIMEOUT_SECONDS)))
    if refused is not None:  # batas sesi (14b 10.2): tab, jumlah aksi, lama sesi; berlaku di semua mode
        return refused
    allow_host = ""
    if approved:
        if tool in browser_control.NAVIGATE_TOOLS or (tool == "browser_tabs" and arguments.get("url")):
            allow_host = browser_control.host_of(str(arguments.get("url") or ""))
        else:
            allow_host = browser_control.host_of((browser_tab.current_url() if tab_mode else browser_control.current_url()) or "")  # tab: alamat tab agen, bukan Playwright
    if tab_mode:

        result = browser_tab.call(tool, arguments)
        if "error" in result:
            return result
        return browser_control.after(tool, result, navigate_back=browser_tab.blank, probe=browser_tab.current_url, allow_host=allow_host)
    result = manager.call(browser_control.SERVER_ID, tool, arguments, browser_control.ACTION_TIMEOUT_SECONDS)
    result = browser_control.timeout_error(tool, result) or result
    browser_control.note_tabs(tool, arguments, result)
    if browser_control.get_settings()["mode"] == "personal":  # browser harian (19.10b): catat status ekstensi dan tandai percakapan sebagai pribadi (di luar memori/pembelajaran otomatis)
        browser_control.note_result(result)
        browser_control.mark_private(run_context.current().conversation_id)
    if "error" in result:
        return result
    return browser_control.after(
        tool,
        result,
        navigate_back=lambda: manager.call(browser_control.SERVER_ID, "browser_navigate", {"url": browser_control.BLANK}),
        probe=lambda: browser_control.parse_current_tab_url(manager.call(browser_control.SERVER_ID, "browser_tabs", {"action": "list"})),
        allow_host=allow_host,
    )


META_TOOL = Tool(
    function_declarations=[
        FunctionDeclaration(
            name="tool_search",
            description="Ada banyak tool dari server MCP yang tidak ditampilkan satu per satu. Cari tool yang relevan dengan kata kunci (nama atau deskripsi); hasilnya nama dan deskripsi singkat. Lalu pakai tool_describe dan dispatch_action.",
            parameters={"type": "OBJECT", "properties": {"query": {"type": "STRING", "description": "Kata kunci, mis. 'github issue'."}, "limit": {"type": "INTEGER", "description": "Jumlah hasil (1-10, bawaan 8)."}}, "required": ["query"]},
        ),
        FunctionDeclaration(
            name="tool_describe",
            description="Skema lengkap satu tool MCP (parameter dan apakah butuh persetujuan). Panggil sebelum dispatch_action pada tool yang belum dikenal.",
            parameters={"type": "OBJECT", "properties": {"name": {"type": "STRING", "description": "Nama tool dari tool_search."}}, "required": ["name"]},
        ),
        FunctionDeclaration(
            name="dispatch_action",
            description="Jalankan satu tool MCP berdasarkan namanya dengan argumen sesuai skema. Izin dan kartu persetujuan tool itu tetap berlaku persis seperti dipanggil langsung.",
            parameters={"type": "OBJECT", "properties": {"name": {"type": "STRING", "description": "Nama tool dari tool_search."}, "arguments": {"type": "OBJECT", "description": "Argumen tool."}}, "required": ["name"]},
        ),
    ]
)


def _dispatch_meta(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    if name == "tool_search":
        results = manager.search_tools(str(args.get("query") or ""), args.get("limit", 8))
        return untrusted.mark({"tools": results, "hint": "Use tool_describe, then dispatch_action."}, "mcp-catalog"), None
    if name == "tool_describe":
        described = manager.describe_tool(str(args.get("name") or ""))
        if described is None:
            return {"error": "unknown_tool", "message": "No MCP tool has that name. Use tool_search."}, None
        return untrusted.mark(described, "mcp-catalog"), None
    inner, arguments = str(args.get("name") or ""), args.get("arguments")
    if not isinstance(arguments, dict):
        arguments = {}
    if inner in META_TOOL_NAMES or inner not in manager.tool_names():
        return {"error": "unknown_tool", "message": "No MCP tool has that name. Use tool_search."}, None
    return dispatch_mcp_tool_call(inner, arguments)


def dispatch_mcp_tool_call(declared_name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    """Dispatcher loop agent untuk tool MCP: hanya-baca tepercaya langsung jalan, selainnya minta persetujuan."""
    import bot_policy
    import tools_local

    if declared_name in META_TOOL_NAMES:
        return _dispatch_meta(declared_name, args if isinstance(args, dict) else {})

    info = manager.classify(declared_name)
    if info is None:
        return {"error": "unknown_tool", "message": f"Tool MCP tidak dikenal: {declared_name}"}, None
    policy = bot_policy.active_policy()
    if policy is not None and not policy.allows_mcp(server_id=info["server"], declared_name=declared_name):
        tools_local.audit_event("mcp_call", "blocked", f"bot_policy:{info['server']}:{info['tool']}")
        return {"error": "bot_policy_denied", "message": f"MCP tool '{declared_name}' is not allowed for this bot."}, None
    arguments = args if isinstance(args, dict) else {}
    if info["server"] == browser_control.SERVER_ID:  # browser Works: izin per situs dan tool berbahaya (15.7-a)
        decision = browser_control.plan(info["tool"], arguments)
        if decision.kind == "deny":
            tools_local.audit_event("mcp_call", "blocked", f"{info['server']}:{info['tool']}", {"reason": decision.code})
            return {"error": decision.code, "message": decision.message}, None
        secrets = browser_control.secret_paths(info["tool"], arguments)
        if secrets:  # unggah atau buka berkas rahasia: kartu sekali jalan yang sama dengan read_file, di semua mode
            detail = info["tool"] + "\n" + "\n".join(secrets)
            return tools_local._secret_card("mcp_call", {"server": info["server"], "tool": info["tool"], "arguments": arguments}, secrets, detail), None
        if decision.kind == "auto":
            tools_local.audit_event("mcp_call", "allowed", f"{info['server']}:{info['tool']}", {"transport": info["transport"], "site": decision.host, **browser_control.action_detail(info["tool"], arguments)})
            return untrusted.mark(call_browser(info["tool"], arguments), f"mcp:{info['server']}"), None
        if decision.code in ("download", "submit"):  # jejak "Download asked": kartu izin unduhan/submit muncul (isi form tidak ikut)
            tools_local.audit_event("mcp_call", "asked", f"{info['server']}:{info['tool']}", {"label": "Download asked" if decision.code == "download" else "Form submit asked", "origin": decision.host})
        return tools_local.request_approval(
            "mcp_call",
            {"server": info["server"], "tool": info["tool"], "arguments": arguments},
            decision.summary,
            decision.message if decision.code in ("download", "submit") else decision.message + chr(10) + str(arguments)[: tools_local.PREVIEW_CHARS],  # kartu unduhan/submit: nilai sensitif sudah disamarkan, jangan tempel argumen mentah
        ), None
    if info["auto"] and not approval_policy.is_google_write("mcp_call", {"server": info["server"], "tool": info["tool"]}):  # Google tulis (19.7): anotasi server tidak dipercaya
        tools_local.audit_event("mcp_call", "allowed", f"{info['server']}:{info['tool']}", {"transport": info["transport"]})
        result = manager.call(info["server"], info["tool"], arguments)
        return untrusted.mark(result, f"mcp:{info['server']}"), None
    return tools_local.request_approval(
        "mcp_call",
        {"server": info["server"], "tool": info["tool"], "arguments": arguments},
        f"Panggil tool MCP {info['server']}:{info['tool']}",
        str(arguments)[: tools_local.PREVIEW_CHARS],
    ), None
