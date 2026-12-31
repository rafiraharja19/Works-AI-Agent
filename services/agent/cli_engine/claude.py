"""Adapter Claude Code lewat Claude Agent SDK. Tool bawaan (37.3) hanya menyala untuk folder yang settings proyeknya bersih,
dan setiap pemanggilannya divonis di hook ``PreToolUse`` sebelum jalan.

Izin, batas, dan siklus hidup ada di ``session_manager``; modul ini hanya menerjemahkan. Pesan SDK dikenali dari nama kelasnya
supaya tiruan dan rekaman stream-json memakai jalur yang sama, dan paket SDK baru diimpor saat sesi asli dibuat.
Klasifikasi galat diport dari Orca (MIT, Copyright (c) 2026 Lovecast Inc.), lihat ``docs/PROVENANCE.md``.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import shutil
import subprocess
import sys
from contextlib import suppress
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from typing import Any, AsyncIterator, Callable, Optional

import executor
import process_manager
from cli_engine import auth_env, project_hooks
from cli_engine.base import (AgentEngine, Availability, EngineCapabilities, EngineError, EngineInfo, EngineProtocolError,
                             EngineSession, SessionSpec)
from cli_engine.events import EngineEvent
from cli_engine.transport.agent_sdk import env_overrides

logger = logging.getLogger(__name__)

MIN_VERSION = "2.1.355"
DETECT_SECONDS = 15.0
QUEUE_EVENTS = 256
MCP_PREFIX = "mcp__works__"
BUILTIN_TOOLS = ("Read", "Edit", "Write", "Bash", "PowerShell")  # menambah nama = ajari dulu ``permissions`` menilai isinya
HOOK_SECONDS = 90_000  # di atas batas tunggu kartu terpanjang (1440 menit)
NO_VERDICT = "Refused: Works has no verdict for this tool call."
HOOKS_CHANGED = "Works blocks settings changes during a session."
# ``@jalur`` di pesan dibaca tanpa hook; tugas latar hidup sesudah giliran dan Hard Stop (audit #1115 K2 dan T1).
FORCED_ENV = {"CLAUDE_CODE_DISABLE_ATTACHMENTS": "1", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1"}

# Belum dipercaya: petunjuk (``CLAUDE.md``, ``AGENTS.md``) tidak dimuat sama sekali; ``@``-nya bisa memuat ``.env`` tanpa kartu.
UNTRUSTED_ENV = {"CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1"}

_PERMISSION_MODES = {"plan": "plan", "auto": "acceptEdits"}  # selain itu "default"; bypass tidak pernah dipakai
_KINDS = {"Bash": "shell", "PowerShell": "shell", "Edit": "edit", "Write": "edit", "NotebookEdit": "edit",
          "Read": "read", "Grep": "search", "Glob": "search"}
_SESSION_GONE = "No conversation found with session ID"
_STATUS_PATTERNS = (r"\bAPI Error:\s*(\d{3})\b", r"\(HTTP\s+(\d{3})\)", r"^\s*([45]\d{2})(?:\s|$)")
_UPSTREAM_TEXT = re.compile(
    r"<!doctype\s+html\b|<html\b|\ba web page, not an API reply\b|\bservice\s+(?:is\s+)?temporarily\s+unavailable\b"
    r"|\b(?:bad gateway|gateway timeout|service unavailable|upstream (?:connect error|request timeout|error))\b"
    r"|\b(?:api_error|overloaded_error|server_error|service_unavailable|internal_error|bad_gateway|gateway_timeout"
    r"|rate_limit_error|timeout_error|upstream_error)\b", re.IGNORECASE)


def _tool_kind(name: str) -> str:
    return "mcp" if name.startswith("mcp__") else _KINDS.get(name, "other")


def _base_env() -> dict[str, str]:
    config = os.environ.get("CLAUDE_CONFIG_DIR")  # login pemilik di folder kustom harus tetap ditemukan
    return auth_env.child_env({"CLAUDE_CONFIG_DIR": config} if config else None)


def build_options(spec: SessionSpec) -> dict[str, Any]:
    """Opsi ``ClaudeAgentOptions``. Konfigurasi CLI pemilik selalu ikut; setting folder proyek hanya bila bersih (ADR, keputusan 4 dan 16)."""
    preset: dict[str, str] = {"type": "preset", "preset": "claude_code"}
    if spec.append_instructions:
        preset["append"] = spec.append_instructions
    clean = project_hooks.blocked(spec.cwd) is None  # tanpa folder kerja = temuan
    env = _base_env()
    bash = _find_git_bash()
    if bash:  # CLI hanya menebak dari letak ``git`` di PATH dan meleset untuk ``ucrt64\\bin``; jalur bukan rahasia
        env["CLAUDE_CODE_GIT_BASH_PATH"] = bash
    forced = FORCED_ENV if clean else {**FORCED_ENV, **UNTRUSTED_ENV}
    env.update(forced)
    servers: dict[str, Any] = {}
    if spec.mcp_endpoint and spec.mcp_token:
        env["WORKS_MCP_TOKEN"] = spec.mcp_token  # hanya di env anak; argv cuma memuat nama variabelnya
        env["MCP_TOOL_TIMEOUT"] = str(HOOK_SECONDS * 1000)  # panggilan yang menunggu kartu tidak boleh diputus CLI
        servers["mcp_servers"] = {"works": {"type": "http", "url": spec.mcp_endpoint,
                                            "headers": {"Authorization": "Bearer ${WORKS_MCP_TOKEN}"}}}
    return {
        **servers,
        "tools": list(BUILTIN_TOOLS) if spec.builtin_tools and clean else [],
        "strict_mcp_config": True,
        # ``/nama`` menjalankan ``!`cmd` `` dan hook frontmatter proyek tanpa lewat ``PreToolUse`` (audit #1115 F1).
        "extra_args": {"disable-slash-commands": None},
        # Hook SessionStart/UserPromptSubmit proyek jalan tanpa kartu saat tersambung.
        "setting_sources": ["user", "project", "local"] if clean else ["user"],
        "system_prompt": preset,
        "include_partial_messages": True,
        "permission_mode": "plan" if spec.read_only else _PERMISSION_MODES.get(spec.mode, "default"),
        "env": env_overrides(env),
        "settings": json.dumps({"env": forced}),  # ``env`` di settings user/proyek menimpa env proses; lapisan flag menang
        "cwd": spec.cwd,
        "model": spec.model,
        "resume": spec.resume_id,
    }


def classify_error(error: Optional[str], status: Optional[int], text: str) -> str:
    """Kode galat Works. Claude menamai banyak kegagalan penyedia ``authentication_failed``: ajakan login hanya untuk 401 asli
    atau pesan "not logged in" lokal."""
    if _SESSION_GONE in text:
        return "session_not_found"
    if error in ("rate_limit", "billing_error") or status == 429:
        return "quota_exhausted"
    if status is None:
        match = next(filter(None, (re.search(pattern, text, re.IGNORECASE) for pattern in _STATUS_PATTERNS)), None)
        status = int(match.group(1)) if match else None
    if error == "server_error" or (status is not None and status >= 500) or _UPSTREAM_TEXT.search(text):
        return "provider_error"
    if status == 401:
        return "not_signed_in"
    if error == "authentication_failed":
        return "provider_error" if status is not None else "not_signed_in"
    if status is None and re.search(r"\bnot logged in\b", text, re.IGNORECASE):
        return "not_signed_in"
    return "engine_error"


def _text_of(content: Any) -> str:
    if isinstance(content, str):
        return content
    parts = content if isinstance(content, list) else []
    return "\n".join(str(part.get("text", "")) for part in parts if isinstance(part, dict) and part.get("type") == "text")


class Translator:
    """Pesan SDK satu sesi → ``EngineEvent``. Gagal tertutup: tanpa ``init``, atau ada tool yang tidak ditawarkan, sesi dihentikan."""

    def __init__(self, builtin: "list[str] | tuple[str, ...]" = ()) -> None:
        self.builtin = frozenset(builtin)
        self.session_id: Optional[str] = None
        self.version: Optional[str] = None
        self.interrupted = False
        self._ready = False
        self._reset()

    def _reset(self) -> None:
        self._streamed = False
        self._rate_limited = False
        self._error: Optional[str] = None
        self._error_text = ""

    def _require_init(self) -> None:
        if not self._ready:
            raise EngineProtocolError("init_missing")

    def feed(self, message: Any) -> list[EngineEvent]:
        kind = type(message).__name__
        if kind == "SystemMessage" and message.subtype == "init":
            tools = message.data.get("tools")
            if not isinstance(tools, list) or any(
                    name not in self.builtin and not str(name).startswith(MCP_PREFIX) for name in tools):
                raise EngineProtocolError("builtin_tools_present")
            self._ready = True
            self.session_id = message.data.get("session_id") or self.session_id
            self.version = message.data.get("claude_code_version") or self.version
        elif kind == "RateLimitEvent":
            self._rate_limited = message.rate_limit_info.status == "rejected"
        elif kind == "ResultMessage":
            return self._result(message)
        elif kind in ("StreamEvent", "AssistantMessage", "UserMessage") and not message.parent_tool_use_id:  # subagen disembunyikan
            if kind == "AssistantMessage" and message.error:  # teks galat diklasifikasi di akhir, tidak ditampilkan
                self._error = message.error
                self._error_text = "\n".join(block.text for block in message.content if type(block).__name__ == "TextBlock")
                return []
            self._require_init()
            if kind == "StreamEvent":
                return self._delta(message.event)
            if kind == "AssistantMessage":
                return self._assistant(message.content)
            return self._tool_results(message.content)
        return []

    def _delta(self, event: dict[str, Any]) -> list[EngineEvent]:
        delta = event.get("delta") or {}
        if event.get("type") != "content_block_delta" or delta.get("type") != "text_delta" or not delta.get("text"):
            return []
        self._streamed = True
        return [EngineEvent("text_delta", {"text": delta["text"]})]

    def _assistant(self, content: list) -> list[EngineEvent]:
        events: list[EngineEvent] = []
        said = False
        for block in content:
            name = type(block).__name__
            if name == "TextBlock":
                said = True
                if not self._streamed and block.text:
                    events.append(EngineEvent("text_delta", {"text": block.text}))
            elif name == "ToolUseBlock":
                said = True
                events.append(EngineEvent("tool_started", {"name": block.name, "input": block.input, "call_id": block.id, "kind": _tool_kind(block.name)}))
        if not said:  # hanya blok pikiran
            return events
        self._streamed = False
        return [*events, EngineEvent("message_done")]

    def _tool_results(self, content: Any) -> list[EngineEvent]:
        events = []
        for block in content if isinstance(content, list) else []:
            if type(block).__name__ != "ToolResultBlock":
                continue
            data = {"call_id": block.tool_use_id, "output": _text_of(block.content)}
            if block.is_error:
                data["error"] = data["output"] or "tool_error"
            events.append(EngineEvent("tool_finished", data))
        return events

    def _result(self, message: Any) -> list[EngineEvent]:
        failed = message.is_error or message.subtype != "success"
        if not failed:
            self._require_init()
        self.session_id = message.session_id or self.session_id
        reason, code = "completed", None
        if self.interrupted or str(getattr(message, "terminal_reason", None) or "").startswith("aborted"):
            reason = "interrupted"
        elif message.subtype == "error_max_turns":
            reason = "max_turns"
        elif failed:
            text = "\n".join([self._error_text, message.result or "", *(getattr(message, "errors", None) or [])])
            error = self._error or ("rate_limit" if self._rate_limited else None)
            reason, code = "error", classify_error(error, message.api_error_status, text)
        events = [EngineEvent("error", {"code": code})] if code else []
        usage = message.usage or {}
        events.append(EngineEvent("usage", {
            "input_tokens": usage.get("input_tokens", 0), "output_tokens": usage.get("output_tokens", 0),
            "cached_tokens": usage.get("cache_read_input_tokens", 0), "cache_write_tokens": usage.get("cache_creation_input_tokens", 0),
        }))
        self._reset()
        return [*events, EngineEvent("turn_done", {"reason": reason})]


def from_stream_json(data: dict[str, Any]) -> Optional[Any]:
    """Satu baris ``--output-format stream-json`` → pesan bernama sama dengan SDK (rekaman CLI asli). ``None`` = diabaikan."""
    def make(kind: str, **fields: Any) -> Any:
        return type(kind, (SimpleNamespace,), {})(**fields)

    blocks = {"text": ("TextBlock", {"text": "text"}), "tool_use": ("ToolUseBlock", {"id": "id", "name": "name", "input": "input"}),
              "tool_result": ("ToolResultBlock", {"tool_use_id": "tool_use_id", "content": "content", "is_error": "is_error"})}

    def content() -> Any:
        raw = data["message"]["content"]
        if not isinstance(raw, list):
            return raw
        return [make(blocks[item["type"]][0], **{name: item.get(key) for name, key in blocks[item["type"]][1].items()})
                for item in raw if item.get("type") in blocks]

    kind, parent = data.get("type"), data.get("parent_tool_use_id")
    if kind == "system":
        return make("SystemMessage", subtype=data.get("subtype"), data=data)
    if kind == "stream_event":
        return make("StreamEvent", parent_tool_use_id=parent, event=data["event"])
    if kind == "assistant":
        return make("AssistantMessage", parent_tool_use_id=parent, content=content(), error=data.get("error"))
    if kind == "user":
        return make("UserMessage", parent_tool_use_id=parent, content=content())
    if kind == "rate_limit_event":
        return make("RateLimitEvent", rate_limit_info=make("RateLimitInfo", status=(data.get("rate_limit_info") or {}).get("status")))
    if kind == "result":
        fields = ("subtype", "is_error", "result", "usage", "session_id", "api_error_status", "terminal_reason", "errors")
        return make("ResultMessage", **{name: data.get(name) for name in fields})
    return None


def _failure(exc: Exception) -> EngineError:
    if isinstance(exc, EngineError):
        return exc
    return EngineError("session_not_found" if _SESSION_GONE in str(exc) else "engine_exited")


class ClaudeSession(EngineSession):
    def __init__(self, builtin: "list[str] | tuple[str, ...]" = ()) -> None:
        self.client: Any = None  # diisi ``ClaudeEngine.start``; klien butuh ``can_use_tool`` milik sesi ini saat dibuat
        self._translator = Translator(builtin)
        self._queue: asyncio.Queue = asyncio.Queue(maxsize=QUEUE_EVENTS)
        self._pending: dict[str, asyncio.Future] = {}
        self._allowed: set[str] = set()  # id pemanggilan yang lolos vonis
        self._closed = False

    @property
    def session_id(self) -> Optional[str]:  # type: ignore[override]
        return self._translator.session_id

    @property
    def engine_version(self) -> Optional[str]:
        return self._translator.version

    async def can_use_tool(self, name: str, args: dict[str, Any], context: Any) -> "bool | str":
        """``context`` = ``ToolPermissionContext`` SDK, atau id permintaan pada tiruan."""
        request_id = context if isinstance(context, str) else context.tool_use_id
        if self._closed or not request_id:
            return False
        answer = self._pending[request_id] = asyncio.get_running_loop().create_future()
        await self._queue.put(EngineEvent("permission_request", {
            "request_id": request_id, "kind": _tool_kind(name), "name": name, "input": args, "call_id": request_id}))
        verdict = await answer
        if verdict is True:
            self._allowed.add(request_id)
        return verdict

    async def answer_permission(self, request_id: str, decision: str) -> None:
        answer = self._pending.pop(request_id, None)
        if answer is None or answer.done():
            raise EngineError("unknown_permission_request")
        answer.set_result(True if decision == "allow" else getattr(decision, "message", False))  # hanya ``True`` yang mengizinkan

    async def send(self, text: str) -> None:
        self._translator.interrupted = False
        try:
            await self.client.query(text)
        except Exception as exc:  # noqa: BLE001
            raise _failure(exc) from None

    async def _pump(self) -> None:
        """Membaca di tugas sendiri: permintaan izin datang selagi aliran pesan tertahan menunggunya."""
        end: Optional[Exception] = None
        try:
            async for message in self.client.receive_response():
                for event in self._translator.feed(message):
                    ran = event.type == "tool_finished" and "error" not in event.data
                    if ran and event.data["call_id"] not in self._allowed:  # hook tidak jalan: jangan teruskan sesi ini
                        raise EngineProtocolError("tool_unguarded")
                    await self._queue.put(event)
        except Exception as exc:  # noqa: BLE001
            end = _failure(exc)
        await self._queue.put(end)

    async def events(self) -> AsyncIterator[EngineEvent]:
        self._queue = asyncio.Queue(maxsize=QUEUE_EVENTS)  # sisa giliran lalu tidak boleh terbaca lagi
        pump = asyncio.ensure_future(self._pump())
        try:
            while True:
                item = await self._queue.get()
                if item is None:
                    return
                if isinstance(item, Exception):
                    raise item
                yield item
                if item.type == "turn_done":
                    return
        finally:
            if not pump.done():
                pump.cancel()

    async def interrupt(self) -> None:
        self._translator.interrupted = True
        await self.client.interrupt()

    async def kill(self) -> None:
        self.client._stopped = True  # ``disconnect`` mematikan pohonnya selagi CLI masih hidup
        await self.close()

    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        for answer in self._pending.values():
            if not answer.done():
                answer.set_result(False)
        self._pending.clear()
        await self.client.disconnect()


def _job_for(process: Any) -> Any:
    """Job Object untuk proses ``anyio`` milik SDK: ``disconnect`` SDK hanya mematikan CLI, bukan anaknya (hook, MCP)."""
    if sys.platform != "win32":
        return None  # shortcut: di luar Windows hanya CLI yang dimatikan; pakai grup proses bila Works dirilis di sana
    return process_manager._make_job(process._process._transport.get_extra_info("subprocess"))


class SdkClient:
    """Pembungkus ``ClaudeSDKClient``. Memakai bagian privat SDK 0.2.190 (dipin); diperiksa ``test_claude_engine``."""

    def __init__(self, spec: SessionSpec, options: dict[str, Any], can_use_tool: Callable) -> None:
        if not options.get("cli_path"):
            raise EngineError("not_installed")  # tanpa ini SDK memakai CLI bawaan wheel-nya
        from claude_agent_sdk import ClaudeAgentOptions, ClaudeSDKClient, HookMatcher, PermissionResultAllow, PermissionResultDeny
        from claude_agent_sdk._internal.transport.subprocess_cli import SubprocessCLITransport

        verdicts: dict[str, tuple[str, dict[str, Any], Any]] = {}
        self._verdicts = verdicts

        async def pre_tool_use(data: dict[str, Any], tool_use_id: Optional[str], context: Any) -> dict[str, Any]:
            # Satu-satunya tempat kartu menunggu: hook dipanggil untuk setiap tool, ``can_use_tool`` tidak.
            try:
                name, args = data["tool_name"], data["tool_input"]
                verdict = await can_use_tool(name, args, tool_use_id or "")  # ``True``, ``False``, atau alasan tolak
                verdicts[tool_use_id] = (name, args, verdict)
            except Exception as exc:  # noqa: BLE001
                logger.warning("penjaga tool gagal: %s", type(exc).__name__)
                verdict = NO_VERDICT
            answer = {"hookEventName": "PreToolUse", "permissionDecision": "allow" if verdict is True else "deny"}
            if verdict is not True:
                answer["permissionDecisionReason"] = verdict or "Denied by the user."
            return {"hookSpecificOutput": answer}

        async def config_change(*_args: Any) -> dict[str, Any]:
            return {"decision": "block", "reason": HOOKS_CHANGED}  # hook yang ditulis di tengah sesi tidak boleh berlaku

        async def permission(name: str, args: dict[str, Any], context: Any) -> Any:
            judged = verdicts.get(context.tool_use_id)
            if judged is None:  # CLI bertanya tanpa lewat hook: hentikan giliran
                return PermissionResultDeny(message=NO_VERDICT, interrupt=True)
            if judged[:2] != (name, args):
                return PermissionResultDeny(message=NO_VERDICT)
            if judged[2] is True:
                return PermissionResultAllow(updated_input=args)
            return PermissionResultDeny(message=judged[2] or "Denied by the user.")

        class Transport(SubprocessCLITransport):
            job: Any = None

            async def connect(self) -> None:
                await super().connect()
                self.job = self.job or _job_for(self._process)  # sebelum initialize, jadi anak hook ikut terjaga

        async def idle() -> AsyncIterator[dict[str, Any]]:
            return
            yield {}

        hooks = {
            "PreToolUse": [HookMatcher(matcher=None, hooks=[pre_tool_use], timeout=HOOK_SECONDS, on_failure="block")],
            "ConfigChange": [HookMatcher(matcher=None, hooks=[config_change], on_failure="block")],
        }
        configured = ClaudeAgentOptions(**options, can_use_tool=permission, hooks=hooks)
        # ``permission_prompt_tool_name`` diisi SDK sendiri hanya untuk transport buatannya.
        self._transport = Transport(prompt=idle(), options=replace(configured, permission_prompt_tool_name="stdio"))
        self._client = ClaudeSDKClient(configured, transport=self._transport)
        self._busy, self._stopped = True, False  # sibuk sampai tersambung: hook SessionStart jalan di dalam ``connect``

    async def connect(self) -> None:
        await self._client.connect()
        self._busy = False

    async def query(self, text: str) -> None:
        self._busy, self._stopped = True, False
        self._verdicts.clear()
        await self._client.query(text)

    async def receive_response(self) -> AsyncIterator[Any]:
        async for message in self._client.receive_response():
            if type(message).__name__ == "ResultMessage":
                self._busy = False
            yield message

    async def interrupt(self) -> None:
        self._stopped = True
        await self._client.interrupt()

    async def disconnect(self) -> None:
        process = self._transport._process
        # Stop atau giliran belum selesai: matikan pohonnya selagi CLI masih hidup. ``pwsh`` Microsoft Store (dipakai CLI bila
        # Git Bash tidak ketemu) tidak masuk Job Object, jadi job saja menyisakan hook dan anaknya.
        # shortcut: anak yang induknya sudah keluar tidak terjangkau pohon proses; di Git Bash atau Windows PowerShell job yang menangkapnya.
        if process is not None and (self._busy or self._stopped):
            await asyncio.to_thread(executor._kill_tree, process)
        try:
            await self._client.disconnect()  # tertib dulu supaya transkrip sesi tersimpan untuk resume
        finally:
            job, self._transport.job = self._transport.job, None
            process_manager._close_job(job, terminate=True)


def _find_cli() -> Optional[str]:
    # PATH dulu, lalu folder installer native. Shim npm ``claude.cmd`` ditolak SDK di Windows.
    name = "claude.exe" if sys.platform == "win32" else "claude"
    native = Path.home() / ".local" / "bin" / name
    return shutil.which(name) or (str(native) if native.is_file() else None)


def _registry_git() -> list[str]:
    if sys.platform != "win32":
        return []
    import winreg

    found = []
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        with suppress(OSError), winreg.OpenKey(hive, r"SOFTWARE\GitForWindows") as key:
            found.append(str(winreg.QueryValueEx(key, "InstallPath")[0]))
    return found


def _find_git_bash() -> Optional[str]:
    """``bash.exe`` Git for Windows untuk tool Bash CLI: setelan pemilik, ``git`` di PATH, registri, lalu folder pemasangan baku.

    ``bash`` di PATH sengaja tidak dipakai (bisa milik WSL).
    """
    if sys.platform != "win32":
        return None
    own = os.environ.get("CLAUDE_CODE_GIT_BASH_PATH")
    if own and os.path.isfile(own):
        return own
    git = shutil.which("git.exe")
    roots = list(Path(git).parents)[1:3] if git else []  # ``<root>\cmd`` atau ``<root>\mingw64\bin``
    roots += map(Path, _registry_git())
    roots += [Path(base, "Git") for base in map(os.environ.get, ("ProgramFiles", "ProgramFiles(x86)")) if base]
    if local := os.environ.get("LOCALAPPDATA"):
        roots.append(Path(local, "Programs", "Git"))
    return next((str(root / "bin" / "bash.exe") for root in roots if (root / "bin" / "bash.exe").is_file()), None)


def _run(argv: list[str], env: dict[str, str]) -> str:
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    done = subprocess.run(argv, env=env, stdin=subprocess.DEVNULL, capture_output=True, timeout=DETECT_SECONDS, creationflags=flags)
    return done.stdout.decode("utf-8", errors="replace")  # kode keluar diabaikan: "belum login" keluar bukan 0


class ClaudeEngine(AgentEngine):
    info = EngineInfo(id="claude-code", label="Claude Code", protocol="agent-sdk", min_version=MIN_VERSION, policy_checked_on="2026-12-22")
    capabilities = EngineCapabilities(permission_callback=True, resume=True, interrupt=True, mcp_tools=True, append_instructions=True)
    session_class = ClaudeSession

    def __init__(self, client_factory: Callable = SdkClient, *, find: Callable[[], Optional[str]] = _find_cli,
                 run: Callable[[list[str], dict[str, str]], str] = _run) -> None:
        self._factory, self._find, self._run = client_factory, find, run

    async def detect(self) -> Availability:
        path = self._find()
        if not path:
            return Availability(reason="not_installed")
        try:
            found = re.search(r"(\d+)\.(\d+)\.(\d+)", await asyncio.to_thread(self._run, [path, "--version"], _base_env()))
            if not found:
                return Availability(installed=True, reason="detection_failed")
            version = ".".join(found.groups())
            if tuple(map(int, found.groups())) < tuple(map(int, MIN_VERSION.split("."))):
                return Availability(installed=True, version=version, reason="version_too_old")
            status = json.loads(await asyncio.to_thread(self._run, [path, "auth", "status"], _base_env()))
            signed_in = status.get("loggedIn") is True  # keluarannya memuat data akun: jangan pernah dicatat
        except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
            return Availability(installed=True, reason="detection_failed")
        return Availability(installed=True, version=version, signed_in=signed_in, reason=None if signed_in else "not_signed_in")

    async def start(self, spec: SessionSpec) -> ClaudeSession:
        options = {**build_options(spec), "cli_path": self._find()}
        session = ClaudeSession(options["tools"])
        session.client = self._factory(spec, options, session.can_use_tool)
        try:
            await session.client.connect()
        except BaseException as exc:
            with suppress(Exception):
                await session.close()
            if isinstance(exc, Exception):
                raise _failure(exc) from None
            raise
        return session
