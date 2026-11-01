"""Kompresi hasil tool (15.10-a): modul MURNI, tanpa I/O dan tanpa model.

Hasil tool yang besar (log, daftar berkas, hasil pencarian, diff) sering penuh pengulangan, kode warna terminal, dan bilah progres. Modul ini
mengecilkan teks tanpa membuang informasi yang berguna bagi model, dengan batas yang ketat:

* hanya untuk tool yang aman diubah (``COMPRESSIBLE_TOOLS`` dan tool MCP); tool yang teksnya harus persis (``read_file``, ``edit``, ``run_shell`` yang sudah lewat
  ``shell_output``, pencarian web, kalkulator) TIDAK pernah disentuh;
* hanya nilai string besar (> ``THRESHOLD_CHARS``); kunci ``PROTECTED_KEYS`` (``error``, ``source``, ``url``, ``untrusted_notice``, ...) dan semua nilai bukan-string utuh;
* tidak pernah mengubah objek masukan: selalu salinan, dan bila tidak ada penghematan yang dikembalikan adalah objek yang SAMA;
* keluaran tidak pernah lebih panjang dari masukan, dan filter yang melempar galat berarti teks asli.

Dipakai oleh ``gemini_client`` hanya dalam mode bayangan (15.10-b): menghitung berapa yang akan dihemat tanpa mengubah apa pun yang dilihat model.
"""

from __future__ import annotations

import copy
import re
from typing import Any, Callable

THRESHOLD_CHARS = 2000  # PLAN §3.4: "string besar"
MAX_LINES = 300  # daftar/log/pencarian yang lebih panjang diringkas dengan penanda jumlah
HEAD_LINES = 200
TAIL_LINES = 60
MIN_REPEAT = 3
COMPRESSIBLE_TOOLS = frozenset({"search_files", "list_dir", "process_manage"})
PROTECTED_KEYS = frozenset({"error", "message", "untrusted_notice", "source", "url", "urls", "output_id", "title", "status", "exit_code", "approved_by_user", "__approval__"})
SNIFF_CHARS = 1024

_ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]")
_PROGRESS = re.compile(r"^\s*(?:\d{1,3}(?:\.\d+)?\s?%(?:[\s\[(]|$)|\[[#=>\-. █▓▒░]*\]\s*\d{1,3}(?:\.\d+)?\s?%)")
_PROGRESS_WORDS = re.compile(r"[A-Za-z]{4,}")  # kata biasa sesudah persen = baris data ("45% of users"), bukan bilah progres
_PROGRESS_OK_WORDS = frozenset({"complete", "completed", "done", "selesai", "elapsed", "remaining", "downloading", "uploading"})


def _is_progress(line: str) -> bool:
    if not _PROGRESS.match(line):
        return False
    words = {w.lower() for w in _PROGRESS_WORDS.findall(line)}
    return words <= _PROGRESS_OK_WORDS  # 21.7-4b, E-21
_GREP = re.compile(r"^[^\s:][^:]*:\d+(?::\d+)?:")
_LOG = re.compile(r"^(?:\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}|\[?\d{2}:\d{2}:\d{2}|\[?(?:INFO|WARN(?:ING)?|ERROR|DEBUG|TRACE)\b)")
_LISTING = re.compile(r"^(?:[d\-l][rwx\-]{9}\s|\s*<DIR>|\S+[/\\]?$)")


def detect_kind(text: str) -> str:
    """``diff`` | ``grep`` | ``log`` | ``listing`` | ``terminal`` | ``text`` dari 1 KB pertama."""
    head = text[:SNIFF_CHARS]
    if "\x1b[" in head or "\r" in head:
        return "terminal"
    lines = [line for line in head.splitlines() if line.strip()]
    if not lines:
        return "text"
    if lines[0].startswith(("diff --git", "--- a/", "--- /dev/null", "Index: ")) or sum(line.startswith(("@@ ", "+++ ")) for line in lines) >= 2:
        return "diff"
    share = lambda pattern: sum(bool(pattern.match(line)) for line in lines) / len(lines)  # noqa: E731
    if share(_LOG) >= 0.6:  # sebelum grep: ``2026-10-25T10:00:00`` juga cocok dengan ``jalur:angka:``
        return "log"
    if share(_GREP) >= 0.6:
        return "grep"
    if len(lines) >= 5 and share(_LISTING) >= 0.8:
        return "listing"
    return "text"


