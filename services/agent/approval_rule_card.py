"""Aturan izinkan dari kartu izin (26.2): pola gaya glob menjadi regex berjangkar, saran, pratinjau, dan validasi kartu.

Pola dan target berasal dari kartu yang tersimpan di server; klien hanya mengirim ``pattern`` dan ``scope``. Folder cakupan diturunkan server.
Hanya dipakai rute HTTP: agent tidak punya tool untuk membuat aturan.
"""

from __future__ import annotations

import os
import re
from typing import Any, Optional

import approval_card
import approval_policy as policy
import pending_tool_calls
import permissions
import resume_guard
import tools_local
from store import audit, chat_data

SCOPES = ("folder", "everywhere")

# Karakter yang tidak boleh ada di pola ber-``*`` maupun dilewati ``*``: pemisah dan redirect shell, substitusi, grup/blok PowerShell, baris baru.
_SAFE = r"[^;&|<>`$(){}\x00-\x08\x0a-\x1f\x85\u2028\u2029]"
_UNSAFE_STEM = re.compile(r"[;&|<>`$(){}\x00-\x08\x0a-\x1f\x85\u2028\u2029]")
# Program yang argumennya adalah perintah lain: ``*`` setelahnya sama dengan mengizinkan apa saja.
_RUNS_ANYTHING = policy._WRAPPERS | {
    "iex", "invoke-expression", "invoke-command", "icm", "start-process", "saps", "start-job", "sajb", "invoke-item", "ii",
    "wsl", "ssh", "xargs", "mshta", "rundll32", "regsvr32", "forfiles", "runas", "wmic", "conhost", "schtasks",
}
# Subperintah yang menjalankan argumen berikutnya (``uv run``, ``npm exec``, ``bun x``): sesuatu harus disebut sebelum ``*``.
_RUNNER_WORDS = frozenset({"run", "exec", "dlx", "x"})
_INTERPRETERS = frozenset({"python", "py", "node", "deno", "bun", "bunx", "npx", "ruby", "perl"})
_INLINE_CODE = frozenset({"-c", "-e", "--eval", "-p", "--print", "-command"})
_FILE_GUARD = r"(?!.*\.\.)"
_FILE_TAIL = r"(?:[\\/].*)?$"


class CardRuleError(ValueError):
    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def _rejected(message: str) -> CardRuleError:
    return CardRuleError("rule_pattern_rejected", message)


def _not_allowed(message: str) -> CardRuleError:
    return CardRuleError("rule_not_allowed", message)


def _escape(text: str) -> str:
    """Himpunan escape sama dengan ``apps/ui/src/lib/approval-rule.ts`` supaya pane Approvals bisa membaca balik polanya."""
    return re.sub(r"[.*+?^${}()|\[\]\\]", r"\\\g<0>", text)


# --- pola -------------------------------------------------------------------------------------------------------------


def _shell_regex(pattern: str, command: str) -> str:
    if pattern == command.strip() or "*" not in pattern:  # persis sama dengan perintah kartu: harfiah, termasuk ``*`` di dalamnya
        return f"^{_escape(pattern)}$"
    if pattern.count("*") != 1 or not pattern.endswith("*"):
        raise _rejected("Use a single * at the end of the command.")
    spaced = pattern[:-1].endswith((" ", "\t"))
    stem = pattern[:-1].rstrip()
    if not stem:
        raise _rejected("The pattern is too broad.")
    if _UNSAFE_STEM.search(stem):
        raise _rejected("A pattern with * cannot contain shell separators, redirects, brackets or $.")
    segments = policy._segments(stem)
    tokens = segments[0] if segments else []  # tanpa kutip, jadi ``pow"er"shell`` tetap terbaca
    program = policy._program(tokens)[0]
    if program.startswith("-") or not re.search(r"[a-z0-9]", program):  # ``.`` (dot-source) menjalankan apa saja
        raise _rejected("The pattern must name a program.")
    names = [policy._program([token.rstrip(".")])[0] for token in tokens]  # Windows mengabaikan titik di akhir nama
    if any(name in _RUNS_ANYTHING for name in names):
        raise _rejected("A shell or command launcher cannot be allowed with *. Use the exact command.")
    for index, name in enumerate(names):
        if re.sub(r"[\d.]+$", "", name) in _INTERPRETERS:
            rest = [token.lower() for token in tokens[index + 1 :]]
            target = rest[1:] if rest[:1] == ["-m"] else rest  # nilai flag lain (``-X dev``) bukan nama skrip
            if not target or target[0].startswith("-") or any(word in _INLINE_CODE for word in rest):
                raise _rejected("Name the script or -m module right after the interpreter, with no inline code flag.")
    if len(tokens) > 1 and tokens[-1].lower() in _RUNNER_WORDS:
        raise _rejected("Name what to run before *.")
    if not spaced and len(stem.split()) < 2:
        raise _rejected("Put a space before * after a single word.")
    return f"^{_escape(stem)}" + (rf"(?:[ \t]{_SAFE}*)?$" if spaced else rf"{_SAFE}*$")


