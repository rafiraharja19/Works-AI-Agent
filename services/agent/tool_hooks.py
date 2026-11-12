"""Hooks pre/post tool (Fase 15.5-h): skrip lokal milik pemilik yang diberi tahu sebelum/sesudah tool dan boleh MEMBLOKIR, MEMINTA PERSETUJUAN, atau MENCATAT.

Prinsip keamanan (diuji satu per satu):

* **Mati bawaan dan disetujui pemilik.** Sakelar global ``hooks_enabled`` mati; hook baru tidak aktif. Hook hanya dibuat dan disetujui lewat API sesi lokal
  (UI): agent tidak punya tool untuk itu dan gerbang remote tidak membukanya. Saat disetujui, hash berkas skrip disimpan; skrip yang berubah sesudahnya
  TIDAK dijalankan sampai disetujui lagi.
* **Hanya bisa memperketat.** Keputusan yang dikenali: ``block`` (tool tidak jalan; galat ke model) dan ``ask`` (paksa kartu persetujuan walau aturan
  allow/izin sesi/smart approval akan meloloskannya). ``allow`` dan keputusan apa pun selain itu DIABAIKAN: izin tidak pernah dilonggarkan, blocklist keras
  dan aturan tolak tetap menang, dan hook tidak bisa mengubah argumen. Hook yang gagal, kehabisan waktu, atau tidak sah = diabaikan (kebijakan biasa berlaku).
* **Terisolasi seperlunya.** Dijalankan tanpa shell (argv), dengan lingkungan minimal (tanpa token/kunci aplikasi), batas waktu (bawaan 5 dtk, maks 30), keluaran
  dipotong; masukan JSON (argumen disamarkan dari rahasia dan dipotong). Setiap pemanggilan dicatat di audit.
"""

from __future__ import annotations

import contextvars
import fnmatch
import hashlib
import json
import logging
import os
import subprocess
import tempfile
import uuid
from contextlib import contextmanager
from typing import Any, Iterator, Optional

import run_context
from secret_redaction import redact_secrets
from store import audit, db

logger = logging.getLogger(__name__)

EVENTS = ("pre_tool", "post_tool")
SETTING_KEY = "hooks_enabled"
MAX_HOOKS = 20
MAX_ARGV = 16
MAX_ARG_CHARS = 500
MAX_MATCHED = 3
DEFAULT_TIMEOUT, MAX_TIMEOUT = 5, 30
PAYLOAD_CHARS = 16_000
OUTPUT_CHARS = 4_000
SCRIPT_MAX_BYTES = 1_000_000
BLOCK_EXIT_CODE = 2
SAFE_ENV = ("PATH", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOME", "LANG")
_force_ask: contextvars.ContextVar[bool] = contextvars.ContextVar("works_hook_force_ask", default=False)


class HookError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# --- pengaturan dan penyimpanan ---------------------------------------------------------------------------------------


def enabled() -> bool:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if row is None:
        return False
    try:
        return (json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]) is True
    except ValueError:
        return False


def set_enabled(value: bool) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(bool(value)), db.now_iso()),
    )


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for field in ("tools", "argv", "script_hashes"):
        row[field] = json.loads(row[field]) if isinstance(row.get(field), str) else row.get(field)
    row["enabled"] = bool(row["enabled"])
    return row


