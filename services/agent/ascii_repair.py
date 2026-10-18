"""Phase 290: perbaikan deterministik diagram ASCII di blok ```text -- tanpa panggilan model.

Kegagalan nyata dari probe 280A/B1: batas kanan kotak meleset 1-2 kolom (isi lebih panjang dari tepi atas), batas kiri kotak
bergeser karena panah panjang, glyph di luar daftar yang disetujui (lebar tak tentu di font diagram), tab, spasi di ujung baris,
dan rantai horizontal > 80 kolom. Semua perbaikan di sini adalah sunting lokal yang diverifikasi:

- tab -> spasi (`TAB_SIZE` = tab-size frontend, jadi tampilan tidak berubah), glyph -> padanan disetujui dengan lebar sama,
  spasi di ujung baris dibuang;
- perataan kotak tertutup: baris yang batasnya meleset digeser dengan menghapus/menyisipkan spasi atau karakter garis horizontal
  tepat sebelum batas. Setiap sunting kotak hanya diterima bila jumlah baris meleset turun (atau kotak rapi bertambah), jumlah
  kotak terdeteksi dan sambungan vertikal tidak berkurang, dan lebar maksimum blok tidak naik;
- rantai horizontal tunggal > 80 kolom dipecah setelah panah (lanjutan menjorok 4 spasi), hanya bila baris itu berdiri sendiri.

Properti yang dijaga (dan diuji): label + urutan + arah panah tetap (tanda tangan non-spasi/non-garis sama), konektivitas vertikal
tidak berkurang, idempoten, lebar maksimum blok tidak naik. Bila properti gagal, blok dikembalikan apa adanya.
"""

from __future__ import annotations

import os
import re
import time
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Optional

TAB_SIZE = 2  # = `tabSize` blok diagram di frontend (chat-code-block.tsx)
MAX_COLUMNS = 80
MAX_BLOCK_LINES = 60
MAX_BLOCK_CHARS = 8_000
MAX_HOLD_SECONDS = 8.0
_WINDOW = 3
_MAX_BOX_ROWS = 40
_MAX_EDITS = 24
_CHAIN_INDENT = "    "

_RAW_GLYPH_MAP = {
    "╭": "┌", "╮": "┐", "╰": "└", "╯": "┘",
    "┏": "┌", "┓": "┐", "┗": "└", "┛": "┘", "┣": "├", "┫": "┤", "┳": "┬", "┻": "┴", "╋": "┼",
    "━": "─", "┃": "│", "╴": "─", "╶": "─", "╸": "─", "╺": "─", "╵": "│", "╷": "│", "╹": "│", "╻": "│",
    "┄": "─", "┅": "─", "┈": "─", "┉": "─", "╌": "─", "╍": "─",
    "┆": "│", "┇": "│", "┊": "│", "┋": "│", "╎": "│", "╏": "│",
    "▶": "►", "▸": "►", "▷": "►", "▹": "►", "◀": "◄", "◂": "◄", "◁": "◄", "◃": "◄",
    "▾": "▼", "▽": "▼", "▿": "▼", "▴": "▲", "△": "▲", "▵": "▲",
    "⟶": "→", "⟹": "→", "⇒": "→", "➜": "→", "➔": "→", "➝": "→", "➞": "→", "➙": "→", "➛": "→",
    "⟵": "←", "⟸": "←", "⇐": "←", "⇔": "↔", "⟷": "↔", "⇑": "↑", "⇓": "↓",
}

_HORIZONTAL = frozenset("─═-=")
_ARROWHEADS = frozenset("►◄▲▼><→←")
_STYLES = {
    # kiri-atas: (kanan-atas, kiri-bawah, kanan-bawah, isi tepi, sisi kiri, sisi kanan, isi tepi default)
    "┌": ("┐", "└", "┘", frozenset("─┬┴┼▼▲"), frozenset("│├┤┼"), frozenset("│├┤┼"), "─"),
    "╔": ("╗", "╚", "╝", frozenset("═╦╩╬▼▲"), frozenset("║╠╣╬"), frozenset("║╠╣╬"), "═"),
    "+": ("+", "+", "+", frozenset("-="), frozenset("|+"), frozenset("|+"), "-"),
}
_DOWN_PORTS = frozenset("│┬┐┌├┤┼║╦╗╔╠╣╬|▲+")
_UP_PORTS = frozenset("│┴┘└├┤┼║╩╝╚╠╣╬|▼+")
_DRAWING = frozenset("─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬|+▼▲")
_SIGNATURE_DROP = frozenset("─═-=")
_ARROW_RE = re.compile(r"(\s*(?:<?[-=─]+[>►]|[<◄][-=─]+|→|←)\s*)")
_FENCE_PREFIX_RE = re.compile(r"^ {0,3}(?:[`~][^\n]*)?$")  # baris parsial yang masih bisa menjadi pagar
_FENCE_OPEN_RE = re.compile(r"^ {0,3}(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*?)\s*$")
_ANSWER_FENCE_RE = re.compile(
    r"^(?P<open> {0,3}(?P<fence>`{3,}|~{3,})[ \t]*text\b[^\r\n]*)\r?\n(?P<body>.*?)\r?\n(?P<close> {0,3}(?P=fence)[ \t]*)$",
    re.MULTILINE | re.DOTALL,
)


