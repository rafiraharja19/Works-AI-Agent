"""Kebijakan persetujuan tool (Fase 15.1-f): blocklist keras, aturan regex izinkan/tolak, izin sesi, dan batas waktu kartu.

Urutan keputusan untuk tool berefek samping (``tools_local.request_approval``), dari yang paling kuat:
1. kebijakan kanal (``permissions.decide``: mis. shell di Telegram) -> tolak;
2. **blocklist keras** (``hard_block``): perintah yang dapat menghancurkan mesin; ada di kode, tidak bisa dimatikan, menang atas segalanya;
3. aturan **tolak** (``approval_rules``) -> tolak; aturan tolak menang atas aturan izinkan dan izin sesi;
4. aturan **izinkan** atau izin **sesi** ("Setujui sesi ini") -> jalan tanpa kartu, tetap tercatat di ``audit_log``;
5. selain itu kartu persetujuan (kedaluwarsa setelah ``timeout_seconds``; jawaban terlambat = tolak).
Aturan dibuat pengguna lewat API/UI; agent tidak punya tool untuk mengubahnya.
"""

from __future__ import annotations

import json
import os
import ntpath
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from store import audit, db

TOOL_FILE_FAMILY = frozenset({"write_file", "edit", "apply_patch"})
RULE_TOOLS = ("run_shell", "file", "mcp_call")
RULE_ACTIONS = ("allow", "deny")
MAX_PATTERN_CHARS = 300
MAX_NOTE_CHARS = 200
MAX_TARGET_CHARS = 2000

SETTING_KEY = "approval_timeout_minutes"
SMART_KEY = "smart_approval_enabled"
SMART_JUDGE_KEY = "smart_approval_judge"
SMART_STRICTNESS_KEY = "smart_approval_strictness"
DEFAULT_TIMEOUT_MINUTES = 10  # PLAN 3.4
TIMEOUT_BOUNDS = (1, 1440)
SMART_JUDGES = ("fast", "decision")
DEFAULT_SMART_JUDGE = "fast"
SMART_STRICTNESS_THRESHOLDS: dict[str, float] = {
    "strict": 0.95,
    "normal": 0.85,
    "relaxed": 0.75,
}
SMART_STRICTNESS_LEVELS = tuple(SMART_STRICTNESS_THRESHOLDS)
DEFAULT_SMART_STRICTNESS = "normal"


# --- blocklist keras --------------------------------------------------------------------------------------------------

_WRAPPERS = frozenset({"powershell", "pwsh", "cmd", "sh", "bash", "zsh", "dash"})
_PREFIXES = frozenset({"sudo", "doas", "nohup", "time", "call", "exec", "command", "env", "start"})
_INLINE_FLAGS = frozenset({"-c", "-command", "/c", "/k", "-lc"})
_DELETE_COMMANDS = frozenset({"rm", "del", "erase", "rd", "rmdir", "remove-item", "ri"})
_RECURSIVE_FLAGS = frozenset({"-r", "-recurse", "/s", "--recursive"})
_HOME_NAME = r"(?:~|\$home|\$\{home\}|\$userprofile|\$\{userprofile\}|\$env:userprofile|\$\{env:userprofile\}|%userprofile%)"
_ROOT_TARGET = re.compile(rf"^(?:/|/\*|{_HOME_NAME}(?:[\\/](?:\*(?:\.\*)?)?)?)$", re.IGNORECASE)
_WINDOWS_TARGET = re.compile(
    r"^[a-z]:[\\/]?(?:\*(?:\.\*)?)?$|^[a-z]:[\\/](?:windows(?:[\\/]system32)?|users|program files(?: \(x86\))?|programdata)[\\/]?(?:\*(?:\.\*)?)?$",
    re.IGNORECASE,
)
# Ejaan lain untuk tempat yang sama, disamakan dulu: ``/c/...`` (Git Bash, MSYS, WSL, Cygwin) dan variabel folder sistem (PowerShell, cmd).
_POSIX_DRIVE = re.compile(r"^(?:/mnt|/cygdrive)?/([a-z])(?=/|$)", re.IGNORECASE)
_SYSTEM_VAR = re.compile(r"^(?:\$env:|\$\{env:|%)(systemroot|windir|programfiles(?:\(x86\))?|programdata|systemdrive|homedrive)[}%]?(?=[\\/]|$)", re.IGNORECASE)
_SYSTEM_FOLDERS = {"systemroot": "c:/windows", "windir": "c:/windows", "programfiles": "c:/program files", "programfiles(x86)": "c:/program files (x86)",
                   "programdata": "c:/programdata", "systemdrive": "c:", "homedrive": "c:"}