def _file_regex(pattern: str) -> str:
    if "*" not in pattern:
        if not os.path.isabs(pattern):
            raise _rejected("Use a full path.")
        return f"^{_escape(pattern)}$"
    match = re.fullmatch(r"([^*]*)[\\/]\*", pattern)
    if not match:
        raise _rejected("Use a single * after a folder, for example a folder path followed by a separator and *.")
    folder = match.group(1).rstrip("\\/")
    if not os.path.isabs(folder) or os.path.dirname(folder) == folder:
        raise _rejected("The pattern is too broad: name a folder below the drive or filesystem root.")
    return f"^{_FILE_GUARD}{_escape(folder)}{_FILE_TAIL}"


def _mcp_regex(pattern: str) -> str:
    server, separator, name = pattern.partition(":")
    if not server or not separator or not name or "*" in server or ("*" in name and name != "*"):
        raise _rejected("Use server:tool, or server:* for every tool of one server.")
    return f"^{_escape(server)}:" if name == "*" else f"^{_escape(pattern)}$"


def to_regex(kind: str, pattern: str, args: dict[str, Any]) -> str:
    pattern = (pattern or "").strip()
    if not pattern.strip("* \t"):
        raise _rejected("The pattern is too broad.")
    if kind == "run_shell":
        regex = _shell_regex(pattern, str(args.get("command") or ""))
    elif kind == "file":
        regex = _file_regex(pattern)
    else:
        regex = _mcp_regex(pattern)
    if len(regex) > policy.MAX_PATTERN_CHARS:
        raise _rejected("The pattern is too long. Use a shorter prefix followed by *.")
    return regex


# --- kartu ------------------------------------------------------------------------------------------------------------


def load_card(pending_id: str) -> tuple[str, dict[str, Any]]:
    """``(conversation_id, approval)`` untuk kartu yang boleh dibuatkan aturan; selain itu ``CardRuleError``."""
    pending = pending_tool_calls.load_pending_tool_call(pending_id)
    if not pending:
        raise CardRuleError("approval_not_found", "This approval card no longer exists.", 404)
    try:
        approval = resume_guard.validate_resumable_state(pending["state"]).get("approval")
    except ValueError:
        approval = None
    if pending["tool_name"] != "ask_user_question" or not isinstance(approval, dict):
        raise _not_allowed("This card is not an approval card.")
    tool, args = str(approval.get("tool")), approval.get("args")
    if tools_local._approval_expired(approval):
        raise CardRuleError("approval_expired", "This approval card has expired.", 409)
    if approval.get("args_sha") != tools_local._args_sha(approval.get("tool"), args):
        raise CardRuleError("approval_args_changed", "The action on this card changed after it was shown.", 409)
    conversation_id = str(pending["conversation_id"])
    if not policy.rule_tool_for(tool) or not isinstance(args, dict):
        raise _not_allowed("This kind of action always needs your approval.")
    if policy.is_browser_call(tool, args) or policy.is_google_write(tool, args):
        raise _not_allowed("Browser actions and Google Workspace changes always need your approval.")
    if args.get("secrets"):
        raise _not_allowed("A command that uses saved secrets always needs your approval.")
    if tool == "move_files" and not all(permissions.inside_allowed(path, "readwrite", conversation_id) for path in policy.targets_for(tool, args)):
        raise _not_allowed("Moving files outside your allowed folders always needs your approval.")
    if tool == "run_shell":
        command = str(args.get("command") or "")
        if len(command) > policy.MAX_TARGET_CHARS:
            raise _not_allowed("This command is too long to be covered by a rule.")
        if approval_card.is_destructive_command(command):
            raise _not_allowed("A destructive command always needs your approval.")
    if policy.restrictions(tool, args):
        raise _not_allowed("This action is blocked by the security policy or one of your deny rules.")
    if not all(policy.targets_for(tool, args)) or not policy.targets_for(tool, args):
        raise _not_allowed("This card has no target a rule could match.")
    return conversation_id, approval


def _common_parent(paths: list[str]) -> Optional[str]:
    try:
        folder = os.path.commonpath([os.path.dirname(path) for path in paths])
    except ValueError:  # beda drive atau path relatif
        return None
    return folder if os.path.isabs(folder) and os.path.dirname(folder) != folder else None