FLAG_ENV = "AI_ASCII_REPAIR"


def enabled() -> bool:
    """Default `on` (deterministik, tanpa panggilan model); `off` = kill switch."""

    return os.getenv(FLAG_ENV, "on").strip().lower() not in {"0", "false", "off", "no"}


def _char_width(char: str) -> int:
    if unicodedata.combining(char):
        return 0
    return 2 if unicodedata.east_asian_width(char) in {"W", "F"} else 1


GLYPH_MAP = {old: new for old, new in _RAW_GLYPH_MAP.items() if _char_width(old) == _char_width(new)}
_GLYPH_TABLE = str.maketrans(GLYPH_MAP)


def _cells(line: str) -> list[str]:
    """Satu sel per kolom tampilan; karakter lebar = [char, ""] dan combining menempel ke sel sebelumnya."""

    cells: list[str] = []
    for char in line:
        width = _char_width(char)
        if width == 0 and cells:
            cells[-1] += char
        elif width == 2:
            cells += [char, ""]
        else:
            cells.append(char)
    return cells


def _width(line: str) -> int:
    return len(_cells(line))


def _max_width(lines: list[str]) -> int:
    return max((_width(line) for line in lines), default=0)


def _signature(lines: list[str]) -> str:
    return "".join(char for char in "".join(lines) if not char.isspace() and char not in _SIGNATURE_DROP)


# --------------------------------------------------------------------------- kotak


@dataclass
class _Box:
    top: int
    bottom: int
    left: int
    right: int
    style: str
    rows: list[tuple[int, int, int]]  # (baris, kolom batas kiri, kolom batas kanan) untuk top+1..bottom

    @property
    def misaligned(self) -> int:
        return sum(1 for _, lc, rc in self.rows if lc != self.left or rc != self.right)


def _find_near(row: list[str], col: int, chars: frozenset[str] | set[str], start: int = 0) -> Optional[int]:
    for delta in (0, -1, 1, -2, 2, -3, 3)[: 2 * _WINDOW + 1]:
        c = col + delta
        if start <= c < len(row) and row[c] in chars:
            return c
    return None


def _walk_down(grid: list[list[str]], top: int, left: int, right: int, style: str) -> Optional[_Box]:
    _, bottom_left, bottom_right, edge, left_side, right_side, _ = _STYLES[style]
    rows: list[tuple[int, int, int]] = []
    for i in range(top + 1, min(len(grid), top + 1 + _MAX_BOX_ROWS)):
        row = grid[i]
        lc = _find_near(row, left, left_side | {bottom_left})
        if lc is None:
            return None
        if row[lc] == bottom_left:
            rc = _find_near(row, right, {bottom_right}, start=lc + 2)
            if rc is None or not all(cell in edge for cell in row[lc + 1:rc]):
                return None
            rows.append((i, lc, rc))
            return _Box(top, i, left, right, style, rows)
        rc = _find_near(row, right, right_side, start=lc + 2)
        if rc is None:
            return None
        rows.append((i, lc, rc))
    return None


def _detect_boxes(grid: list[list[str]]) -> list[_Box]:
    boxes: list[_Box] = []
    for t, row in enumerate(grid):
        for left, cell in enumerate(row):
            if cell not in _STYLES:
                continue
            top_right, *_rest = _STYLES[cell]
            edge = _STYLES[cell][3]
            right = left + 1
            while right < len(row) and row[right] in edge:
                right += 1
            if right - left < 2 or right >= len(row) or row[right] != top_right:
                continue
            box = _walk_down(grid, t, left, right, cell)
            if box is not None:
                boxes.append(box)
    return boxes