# --- filter (tiap filter: teks -> teks; hasilnya hanya dipakai bila lebih pendek) --------------------------------------


def _strip_terminal(text: str) -> str:
    text = _ANSI.sub("", text).replace("\r\n", "\n")
    # baris yang ditimpa ``\r`` (progres): hanya segmen terakhir yang terlihat di terminal
    return "\n".join(line.rsplit("\r", 1)[-1] if "\r" in line else line for line in text.split("\n"))


def _tidy_whitespace(text: str) -> str:
    lines = [line.rstrip() for line in text.split("\n")]
    out: list[str] = []
    blank = 0
    for line in lines:
        blank = blank + 1 if not line else 0
        if blank <= 1:
            out.append(line)
    return "\n".join(out).strip("\n") if text.strip() else text


def _drop_progress(text: str) -> str:
    """Baris progres beruntun (``45%``, ``[=====>   ] 60%``): hanya yang terakhir, dengan penanda jumlah."""
    out: list[str] = []
    run: list[str] = []

    def flush() -> None:
        if not run:
            return
        if len(run) >= 2:
            out.append(f"[{len(run) - 1} earlier progress lines omitted]")
        out.append(run[-1])
        run.clear()

    for line in text.split("\n"):
        if _is_progress(line):
            run.append(line)
        else:
            flush()
            out.append(line)
    flush()
    return "\n".join(out)


def _collapse_repeats(text: str) -> str:
    """Baris identik beruntun (>= ``MIN_REPEAT``) menjadi satu baris + hitungan, hanya bila hasilnya lebih pendek."""
    lines = text.split("\n")
    out: list[str] = []
    index = 0
    while index < len(lines):
        end = index
        while end + 1 < len(lines) and lines[end + 1] == lines[index]:
            end += 1
        count = end - index + 1
        replacement = [f"{lines[index]}  [x{count}]"] if count >= MIN_REPEAT and lines[index].strip() else None
        original = lines[index : end + 1]
        if replacement and len(replacement[0]) < len("\n".join(original)):
            out.extend(replacement)
        else:
            out.extend(original)
        index = end + 1
    return "\n".join(out)


def _cap_lines(text: str) -> str:
    """Daftar yang sangat panjang: awal + akhir + penanda jumlah yang dibuang. Hanya bila hasilnya benar-benar lebih pendek."""
    lines = text.split("\n")
    if len(lines) <= MAX_LINES:
        return text
    omitted = len(lines) - HEAD_LINES - TAIL_LINES
    trimmed = "\n".join([*lines[:HEAD_LINES], f"[... {omitted} lines omitted; narrow the query to see them ...]", *lines[-TAIL_LINES:]])
    return trimmed if len(trimmed) < len(text) else text


_PIPELINE: dict[str, tuple[Callable[[str], str], ...]] = {
    "terminal": (_strip_terminal, _drop_progress, _tidy_whitespace, _collapse_repeats, _cap_lines),
    "log": (_drop_progress, _tidy_whitespace, _collapse_repeats, _cap_lines),
    "grep": (_tidy_whitespace, _collapse_repeats, _cap_lines),
    "listing": (_tidy_whitespace, _collapse_repeats, _cap_lines),
    "diff": (_tidy_whitespace,),  # isi diff harus utuh: hanya spasi akhir baris dan baris kosong berlebih
    "text": (_drop_progress, _tidy_whitespace, _collapse_repeats),
}