def scope_folder(conversation_id: str, tool: str, args: dict[str, Any]) -> Optional[str]:
    """Folder untuk cakupan "This folder": folder kerja shell; untuk berkas folder kerja percakapan bila semua target di dalamnya, selain itu induk bersama."""
    if tool == "mcp_call":
        return None
    if tool == "run_shell":
        cwd = args.get("cwd")
        return cwd if isinstance(cwd, str) and os.path.isabs(cwd) else None
    targets = policy.targets_for(tool, args)
    work = chat_data.get_work_folder(conversation_id)
    if work and all(permissions._is_within(audit.normalize(path), audit.normalize(work)) for path in targets):
        return work
    return _common_parent(targets)


def build_rule(conversation_id: str, approval: dict[str, Any], pattern: str, scope: str) -> dict[str, str]:
    """Argumen ``approval_policy.add_rule`` untuk kartu ini; ditolak bila aturan tidak akan mencakup kartu itu sendiri."""
    tool, args = approval["tool"], approval["args"]
    kind = policy.rule_tool_for(tool)
    if scope not in SCOPES:
        raise _rejected(f"scope must be one of: {', '.join(SCOPES)}")
    folder = ""
    if scope == "folder":
        folder = scope_folder(conversation_id, tool, args) or ""
        if not folder:
            raise _rejected("This action has no folder to limit the rule to. Choose everywhere.")
    pattern = (pattern or "").strip()
    regex = to_regex(kind, pattern, args)
    if not policy.rule_covers({"pattern": regex, "folder": folder}, tool, args):
        raise CardRuleError("rule_pattern_mismatch", "The pattern does not match the action on this card.")
    note = pattern + (f" in {folder}" if folder else "")
    return {"action": "allow", "tool": kind, "pattern": regex, "note": note[: policy.MAX_NOTE_CHARS], "folder": folder}


# --- saran dan pratinjau ----------------------------------------------------------------------------------------------


def suggest(tool: str, args: dict[str, Any], folder: Optional[str], scope: str) -> str:
    targets = policy.targets_for(tool, args)
    kind = policy.rule_tool_for(tool)
    if kind == "mcp_call":
        return targets[0]
    if kind == "file":
        parent = folder if scope == "folder" and folder else _common_parent(targets)
        return os.path.join(parent, "*") if parent else targets[0]
    command = targets[0].strip()
    words = command.split()
    head = words[:2] if len(words) > 1 and not words[1].startswith("-") else words[:1]
    if len(head) == 2 and head[1].lower() in _RUNNER_WORDS:
        head = words[:3]
    candidate = " ".join(head) + " *"
    try:
        regex = to_regex(kind, candidate, args)
    except CardRuleError:
        return command
    return candidate if re.search(regex, targets[0], re.IGNORECASE) else command


def _samples(tool: str, args: dict[str, Any], pattern: str) -> list[str]:
    targets = policy.targets_for(tool, args)
    kind = policy.rule_tool_for(tool)
    if kind == "run_shell":
        stem = pattern.rstrip("* \t") or targets[0]
        extra = [stem, f"{stem} --help", f"{stem}; rm -rf ."]
    elif kind == "file":
        parent = os.path.dirname(targets[0])
        extra = [os.path.join(parent, "example.txt"), os.path.join(os.path.dirname(parent), "example.txt")]
    else:
        extra = [targets[0].partition(":")[0] + ":other_tool", "other-server:other_tool"]
    return list(dict.fromkeys(targets + extra))


def preview(pending_id: str, pattern: Optional[str] = None, scope: Optional[str] = None) -> dict[str, Any]:
    """Saran pola dan contoh yang cocok/tidak cocok untuk panel "Edit rule"; tidak menyimpan apa pun."""
    conversation_id, approval = load_card(pending_id)
    tool, args = approval["tool"], approval["args"]
    folder = scope_folder(conversation_id, tool, args)
    scopes = list(SCOPES) if folder else ["everywhere"]
    scope = scope or scopes[0]
    suggestion = suggest(tool, args, folder, scope)
    rule = build_rule(conversation_id, approval, suggestion if pattern is None else pattern, scope)
    samples = _samples(tool, args, suggestion if pattern is None else pattern.strip())
    matched = [text for text in samples if re.search(rule["pattern"], text, re.IGNORECASE)]
    return {
        "tool": tool,
        "scopes": scopes,
        "scope": scope,
        "folder": folder,
        "suggestion": suggestion,
        "pattern": suggestion if pattern is None else pattern.strip(),
        "matches": matched,
        "excludes": [text for text in samples if text not in matched],
    }


def create_rule(pending_id: str, pattern: str, scope: str) -> dict[str, Any]:
    conversation_id, approval = load_card(pending_id)
    try:
        return policy.add_rule(**build_rule(conversation_id, approval, pattern, scope))
    except CardRuleError:
        raise
    except ValueError as exc:
        raise _rejected(str(exc)) from None