def _links(grid: list[list[str]]) -> int:
    count = 0
    for i in range(len(grid) - 1):
        upper, lower = grid[i], grid[i + 1]
        for c in range(min(len(upper), len(lower))):
            count += upper[c] in _DOWN_PORTS and lower[c] in _UP_PORTS
    return count


def _shift(row: list[str], c: int, target: int, *, floor: int, edge_fill: Optional[str]) -> Optional[list[str]]:
    """Geser sel `c` ke kolom `target` dengan menghapus/menyisipkan sel tepat sebelumnya; None bila tidak aman."""

    if target == c:
        return row
    if target > c:
        k = target - c
        before = row[c - 1] if c >= 1 else ""
        if edge_fill is not None:
            fill = before if before in _HORIZONTAL else edge_fill
            return row[:c] + [fill] * k + row[c:]
        if before in _HORIZONTAL:
            return row[:c] + [before] * k + row[c:]
        if before in _ARROWHEADS and c >= 2 and row[c - 2] in _HORIZONTAL:
            return row[:c - 1] + [row[c - 2]] * k + row[c - 1:]
        return row[:c] + [" "] * k + row[c:]
    k = c - target
    if target <= floor:
        return None
    if all(cell == " " for cell in row[c - k:c]) and c - k > floor:
        return row[:c - k] + row[c:]
    end = c - 1 if c >= 1 and row[c - 1] in _ARROWHEADS and edge_fill is None else c
    run = 0
    while end - run - 1 > floor and row[end - run - 1] in _HORIZONTAL:
        run += 1
    if run >= k + 1:
        return row[:end - k] + row[end:]
    return None


def _apply_box_edit(grid: list[list[str]], box: _Box, target_right: int) -> Optional[list[list[str]]]:
    _, _, _, _, _, _, edge_default = _STYLES[box.style]
    new = [list(row) for row in grid]
    top_row = _shift(new[box.top], box.right, target_right, floor=box.left + 1, edge_fill=edge_default)
    if top_row is None:
        return None
    new[box.top] = top_row
    for i, lc, rc in box.rows:
        is_edge = i == box.bottom
        row = new[i]
        if lc != box.left:
            moved = _shift(row, lc, box.left, floor=-1, edge_fill=None)
            if moved is None:
                return None
            rc += box.left - lc
            row = moved
        moved = _shift(row, rc, target_right, floor=box.left, edge_fill=edge_default if is_edge else None)
        if moved is None:
            return None
        new[i] = moved
    return new


def _score(grid: list[list[str]]) -> tuple[int, int, int, int]:
    boxes = _detect_boxes(grid)
    return (
        sum(box.misaligned for box in boxes),
        len(boxes),
        sum(1 for box in boxes if box.misaligned == 0),
        _links(grid),
    )


def _better(new: tuple[int, int, int, int], old: tuple[int, int, int, int]) -> bool:
    mis_new, boxes_new, aligned_new, links_new = new
    mis_old, boxes_old, aligned_old, links_old = old
    if boxes_new < boxes_old or aligned_new < aligned_old or links_new < links_old:
        return False
    return aligned_new > aligned_old or mis_new < mis_old


def _align_boxes(lines: list[str]) -> tuple[list[str], int]:
    grid = [_cells(line) for line in lines]
    cap = max((len(row) for row in grid), default=0)
    current = _score(grid)
    edits = 0
    while edits < _MAX_EDITS:
        accepted = False
        for box in sorted(_detect_boxes(grid), key=lambda b: (b.top, b.left)):
            if not box.misaligned:
                continue
            shift_left = {i: box.left - lc for i, lc, _ in box.rows}
            observed = [rc + shift_left[i] for i, _, rc in box.rows]
            candidates = [box.right] + sorted(set(observed) - {box.right}, key=lambda col: (-observed.count(col), col))
            for target in candidates:
                candidate = _apply_box_edit(grid, box, target)
                if candidate is None or max((len(row) for row in candidate), default=0) > cap:
                    continue
                score = _score(candidate)
                if _better(score, current):
                    grid, current, accepted = candidate, score, True
                    edits += 1
                    break
            if accepted:
                break
        if not accepted:
            break
    return ["".join(row).rstrip() for row in grid], edits


# --------------------------------------------------------------------------- rantai panjang