def get(hook_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM tool_hooks WHERE id = ?", (hook_id,)))


def list_hooks() -> list[dict[str, Any]]:
    return [_decode(row) for row in db.rows("SELECT * FROM tool_hooks ORDER BY created_at, id")]  # type: ignore[misc]


def _clean_argv(argv: Any) -> list[str]:
    if not isinstance(argv, list) or not 1 <= len(argv) <= MAX_ARGV or any(not isinstance(a, str) or not a or len(a) > MAX_ARG_CHARS or "\x00" in a for a in argv):
        raise HookError(422, "invalid_command", f"The command is a list of 1 to {MAX_ARGV} non-empty parts (program first).")
    return list(argv)


def _clean_tools(tools: Any) -> list[str]:
    if tools is None:
        return ["*"]
    if not isinstance(tools, list) or not 1 <= len(tools) <= 20 or any(not isinstance(t, str) or not t.strip() or len(t) > 64 for t in tools):
        raise HookError(422, "invalid_tools", "Give 1 to 20 tool names or patterns such as run_shell or mcp*.")
    return [t.strip() for t in tools]


def _clean_name(name: Any) -> str:
    text = str(name or "").strip()
    if not text or len(text) > 80:
        raise HookError(422, "invalid_name", "Give the hook a name of 1 to 80 characters.")
    return text


def _clean_timeout(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_TIMEOUT:
        raise HookError(422, "invalid_timeout", f"The time limit is 1 to {MAX_TIMEOUT} seconds.")
    return value


def create(name: Any, event: Any, argv: Any, tools: Any = None, timeout: Any = DEFAULT_TIMEOUT) -> dict[str, Any]:
    """Hook baru: TIDAK aktif dan belum disetujui."""
    if event not in EVENTS:
        raise HookError(422, "invalid_event", "event must be pre_tool or post_tool.")
    clean = (_clean_name(name), _clean_argv(argv), _clean_tools(tools), _clean_timeout(timeout))
    if int(db.scalar("SELECT COUNT(*) FROM tool_hooks") or 0) >= MAX_HOOKS:
        raise HookError(409, "too_many_hooks", f"At most {MAX_HOOKS} hooks.")
    hook_id, now = str(uuid.uuid4()), db.now_iso()
    db.execute(
        "INSERT INTO tool_hooks (id, name, event, tools, argv, timeout, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (hook_id, clean[0], event, json.dumps(clean[2]), json.dumps(clean[1]), clean[3], now, now),
    )
    return get(hook_id)  # type: ignore[return-value]


def update(hook_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Mengubah perintah mencabut persetujuan (hook mati sampai disetujui lagi); mengubah nama/tool/batas waktu tidak."""
    row = get(hook_id)
    if row is None:
        raise HookError(404, "hook_not_found", "Hook not found.")
    fields: dict[str, Any] = {}
    if "name" in changes:
        fields["name"] = _clean_name(changes["name"])
    if "tools" in changes:
        fields["tools"] = json.dumps(_clean_tools(changes["tools"]))
    if "timeout" in changes:
        fields["timeout"] = _clean_timeout(changes["timeout"])
    if "argv" in changes and _clean_argv(changes["argv"]) != row["argv"]:
        fields.update(argv=json.dumps(_clean_argv(changes["argv"])), enabled=0, approved_at=None, script_hashes="{}")
    if fields:
        fields["updated_at"] = db.now_iso()
        db.execute(f"UPDATE tool_hooks SET {', '.join(f'{k} = ?' for k in fields)} WHERE id = ?", (*fields.values(), hook_id))
    return get(hook_id)  # type: ignore[return-value]


def delete(hook_id: str) -> bool:
    return db.execute("DELETE FROM tool_hooks WHERE id = ?", (hook_id,)).rowcount > 0


def _exec_cwd() -> str:
    """Folder kerja tempat hook dijalankan (``_run``); argumen relatif dirujuk ke sini, bukan ke cwd backend."""
    return tempfile.gettempdir()


def script_hashes(argv: list[str]) -> dict[str, str]:
    """Hash berkas yang ada di argv (program dan argumen yang berupa berkas, maks 3, ≤ 1 MB). Dasar persetujuan.

    21.6-2 (B-F10): argumen relatif di-resolve terhadap folder tempat hook DIJALANKAN, supaya yang di-hash adalah berkas yang benar-benar berjalan."""
    hashes: dict[str, str] = {}
    for part in argv:
        if len(hashes) >= 3:
            break
        try:
            path = os.path.abspath(part if os.path.isabs(part) else os.path.join(_exec_cwd(), part))
            if os.path.isfile(path) and os.path.getsize(path) <= SCRIPT_MAX_BYTES:
                with open(path, "rb") as handle:
                    hashes[path] = hashlib.sha256(handle.read()).hexdigest()
        except OSError:
            continue
    return hashes


def approve(hook_id: str) -> dict[str, Any]:
    """Pemilik menyetujui perintah PERSIS ini: hash skripnya dicatat dan hook menyala."""
    row = get(hook_id)
    if row is None:
        raise HookError(404, "hook_not_found", "Hook not found.")
    db.execute(
        "UPDATE tool_hooks SET enabled = 1, approved_at = ?, script_hashes = ?, updated_at = ? WHERE id = ?",
        (db.now_iso(), json.dumps(script_hashes(row["argv"])), db.now_iso(), hook_id),
    )
    return get(hook_id)  # type: ignore[return-value]


def disable(hook_id: str) -> dict[str, Any]:
    if get(hook_id) is None:
        raise HookError(404, "hook_not_found", "Hook not found.")
    db.execute("UPDATE tool_hooks SET enabled = 0, updated_at = ? WHERE id = ?", (db.now_iso(), hook_id))
    return get(hook_id)  # type: ignore[return-value]


# --- menjalankan satu hook --------------------------------------------------------------------------------------------


def _env(event: str) -> dict[str, str]:
    env = {name: os.environ[name] for name in SAFE_ENV if name in os.environ}
    env["WORKS_HOOK_EVENT"] = event
    return env


def _payload(event: str, tool: str, args: Any, result: Any = None) -> str:
    context = run_context.current()
    body: dict[str, Any] = {"event": event, "tool": tool, "args": args, "channel": context.channel, "conversation_id": context.conversation_id, "subagent": context.subagent}
    if event == "post_tool":
        body["result"] = result
    text = redact_secrets(json.dumps(body, ensure_ascii=False, default=str))
    if len(text) > PAYLOAD_CHARS:
        body["args"] = "(truncated)"
        body["result"] = "(truncated)" if event == "post_tool" else None
        text = redact_secrets(json.dumps(body, ensure_ascii=False, default=str))[:PAYLOAD_CHARS]
    return text


def parse_decision(exit_code: int, stdout: str) -> tuple[str, str]:
    """(keputusan, alasan). Keputusan sah hanya ``block`` dan ``ask``; selain itu ``none`` (termasuk ``allow``, yang diabaikan)."""
    reason = ""
    decision = "none"
    text = (stdout or "").strip()
    if text:
        try:
            data = json.loads(text)
            if isinstance(data, dict):
                declared = str(data.get("decision") or "").lower()
                reason = str(data.get("reason") or "")[:300]
                if declared in ("block", "ask"):
                    decision = declared
        except ValueError:
            reason = text[:300]
    if exit_code == BLOCK_EXIT_CODE:
        decision = "block"
        reason = reason or "Blocked by a hook."
    return decision, redact_secrets(reason)


def _run(hook: dict[str, Any], payload: str) -> dict[str, Any]:
    """Jalankan satu hook; mengembalikan ``{decision, reason, exit, ok, note}``. Tidak pernah melempar."""
    if hook["script_hashes"] != script_hashes(hook["argv"]):
        return {"decision": "none", "reason": "", "exit": None, "ok": False, "note": "script_changed_since_approval"}
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
    try:
        done = subprocess.run(
            hook["argv"],
            input=payload.encode("utf-8"),
            capture_output=True,
            timeout=hook["timeout"],
            shell=False,
            cwd=tempfile.gettempdir(),
            env=_env(hook["event"]),
            creationflags=flags,
        )
    except subprocess.TimeoutExpired:
        return {"decision": "none", "reason": "", "exit": None, "ok": False, "note": "timeout"}
    except (OSError, ValueError) as exc:
        return {"decision": "none", "reason": "", "exit": None, "ok": False, "note": f"cannot_start:{type(exc).__name__}"}
    out = done.stdout.decode("utf-8", errors="replace")[:OUTPUT_CHARS]
    decision, reason = parse_decision(done.returncode, out)
    ok = done.returncode in (0, BLOCK_EXIT_CODE)
    if not ok:
        decision = "none"  # galat skrip = kebijakan biasa berlaku (tidak melonggarkan, tidak memblokir diam-diam)
    return {"decision": decision, "reason": reason, "exit": done.returncode, "ok": ok, "note": "" if ok else "nonzero_exit", "log": redact_secrets(out)[:300]}


def matching(event: str, tool: str) -> list[dict[str, Any]]:
    if not enabled():
        return []
    hooks = [h for h in list_hooks() if h["enabled"] and h["event"] == event and any(fnmatch.fnmatchcase(tool, pattern) for pattern in h["tools"])]
    if len(hooks) > MAX_MATCHED:
        logger.warning("%d hook cocok untuk %s %s; hanya %d pertama yang dijalankan", len(hooks), event, tool, MAX_MATCHED)
    return hooks[:MAX_MATCHED]


def _audit(hook: dict[str, Any], outcome: dict[str, Any], tool: str) -> None:
    context = run_context.current()
    decision = {"block": "blocked", "ask": "asked"}.get(outcome["decision"], "allowed" if outcome["ok"] else "failed")
    try:
        audit.record(
            "tool_hook", "exec", decision,
            summary=f"{hook['event']} {hook['name']} untuk {tool}"[:200],
            detail={"hook": hook["id"], "tool": tool, "exit": outcome["exit"], "decision": outcome["decision"], "note": outcome["note"], "log": outcome.get("log", "")},
            channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id,
        )
    except Exception:  # noqa: BLE001
        logger.warning("gagal menulis audit_log untuk hook")


def before(tool: str, args: Any) -> tuple[str, str]:
    """Hook pre_tool. Mengembalikan ('proceed'|'ask'|'block', alasan). Blok menang atas ask; selebihnya proceed."""
    verdict, reason = "proceed", ""
    for hook in matching("pre_tool", tool):
        outcome = _run(hook, _payload("pre_tool", tool, args))
        _audit(hook, outcome, tool)
        if outcome["decision"] == "block":
            return "block", f'Blocked by your hook "{hook["name"]}"' + (f": {outcome['reason']}" if outcome["reason"] else ".")
        if outcome["decision"] == "ask" and verdict == "proceed":
            verdict, reason = "ask", f'Your hook "{hook["name"]}" asked for approval' + (f": {outcome['reason']}" if outcome["reason"] else ".")
    return verdict, reason


def after(tool: str, args: Any, result: Any) -> None:
    """Hook post_tool: hanya mencatat (keputusan apa pun diabaikan)."""
    for hook in matching("post_tool", tool):
        outcome = _run(hook, _payload("post_tool", tool, args, result))
        _audit(hook, {**outcome, "decision": "none"}, tool)


def test_run(hook_id: str, tool: str = "run_shell", args: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Uji coba dari UI: jalankan hook dengan contoh masukan dan tampilkan keputusannya TANPA menjalankan tool apa pun."""
    hook = get(hook_id)
    if hook is None:
        raise HookError(404, "hook_not_found", "Hook not found.")
    if not hook["enabled"]:
        raise HookError(409, "not_approved", "Approve the hook first.")
    outcome = _run(hook, _payload(hook["event"], tool, args or {"command": "echo test"}, {"ok": True} if hook["event"] == "post_tool" else None))
    effective = outcome["decision"] if hook["event"] == "pre_tool" else "none"
    return {"decision": effective, "reason": outcome["reason"], "exit": outcome["exit"], "ok": outcome["ok"], "note": outcome["note"], "output": outcome.get("log", "")}


# --- paksa kartu persetujuan -----------------------------------------------------------------------------------------


@contextmanager
def forcing_approval() -> Iterator[None]:
    token = _force_ask.set(True)
    try:
        yield
    finally:
        _force_ask.reset(token)


def forced() -> bool:
    return _force_ask.get()