_CMD_STYLE = frozenset({"del", "erase", "rd", "rmdir", "dir"})
_CMD_FLAGS = re.compile(r"(?:/[a-z?](?::[^/\\]*)?)+", re.IGNORECASE)  # ``/s/q``: satu token, beberapa bendera
_FILTERED = re.compile(r"[^\\/]*\.[a-z0-9_]+", re.IGNORECASE)  # ``*.pyc``, ``thumbs.db``; bukan ``*``, ``*.*``, atau ``Win*``
_FORK_BOMB = re.compile(r":\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:")
# Hapus lewat pipa: tahap awal mendaftar akar drive atau folder pengguna, tahap sesudahnya menghapus.
_LIST_COMMANDS = frozenset({"get-childitem", "gci", "ls", "dir", "get-item", "gi"})
_EACH_COMMANDS = frozenset({"%", "foreach", "foreach-object"})
_DELETE_WORD = re.compile(r"(?<![\w$-])(?:rm|del|erase|rd|rmdir|remove-item|ri|delete)(?![\w-])", re.IGNORECASE)
_MERGE_REDIRECT = re.compile(r"\d?>&\d")  # ``2>&1`` bukan pemisah perintah
_DISK_COMMANDS = frozenset({"clear-disk", "initialize-disk", "remove-partition"})
_POWER_COMMANDS = frozenset({"shutdown", "restart-computer", "stop-computer", "reboot", "poweroff", "halt"})


def _segments(command: str) -> list[list[str]]:
    """Pecah perintah menjadi segmen (pemisah ``; | & newline`` di luar kutip) dan tiap segmen menjadi token tanpa kutip."""
    return [tokens for _, tokens in _split(command)]


def _split(command: str) -> list[tuple[bool, list[str]]]:
    """``_segments`` plus penanda apakah segmen menerima pipa dari segmen sebelumnya."""
    segments: list[list[str]] = [[]]
    piped: list[bool] = [False]
    token: list[str] = []
    quote = ""
    in_token = False

    def end_token() -> None:
        nonlocal in_token
        if in_token:
            segments[-1].append("".join(token))
            token.clear()
            in_token = False

    for char in command:
        if quote:
            if char == quote:
                quote = ""
            else:
                token.append(char)
        elif char in "\"'":
            quote = char
            in_token = True
        elif char in ";|&\n":
            end_token()
            if segments[-1]:
                segments.append([])
                piped.append(char == "|")
            elif char != "\n":  # baris baru sesudah ``|`` melanjutkan pipa
                piped[-1] = char == "|"
        elif char.isspace():
            end_token()
        else:
            token.append(char)
            in_token = True
    end_token()
    return [(flag, segment) for flag, segment in zip(piped, segments) if segment]


def _program(tokens: list[str]) -> tuple[str, list[str]]:
    index = 0
    while index < len(tokens) and tokens[index].lower() in _PREFIXES:
        index += 1
    if index >= len(tokens):
        return "", []
    name = re.split(r"[\\/]", tokens[index])[-1].lower()
    name = name[:-4] if name.endswith((".exe", ".com", ".cmd", ".bat")) else name
    args = [_unwrap(arg) for arg in tokens[index + 1 :]]
    return name.lstrip("@$({"), args


def _unwrap(arg: str) -> str:
    """``C:\\)`` dari ``(gci C:\\)`` menjadi ``C:\\``; kurung yang berpasangan (``Program Files (x86)``) tetap."""
    while arg.endswith(")") and arg.count(")") > arg.count("("):
        arg = arg[:-1]
    return arg