def _split_chain(line: str) -> Optional[list[str]]:
    parts = _ARROW_RE.split(line.rstrip())
    nodes, arrows = parts[0::2], parts[1::2]
    if len(nodes) < 3 or any(not node.strip() or any(char in _DRAWING for char in node) for node in nodes):
        return None
    out: list[str] = []
    current = nodes[0]
    for arrow, node in zip(arrows, nodes[1:]):
        if _width(current + arrow + node) <= MAX_COLUMNS:
            current += arrow + node
            continue
        out.append((current + arrow).rstrip())
        current = _CHAIN_INDENT + node.lstrip()
    out.append(current)
    if len(out) < 2 or any(_width(piece) > MAX_COLUMNS for piece in out):
        return None
    return out


def _is_plain(line: Optional[str]) -> bool:
    return line is None or not any(char in _DRAWING or char in "▼▲↓↑" for char in line)


def _split_long_chains(lines: list[str]) -> tuple[list[str], int]:
    out: list[str] = []
    splits = 0
    for i, line in enumerate(lines):
        if _width(line) > MAX_COLUMNS:
            previous = lines[i - 1] if i > 0 else None
            following = lines[i + 1] if i + 1 < len(lines) else None
            pieces = _split_chain(line) if _is_plain(previous) and _is_plain(following) else None
            if pieces:
                out += pieces
                splits += 1
                continue
        out.append(line)
    return out, splits


# --------------------------------------------------------------------------- API blok


@dataclass
class BlockRepair:
    text: str
    changes: dict[str, int] = field(default_factory=dict)

    @property
    def changed(self) -> bool:
        return any(self.changes.values())


def measure_block(body: str) -> dict[str, int]:
    """Metrik sebelum/sesudah untuk telemetry: baris kotak meleset, baris > 80 kolom, glyph di luar peta."""

    lines = body.expandtabs(TAB_SIZE).split("\n")
    grid = [_cells(line) for line in lines]
    return {
        "misaligned_rows": sum(box.misaligned for box in _detect_boxes(grid)),
        "over_80_lines": sum(1 for row in grid if len(row) > MAX_COLUMNS),
        "mappable_glyphs": sum(1 for char in body if char in GLYPH_MAP),
        "tabs": body.count("\t"),
    }


def repair_block(body: str) -> BlockRepair:
    """Perbaiki isi satu blok ```text (tanpa pagar). Properti gagal -> isi dikembalikan apa adanya."""

    if not body or len(body) > MAX_BLOCK_CHARS or body.count("\n") >= MAX_BLOCK_LINES:
        return BlockRepair(body)
    changes = {"tabs": body.count("\t"), "glyphs": sum(1 for char in body if char in GLYPH_MAP)}
    normalized = body.expandtabs(TAB_SIZE).translate(_GLYPH_TABLE)
    raw_lines = normalized.split("\n")
    lines = [line.rstrip() for line in raw_lines]
    changes["trailing"] = sum(1 for raw, line in zip(raw_lines, lines) if raw != line)
    original_width = _max_width(lines)
    original_links = _links([_cells(line) for line in lines])
    try:
        aligned, changes["boxes"] = _align_boxes(lines)
        chained, changes["chains"] = _split_long_chains(aligned)
    except Exception:  # pragma: no cover - pengaman: perbaikan tidak boleh menggagalkan jawaban
        return BlockRepair(body)
    if (
        _signature(chained) != _signature(lines)
        or _max_width(chained) > original_width
        or (not changes["chains"] and _links([_cells(line) for line in chained]) < original_links)
    ):
        chained, changes["boxes"], changes["chains"] = lines, 0, 0
    return BlockRepair("\n".join(chained), {key: value for key, value in changes.items() if value})


def _merge(total: dict[str, Any], repair: BlockRepair, before: dict[str, int], after: dict[str, int]) -> None:
    total["blocks"] = total.get("blocks", 0) + 1
    total["repaired"] = total.get("repaired", 0) + int(repair.changed)
    for key, value in repair.changes.items():
        total.setdefault("changes", {})[key] = total.get("changes", {}).get(key, 0) + value
    for name, metrics in (("before", before), ("after", after)):
        bucket = total.setdefault(name, {})
        for key, value in metrics.items():
            bucket[key] = bucket.get(key, 0) + value


def repair_answer(answer: str) -> tuple[str, dict[str, Any]]:
    """Perbaiki semua blok ```text dalam jawaban utuh. Mengembalikan (jawaban, laporan telemetry)."""

    report: dict[str, Any] = {}

    def _replace(match: re.Match[str]) -> str:
        body = match.group("body")
        repaired = repair_block(body)
        _merge(report, repaired, measure_block(body), measure_block(repaired.text))
        return f"{match.group('open')}\n{repaired.text}\n{match.group('close')}"

    return _ANSWER_FENCE_RE.sub(_replace, answer or ""), report


