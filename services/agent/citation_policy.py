"""Validator sitasi (Phase 7): sitasi harus menunjuk sumber nyata yang mendukung klaim terdekat.

Pemeriksaan deterministik (tanpa jaringan/LLM):

- ``invalid_numbers``: nomor ``[n]`` yang tidak ada di hasil pencarian yang benar-benar dikembalikan tool;
- ``placeholder``: penanda kosong/contoh (``[n]``, ``[sumber]``, ``example.com``);
- ``fabricated_urls``: URL di jawaban yang tidak ada di hasil pencarian mana pun;
- ``unsupported``: kalimat bersitasi yang memuat angka/tanggal yang TIDAK tampak di teks sumber yang dikutip
  (entailment ringan berbasis angka); ``misattributed`` bila angka itu ada, tetapi di sumber lain.

Keterbatasan (sengaja): ini bukan pembuktian entailment semantik penuh. Klaim tanpa angka hanya diperiksa untuk
keberadaan sumber; kecocokan makna diserahkan ke instruksi prompt dan review.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable, Optional
from urllib.parse import urlsplit

_MARKER_RE = re.compile(r"\[(\d{1,2}(?:\s*[,;–\-]\s*\d{1,2})*)\]")
_PLACEHOLDER_RE = re.compile(r"\[(?:n|x|sumber|source|link|url|ref|nomor|xx?)\]|example\.(?:com|org)|https?://\S*(?:placeholder|contoh)\S*", re.IGNORECASE)
_URL_RE = re.compile(r"https?://[^\s)\]>\"']+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\[(])|\n+")
_NUM_RE = re.compile(r"(?<![\w.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)(?![\w])")


@dataclass
class Claim:
    sentence: str
    numbers: list[int]


@dataclass
class CitationReport:
    cited: list[int] = field(default_factory=list)
    invalid_numbers: list[int] = field(default_factory=list)
    placeholders: list[str] = field(default_factory=list)
    fabricated_urls: list[str] = field(default_factory=list)
    unsupported: list[tuple[int, str]] = field(default_factory=list)  # (n, angka)
    misattributed: list[tuple[int, str]] = field(default_factory=list)

    @property
    def has_marker(self) -> bool:
        return bool(self.cited)


def _numbers_in_marker(group: str) -> list[int]:
    return [int(n) for n in re.findall(r"\d+", group)]


def citation_numbers(text: str) -> set[int]:
    """Nomor dari marker sitasi yang sintaksnya valid, termasuk grup ``[2, 3, 6]``.

    Marker malformed sengaja tidak diurai. Pemanggil quality gate kemudian tetap
    memperlakukannya sebagai prosa tanpa sitasi, sehingga format rusak tidak dapat
    dipakai untuk melewati pemeriksaan provenance.
    """

    return {
        number
        for marker in _MARKER_RE.finditer(text or "")
        for number in _numbers_in_marker(marker.group(1))
    }


def has_citation_marker(text: str) -> bool:
    """True hanya bila teks mengandung marker sitasi dengan sintaks yang valid."""

    return bool(_MARKER_RE.search(text or ""))


def extract_claims(answer: str) -> list[Claim]:
    """Kalimat/baris yang memuat penanda sitasi, beserta nomor yang dikutip."""

    claims: list[Claim] = []
    for sentence in _SENTENCE_SPLIT_RE.split(answer or ""):
        numbers: list[int] = []
        for m in _MARKER_RE.finditer(sentence):
            numbers.extend(_numbers_in_marker(m.group(1)))
        if numbers:
            claims.append(Claim(sentence=sentence, numbers=numbers))
    return claims


def _norm_digits(token: str) -> str:
    """Bandingkan angka tanpa pemisah ribuan/desimal yang berbeda ("1.500", "1,500", "1500" -> "1500"; "5,75" -> "575")."""

    return re.sub(r"[.,]", "", token).lstrip("0") or "0"


def _figures(sentence: str) -> list[str]:
    """Angka yang layak diperiksa: bukan marker/daftar/komponen URL, bukan angka satu digit tanpa konteks desimal."""

    text = _MARKER_RE.sub(" ", sentence)
    # Slug atau path URL dapat memuat nomor rilis/artikel (mis. ``...-2936``),
    # tetapi nomor itu mengidentifikasi tautan, bukan klaim faktual dalam prosa.
    # URL tetap divalidasi terpisah oleh ``fabricated_urls`` di bawah.
    text = _URL_RE.sub(" ", text)
    text = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", text)
    figures = []
    for m in _NUM_RE.finditer(text):
        token = m.group(1)
        digits = _norm_digits(token)
        if len(digits) >= 2 or "," in token or "." in token:
            figures.append(token)
    return figures


def _source_text(source: dict[str, Any], extracts: dict[str, str]) -> str:
    url = str(source.get("url") or "")
    return " ".join(
        [str(source.get("title") or ""), str(source.get("snippet") or ""), extracts.get(url, "")]
    )


def build_source_index(results: Iterable[dict[str, Any]], extracts: Optional[dict[str, str]] = None) -> dict[int, dict[str, Any]]:
    index: dict[int, dict[str, Any]] = {}
    for item in results or []:
        n = item.get("n") if isinstance(item, dict) else None
        if isinstance(n, int):
            index.setdefault(n, item)
    return index


_DEFAULT_PORTS = {"http": 80, "https": 443}


def _url_parts(url: str) -> Optional[tuple[str, str, int, str]]:
    """(skema, host ternormalisasi, port, path tanpa "/" akhir) atau None bila tidak layak (userinfo, host kosong, port rusak)."""
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    if scheme not in _DEFAULT_PORTS or "@" in parts.netloc or not parts.hostname:
        return None
    host = parts.hostname.lower().rstrip(".")
    try:
        host = host.encode("idna").decode("ascii")
    except UnicodeError:
        return None
    return scheme, host, port or _DEFAULT_PORTS[scheme], parts.path.rstrip("/")


def _same_origin_related(candidate: str, known: str) -> bool:
    a, b = _url_parts(candidate), _url_parts(known)
    if a is None or b is None or a[:3] != b[:3]:
        return False
    path_a, path_b = a[3], b[3]
    return path_a == path_b or path_a.startswith(path_b + "/") or path_b.startswith(path_a + "/")


def validate_citations(
    answer: str,
    sources: dict[int, dict[str, Any]],
    extracts: Optional[dict[str, str]] = None,
) -> CitationReport:
    """Validasi sitasi jawaban terhadap sumber yang benar-benar dikembalikan tool."""

    extracts = extracts or {}
    report = CitationReport()
    claims = extract_claims(answer)
    cited = sorted({n for c in claims for n in c.numbers})
    report.cited = cited
    report.invalid_numbers = [n for n in cited if n not in sources]
    report.placeholders = sorted({m.group(0) for m in _PLACEHOLDER_RE.finditer(answer or "")})

    known_urls = {str(s.get("url") or "").rstrip("/") for s in sources.values()}
    for url in _URL_RE.findall(answer or ""):
        clean = url.rstrip(".,;)")
        if known_urls and clean.rstrip("/") not in known_urls:
            # URL yang hanya berbeda path/query/fragmen dari sumber yang diambil tetap dianggap nyata bila ORIGIN-nya sama
            # (skema, host, port) dan path salah satunya adalah prefiks segmen dari yang lain. Phase 284 M4 (AUD-010):
            # dulu memakai prefiks string sehingga host mirip-mirip ("kampus.example.evil.test") lolos.
            if not any(_same_origin_related(clean, k) for k in known_urls if k):
                report.fabricated_urls.append(clean)
        elif not known_urls:
            report.fabricated_urls.append(clean)

    texts = {n: _norm_blob(_source_text(s, extracts)) for n, s in sources.items()}
    for claim in claims:
        figures = _figures(claim.sentence)
        if not figures:
            continue
        valid = [n for n in claim.numbers if n in sources]
        if not valid:
            continue
        for token in figures:
            norm = _norm_digits(token)
            if any(norm in texts[n] for n in valid):
                continue
            elsewhere = [n for n, blob in texts.items() if n not in valid and norm in blob]
            (report.misattributed if elsewhere else report.unsupported).append((valid[0], token))
    return report


def _norm_blob(text: str) -> str:
    """Teks sumber dengan pemisah angka dihapus di dalam angka, agar '5,75%' cocok dengan '5.75' dan '1.500' dengan '1500'."""

    return re.sub(r"(?<=\d)[.,](?=\d)", "", text or "")