def compress_text_detail(text: str) -> tuple[str, str, int]:
    """``(teks hasil, jenis, capped_chars)``. ``capped_chars`` = bagian penghematan yang berasal dari memotong daftar panjang (informasi dibuang, ada penanda);
    sisanya TANPA kehilangan baris. Hasil tidak pernah lebih panjang dari masukan; filter yang gagal dilewati."""
    if not isinstance(text, str) or len(text) <= THRESHOLD_CHARS:
        return text, "skipped", 0
    # Kode terminal dan carriage return dicari di SELURUH teks (bukan hanya 1 KB awal), dibuang lebih dulu, lalu jenis ditentukan dari teks bersih.
    current = text
    if "\x1b" in text or "\r" in text:
        try:
            current = _strip_terminal(text)
        except Exception:  # noqa: BLE001
            current = text
    kind = detect_kind(current)
    if kind in ("text", "listing") and "\x1b" in text:  # kode ESC dibuang: laporkan sebagai terminal (CRLF biasa tetap jenis aslinya)
        kind = "terminal"
    capped = 0
    for step in _PIPELINE[kind]:
        try:
            candidate = step(current)
        except Exception:  # noqa: BLE001 - filter rusak tidak boleh mengubah hasil tool
            continue
        if len(candidate) < len(current):
            if step is _cap_lines:
                capped += len(current) - len(candidate)
            current = candidate
    if len(current) < len(text):
        return current, kind, capped
    return text, kind, 0


def compress_text(text: str) -> tuple[str, str]:
    """``(teks hasil, jenis)``; lihat ``compress_text_detail``."""
    out, kind, _ = compress_text_detail(text)
    return out, kind


# --- hasil tool --------------------------------------------------------------------------------------------------------


def applies_to(tool_name: str, result: Any) -> bool:
    """Tool yang boleh dikompres: ``COMPRESSIBLE_TOOLS`` dan tool MCP (``<server>__<tool>``); hasil ber-``output_id`` (``shell_output``) dan galat tidak."""
    if not isinstance(result, dict) or result.get("error") or "output_id" in result:
        return False
    return tool_name in COMPRESSIBLE_TOOLS or "__" in tool_name


def _walk(value: Any, key: str, stats: dict[str, Any]) -> Any:
    if key in PROTECTED_KEYS:
        return value
    if isinstance(value, str):
        out, kind, capped = compress_text_detail(value)
        if out is not value and len(out) < len(value):
            stats["saved_chars"] += len(value) - len(out)
            stats["capped_chars"] += capped
            stats["kinds"].add(kind)
        return out
    if isinstance(value, dict):
        return {k: _walk(v, str(k), stats) for k, v in value.items()}
    if isinstance(value, list):
        return [_walk(item, key, stats) for item in value]
    return value


def compress_result(tool_name: str, result: Any) -> tuple[Any, dict[str, Any]]:
    """``(hasil, statistik)``. Tanpa penghematan, atau tool/hasil tidak memenuhi syarat: objek ``result`` yang SAMA dikembalikan dan ``applied`` False.
    Selain itu hasil adalah SALINAN (``result`` tidak pernah diubah). Statistik: ``{"applied", "saved_chars", "capped_chars" (bagian dari pemotongan daftar), "kinds"}``."""
    stats: dict[str, Any] = {"applied": False, "saved_chars": 0, "capped_chars": 0, "kinds": set()}
    if not applies_to(tool_name, result):
        return result, {**stats, "kinds": []}
    try:
        compressed = _walk(copy.deepcopy(result), "", stats)
    except Exception:  # noqa: BLE001
        return result, {**stats, "kinds": []}
    if stats["saved_chars"] <= 0:
        return result, {**stats, "kinds": []}
    return compressed, {"applied": True, "saved_chars": stats["saved_chars"], "capped_chars": stats["capped_chars"], "kinds": sorted(stats["kinds"])}