# --------------------------------------------------------------------------- streaming


class TextFenceBuffer:
    """Menahan blok ```text sampai pagar penutup lalu mengeluarkan versi yang sudah diperbaiki.

    Teks di luar blok diteruskan segera (hanya baris parsial yang mungkin menjadi pagar pembuka yang ditahan). Batas aman:
    `MAX_BLOCK_LINES` baris, `MAX_BLOCK_CHARS` karakter, atau `MAX_HOLD_SECONDS` detik -> isi yang ditahan dikeluarkan apa adanya
    dan sisa blok diteruskan tanpa perbaikan. Blok bahasa lain diteruskan tanpa disentuh (pagar dilacak agar ```text di
    dalamnya tidak salah tafsir).
    """

    def __init__(self, *, clock=time.monotonic) -> None:
        self._clock = clock
        self._partial = ""
        self._mid_line = False
        self._mode = "outside"  # outside | repair | passthrough
        self._fence = ""
        self._opener = ""
        self._held: list[str] = []
        self._held_chars = 0
        self._started = 0.0
        self.report: dict[str, Any] = {}

    def _closes(self, line: str) -> bool:
        stripped = line.strip()
        return bool(stripped) and stripped[0] == self._fence[0] and set(stripped) == {self._fence[0]} and len(stripped) >= len(self._fence)

    def _release_raw(self) -> str:
        text = self._opener + "".join(self._held)
        self._held, self._held_chars, self._opener = [], 0, ""
        self._mode = "passthrough"
        return text

    def _line(self, line: str) -> str:
        """Proses satu baris lengkap (termasuk '\\n'); kembalikan teks yang aman dikeluarkan."""

        content = line.rstrip("\r\n")
        if self._mode == "outside":
            match = _FENCE_OPEN_RE.match(content)
            if not match:
                return line
            self._fence = match.group("fence")
            info = match.group("info").split()
            if info and info[0].lower() == "text":
                self._mode, self._opener, self._started = "repair", line, self._clock()
                return ""
            self._mode = "passthrough"
            return line
        if self._mode == "passthrough":
            if self._closes(content):
                self._mode = "outside"
            return line
        if self._closes(content):
            body = "".join(self._held)
            body = body[:-1] if body.endswith("\n") else body
            repaired = repair_block(body.replace("\r\n", "\n"))
            _merge(self.report, repaired, measure_block(body), measure_block(repaired.text))
            text = self._opener + repaired.text + "\n" + line
            self._held, self._held_chars, self._opener, self._mode = [], 0, "", "outside"
            return text
        self._held.append(line)
        self._held_chars += len(line)
        if len(self._held) > MAX_BLOCK_LINES or self._held_chars > MAX_BLOCK_CHARS or self._clock() - self._started > MAX_HOLD_SECONDS:
            self.report["released_unrepaired"] = self.report.get("released_unrepaired", 0) + 1
            return self._release_raw()
        return ""

    def feed(self, chunk: str) -> str:
        if not chunk:
            return ""
        data = self._partial + chunk
        self._partial = ""
        out: list[str] = []
        start = 0
        if self._mid_line:
            # Awal baris ini sudah dikeluarkan dan bukan pagar: sisa baris diteruskan tanpa diperiksa.
            newline = data.find("\n")
            if newline < 0:
                return data
            out.append(data[:newline + 1])
            start, self._mid_line = newline + 1, False
        while True:
            newline = data.find("\n", start)
            if newline < 0:
                break
            out.append(self._line(data[start:newline + 1]))
            start = newline + 1
        rest = data[start:]
        if rest:
            if self._mode != "repair" and not _FENCE_PREFIX_RE.match(rest):
                out.append(rest)  # tidak mungkin lagi menjadi pagar: teruskan segera
                self._mid_line = True
            else:
                self._partial = rest
        return "".join(out)

    def flush(self) -> str:
        """Akhir stream: blok yang belum tertutup dikeluarkan apa adanya (bersama baris parsial)."""

        tail = self._partial
        self._partial = ""
        if self._mode == "repair":
            if tail:
                self._held.append(tail)
                tail = ""
            self.report["released_unrepaired"] = self.report.get("released_unrepaired", 0) + 1
            text = self._release_raw()
            self._mode = "outside"
            return text
        return tail
