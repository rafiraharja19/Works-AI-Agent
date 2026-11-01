"""Komponen tambahan plugin (15.8-f): ``commands/*.md`` menjadi slash command dan ``hooks/hooks.json`` menjadi hook 15.5-h (tidak aktif sampai pemilik menyetujui).

* Command: satu berkas markdown = satu prompt (``$ARGUMENTS``, ``$1``..``$9``). Dipanggil pemilik dengan ``/<plugin>:<command> argumen``; isinya HANYA dikirim sebagai teks pesan pengguna.
  Sisipan shell (baris berisi !`perintah`) dan sisipan berkas (``@path``) dari Claude Code TIDAK didukung: dibuang, dengan peringatan saat plugin diperiksa.
* Hook: format Claude Code (``PreToolUse``/``PostToolUse`` -> ``matcher`` -> ``hooks[].command``) diterjemahkan ke hook Works. Hook hanya dibuat, TIDAK aktif dan belum disetujui; pemilik
  menyetujuinya di pengaturan hook (hash skrip dicatat) seperti hook buatan sendiri. Hook yang bisa dibuat hanya memperketat (blok/kartu), aturan 15.5-h tidak berubah.
"""

from __future__ import annotations

import json
import re
import shlex
from pathlib import Path
from typing import Any, Optional

MAX_COMMANDS = 30
MAX_HOOKS = 10
MAX_BODY_CHARS = 8000
COMMAND_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
EVENTS = {"PreToolUse": "pre_tool", "PostToolUse": "post_tool"}
ROOT_VAR = "${CLAUDE_PLUGIN_ROOT}"
# Nama tool Claude Code -> tool Works yang setara.
TOOL_MAP = {
    "Bash": ["run_shell"],
    "Write": ["write_file"],
    "Edit": ["edit", "apply_patch"],
    "MultiEdit": ["edit", "apply_patch"],
    "Read": ["read_file"],
    "Glob": ["list_dir", "search_files"],
    "Grep": ["search_files"],
    "WebFetch": ["web_extract"],
    "WebSearch": ["web_search"],
    "Task": ["delegate"],
}
SHELL_EMBED = re.compile(r"^.*!`[^`]+`.*$", re.MULTILINE)
FILE_EMBED = re.compile(r"(?<!\w)@[\w./\\-]+\.\w+")


def _frontmatter(text: str) -> tuple[dict[str, str], str]:
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    meta: dict[str, str] = {}
    for line in text[3:end].splitlines():
        key, sep, value = line.partition(":")
        if sep and key.strip():
            meta[key.strip()] = value.strip().strip("\"'")
    return meta, text[end + 4 :].lstrip("\n")


def read_commands(root: Path, warnings: Optional[list[str]] = None) -> list[dict[str, Any]]:
    """Command di ``<root>/commands``: ``[{name, description, argument_hint, body}]``. Berkas tak valid dilewati dengan peringatan."""
    out: list[dict[str, Any]] = []
    folder = root / "commands"
    if not folder.is_dir() or folder.is_symlink():
        return out
    for path in sorted(folder.glob("*.md"))[:MAX_COMMANDS]:
        name = path.stem.lower()
        if path.is_symlink() or not COMMAND_RE.match(name):
            if warnings is not None:
                warnings.append(f"command {path.name}: name must use lowercase letters, digits, or hyphens")
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        meta, body = _frontmatter(text.replace("\r\n", "\n"))
        cleaned = SHELL_EMBED.sub("", body)
        cleaned = FILE_EMBED.sub("", cleaned).strip()
        if warnings is not None and (cleaned != body.strip()):
            warnings.append(f"command {name}: shell and file embeds are not supported and were removed")
        if not cleaned:
            continue
        out.append({"name": name, "description": meta.get("description", "")[:200], "argument_hint": meta.get("argument-hint", "")[:100], "body": cleaned[:MAX_BODY_CHARS]})
    return out


