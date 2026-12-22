"""Validasi biner foto profil Bot (Fase 35.6f, TB-15, O-35-3 opsi a): Python murni, tanpa ffmpeg.

Data masuk tidak tepercaya. Setiap panjang chunk/box/elemen dicek terhadap sisa berkas sebelum dipakai,
rekursi hanya ke wadah yang dikenal (kedalaman tetap), dan jumlah elemen dibatasi. Yang tidak bisa dipastikan
(durasi, dimensi, jenis track) ditolak.
"""

from __future__ import annotations

import math
import struct
from dataclasses import dataclass

MAX_BYTES = 2 * 1024 * 1024
MAX_DIMENSION = 512
MAX_SECONDS = 5.0
_MAX_ELEMENTS = 20000


class AvatarRejected(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(code)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class AvatarInfo:
    mime: str
    ext: str
    width: int
    height: int
    animated: bool
    duration: float


def _bad(message: str = "The file is damaged or incomplete.") -> AvatarRejected:
    return AvatarRejected("avatar_corrupt", message)


def _unsupported() -> AvatarRejected:
    return AvatarRejected("avatar_unsupported", "Use a WebP, GIF, MP4 or WebM file.")


def _no_duration() -> AvatarRejected:
    return AvatarRejected("avatar_duration_unknown", "The length of this clip cannot be determined.")


def _audio() -> AvatarRejected:
    return AvatarRejected("avatar_has_audio", "Moving photos cannot have sound.")


class _Budget:
    def __init__(self) -> None:
        self.left = _MAX_ELEMENTS

    def spend(self) -> None:
        self.left -= 1
        if self.left < 0:
            raise _bad("The file has too many parts.")


def inspect(data: bytes) -> AvatarInfo:
    """Kenali format dari magic bytes lalu periksa dimensi, durasi, dan track audio."""
    if len(data) > MAX_BYTES:
        raise AvatarRejected("avatar_too_large", "The file is larger than 2 MB.")
    try:
        if data[:6] in (b"GIF87a", b"GIF89a"):
            info = _gif(data)
        elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            info = _webp(data)
        elif data[4:8] == b"ftyp":
            info = _mp4(data)
        elif data[:4] == b"\x1a\x45\xdf\xa3":
            info = _webm(data)
        else:
            raise _unsupported()
    except (IndexError, struct.error, OverflowError):
        raise _bad() from None
    if not (0 < info.width <= MAX_DIMENSION and 0 < info.height <= MAX_DIMENSION):
        raise AvatarRejected("avatar_dimensions", "The photo must be at most 512 x 512 pixels.")
    if info.animated:
        if not (math.isfinite(info.duration) and info.duration > 0):
            raise _no_duration()
        if info.duration > MAX_SECONDS + 1e-6:
            raise AvatarRejected("avatar_too_long", "Moving photos can be at most 5 seconds long.")
    return info


# --- GIF -------------------------------------------------------------------------------------------------------------


def _gif(data: bytes) -> AvatarInfo:
    budget = _Budget()
    width, height, flags = struct.unpack_from("<HHB", data, 6)
    pos = 13 + (3 << ((flags & 7) + 1) if flags & 0x80 else 0)
    frames = 0
    total_cs = 0
    delay = 0

    def skip_sub_blocks(at: int) -> int:
        while True:
            size = data[at]
            at += 1 + size
            if size == 0:
                return at

    while True:
        budget.spend()
        kind = data[pos]
        if kind == 0x3B:
            break
        if kind == 0x21:
            if data[pos + 1] == 0xF9:
                if data[pos + 2] != 4:
                    raise _bad()
                delay = struct.unpack_from("<H", data, pos + 4)[0]
            pos = skip_sub_blocks(pos + 2)
        elif kind == 0x2C:
            left, top, w, h, local = struct.unpack_from("<HHHHB", data, pos + 1)
            if left + w > width or top + h > height:
                raise _bad("A frame is larger than the picture.")
            pos += 10 + (3 << ((local & 7) + 1) if local & 0x80 else 0)
            pos = skip_sub_blocks(pos + 1)
            frames += 1
            # Browser memutar delay 0-1 (1/100 dtk) sebagai 100 ms.
            total_cs += delay if delay > 1 else 10
            delay = 0
        else:
            raise _bad()
    if frames == 0:
        raise _bad()
    return AvatarInfo("image/gif", "gif", width, height, True, total_cs / 100)


# --- WebP ------------------------------------------------------------------------------------------------------------


def _riff_chunks(data: bytes, start: int, end: int, budget: _Budget):
    pos = start
    while pos < end:
        budget.spend()
        if end - pos < 8:
            raise _bad()
        kind = data[pos : pos + 4]
        size = struct.unpack_from("<I", data, pos + 4)[0]
        body = pos + 8
        if size > end - body:
            raise _bad()
        yield kind, body, size
        pos = body + size + (size & 1)


def _u24(data: bytes, at: int) -> int:
    return int.from_bytes(data[at : at + 3], "little")


def _bitstream_size(data: bytes, kind: bytes, body: int, size: int) -> tuple[int, int]:
    if kind == b"VP8 ":
        if size < 10 or data[body + 3 : body + 6] != b"\x9d\x01\x2a":
            raise _bad()
        w, h = struct.unpack_from("<HH", data, body + 6)
        w, h = w & 0x3FFF, h & 0x3FFF
    else:
        if size < 5 or data[body] != 0x2F:
            raise _bad()
        bits = struct.unpack_from("<I", data, body + 1)[0]
        w, h = (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if not (0 < w <= MAX_DIMENSION and 0 < h <= MAX_DIMENSION):
        raise AvatarRejected("avatar_dimensions", "The photo must be at most 512 x 512 pixels.")
    return w, h


def _webp(data: bytes) -> AvatarInfo:
    budget = _Budget()
    if struct.unpack_from("<I", data, 4)[0] != len(data) - 8:
        raise _bad()
    canvas: tuple[int, int] | None = None
    still: list[tuple[int, int]] = []
    frames = 0
    total_ms = 0
    animated = False
    for kind, body, size in _riff_chunks(data, 12, len(data), budget):
        if kind == b"VP8X":
            if size < 10 or canvas is not None:
                raise _bad()
            animated = bool(data[body] & 0x02)
            canvas = (_u24(data, body + 4) + 1, _u24(data, body + 7) + 1)
        elif kind in (b"VP8 ", b"VP8L"):
            still.append(_bitstream_size(data, kind, body, size))
        elif kind == b"ANMF":
            if size < 16:
                raise _bad()
            duration = _u24(data, body + 12)
            # Sama seperti GIF: durasi <= 10 ms diputar sebagai 100 ms.
            total_ms += duration if duration > 10 else 100
            images = 0
            for sub_kind, sub_body, sub_size in _riff_chunks(data, body + 16, body + size, budget):
                if sub_kind in (b"VP8 ", b"VP8L"):
                    _bitstream_size(data, sub_kind, sub_body, sub_size)
                    images += 1
            if images != 1:
                raise _bad()
            frames += 1
    if animated or frames:
        if not (animated and frames and canvas and not still):
            raise _bad()
        return AvatarInfo("image/webp", "webp", canvas[0], canvas[1], True, total_ms / 1000)
    if len(still) != 1:
        raise _bad()
    width, height = canvas or still[0]
    return AvatarInfo("image/webp", "webp", width, height, False, 0.0)


# --- MP4 (ISO BMFF) --------------------------------------------------------------------------------------------------

_MP4_VIDEO_CODECS = {b"avc1", b"avc3", b"hvc1", b"hev1", b"vp08", b"vp09", b"av01", b"mp4v"}


def _boxes(data: bytes, start: int, end: int, budget: _Budget):
    pos = start
    while pos < end:
        budget.spend()
        if end - pos < 8:
            raise _bad()
        size, kind = struct.unpack_from(">I4s", data, pos)
        header = 8
        if size == 1:
            size = struct.unpack_from(">Q", data, pos + 8)[0]
            header = 16
        if size < header or size > end - pos:
            raise _bad()
        yield kind, pos + header, pos + size
        pos += size


def _children(data: bytes, start: int, end: int, budget: _Budget) -> dict[bytes, list[tuple[int, int]]]:
    found: dict[bytes, list[tuple[int, int]]] = {}
    for kind, body, stop in _boxes(data, start, end, budget):
        found.setdefault(kind, []).append((body, stop))
    return found


def _one(found: dict[bytes, list[tuple[int, int]]], kind: bytes) -> tuple[int, int]:
    items = found.get(kind, [])
    if len(items) != 1:
        raise _bad()
    return items[0]


def _timed_header(data: bytes, box: tuple[int, int]) -> tuple[int, int]:
    """``(timescale, duration)`` dari ``mvhd``/``mdhd``."""
    body, stop = box
    if data[body] == 1:
        if stop - body < 32:
            raise _bad()
        scale, duration = struct.unpack_from(">IQ", data, body + 20)
        unknown = 0xFFFFFFFFFFFFFFFF
    else:
        if stop - body < 20:
            raise _bad()
        scale, duration = struct.unpack_from(">II", data, body + 12)
        unknown = 0xFFFFFFFF
    if scale == 0 or duration == unknown:
        raise _no_duration()
    return scale, duration


def _table(data: bytes, box: tuple[int, int], head: int, entry: int) -> tuple[int, int]:
    """``(jumlah_entri, posisi_entri_pertama)`` untuk box berisi tabel; jumlah dicek terhadap ukuran box."""
    body, stop = box
    if stop - body < head:
        raise _bad()
    count = struct.unpack_from(">I", data, body + head - 4)[0]
    if count * entry > stop - body - head:
        raise _bad()
    return count, body + head


def _mp4(data: bytes) -> AvatarInfo:
    budget = _Budget()
    top = _children(data, 0, len(data), budget)
    if b"moof" in top:
        raise _no_duration()
    if b"mdat" not in top:
        raise _bad()
    moov = _children(data, *_one(top, b"moov"), budget)
    if b"mvex" in moov:
        raise _no_duration()
    movie_scale, movie_duration = _timed_header(data, _one(moov, b"mvhd"))
    if movie_duration == 0:
        raise _no_duration()
    seconds = movie_duration / movie_scale
    width = height = 0
    tracks = moov.get(b"trak", [])
    if not tracks:
        raise _bad()
    for track in tracks:
        trak = _children(data, *track, budget)
        mdia = _children(data, *_one(trak, b"mdia"), budget)
        handler_body, handler_stop = _one(mdia, b"hdlr")
        handler = data[handler_body + 8 : min(handler_body + 12, handler_stop)]
        if handler == b"soun":
            raise _audio()
        if handler != b"vide":
            raise _bad("Only a video track is allowed.")
        scale, duration = _timed_header(data, _one(mdia, b"mdhd"))
        stbl = _children(data, *_one(_children(data, *_one(mdia, b"minf"), budget), b"stbl"), budget)

        desc_body, desc_stop = _one(stbl, b"stsd")
        entries = list(_boxes(data, desc_body + 8, desc_stop, budget))
        if not entries:
            raise _bad()
        for codec, body, stop in entries:
            if codec not in _MP4_VIDEO_CODECS or stop - body < 28:
                raise _bad("This video codec is not supported.")
            w, h = struct.unpack_from(">HH", data, body + 24)
            width, height = max(width, w), max(height, h)

        tkhd_body, tkhd_stop = _one(trak, b"tkhd")
        if tkhd_stop - tkhd_body < 84:
            raise _bad()
        w_fixed, h_fixed = struct.unpack_from(">II", data, tkhd_stop - 8)
        width, height = max(width, w_fixed >> 16), max(height, h_fixed >> 16)

        # Header bisa berbohong: pakai nilai terbesar dari mvhd, mdhd, tabel sampel, dan edit list.
        count, at = _table(data, _one(stbl, b"stts"), 8, 8)
        ticks = 0
        for index in range(count):
            budget.spend()
            samples, delta = struct.unpack_from(">II", data, at + index * 8)
            ticks += samples * delta
        if ticks == 0:
            raise _no_duration()
        seconds = max(seconds, duration / scale, ticks / scale)
        for edts in trak.get(b"edts", []):
            for elst in _children(data, *edts, budget).get(b"elst", []):
                wide = data[elst[0]] == 1
                size = 20 if wide else 12
                count, at = _table(data, elst, 8, size)
                segments = 0
                for index in range(count):
                    budget.spend()
                    segments += struct.unpack_from(">Q" if wide else ">I", data, at + index * size)[0]
                seconds = max(seconds, segments / movie_scale)
    return AvatarInfo("video/mp4", "mp4", width, height, True, seconds)


# --- WebM (EBML) -----------------------------------------------------------------------------------------------------

_EBML = 0x1A45DFA3
_SEGMENT = 0x18538067
_INFO = 0x1549A966
_TRACKS = 0x1654AE6B
_CLUSTER = 0x1F43B675


def _vint(data: bytes, pos: int, end: int, *, keep_marker: bool) -> tuple[int, int]:
    if pos >= end:
        raise _bad()
    first = data[pos]
    length = 9 - first.bit_length()
    if first == 0 or length > (4 if keep_marker else 8) or pos + length > end:
        raise _bad()
    value = int.from_bytes(data[pos : pos + length], "big")
    if not keep_marker:
        value &= (1 << (7 * length)) - 1
        if value == (1 << (7 * length)) - 1:
            raise _no_duration()  # ukuran "unknown" (rekaman siaran): panjang tak bisa dipastikan
    return value, pos + length


def _elements(data: bytes, start: int, end: int, budget: _Budget):
    pos = start
    while pos < end:
        budget.spend()
        ident, pos = _vint(data, pos, end, keep_marker=True)
        size, pos = _vint(data, pos, end, keep_marker=False)
        if size > end - pos:
            raise _bad()
        yield ident, pos, pos + size
        pos += size


def _uint(data: bytes, start: int, stop: int) -> int:
    if not 0 < stop - start <= 8:
        raise _bad()
    return int.from_bytes(data[start:stop], "big")


def _float(data: bytes, start: int, stop: int) -> float:
    if stop - start == 4:
        return struct.unpack_from(">f", data, start)[0]
    if stop - start == 8:
        return struct.unpack_from(">d", data, start)[0]
    raise _bad()


def _webm(data: bytes) -> AvatarInfo:
    budget = _Budget()
    top = list(_elements(data, 0, len(data), budget))
    if len(top) != 2 or top[0][0] != _EBML or top[1][0] != _SEGMENT:
        raise _bad()
    doc_type = b""
    for ident, start, stop in _elements(data, top[0][1], top[0][2], budget):
        if ident == 0x4282:
            doc_type = data[start:stop].rstrip(b"\x00")
    if doc_type != b"webm":
        raise _unsupported()

    scale = 1_000_000
    declared: float | None = None
    width = height = 0
    video_tracks: set[int] = set()
    block_tracks: set[int] = set()
    last_tick = 0

    def block(start: int, stop: int, cluster_time: int, extra: int = 0) -> None:
        nonlocal last_tick
        track, at = _vint(data, start, stop, keep_marker=False)
        if stop - at < 3:
            raise _bad()
        block_tracks.add(track)
        last_tick = max(last_tick, cluster_time + struct.unpack_from(">h", data, at)[0] + extra)

    for ident, start, stop in _elements(data, top[1][1], top[1][2], budget):
        if ident == _INFO:
            for child, c_start, c_stop in _elements(data, start, stop, budget):
                if child == 0x2AD7B1:
                    scale = _uint(data, c_start, c_stop)
                elif child == 0x4489:
                    declared = _float(data, c_start, c_stop)
        elif ident == _TRACKS:
            for child, c_start, c_stop in _elements(data, start, stop, budget):
                if child != 0xAE:
                    continue
                number = kind = 0
                codec = b""
                for field, f_start, f_stop in _elements(data, c_start, c_stop, budget):
                    if field == 0xD7:
                        number = _uint(data, f_start, f_stop)
                    elif field == 0x83:
                        kind = _uint(data, f_start, f_stop)
                    elif field == 0x86:
                        codec = data[f_start:f_stop]
                    elif field == 0xE1:
                        raise _audio()
                    elif field == 0xE0:
                        for sub, s_start, s_stop in _elements(data, f_start, f_stop, budget):
                            if sub == 0xB0:
                                width = max(width, _uint(data, s_start, s_stop))
                            elif sub == 0xBA:
                                height = max(height, _uint(data, s_start, s_stop))
                if kind == 2 or codec.startswith(b"A_"):
                    raise _audio()
                if kind != 1 or not codec.startswith(b"V_"):
                    raise _bad("Only a video track is allowed.")
                video_tracks.add(number)
        elif ident == _CLUSTER:
            cluster_time = 0
            for child, c_start, c_stop in _elements(data, start, stop, budget):
                if child == 0xE7:
                    cluster_time = _uint(data, c_start, c_stop)
                elif child == 0xA3:
                    block(c_start, c_stop, cluster_time)
                elif child == 0xA0:
                    parts = list(_elements(data, c_start, c_stop, budget))
                    extra = max((_uint(data, a, b) for i, a, b in parts if i == 0x9B), default=0)
                    for i, a, b in parts:
                        if i == 0xA1:
                            block(a, b, cluster_time, extra)
    if not video_tracks or not block_tracks or not block_tracks <= video_tracks:
        raise _bad()
    if declared is None or not math.isfinite(declared) or declared <= 0 or scale <= 0:
        raise _no_duration()
    seconds = max(declared, last_tick) * scale / 1e9
    return AvatarInfo("video/webm", "webm", width, height, True, seconds)