def _is_critical(arg: str) -> bool:
    target = re.sub(r"^-[A-Za-z]+:", "", arg)  # PowerShell: ``-Path:C:\``
    target = _SYSTEM_VAR.sub(lambda match: _SYSTEM_FOLDERS[match[1].lower()], target.replace("\\", "/"))
    target = _POSIX_DRIVE.sub(r"\1:", target)
    target = re.sub(r"/{2,}", "/", target)
    target = re.sub(r"/\.(?=/|$)", "", target) or "/"  # ``~/.`` dan ``/.``
    if _ROOT_TARGET.match(target) or _WINDOWS_TARGET.match(target):
        return True
    target = re.sub(rf"^{_HOME_NAME}(?=/|$)", lambda _: str(Path.home()).replace("\\", "/"), target, flags=re.IGNORECASE)
    if ".." in target.split("/"):  # ``~/..``, ``c:/windows/../windows``: nilai lagi sesudah dirapikan
        target = ntpath.normpath(target).replace("\\", "/")
        if _ROOT_TARGET.match(target) or _WINDOWS_TARGET.match(target):
            return True
    folder = re.sub(r"(?:/\*(?:\.\*)?|/)$", "", target)
    return folder.lower() == str(Path.home()).replace("\\", "/").lower()


def _recurses(name: str, args: list[str]) -> bool:
    flags = [arg.lower().split(":")[0] for arg in args]  # PowerShell: ``-rec``, ``-Recurse:$true``
    return any(flag in _RECURSIVE_FLAGS or (len(flag) > 1 and "-recurse".startswith(flag)) or (name == "rm" and re.fullmatch(r"-[a-z]*r[a-z]*", flag) is not None) for flag in flags)


def _cmd_args(name: str, args: list[str]) -> tuple[list[str], list[str]]:
    """``(bendera dipecah, argumen yang bisa berupa target)``: di perintah gaya cmd, ``/s`` adalah bendera, bukan drive S:."""
    if name not in _CMD_STYLE:
        return args, args
    flags = [part for arg in args if _CMD_FLAGS.fullmatch(arg) for part in re.findall(r"/[^/]+", arg)]
    targets = [arg for arg in args if not _CMD_FLAGS.fullmatch(arg)]
    return flags + targets, targets


def _find_deletes(args: list[str]) -> bool:
    """``find <akar> ... -delete`` atau ``-exec rm``. Saringan ``-name`` tidak meringankan: ragu = tolak."""
    roots: list[str] = []
    for arg in args:
        if arg in ("-H", "-L", "-P") and not roots:
            continue
        if arg.startswith("-") or arg in ("(", "!"):
            break
        roots.append(arg)
    deletes = "-delete" in args or any(flag in ("-exec", "-execdir") and _program([after])[0] in _DELETE_COMMANDS for flag, after in zip(args, args[1:]))
    return deletes and any(map(_is_critical, roots))


def _filtered(args: list[str], recursed: bool) -> bool:
    """Daftar tersaring (``-Filter *.pyc``, ``-Include``) bukan "seisi folder". ``-Include`` tanpa rekursi diabaikan PowerShell."""
    for index, arg in enumerate(args):
        flag, _, value = arg.partition(":")
        flag = flag.lower()
        is_filter = len(flag) > 3 and "-filter".startswith(flag)
        if not is_filter and not (recursed and len(flag) > 2 and "-include".startswith(flag)):
            continue
        value = value or (args[index + 1] if index + 1 < len(args) else "")
        if all(_FILTERED.fullmatch(part.strip()) for part in value.split(",")):
            return True
    return False


# shortcut: teks saja. ``cd ~ && rm -rf .``, ``[IO.Directory]::Delete``, dan variabel buatan sendiri lolos; penjaganya kartu persetujuan.
def _segment_reason(name: str, args: list[str]) -> Optional[str]:
    lowered = [arg.lower() for arg in args]
    if name in _DELETE_COMMANDS:
        flags, targets = _cmd_args(name, args)
        if _recurses(name, flags) and any(map(_is_critical, targets)):
            return "delete_root"
    if name == "find" and _find_deletes(args):
        return "delete_root"
    if name == "format-volume" or (name == "format" and any(re.fullmatch(r"[a-z]:\\?", arg, re.IGNORECASE) for arg in args)):
        return "format_drive"
    if name in _DISK_COMMANDS:
        return "wipe_disk"
    if name.startswith("mkfs"):
        return "make_filesystem"
    if name == "dd" and any(re.match(r"of=(?:/dev/|\\\\\.\\)", arg, re.IGNORECASE) for arg in args):
        return "write_device"
    if name == "diskpart":
        return "diskpart"
    if name == "cipher" and any(arg.startswith("/w") for arg in lowered):
        return "wipe_free_space"
    if name == "vssadmin" and "delete" in lowered and "shadows" in lowered:
        return "delete_shadow_copies"
    if name == "bcdedit" and "/delete" in lowered:
        return "edit_boot_config"
    if name == "reg" and "delete" in lowered and any(arg.startswith(("hklm", "hkey_local_machine")) for arg in lowered):
        return "delete_registry_machine"
    if name in _POWER_COMMANDS:
        return "power_off"
    return None