def expand(body: str, arguments: str) -> str:
    """Isi prompt dengan argumen: ``$ARGUMENTS`` (semuanya) dan ``$1``..``$9`` (kata). Tanpa ``$ARGUMENTS`` argumen ditambahkan di akhir bila ada."""
    arguments = arguments.strip()
    words = arguments.split()
    had_all = "$ARGUMENTS" in body

    def fill(match: "re.Match[str]") -> str:
        if match.group(0) == "$ARGUMENTS":
            return arguments
        index = int(match.group(1))
        return words[index - 1] if index <= len(words) else ""

    # satu lintasan: isi argumen yang kebetulan memuat "$1" tidak diperluas lagi, dan "$10" dibiarkan (21.6-6b, D2-11)
    result = re.sub(r"\$ARGUMENTS|\$([1-9])(?!\d)", fill, body)
    if arguments and not had_all and not re.search(r"\$[1-9](?!\d)", body):
        result = result.rstrip() + "\n\n" + arguments
    return result.strip()


def read_hooks(root: Path, warnings: Optional[list[str]] = None) -> list[dict[str, Any]]:
    """Hook di ``<root>/hooks/hooks.json`` dalam bentuk Works: ``[{name, event, tools, argv, timeout}]``; ``argv`` masih memuat ``${CLAUDE_PLUGIN_ROOT}``."""
    path = root / "hooks" / "hooks.json"
    if not path.is_file() or path.is_symlink():
        return []
    notes = warnings if warnings is not None else []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        notes.append("hooks/hooks.json is not valid JSON and was ignored")
        return []
    spec = data.get("hooks") if isinstance(data, dict) else None
    if not isinstance(spec, dict):
        notes.append("hooks/hooks.json has no hooks section")
        return []
    out: list[dict[str, Any]] = []
    for event_name, groups in spec.items():
        event = EVENTS.get(event_name)
        if event is None:
            notes.append(f"hook event {event_name} is not supported and was ignored")
            continue
        for group in groups if isinstance(groups, list) else []:
            if not isinstance(group, dict):
                continue
            tools = _tools(str(group.get("matcher") or "*"), notes)
            if tools is None:
                continue
            for entry in group.get("hooks", []) if isinstance(group.get("hooks"), list) else []:
                if not isinstance(entry, dict) or entry.get("type") != "command" or not isinstance(entry.get("command"), str):
                    notes.append("a hook that is not a command was ignored")
                    continue
                try:
                    argv = shlex.split(entry["command"].replace("\\", "\\\\"), posix=True)  # backslash literal (jalur Windows) tidak dimakan oleh aturan escape POSIX (21.6-6b, D2-09)
                except ValueError:
                    notes.append("a hook command could not be read and was ignored")
                    continue
                if not argv:
                    continue
                if len(out) >= MAX_HOOKS:
                    notes.append(f"more than {MAX_HOOKS} hooks: the rest were ignored (limit)")
                    continue
                timeout = entry.get("timeout")
                out.append({"name": f"{event_name} {'|'.join(tools)}"[:70], "event": event, "tools": tools, "argv": argv, "timeout": int(timeout) if isinstance(timeout, int) and not isinstance(timeout, bool) and 1 <= timeout <= 30 else 5})
    return out


def _tools(matcher: str, notes: list[str]) -> Optional[list[str]]:
    if matcher in ("", "*"):
        return ["*"]
    mapped: list[str] = []
    unmapped = False
    for part in matcher.split("|"):
        part = part.strip()
        if part in TOOL_MAP:
            mapped.extend(TOOL_MAP[part])
        elif part.startswith("mcp__"):
            mapped.append("mcp*")
        else:
            unmapped = True
            notes.append(f"hook matcher {part} has no Works equivalent and was skipped")
    if mapped and unmapped:
        notes.append("the hook matcher was only partly mapped, so the hook applies to every tool (hooks only tighten, so this is the safe direction)")
        return ["*"]  # fail-closed: hook pemblokir tidak boleh lolos untuk tool yang tak terpetakan (21.6-6b, D2-10)
    return sorted(set(mapped)) or None


def substitute(argv: list[str], live: Path) -> list[str]:
    return [part.replace(ROOT_VAR, str(live)) for part in argv]
