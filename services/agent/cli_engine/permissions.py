"""Satu pintu keputusan izin mesin: apa pun selain jawaban "allow"/"deny" yang sah berarti tolak dan proses dihentikan.

Kerangka tidak punya jalur izinkan-otomatis: tool Works (``mcp``) dan subagen selalu sampai ke penangan, juga saat chat CLI kelak
berjalan tanpa kartu (keputusan pemilik 2026-12-22, sampai Fase 31d selesai). Satu-satunya yang lolos tanpa kartu di sini: tool Works
milik listener sesi (37.4), karena gerbang dan kartunya ada di listener itu."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable, Optional

import tool_registry
from cli_engine import project_hooks
from cli_engine.events import UNTRUSTED_SOURCE, EngineEvent

logger = logging.getLogger(__name__)

ALLOW = "allow"
DENY = "deny"
PermissionHandler = Callable[[EngineEvent], Awaitable[str]]


async def decide(handler: Optional[PermissionHandler], event: EngineEvent, timeout: float, cancelled: asyncio.Event) -> tuple[str, Optional[str]]:
    """``(keputusan, kode_galat)``. ``kode_galat`` terisi = pemanggil wajib menghentikan proses."""
    if handler is None:
        return DENY, "permission_handler_missing"
    try:
        task = asyncio.ensure_future(handler(event))
    except Exception as exc:  # noqa: BLE001 - gagal tertutup
        logger.warning("penangan izin mesin gagal: %s", type(exc).__name__)
        return DENY, "permission_handler_error"
    stop = asyncio.ensure_future(cancelled.wait())
    try:
        done, _ = await asyncio.wait({task, stop}, timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
    finally:
        stop.cancel()
        if not task.done():
            task.cancel()
    if stop in done:
        return DENY, "cancelled"
    if task not in done:
        return DENY, "permission_timeout"
    if task.cancelled() or task.exception() is not None:
        return DENY, "permission_handler_error"
    result = task.result()
    if result not in (ALLOW, DENY):
        return DENY, "permission_handler_error"
    return result, None


# --- penangan izin (37.3) ------------------------------------------------------------------------------------------------
# Gerbang = ``tools_local.gate_request``, sama dengan tool Works. Impor modul aplikasi dilakukan di dalam fungsi: kerangka mesin tetap ringan.
# Urutan: petakan ke tool Works (jalur diselesaikan) -> larangan -> gerbang -> audit -> kartu. Apa pun yang gagal = tolak.

AskCard = Callable[[dict], Awaitable[Any]]  # approval Works -> jawaban ``[{"selected": [id atau label]}]``
SECRET_REFUSAL = "this file looks like it holds secrets (.env, a key or a certificate), so Full access never opens it. Use a mode with approval cards to allow it once."
SECRET_COMMAND_REFUSAL = "this command mentions a file that looks like it holds secrets (.env, a key or a certificate), so Full access never runs it. Use a mode with approval cards to allow it once."
UNCHECKED_REFUSAL = "this PowerShell command uses syntax that cannot be checked (variables, script blocks, subexpressions, arrays or another shell), so Full access never runs it. Write it as plain commands, or use a mode with approval cards."
ENGINE_WORKSPACE = "engine-workspace"  # sama dengan ``chat_pipeline.engine_turn._work_folder``
# Alat CLI yang hasilnya lokal (ADR 31d: keluaran shell bukan isi luar). Alat lain, termasuk MCP, subagen, dan yang tak dikenal = isi luar.
LOCAL_TOOLS = frozenset({"Bash", "PowerShell", "Read", "Grep", "Glob", "Edit", "Write", "NotebookEdit"})


# Nama persis, bukan awalan: server ``works`` hanya melayani ``SELECTABLE`` dan ``CLI_CATALOG``, dan CLI dijalankan dengan ``strict_mcp_config``.
WORKS_TOOLS = frozenset(f"mcp__works__{name}" for name in (*tool_registry.names(tool_registry.SELECTABLE), *tool_registry.CLI_CATALOG))


class StopTurn(Exception):
    """Tolak DAN hentikan proses: ``decide`` mengubah galat penangan menjadi ``permission_handler_error``."""


class _Refused(Exception):
    def __init__(self, reason: str, tool: str = "tool_gate", stop: bool = False, detail: Optional[dict] = None, say: bool = False) -> None:
        super().__init__(reason)
        self.reason, self.tool, self.stop, self.detail = reason, tool, stop, detail  # ``detail`` terisi = penolakan Full access
        self.say = say or bool(detail)  # alasan diteruskan ke model


class _Denied(str):
    """``DENY`` yang membawa alasan untuk model: pesan yang sama dengan tool Works di Full access."""

    def __new__(cls, refusal: str) -> "_Denied":
        value = super().__new__(cls, DENY)
        value.message = f"Refused: {refusal} Tell the owner why this step did not run."
        return value


@dataclass(frozen=True)
class _Call:
    tool: str
    args: dict
    summary: str
    preview: str = ""
    read: bool = False  # baca di dalam folder kerja/izin: jalan tanpa kartu
    secret: bool = False  # berkas rahasia: selalu kartu sekali jalan, tanpa izin sesi; ditolak di Full access
    unchecked: bool = False  # sintaks PowerShell yang tidak dipahami pengurai: sama seperti ``secret``


def _text(data: dict, key: str) -> str:
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or "\x00" in value:
        raise _Refused(f"missing or invalid tool input: {key}", stop=True)
    from cli_engine.session_manager import MAX_FIELD_CHARS
    from secret_redaction import REDACTED

    if REDACTED in value or len(value) >= MAX_FIELD_CHARS:  # ``session_manager._clean`` mengubah teks: yang dinilai bukan yang dijalankan CLI
        raise _Refused(f"tool input was redacted or cut, so it cannot be checked: {key}")
    return value


def _guard_project(cwd: str) -> None:
    reason = project_hooks.blocked(cwd)
    if reason:
        raise _Refused(reason, stop=True)


def _is_secret(path: str) -> bool:
    import permissions

    return permissions.is_secret_path(path)


# shortcut: pencocokan teks, bukan pembacaan shell. Variabel, wildcard (``cat .e*``), dan skrip yang membuka berkasnya sendiri lolos;
# kata seperti ``secret`` di pesan commit ikut berkartu. Perketat bila OS memberi daftar berkas yang dibuka (sandbox).
def secret_words(command: str, depth: int = 0) -> list[str]:
    """Bagian teks perintah shell yang menamai berkas rahasia: argumen, jalur berkutip, pengalihan, ``--opsi=nilai``, ``$( )``."""
    import approval_policy

    found: list[str] = []
    for tokens in approval_policy._segments(command):
        for token in tokens:
            if " " in token and depth < 3:  # perintah dalam kutip (``bash -c "..."``)
                found += secret_words(token, depth + 1)
            found += [part for part in re.split(r"[<>=,@(){}`$]|^-[\w-]+:", token.replace("\\", "/")) if part and _is_secret(part)]
    return found


def _mentions_secret(command: str) -> bool:
    return bool(secret_words(command))


_PS_CONSTANTS = re.compile(r"\$(null|true|false)\b", re.IGNORECASE)
_PS_QUOTES = re.compile("[\u2018-\u201f]")  # PowerShell menganggap kutip tipografis sebagai kutip
_PS_SYNTAX = frozenset("`$(){}[]@#,%\u2013\u2014\u2015")  # termasuk en/em dash: PowerShell membacanya sebagai awalan parameter
_PS_RUNNERS = frozenset({"iex", "invoke-expression", "invoke-command", "icm", "start-process", "saps", "start", "start-job", "sajb",
                         "add-type", "new-alias", "nal", "set-alias", "sal", ".", "powershell", "pwsh", "cmd", "bash", "sh", "wsl"})


def _powershell_unchecked(command: str) -> bool:
    """Perintah PowerShell yang tidak bisa dinilai pengurai perintah gaya Bash (``approval_policy._segments``)."""
    import approval_policy

    if _PS_QUOTES.search(command):
        return True
    quote = ""
    for char in _PS_CONSTANTS.sub("", command):
        if quote:
            if char == quote:
                quote = ""
            elif quote == '"' and char in "`$":  # di dalam kutip ganda keduanya masih dijalankan
                return True
        elif char in "\"'":
            quote = char
        elif char in _PS_SYNTAX:
            return True
    return bool(quote) or any(tokens[0].lower() in _PS_RUNNERS or approval_policy._program(tokens)[0] in _PS_RUNNERS
                              for tokens in approval_policy._segments(command))


def _inside(cwd: str, path: str, access: str, secret: bool = False) -> bool:
    """True di dalam folder yang boleh, False di luar (perlu kartu); ``_Refused`` untuk jalur terlarang atau terlindungi."""
    import bot_policy
    import permissions
    from store import audit, db

    policy = bot_policy.active_policy()
    if policy is not None:
        allowed, why = policy.allows_path(path, access)
        if not allowed:
            raise _Refused(why)
        return True
    canonical = audit.normalize(path)
    if secret:  # nama rahasia dijawab kartu; letak dan perlindungan tetap diperiksa, lewat folder induknya
        if access == "readwrite" and permissions.is_protected(canonical):
            raise _Refused("protected path")
        path = canonical = os.path.dirname(canonical)
    workspace = os.path.join(audit.normalize(str(db.data_dir())), ENGINE_WORKSPACE)
    # Workspace mesin berada di bawah data Works (terlarang): dikecualikan hanya bila ia sendiri folder kerja sesi, dan hanya isinya.
    if audit.normalize(cwd) == workspace and permissions._is_within(canonical, workspace):
        if permissions.is_secret_filename(os.path.basename(canonical)):
            raise _Refused("secret file")
        return True
    try:
        permissions.resolve_path(path, access)
    except permissions.OutsideFolder:
        return False
    except permissions.PermissionDenied as exc:
        raise _Refused(str(exc)) from None
    return True


def _other(name: str, data: dict) -> _Call:
    """Alat tak dikenal, MCP, web, subagen, dan jalur yang tidak bisa dipastikan: selalu kartu."""
    preview = json.dumps(data, ensure_ascii=False, default=str)[:2000]
    return _Call("tool_gate", {"tool": name, "args": data}, f"Use the engine tool {name}", preview)


def _map(cwd: str, name: str, kind: str, data: Any) -> _Call:
    """Alat CLI menjadi tool Works. Jalur di ``args`` sudah diselesaikan (relatif, ``..``, junction, ejaan)."""
    import permissions

    if not isinstance(data, dict):
        raise _Refused("missing or invalid tool input", stop=True)
    if kind == "shell":
        command = _text(data, "command")
        if project_hooks.in_command(command):
            raise _Refused(project_hooks.WRITE_REFUSAL, "run_shell", say=True)
        folder = permissions._original_case(cwd)
        if not _inside(cwd, folder, "readwrite"):
            raise _Refused("the work folder is not an allowed folder", "run_shell")
        secret = _mentions_secret(command)
        unchecked = name == "PowerShell" and _powershell_unchecked(command)
        note = (" (touches files that may hold secrets)" if secret else "") + (" (PowerShell syntax that cannot be checked)" if unchecked else "")
        return _Call("run_shell", {"command": command, "cwd": folder}, f"Run a command{note}: {command[:200]}", f"$ {command}\n\nFolder: {folder}", secret=secret, unchecked=unchecked)
    if kind not in ("edit", "read", "search"):
        return _other(name, data)
    if kind == "search":
        pattern = _text(data, "pattern")
        raw = _text(data, "path") if data.get("path") is not None else "."
        if name == "Glob":  # pola sendiri bisa keluar dari ``path``: periksa awalan tetapnya, sisanya yang meragukan selalu kartu
            if ".." in pattern or pattern.startswith(("~", "{")):
                return _other(name, data)
            raw = os.path.join(raw, re.split(r"[*?\[{]", pattern, maxsplit=1)[0])
    else:
        raw = _text(data, "notebook_path" if name == "NotebookEdit" else "file_path")
        if kind == "edit" and any(map(project_hooks.is_settings_file, (raw, permissions._original_case(os.path.join(cwd, os.path.expanduser(raw)))))):
            raise _Refused(project_hooks.WRITE_REFUSAL, "write_file", say=True)
    if raw.startswith("~"):  # CLI bisa membacanya harfiah, kita akan mengembangkannya: target tidak pasti
        return _other(name, data)
    access = "readwrite" if kind == "edit" else "read"
    tool = {"edit": "write_file", "read": "read_file", "search": "search_files"}[kind]
    full = os.path.join(cwd, raw)
    real = permissions._original_case(full)
    secret = _is_secret(raw) or _is_secret(real)
    inside = _inside(cwd, full, access, secret)
    note = " (may hold secrets)" if secret else ""
    if inside:
        verb = {"write_file": "Write the file", "read_file": "Read the file", "search_files": "Search in"}[tool]
        return _Call(tool, {"path": real}, f"{verb}: {real}{note}", read=kind != "edit", secret=secret)
    if not permissions.outside_enabled():
        raise _Refused("path is outside your allowed folders", tool)
    grant_dir = real if kind == "search" else str(Path(real).parent)
    args = {"tool": tool, "args": {"path": real}, "paths": [real], "grant_dir": grant_dir, "access": access}
    return _Call("outside_access", args, f"{name} outside your allowed folders: {real}{note}", f"This path is not in an allowed folder:\n{real}", secret=secret)


def _blocked(call: _Call) -> Optional[str]:
    """Larangan yang tidak bisa dibuka kartu. Diperiksa sebelum kartu dan diulang sesudah jawaban."""
    import approval_policy
    import bot_policy
    import plan_mode
    import run_context
    import tools_local

    conversation_id = run_context.current().conversation_id
    policy = bot_policy.active_policy()
    if policy is not None and bot_policy.check_tool_dispatch(call.tool, call.args, policy) is not None:
        return "bot_policy"
    if not call.read and plan_mode.is_active(conversation_id):
        return "plan_mode"
    if tools_local.side_chat_busy_folder_guard(call.tool, call.args) is not None:
        return "another chat is working in this folder"
    restricted = approval_policy.restrictions(call.tool, call.args)
    return restricted.reason if restricted else None


def _reads_download(cwd: str, data: Any) -> bool:
    """Alat lokal yang menunjuk berkas bertanda unduhan (``file_path``/``notebook_path``/``path`` berupa satu berkas)."""
    import untrusted

    if not isinstance(data, dict):
        return False
    # shortcut: Grep atas folder dan ``cat`` lewat shell tidak diperiksa per berkas; perketat bila hook ``PreToolUse`` (sesi 4) memberi daftar berkasnya.
    return any(isinstance(data.get(key), str) and untrusted.is_downloaded(os.path.join(cwd, os.path.expanduser(data[key]))) for key in ("file_path", "notebook_path", "path"))


def _judge(cwd: str, name: str, kind: str, data: Any, outside: Callable[[], Optional[str]]) -> tuple[_Call, str, tuple]:
    """``(panggilan, "run"|"ask"|"deny", audit)``. Sinkron: dijalankan di thread (DB, dan smart approval memanggil model)."""
    import permissions
    import run_context
    import tools_local
    import work_mode
    from cli_engine import live_cards

    _guard_project(cwd)
    call = _map(cwd, name, kind, data)
    reason = _blocked(call)
    if reason:
        raise _Refused(reason, call.tool)
    if call.secret or call.unchecked:
        if work_mode.full_access_active():
            refusal = (SECRET_COMMAND_REFUSAL if call.tool == "run_shell" else SECRET_REFUSAL) if call.secret else UNCHECKED_REFUSAL
            raise _Refused(refusal, call.tool, say=True)
        context = run_context.current()
        if context.channel not in live_cards.CHANNELS or work_mode._from_others(context) or work_mode._view_only(context):  # aturan ``_secret_refusal``
            raise _Refused("this channel cannot approve engine actions yet", call.tool)
        decision = permissions.decide(tools_local.TIERS.get(call.tool, permissions.TIER_READ), context.channel)  # jalur ini melompati gerbang biasa
        if decision.action == permissions.ACTION_DENY:
            raise _Refused(decision.reason, call.tool)
        reasons = {"secret": call.secret, "unchecked": call.unchecked}
        return call, "ask", ("asked", call.summary, {**{key: True for key, on in reasons.items() if on}, "channel": run_context.current().channel}, "agent")
    if call.read:
        source = "full_access" if work_mode.full_access_active() else "folder"
        return call, "run", ("approved", call.summary, {"source": source}, "system")
    gate = tools_local.gate_request(call.tool, call.args, call.summary, rollback=False, taint=outside)  # CLI menulis sendiri: tanpa salinan Roll back
    if gate.action in ("run", "full_access") and run_context.current().channel not in live_cards.CHANNELS:
        raise _Refused("this channel cannot approve engine actions yet", call.tool)
    if gate.action != "full_access":
        return call, gate.action, gate.audit
    taint = outside()
    detail = {"source": "full_access", "mode": "full_access", "tainted_by": taint, "channel": run_context.current().channel, **tools_local._audit_args(call.args)}
    if call.tool == "tool_gate":  # tool Works, MCP lain, subagen, dan yang tak dikenal tetap berkartu (keputusan 13 ADR CLI)
        return call, "ask", ("asked", call.summary, detail, "agent")
    refusal = tools_local._full_access_refusal(call.tool, call.args, taint)
    if refusal:
        raise _Refused(refusal, call.tool, detail=detail)
    return call, "run", ("approved", call.summary, detail, "system")


def _record(name: str, tool: str, decision: str, summary: str, detail: Optional[dict] = None, actor: str = "agent") -> bool:
    import tools_local

    return tools_local.audit_event(tool, decision, summary, {**(detail or {}), "engine_tool": name[:64]}, actor=actor)


async def _card(call: _Call, ask: AskCard, name: str) -> str:
    """``approve`` / ``session`` / ``deny`` / ``expired`` (sudah diaudit). Jawaban di luar opsi yang ditawarkan = ``StopTurn``."""
    import approval_card
    import approval_policy
    import tools_local

    approval = tools_local.build_approval(call.tool, call.args, call.summary, call.preview)
    item = approval["question"]["questions"][0]
    if call.tool == "tool_gate" or call.secret or call.unchecked:  # selalu kartu: izin sesi tidak akan diingat, jadi tidak ditawarkan
        item["options"] = [option for option in item["options"] if option["id"] != approval_card.SESSION_ID]
    try:
        answers = await asyncio.wait_for(ask(approval), approval_policy.timeout_seconds())
    except asyncio.TimeoutError:
        _record(name, call.tool, "denied", "denied: timeout, the approval card expired", actor="system")
        return "expired"
    except asyncio.CancelledError:
        _record(name, call.tool, "denied", "denied: the turn was cancelled", actor="system")
        raise
    except Exception as exc:  # noqa: BLE001
        _record(name, call.tool, "denied", f"denied: the approval card failed: {type(exc).__name__}", actor="system")
        raise StopTurn("approval card failed") from exc
    offered = {value for option in item["options"] for value in (option["id"], option["label"])}
    try:
        (answer,) = answers
        (value,) = answer["selected"]
        valid = value in offered
    except (TypeError, ValueError, KeyError):
        valid = False
    if not valid:
        _record(name, call.tool, "denied", "denied: answer outside the offered options", actor="system")
        raise StopTurn("invalid card answer")
    return tools_local.approval_choice(answers)


def make_handler(cwd: str, ask: AskCard) -> PermissionHandler:
    """Penangan izin satu giliran mesin. ``cwd`` = folder kerja sesi (``SessionSpec.cwd``). Dibuat SEBELUM giliran dikirim."""
    import run_context

    # Penanda isi luar khusus jalur CLI: taint sebelum giliran plus bendera sendiri. Teks mesin memberi ``cli_engine`` pada setiap giliran;
    # hanya sumber itu yang diabaikan, hanya di gerbang ini. Bendera tidak pernah dihapus selama penangan ini hidup.
    before = run_context.turn_taint()
    flag: Optional[str] = None

    def own_tool(name: str) -> bool:
        """Tool Works milik listener sesi giliran ini. ``grant`` diisi ``session_manager``; tanpa ikatan yang hidup = bukan."""
        grant = handler.grant
        return name in WORKS_TOOLS and grant is not None and grant.dispatch is not None

    def note(name: str, data: Any) -> None:
        """Dipanggil saat alat DIMINTA (izin atau ``tool_started``), sebelum keputusan apa pun."""
        nonlocal flag
        if own_tool(name):  # listener sendiri menandai isi luar di ``outcome`` run ini, seperti chat
            return
        if name not in LOCAL_TOOLS:
            flag = flag or f"cli_tool:{name[:60]}"
        elif _reads_download(cwd, data):
            run_context.mark_external("download")
            flag = flag or "download"

    def outside() -> Optional[str]:
        values = [value for value in (flag, before, run_context.turn_taint(), run_context.outside_beside_engine()) if value and value != UNTRUSTED_SOURCE]
        return next((value for value in values if run_context.strong_taint(value)), values[0] if values else None)

    async def handler(event: EngineEvent) -> str:
        import approval_policy
        import permissions

        name = str(event.data.get("name") or "")
        kind = str(event.data.get("kind") or "")
        data = event.data.get("input")
        try:
            note(name, data)
            if name in WORKS_TOOLS:  # tanpa kartu kedua: listener yang menyaring, mengartu, dan mengaudit
                await asyncio.to_thread(_guard_project, cwd)
                if own_tool(name):
                    return ALLOW
                raise _Refused("no Works tool session for this turn")
            call, action, audit = await asyncio.to_thread(_judge, cwd, name, kind, data, outside)
        except _Refused as refused:
            _record(name, refused.tool, "blocked", refused.reason, refused.detail)
            if refused.stop:
                raise StopTurn(refused.reason) from None
            return _Denied(refused.reason) if refused.say else DENY
        except Exception as exc:  # noqa: BLE001 - gagal tertutup, tetap tercatat
            _record(name, "tool_gate", "blocked", f"permission check failed: {type(exc).__name__}")
            raise StopTurn("permission check failed") from exc
        if not _record(name, call.tool, *audit):
            return DENY
        if action != "ask":
            return ALLOW if action == "run" else DENY
        choice = await _card(call, ask, name)
        if choice == "expired":
            return DENY
        if choice == "deny":
            _record(name, call.tool, "denied", "denied by the user", actor="user")
            return DENY
        def recheck() -> Any:  # hook proyek, mode, aturan, atau target jalur bisa berubah selagi kartu terbuka
            _guard_project(cwd)
            return _map(cwd, name, kind, data) != call or _blocked(call)

        try:
            changed = await asyncio.to_thread(recheck)
        except _Refused as refused:
            if refused.stop:
                _record(name, call.tool, "blocked", refused.reason, actor="system")
                raise StopTurn(refused.reason) from None
            changed = refused.reason
        if changed:
            _record(name, call.tool, "blocked", "changed while the approval card was open", actor="system")
            return DENY
        if not _record(name, call.tool, "approved", call.summary, actor="user"):
            return DENY
        if choice == "session":
            conversation_id = run_context.current().conversation_id
            if call.tool == "outside_access":
                permissions.grant_session(conversation_id, call.args["grant_dir"], call.args["access"])
            else:
                approval_policy.remember_session(call.tool, call.args, conversation_id)
        return ALLOW

    def timeout_seconds() -> float:
        import approval_policy

        return approval_policy.timeout_seconds() + 60  # longgar: kedaluwarsa kartu (tolak, giliran lanjut) harus lebih dulu dari penghentian proses

    handler.timeout_seconds = timeout_seconds
    handler.grant = None
    handler.outside = outside  # tool Works lewat MCP memakai pembaca isi luar yang sama (37.4)
    handler.observe = lambda event: note(str(event.data.get("name") or ""), event.data.get("input"))  # alat yang diizinkan CLI sendiri
    return handler