def _scan(command: str, depth: int = 0) -> Optional[str]:
    critical = recursed = False  # sifat tahap-tahap sebelumnya di pipa yang sama
    for piped, tokens in _split(_MERGE_REDIRECT.sub(" ", command)):
        name, args = _program(tokens)
        if not piped:
            critical = recursed = False
        deletes = name in _DELETE_COMMANDS or (name in _EACH_COMMANDS and _DELETE_WORD.search(" ".join(args)) is not None)
        if critical and deletes and (recursed or _recurses(name, _cmd_args(name, args)[0])):
            return "delete_root"
        if name in _LIST_COMMANDS:
            expanded, targets = _cmd_args(name, args)
            flags = [arg.lower().split(":")[0] for arg in expanded]  # ``-s`` alias -Recurse; ``-Depth`` menyiratkannya
            here = _recurses(name, expanded) or any(flag == "-s" or (len(flag) > 3 and "-depth".startswith(flag)) for flag in flags)
            critical = critical or (any(map(_is_critical, targets)) and not _filtered(args, here))
            recursed = recursed or here
        reason = _segment_reason(name, args)
        if reason:
            return reason
        if name in _WRAPPERS and depth < 3:  # powershell -Command "...", cmd /c ..., sh -c '...'
            for index, arg in enumerate(args):
                if arg.lower() in _INLINE_FLAGS:
                    nested = _scan(" ".join(args[index + 1 :]), depth + 1)
                    if nested:
                        return nested
                    break
    return None


BLOCKLIST_DESCRIPTIONS: dict[str, str] = {
    "delete_root": "Recursive delete of a drive root, the home folder, or a system folder, also through a pipe (rm -rf /, del /s C:\\, Get-ChildItem C:\\ -Recurse | Remove-Item)",
    "format_drive": "Formatting a drive (format C:, Format-Volume)",
    "wipe_disk": "Erasing a disk or partition (Clear-Disk, Initialize-Disk, Remove-Partition)",
    "make_filesystem": "Creating a filesystem on a device (mkfs)",
    "write_device": "Writing straight to a disk device (dd of=/dev/...)",
    "diskpart": "Disk partitioning (diskpart)",
    "wipe_free_space": "Wiping free disk space (cipher /w)",
    "delete_shadow_copies": "Deleting Windows shadow copies (vssadmin delete shadows)",
    "edit_boot_config": "Deleting boot configuration entries (bcdedit /delete)",
    "delete_registry_machine": "Deleting machine registry keys (reg delete HKLM)",
    "fork_bomb": "Fork bomb",
    "power_off": "Shutting down or restarting the computer (shutdown, Restart-Computer, Stop-Computer)",
}


def hard_block(command: str) -> Optional[dict[str, str]]:
    """``{"id", "description"}`` bila perintah masuk blocklist keras; ``None`` bila tidak. Tidak bisa dimatikan dan menang atas aturan izinkan."""
    if not isinstance(command, str):
        return None
    reason = "fork_bomb" if _FORK_BOMB.search(command) else _scan(command)
    return {"id": reason, "description": BLOCKLIST_DESCRIPTIONS[reason]} if reason else None


def blocklist() -> list[dict[str, str]]:
    return [{"id": key, "description": value} for key, value in BLOCKLIST_DESCRIPTIONS.items()]


# --- aturan regex -----------------------------------------------------------------------------------------------------


def touches_outside(args: dict[str, Any], conversation_id: Optional[str] = None) -> bool:
    """True bila ada jalur ``from``/``to`` yang tidak berada di folder izin ``readwrite`` biasa (izin sesi/sekali tidak dihitung)."""
    import permissions

    paths = [path for path in targets_for("move_files", args) if path]
    return not paths or any(not permissions.inside_allowed(path, "readwrite", conversation_id) for path in paths)


