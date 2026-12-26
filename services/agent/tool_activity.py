"""Frame aktivitas tool untuk stream chat (14b.B4a): satu frame ``tool_activity`` per panggilan, diperbarui saat hasil tiba.

Frame membawa data, bukan teks tampil: ``kind``, ``summary`` (satu baris Inggris), ``target`` (jalur/URL/perintah), status, durasi, ``exit_code``,
potongan hasil (maks 2 KB, rahasia disamarkan), ``shell_output_id`` untuk output shell panjang, dan ``stats`` untuk edit. UI menurunkan teks tampil
dari ``kind`` + ``summary`` (K6). Daftar akhir disimpan bersama pesan agar muat ulang identik.
"""

from __future__ import annotations

import json
import re
from typing import Any, Callable, Optional

from agent_context import handoff
from secret_redaction import redact_secrets
from secret_store import NAME_RE
from store.mcp import valid_id

KINDS = ("shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other", "steer")
STATUSES = ("running", "waiting_approval", "ok", "error", "cancelled")
PREVIEW_CHARS = 2048
SUMMARY_CHARS = 160
TARGET_CHARS = 300
MAX_ACTIVITIES = 100

_KIND_BY_NAME = {
    "run_shell": "shell", "execute_code": "shell", "process_manage": "shell", "read_shell_output": "shell",
    "read_file": "read", "list_dir": "read", "view_image": "read",
    "edit": "edit", "apply_patch": "edit",
    "write_file": "write", "move_files": "write",
    "web_search": "search", "search_files": "search", "session_search": "search", "memory_search": "search",
    "web_extract": "fetch",
    "mcp_call": "mcp",
    "browser_manage": "browser",
    "memory_save": "memory",
    "about_me_update": "preference",
}

_SUMMARY_VERB = {
    "shell": "Run command", "read": "Read", "edit": "Edit", "write": "Write", "search": "Search", "fetch": "Fetch",
    "mcp": "Call", "browser": "Browser", "memory": "Save memory", "preference": "Save preference", "other": "Run",
}


def kind_for(name: str) -> str:
    if name in _KIND_BY_NAME:
        return _KIND_BY_NAME[name]
    if name.startswith("browser"):
        return "browser"
    return "other"


