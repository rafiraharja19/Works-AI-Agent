"""Kata kunci yang menyiapkan fitur (31e.7b, ``lean``): hanya permintaan yang JELAS. Ragu = kosong, daftar fitur tetap ada.

Kata kunci ada di kepala ``rules/guides/<fitur>.md``. Yang berakhiran ``!`` sudah berupa permintaan ("ingatkan", "ke telegram");
selebihnya nama benda, yang baru dihitung bila disertai kata suruh di anak kalimat yang sama.
Hanya terima teks pesan pemilik saat ini; isi lampiran, hasil web, dan riwayat tidak boleh masuk ke sini.
"""

from __future__ import annotations

import re
from typing import Iterable, Optional

from agent_context import loader

MAX_PREPARED = 3

_SUFFIX = r"(?:-?nya|ku|mu|lah|s)?"
_CLAUSE = re.compile(r"[,;!?\n]+|\.(?!\w)|\b(?:tapi|but)\b")  # titik di "sin(x)" atau "a.png" tidak memotong
# Blok kode, kutipan balasan, dan teks dalam tanda petik = bahan, bukan permintaan.
_PASTED = re.compile(r"""```.*?(?:```|\Z)|^\s*>[^\n]*|"[^"\n]*"|(?<!\w)'[^'\n]*'(?!\w)""", re.S | re.M)
# Kata suruh di depan nama benda (paling jauh lima kata).
_ASK = re.compile(
    r"\b(?:(?:buat|bikin)(?:kan|in)?|tampilkan|tampilin|tunjukkan|tunjukin|gambar(?:kan|in)?|susun(?:kan|in)?|sajikan|pasang|"
    r"jadikan|jadiin|visualisasikan|uji|kasih|berikan|beri|minta|mau|pengen|pingin|make|create|draw|show|give|generate|build|plot|write|set|want|need|compare|bandingkan)\b"
)
_ASK_AFTER = re.compile(r"\b(?:di)?(?:buat|bikin)(?:kan|in)\b|\b(?:tampilkan|tampilin|tunjukkan|tunjukin)\b")
_PARTICLE = re.compile(r"\b(?:dong|please|pls|yuk|tolong)\b")
_BETWEEN_BLOCKS = re.compile(r"\b(?:tanya|nanya|tentang|about|cerita|cek|check|review|baca|read|perbaiki|fix|hapus|delete|beli|buy|main|play|how)\b")
# Di depan kata kunci atau kata suruh: larangan, cerita yang sudah lewat, atau pertanyaan cara.
_VOID = re.compile(
    r"\b(?:jangan(?! lupa)|tanpa|(?:gak|nggak|ngga|ga|tidak|tak) (?:usah|perlu|mau)|don'?t(?! forget)|do not(?! forget)|no need|without|never|"
    r"sudah|udah|telah|tadi|kemarin|yesterday|already|i made|how to|how do|how can i|dia|mereka|"
    r"(?:gimana|bagaimana) cara|cara (?:mem\w+|bikin|buat))\b"
)


def _pattern(keyword: str) -> re.Pattern[str]:
    return re.compile(rf"(?<![\w-]){re.escape(keyword)}{_SUFFIX}(?![\w-])")


def _requested(clause: str, start: int, end: int) -> bool:
    before, after = clause[:start], clause[end:]
    asks = [m for m in _ASK.finditer(before) if len(before[m.end() :].split()) <= 5]
    if asks:
        return not _VOID.search(before[: asks[-1].start()]) and not _BETWEEN_BLOCKS.search(before[asks[-1].end() :])
    if _ASK_AFTER.search(" ".join(after.split()[:3])):
        return True
    return len(clause.split()) <= 4 and bool(_PARTICLE.search(clause))  # "kuis dong"


def _position(clause: str, keyword: str) -> Optional[int]:
    standalone = keyword.endswith("!")
    for match in _pattern(keyword.rstrip("!")).finditer(clause):
        if _VOID.search(clause[: match.start()]):
            continue
        if standalone or _requested(clause, match.start(), match.end()):
            return match.start()
    return None


def select(message: str, features: Iterable[str]) -> list[str]:
    """Paling banyak ``MAX_PREPARED`` fitur dari ``features`` yang jelas diminta, berurutan seperti disebut."""
    clauses = _CLAUSE.split(_PASTED.sub(" ", message or "").lower())
    found: dict[str, tuple[int, int, int]] = {}
    for feature in features:
        for keyword in loader.RULES[f"guides/{feature}"].keywords:
            for index, clause in enumerate(clauses):
                position = _position(clause, keyword)
                if position is not None:
                    rank = (index, position, -len(keyword))
                    found[feature] = min(rank, found.get(feature, rank))
    # Frasa panjang menang atas kata di dalamnya: "grafik fungsi" bukan sekaligus "grafik".
    if "function-plot" in found and found.get("chart", ())[:2] == found["function-plot"][:2]:
        del found["chart"]
    if "chart" in found and found.get("diagram", ())[:2] == found["chart"][:2]:
        del found["diagram"]
    return sorted(found, key=found.__getitem__)[:MAX_PREPARED]