def rule_tool_for(tool: str) -> Optional[str]:
    if tool == "run_shell":
        return "run_shell"
    if tool in TOOL_FILE_FAMILY or tool == "move_files":
        return "file"
    if tool == "mcp_call":
        return "mcp_call"
    return None


def targets_for(tool: str, args: dict[str, Any]) -> list[str]:
    """Teks yang dicocokkan aturan: perintah shell, path tiap berkas, atau ``server:tool`` MCP."""
    if tool == "run_shell":
        return [str(args.get("command") or "")[:MAX_TARGET_CHARS]]
    if tool == "write_file" or tool == "edit":
        return [str(args.get("path") or "")]
    if tool == "apply_patch":
        changes = args.get("changes")
        return sorted({str(change.get("path") or "") for change in changes if isinstance(change, dict)}) if isinstance(changes, list) else []
    if tool == "move_files":
        moves = args.get("moves")
        return sorted({str(item.get(key) or "") for item in moves if isinstance(item, dict) for key in ("from", "to")}) if isinstance(moves, list) else []
    if tool == "mcp_call":
        return [f"{args.get('server') or ''}:{args.get('tool') or ''}"]
    return []


def _row_to_rule(row: dict[str, Any]) -> dict[str, Any]:
    return {"id": row["id"], "created_at": row["created_at"], "action": row["action"], "tool": row["tool"], "pattern": row["pattern"], "note": row["note"], "folder": row["folder"], "enabled": bool(row["enabled"])}


def list_rules() -> list[dict[str, Any]]:
    return [_row_to_rule(row) for row in db.rows("SELECT * FROM approval_rules ORDER BY id")]


def add_rule(action: str, tool: str, pattern: str, note: str = "", folder: str = "") -> dict[str, Any]:
    """``folder`` (26.2) membatasi aturan izinkan pada folder kerja shell atau path berkas di dalamnya; ``""`` = di mana saja."""
    if action not in RULE_ACTIONS:
        raise ValueError(f"action must be one of: {', '.join(RULE_ACTIONS)}")
    if tool not in RULE_TOOLS:
        raise ValueError(f"tool must be one of: {', '.join(RULE_TOOLS)}")
    if not isinstance(pattern, str) or not pattern.strip() or len(pattern) > MAX_PATTERN_CHARS:
        raise ValueError(f"pattern must be 1 to {MAX_PATTERN_CHARS} characters")
    try:
        re.compile(pattern)
    except re.error as exc:
        raise ValueError(f"invalid regular expression: {exc}") from None
    if not isinstance(note, str) or len(note) > MAX_NOTE_CHARS:
        raise ValueError(f"note must be at most {MAX_NOTE_CHARS} characters")
    if folder and (action != "allow" or tool == "mcp_call" or not os.path.isabs(folder)):
        raise ValueError("folder is only valid as an absolute path on an allow rule for run_shell or file")
    cursor = db.execute("INSERT INTO approval_rules (action, tool, pattern, note, folder) VALUES (?, ?, ?, ?, ?)", (action, tool, pattern, note.strip(), audit.normalize(folder) if folder else ""))
    return _row_to_rule(db.row("SELECT * FROM approval_rules WHERE id = ?", (cursor.lastrowid,)))


def set_enabled(rule_id: int, enabled: bool) -> Optional[dict[str, Any]]:
    if not db.execute("UPDATE approval_rules SET enabled = ? WHERE id = ?", (1 if enabled else 0, rule_id)).rowcount:
        return None
    return _row_to_rule(db.row("SELECT * FROM approval_rules WHERE id = ?", (rule_id,)))


def delete_rule(rule_id: int) -> bool:
    return bool(db.execute("DELETE FROM approval_rules WHERE id = ?", (rule_id,)).rowcount)


def _matching(rule: dict[str, Any], target: str) -> bool:
    try:
        return re.search(rule["pattern"], target, re.IGNORECASE) is not None
    except re.error:
        return False