def _clip(value: Any, limit: int) -> str:
    text = " ".join(str(value if value is not None else "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def target_for(name: str, args: dict[str, Any]) -> Optional[str]:
    """Perintah, jalur, URL atau kueri yang disasar panggilan (disamarkan, dipangkas)."""
    if name == "request_secret":  # hanya nama rahasia; argumen lain (mis. url) tidak pernah jadi sasaran
        secret = args.get("name")
        return f"secret:{secret}" if isinstance(secret, str) and NAME_RE.match(secret) else None
    if name == "request_connection":  # hanya id server yang sah
        server = args.get("server")
        return f"mcp:{server}" if valid_id(server) else None
    for key in ("command", "path", "file_path", "url", "query", "pattern", "directory", "dir", "key", "title"):
        value = args.get(key)
        if isinstance(value, str) and value.strip():
            return _clip(redact_secrets(value), TARGET_CHARS)
    if name == "mcp_call":
        return _clip(f"{args.get('server') or '?'} · {args.get('tool') or '?'}", TARGET_CHARS)
    return None


def summary_for(name: str, kind: str, args: dict[str, Any]) -> str:
    target = target_for(name, args)
    verb = _SUMMARY_VERB.get(kind, "Run")
    if kind == "other":
        verb = f"Run {name}"
    return _clip(f"{verb} {target}" if target else verb, SUMMARY_CHARS)


def input_summary(args: dict[str, Any]) -> str:
    try:
        text = json.dumps(args, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = str(args)
    return _clip(redact_secrets(text), 400)


def _error_code(response: Any) -> Optional[str]:
    if isinstance(response, dict):
        error = response.get("error")
        if isinstance(error, str) and error:
            return error[:60]
        if isinstance(error, dict):
            return str(error.get("code") or "error")[:60]
        if response.get("is_error"):
            return "tool_error"
    return None


def _preview(response: Any) -> str:
    if isinstance(response, dict):
        for key in ("summary", "output", "stdout", "content", "text", "message"):
            value = response.get(key)
            if isinstance(value, str) and value:
                return redact_secrets(value)[:PREVIEW_CHARS]
    try:
        text = json.dumps(response, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = str(response)
    return redact_secrets(text)[:PREVIEW_CHARS]


def _owner_delegate(name: Optional[str], response: Any) -> Any:
    """Pratinjau ``delegate`` memakai tampilan pemilik, bukan dump JSON berjudul mentah. Jawaban ke model tidak diubah."""
    results = response.get("results") if name == "delegate" and isinstance(response, dict) else None
    if not isinstance(results, list) or not results:
        return response
    blocks = []
    for index, outcome in enumerate(results, start=1):
        lines = [f"{index}. {outcome.get('task') or ''}"] if len(results) > 1 else []
        status = outcome.get("status")
        if status != "completed":
            detail = outcome.get("error") or outcome.get("request")
            lines.append(f"({status}{': ' + str(detail) if detail else ''})")
        if outcome.get("result"):
            lines.append(handoff.owner_view(outcome))
        blocks.append("\n".join(lines))
    return {"text": "\n\n".join(blocks)}


_DIFF_ADD = re.compile(r"^\+(?!\+\+)", re.MULTILINE)
_DIFF_DEL = re.compile(r"^-(?!--)", re.MULTILINE)


def _stats(kind: str, response: Any) -> Optional[dict[str, int]]:
    if kind not in ("edit", "write") or not isinstance(response, dict):
        return None
    added, removed = response.get("lines_added"), response.get("lines_removed")
    if isinstance(added, int) and isinstance(removed, int):
        return {"lines_added": added, "lines_removed": removed}
    diff = response.get("diff")
    if isinstance(diff, str) and diff:
        return {"lines_added": len(_DIFF_ADD.findall(diff)), "lines_removed": len(_DIFF_DEL.findall(diff))}
    return None


class ActivityTracker:
    """Mengubah item ``__tool_call__``/``__tool_result__`` dari loop agen menjadi frame ``tool_activity`` dan menyimpan daftar akhirnya."""

    def __init__(self, auto: bool = False, position: Optional[Callable[[], int]] = None) -> None:
        self.items: list[dict[str, Any]] = []
        self._by_id: dict[str, dict[str, Any]] = {}
        self._auto = auto
        self._position = position  # R4a: jumlah karakter teks jawaban yang sudah terkirim saat item dimulai

    def _frame(self, item: dict[str, Any]) -> dict[str, Any]:
        return {"type": "tool_activity", **item}

    def call(self, name: str, args: dict[str, Any], call_id: str, kind: Optional[str] = None) -> Optional[dict[str, Any]]:
        """``kind`` diisi mesin CLI (37.1): nama tool-nya tidak ada di ``_KIND_BY_NAME``."""
        if len(self.items) >= MAX_ACTIVITIES:
            return None
        kind = kind or kind_for(name)
        args = args if isinstance(args, dict) else {}
        item: dict[str, Any] = {
            "id": call_id, "name": name, "kind": kind, "summary": summary_for(name, kind, args),
            "input_summary": input_summary(args), "target": target_for(name, args), "status": "running",
        }
        if kind == "mcp" and args.get("server"):
            item["server"] = _clip(args["server"], 80)
        if self._auto:
            item["auto"] = True
        if self._position is not None:
            item["text_offset"] = max(0, int(self._position()))
        self.items.append(item)
        self._by_id[call_id] = item
        return self._frame(item)

    def waiting(self, call_id: str) -> Optional[dict[str, Any]]:
        item = self._by_id.get(call_id)
        if item is None:
            return None
        item["status"] = "waiting_approval"
        return self._frame(item)

    def output(self, call_id: str, stream: str, text: str) -> Optional[dict[str, Any]]:
        """14c-2: potongan keluaran langsung untuk panggilan yang masih berjalan; tidak disimpan di item (hasil akhir ada di ``result_preview``)."""
        item = self._by_id.get(call_id)
        if item is None or item["status"] != "running" or not text:
            return None
        return {"type": "tool_output", "id": call_id, "stream": stream if stream in ("stdout", "stderr") else "stdout", "text": redact_secrets(text)}

    def adopt_answered(self, stored: dict[str, Any], decision: str, answered_at_ms: int) -> dict[str, Any]:
        """G4c: panggilan yang menunggu izin dilanjutkan setelah jeda; jawaban (``allow_once``/``allow_chat``/``deny``) dicatat pada panggilan itu sendiri."""
        item = {key: value for key, value in stored.items() if key != "type"}
        item["status"] = "running"
        item["approval"] = {"decision": decision, "answered_at": answered_at_ms}
        self.items.append(item)
        self._by_id[str(item["id"])] = item
        return self._frame(item)

    def result(self, call_id: str, response: Any, duration_ms: Optional[int] = None) -> Optional[dict[str, Any]]:
        item = self._by_id.get(call_id)
        if item is None:
            return None
        code = _error_code(response)
        item["status"] = "error" if code else "ok"
        if code:
            item["error_code"] = code
        if duration_ms is not None:
            item["duration_ms"] = max(0, int(duration_ms))
        if isinstance(response, dict):
            if item.get("name") == "web_search" and response.get("provider") == "brave" and not code:  # 32.5: cadangan dipakai, sebut penyedia
                item["provider"] = "Brave Search"
                item["summary"] = _clip(f"{item['summary']} (via Brave Search)", SUMMARY_CHARS)
            exit_code = response.get("exit_code")
            if isinstance(exit_code, int) and not isinstance(exit_code, bool):
                item["exit_code"] = exit_code
                if exit_code != 0 and not code:
                    item["status"] = "error"
                    item["error_code"] = "exit_nonzero"
            output_id = response.get("output_id")
            if isinstance(output_id, str) and output_id:
                item["shell_output_id"] = output_id
        stats = _stats(item["kind"], response)
        if stats:
            item["stats"] = stats
        item["result_preview"] = _preview(_owner_delegate(item.get("name"), response))
        return self._frame(item)

    def steer(self, steer_id: str, text: str, message_id: Optional[str] = None) -> dict[str, Any]:
        """14c-6: catatan pengguna yang disisipkan di tengah giliran; ikut daftar aktivitas supaya muat ulang menampilkannya di posisi yang sama."""
        item: dict[str, Any] = {"id": steer_id, "name": "steer", "kind": "steer", "summary": _clip(text, SUMMARY_CHARS), "text": text[:4000], "status": "ok"}
        if message_id:
            item["message_id"] = message_id
        if self._position is not None:
            item["text_offset"] = max(0, int(self._position()))
        self.items.append(item)
        self._by_id[steer_id] = item
        return self._frame(item)

    def clamp_offsets(self, limit: int) -> None:
        """Offset tidak boleh melewati panjang teks akhir (teks final dirapikan setelah dikirim)."""
        for item in self.items:
            if isinstance(item.get("text_offset"), int):
                item["text_offset"] = max(0, min(item["text_offset"], limit))

    def shift_offsets(self, delta: int) -> None:
        for item in self.items:
            if isinstance(item.get("text_offset"), int):
                item["text_offset"] += delta

    def mark_auto(self, call_id: str) -> None:
        item = self._by_id.get(call_id)
        if item is not None:
            item["auto"] = True

    def mark_retryable(self, call_id: str) -> None:
        """14c-5: langkah galat ini punya checkpoint (tombol Retry boleh tampil)."""
        item = self._by_id.get(call_id)
        if item is not None:
            item["retryable"] = True

    def finish_open(self, status: str = "cancelled") -> list[dict[str, Any]]:
        """Panggilan yang masih berjalan saat giliran berakhir (Stop, galat) ditutup dengan ``status`` supaya tidak tampil berjalan selamanya."""
        frames = []
        for item in self.items:
            if item["status"] in ("running", "waiting_approval"):
                item["status"] = status
                frames.append(self._frame(item))
        return frames