def rule_covers(rule: dict[str, Any], tool: str, args: dict[str, Any]) -> bool:
    """True bila aturan izinkan mencakup SELURUH target panggilan ini (dan folder aturannya, bila ada)."""
    targets = targets_for(tool, args)
    # 26.2: target shell dipotong; ekor yang tidak terlihat aturan tidak boleh ikut diizinkan
    if not targets or (tool == "run_shell" and len(str(args.get("command") or "")) > MAX_TARGET_CHARS):
        return False
    if not all(_matching(rule, target) for target in targets):
        return False
    folder = rule.get("folder")
    if not folder:
        return True
    if tool == "mcp_call":
        return False
    paths = [args.get("cwd")] if tool == "run_shell" else targets
    return all(isinstance(path, str) and os.path.isabs(path) and _inside(path, folder) for path in paths)


def _inside(path: str, folder: str) -> bool:
    import permissions

    return permissions._is_within(audit.normalize(path), audit.normalize(folder))


def _enabled_rules(kind: str, action: str) -> list[dict[str, Any]]:
    return [_row_to_rule(row) for row in db.rows("SELECT * FROM approval_rules WHERE tool = ? AND action = ? AND enabled = 1 ORDER BY id", (kind, action))]


# --- izin sesi --------------------------------------------------------------------------------------------------------

# Semua tool yang bisa menjeda giliran dengan kartu persetujuan (``__approval__``). SATU sumber untuk ``tools_local.run_approval`` dan ``resume_guard._valid_approval``:
# tool yang tidak ada di sini tidak bisa dilanjutkan setelah pengguna menjawab (jawaban ditolak 400). Temuan uji live 1.4.0: jadwal, hook, pesan, dan agent coding sempat tidak ada.
APPROVAL_TOOLS = ("write_file", "edit", "apply_patch", "run_shell", "mcp_call", "schedule_manage", "tool_gate", "send_message", "coding_agent", "vault_fill", "execute_code", "outside_access", "move_files", "cleanup_temp_files", "propose_plan", "browser_manage", "secret_file_access")

# Tool yang SELALU lewat kartu: tidak ada izin sesi (tidak ditawarkan di kartu, tidak diingat, tidak dipakai saat evaluasi).
NO_SESSION_TOOLS = frozenset({"schedule_manage", "tool_gate", "send_message", "coding_agent", "vault_fill", "execute_code", "outside_access", "move_files", "cleanup_temp_files", "propose_plan", "browser_manage", "secret_file_access"})
# Tool yang kartunya TIDAK menawarkan "Setujui sesi ini" sama sekali. Kartu jadwal, pesan, dan hook tetap menawarkannya (tanpa efek, lihat C3-04): perilaku lama tidak diubah.
HIDE_SESSION_OPTION = frozenset({"cleanup_temp_files", "coding_agent", "vault_fill", "execute_code", "propose_plan", "browser_manage", "secret_file_access"})

_session: dict[str, set[str]] = {}
_session_lock = threading.Lock()


def session_key(tool: str, args: dict[str, Any]) -> str:
    """Kunci izin sesi: semua tool berkas satu keluarga, shell = perintah dan folder kerja yang sama persis, MCP = ``server:tool``."""
    if tool in TOOL_FILE_FAMILY:
        return "files"
    if tool == "run_shell":
        return f"shell:{args.get('cwd') or ''}:{str(args.get('command') or '').strip()}"
    return f"mcp:{args.get('server') or ''}:{args.get('tool') or ''}"


def remember_session(tool: str, args: dict[str, Any], conversation_id: Optional[str]) -> None:
    if tool in NO_SESSION_TOOLS:
        return
    with _session_lock:
        _session.setdefault(conversation_id or "", set()).add(session_key(tool, args))


def clear_session() -> int:
    with _session_lock:
        count = sum(len(keys) for keys in _session.values())
        _session.clear()
    return count


def session_count() -> int:
    with _session_lock:
        return sum(len(keys) for keys in _session.values())


# --- Google Workspace MCP (19.7): tool tulis SELALU kartu ------------------------------------------------------------------

GOOGLE_SERVER_ID = "google-workspace"  # id item katalog = id server MCP (curated.json)
# Daftar baca eksplisit (workspace-mcp 2.2.1). Selain ini (kirim email/draf, tulis kalender, bagikan Drive, ubah dokumen, semua ``manage_*``/``batch_*`` yang
# mencampur baca dan tulis, dan tool yang belum dikenal) dianggap TULIS: tidak ada anotasi ``readOnlyHint`` atau aturan izinkan yang bisa melonggarkannya.
GOOGLE_READ_TOOLS = frozenset(
    {
        "search_gmail_messages", "get_gmail_message_content", "get_gmail_messages_content_batch", "get_gmail_thread_content", "get_gmail_threads_content_batch",
        "get_gmail_attachment_content", "list_gmail_labels", "list_gmail_filters",
        "list_calendars", "get_events", "query_freebusy",
        "search_drive_files", "get_drive_file_content", "list_drive_items", "get_drive_file_permissions", "check_drive_file_public_access",
        "search_docs", "get_doc_content", "list_docs_in_folder", "inspect_doc_structure", "get_doc_as_markdown",
        "list_spreadsheets", "get_spreadsheet_info", "read_sheet_values", "list_sheet_tables",
        "list_task_lists", "get_task_list", "list_tasks", "get_task",
        "list_contacts", "get_contact", "search_contacts", "list_contact_groups", "get_contact_group",
    }
)  # fmt: skip


def is_google_write(tool: str, args: dict[str, Any]) -> bool:
    """Panggilan MCP ke server Google Workspace untuk tool yang bukan baca-saja eksplisit."""
    return tool == "mcp_call" and args.get("server") == GOOGLE_SERVER_ID and str(args.get("tool") or "") not in GOOGLE_READ_TOOLS


# --- izin situs browser per percakapan (19.10a) ----------------------------------------------------------------------

BROWSER_SERVER_ID = "playwright-browser"  # = browser_control.SERVER_ID (dijaga tes); konstanta sendiri supaya modul ini tidak mengimpor browser_control


def _browser_key(host: str) -> str:
    return f"browser-site:{host.strip().lower()}"


def is_browser_call(tool: str, args: dict[str, Any]) -> bool:
    return tool == "mcp_call" and args.get("server") == BROWSER_SERVER_ID


def grant_browser_host(conversation_id: Optional[str], host: str) -> None:
    """Izinkan SATU situs di browser Works untuk percakapan ini sampai aplikasi ditutup atau browser dimatikan. Selalu per situs, tidak pernah per tool."""
    if not host or not host.strip():
        return
    with _session_lock:
        _session.setdefault(conversation_id or "", set()).add(_browser_key(host))


def browser_host_granted(conversation_id: Optional[str], host: str) -> bool:
    """Situs itu (atau induknya) sudah diizinkan untuk percakapan ini."""
    host = (host or "").strip().lower()
    if not host:
        return False
    with _session_lock:
        keys = _session.get(conversation_id or "", set())
        return any(key.startswith("browser-site:") and (host == key[13:] or host.endswith("." + key[13:])) for key in keys)


def browser_granted_hosts() -> list[str]:
    """Situs yang diizinkan di semua percakapan (hanya nama situs; untuk tampilan status)."""
    with _session_lock:
        return sorted({key[13:] for keys in _session.values() for key in keys if key.startswith("browser-site:")})


def clear_browser_grants() -> None:
    with _session_lock:
        for keys in _session.values():
            keys -= {key for key in keys if key.startswith("browser-site:")}


def _session_allows(tool: str, args: dict[str, Any], conversation_id: Optional[str]) -> bool:
    if tool in NO_SESSION_TOOLS:
        return False
    with _session_lock:
        return session_key(tool, args) in _session.get(conversation_id or "", ())


# --- keputusan --------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Verdict:
    kind: str  # block | deny | allow | session | ask
    reason: str = ""
    rule_id: Optional[int] = None


def restrictions(tool: str, args: dict[str, Any]) -> Optional[Verdict]:
    """Hanya larangan (blocklist keras lalu aturan tolak): dipakai juga saat eksekusi kartu yang sudah disetujui."""
    if tool == "run_shell":
        blocked = hard_block(str(args.get("command") or ""))
        if blocked:
            return Verdict("block", blocked["description"])
    kind = rule_tool_for(tool)
    if kind:
        targets = targets_for(tool, args)
        for rule in _enabled_rules(kind, "deny"):
            if any(_matching(rule, target) for target in targets):
                return Verdict("deny", f"Denied by your rule: {rule['pattern']}", rule["id"])
    return None


def evaluate(tool: str, args: dict[str, Any], conversation_id: Optional[str] = None) -> Verdict:
    """Keputusan lengkap untuk sebuah permintaan tool berefek samping (setelah kebijakan kanal)."""
    restricted = restrictions(tool, args)
    if restricted:
        return restricted
    import work_mode  # impor lokal: work_mode membaca bot_policy, yang mengimpor modul ini

    if work_mode.full_access_active():  # setelah semua batas keras; tools_local.request_approval menegakkan sisanya
        return Verdict("full_access")
    if is_browser_call(tool, args):  # browser (19.10a): aturan izinkan dan izin sesi per tool tidak berlaku; situs diputuskan browser_control.plan dan izin per situs per percakapan
        return Verdict("ask")
    if is_google_write(tool, args):  # Google tulis (19.7): aturan izinkan dan izin sesi tidak berlaku; selalu kartu (aturan tolak dan blocklist di atas tetap menang)
        return Verdict("ask")
    if tool == "move_files" and touches_outside(args):  # 21.6-2 (B-F2): pemindahan yang menyentuh jalur di luar folder izin selalu kartu
        return Verdict("ask", "A path is outside your allowed folders")
    kind = rule_tool_for(tool)
    if kind:
        for rule in _enabled_rules(kind, "allow"):
            if rule_covers(rule, tool, args):
                return Verdict("allow", f"Allowed by your rule: {rule['pattern']}", rule["id"])
    if _session_allows(tool, args, conversation_id):
        return Verdict("session", "Allowed for this session")
    return Verdict("ask")


# --- pengaturan (batas waktu kartu) ----------------------------------------------------------------------------------


def _read_choice(key: str, allowed: tuple[str, ...], default: str) -> str:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if not row:
        return default
    raw = row["value"]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, str):
                raw = parsed
        except ValueError:
            pass
    return raw if isinstance(raw, str) and raw in allowed else default


def _write_setting(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), db.now_iso()),
    )


def get_settings() -> dict[str, Any]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    minutes = DEFAULT_TIMEOUT_MINUTES
    if row:
        try:
            value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
            if isinstance(value, int) and not isinstance(value, bool) and TIMEOUT_BOUNDS[0] <= value <= TIMEOUT_BOUNDS[1]:
                minutes = value
        except ValueError:
            pass
    smart = db.row("SELECT value FROM app_settings WHERE key = ?", (SMART_KEY,))
    return {
        "timeout_minutes": minutes,
        "smart_approval": bool(smart) and str(smart["value"]).strip().lower() == "true",
        "smart_approval_judge": _read_choice(SMART_JUDGE_KEY, SMART_JUDGES, DEFAULT_SMART_JUDGE),
        "smart_approval_strictness": _read_choice(SMART_STRICTNESS_KEY, SMART_STRICTNESS_LEVELS, DEFAULT_SMART_STRICTNESS),
    }


def update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    unknown = set(changes) - {"timeout_minutes", "smart_approval", "smart_approval_judge", "smart_approval_strictness"}
    if unknown:
        raise ValueError(f"unknown setting: {sorted(unknown)[0]}")
    value = changes.get("timeout_minutes")
    low, high = TIMEOUT_BOUNDS
    if value is not None:
        if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
            raise ValueError(f"timeout_minutes must be an integer from {low} to {high}")
        _write_setting(SETTING_KEY, value)
    smart = changes.get("smart_approval")
    if smart is not None:
        if not isinstance(smart, bool):
            raise ValueError("smart_approval must be true or false")
        _write_setting(SMART_KEY, smart)
    judge = changes.get("smart_approval_judge")
    if judge is not None:
        if not isinstance(judge, str) or judge not in SMART_JUDGES:
            raise ValueError(f"smart_approval_judge must be one of: {', '.join(SMART_JUDGES)}")
        _write_setting(SMART_JUDGE_KEY, judge)
    strictness = changes.get("smart_approval_strictness")
    if strictness is not None:
        if not isinstance(strictness, str) or strictness not in SMART_STRICTNESS_LEVELS:
            raise ValueError(f"smart_approval_strictness must be one of: {', '.join(SMART_STRICTNESS_LEVELS)}")
        _write_setting(SMART_STRICTNESS_KEY, strictness)
    return get_settings()


def timeout_seconds() -> int:
    return get_settings()["timeout_minutes"] * 60

