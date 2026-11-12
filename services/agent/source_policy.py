"""Kebijakan sumber web bertingkat (Phase 7).

Tingkat bukti yang dibutuhkan:

- ``single_primary``: fakta langsung risiko rendah -> cukup satu sumber resmi/primer.
- ``primary_plus_credible``: klaim yang memengaruhi keputusan waktu/biaya -> primer + satu sumber kredibel.
- ``primary_plus_independent``: risiko tinggi/kontroversial -> primer + satu sumber independen.

Modul murni (tanpa jaringan/pipeline). Hasil penilaian dilampirkan ke respons tool ``web_search`` agar model
menyatakan keterbatasan single-source, tanggal usang, dan konflik antar-sumber secara jujur; gate memakai
penilaian yang sama untuk memeriksa jawaban akhir.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any, Iterable, Optional
from urllib.parse import urlparse

TIER_OFFICIAL = "official"
TIER_CREDIBLE = "credible"
TIER_OTHER = "other"

LEVEL_SINGLE_PRIMARY = "single_primary"
LEVEL_PRIMARY_CREDIBLE = "primary_plus_credible"
LEVEL_PRIMARY_INDEPENDENT = "primary_plus_independent"

STALE_DAYS = 400  # tanggal terlihat terbaru lebih tua dari ini untuk pertanyaan "terkini" = usang

_OFFICIAL_HOST_RE = re.compile(
    r"(\.go\.id|\.gov|\.gov\.[a-z]{2}|\.gob\.[a-z]{2}|\.gouv\.[a-z]{2}|\.europa\.eu|\.mil|\.int)$"
)
_OFFICIAL_HOSTS = frozenset({
    "who.int", "un.org", "worldbank.org", "imf.org", "oecd.org", "bi.go.id", "bps.go.id", "ojk.go.id",
    "kemenkeu.go.id", "pajak.go.id", "imigrasi.go.id", "kemlu.go.id", "ecb.europa.eu", "federalreserve.gov",
    "ai.google.dev",
})
_CREDIBLE_HOSTS = frozenset({
    "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "bloomberg.com", "ft.com", "wsj.com", "nytimes.com",
    "theguardian.com", "aljazeera.com", "cnbc.com", "cnbcindonesia.com", "kompas.com", "kompas.id", "tempo.co",
    "antaranews.com", "thejakartapost.com", "bisnis.com", "kontan.co.id", "cnnindonesia.com", "detik.com",
    "nature.com", "science.org", "sciencedirect.com", "thelancet.com", "nejm.org", "mayoclinic.org",
    "britannica.com", "statista.com", "tradingeconomics.com", "investing.com", "wikipedia.org",
})
_CREDIBLE_SUFFIX_RE = re.compile(r"(\.edu|\.edu\.[a-z]{2}|\.ac\.id|\.ac\.[a-z]{2})$")

_MONTHS = {
    "januari": 1, "jan": 1, "january": 1, "februari": 2, "feb": 2, "february": 2, "maret": 3, "mar": 3, "march": 3,
    "april": 4, "apr": 4, "mei": 5, "may": 5, "juni": 6, "jun": 6, "june": 6, "juli": 7, "jul": 7, "july": 7,
    "agustus": 8, "agu": 8, "agt": 8, "aug": 8, "august": 8, "september": 9, "sep": 9, "sept": 9,
    "oktober": 10, "okt": 10, "oct": 10, "october": 10, "november": 11, "nov": 11, "desember": 12, "des": 12,
    "dec": 12, "december": 12,
}
_MONTH_NAMES = "|".join(sorted(_MONTHS, key=len, reverse=True))
_DATE_ISO_RE = re.compile(r"\b(20\d\d)-(\d{1,2})-(\d{1,2})\b")
_DATE_DMY_RE = re.compile(rf"\b(\d{{1,2}})\s+({_MONTH_NAMES})\.?,?\s+(20\d\d)\b", re.IGNORECASE)
_DATE_MDY_RE = re.compile(rf"\b({_MONTH_NAMES})\.?\s+(\d{{1,2}}),?\s+(20\d\d)\b", re.IGNORECASE)
_DATE_SLASH_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(20\d\d)\b")
_MONTH_YEAR_RE = re.compile(rf"\b({_MONTH_NAMES})\.?\s+(20\d\d)\b", re.IGNORECASE)

_DECISION_RE = re.compile(
    r"\b(?:harga|biaya|tarif|ongkos|denda|gaji|iuran|cicilan|jadwal|deadline|batas waktu|kapan|tiket|booking|pesan|"
    r"beli|berangkat|liburan|daftar|mendaftar|bayar|investasi|price|cost|fee|schedule|when|buy|book|deadline)\b",
    re.IGNORECASE,
)
_NUMBER_RE = re.compile(r"(?<![\w.,])\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|(?<![\w.,])\d+(?:[.,]\d+)?")
_PERCENT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(?:%|persen|percent)", re.IGNORECASE)
_OFFICIAL_REQUIRED_RE = re.compile(
    r"\b(?:peraturan|regulasi|undang-undang|surat\s+edaran|suku\s+bunga\s+acuan|bi-?rate|kalender\s+akademik)\b"
    r"|\b(?:aturan|kebijakan|ketentuan|syarat|persyaratan|panduan|pedoman)\s+(?:\w+\s+){0,3}?"
    r"(?:beasiswa|pemerintah|kampus|universitas|kementerian|menteri|nasional|daerah|pajak|imigrasi|visa|"
    r"pendaftaran|akademik|resmi|baru|terbaru|ujian)\b"
    r"|\bbeasiswa\s+(?:\w+\s+){0,3}?(?:terbaru|tahun\s+ini|20\d\d)\b",
    re.IGNORECASE,
)


def source_access_checks_enabled() -> bool:
    """Rollback Phase 226: `0/false/no/off` mengembalikan kebijakan sumber dan akses lama."""

    value = os.getenv("AI_SOURCE_ACCESS_CHECKS", "true").strip().lower()
    return value not in {"0", "false", "no", "off"}


def official_required(message: str) -> bool:
    """Aturan, kebijakan, atau data resmi membutuhkan sumber dari lembaga penerbitnya."""

    return bool(_OFFICIAL_REQUIRED_RE.search(message or ""))


def host_of(url: str) -> str:
    try:
        host = urlparse(url or "").netloc.lower()
    except Exception:
        return ""
    host = host.split(":")[0]
    return host[4:] if host.startswith("www.") else host


def _matches(host: str, hosts: Iterable[str]) -> bool:
    return any(host == h or host.endswith("." + h) for h in hosts)


def classify_source_tier(url: str, requested_domains: Iterable[str] = ()) -> str:
    """official (pemerintah/organisasi resmi/domain resmi yang diminta model), credible (media/riset/edu), atau other."""

    host = host_of(url)
    if not host:
        return TIER_OTHER
    if _OFFICIAL_HOST_RE.search(host) or _matches(host, _OFFICIAL_HOSTS) or _matches(host, requested_domains):
        return TIER_OFFICIAL
    if _matches(host, _CREDIBLE_HOSTS) or _CREDIBLE_SUFFIX_RE.search(host):
        return TIER_CREDIBLE
    return TIER_OTHER


def _safe_date(year: int, month: int, day: int) -> Optional[date]:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def parse_dates(text: str) -> list[date]:
    """Tanggal yang terlihat di teks (ISO, "21 Juli 2026", "July 21, 2026", "21/07/2026", "Juli 2026")."""

    text = text or ""
    found: list[date] = []
    for m in _DATE_ISO_RE.finditer(text):
        d = _safe_date(int(m[1]), int(m[2]), int(m[3]))
        if d:
            found.append(d)
    for m in _DATE_DMY_RE.finditer(text):
        d = _safe_date(int(m[3]), _MONTHS[m[2].lower()], int(m[1]))
        if d:
            found.append(d)
    for m in _DATE_MDY_RE.finditer(text):
        d = _safe_date(int(m[3]), _MONTHS[m[1].lower()], int(m[2]))
        if d:
            found.append(d)
    for m in _DATE_SLASH_RE.finditer(text):
        d = _safe_date(int(m[3]), int(m[2]), int(m[1]))  # dd/mm/yyyy (format Indonesia)
        if d:
            found.append(d)
    for m in _MONTH_YEAR_RE.finditer(text):
        d = _safe_date(int(m[2]), _MONTHS[m[1].lower()], 1)
        if d:
            found.append(d)
    return found


def newest_date(text: str) -> Optional[date]:
    dates = parse_dates(text)
    return max(dates) if dates else None


def decision_impact(message: str) -> bool:
    """Klaim yang memengaruhi keputusan waktu/biaya (harga, jadwal, tenggat, beli/pesan/daftar)."""

    return bool(_DECISION_RE.search(message or ""))


def required_level(message: str, risk: str = "low") -> str:
    if risk == "high":
        return LEVEL_PRIMARY_INDEPENDENT
    if decision_impact(message):
        return LEVEL_PRIMARY_CREDIBLE
    return LEVEL_SINGLE_PRIMARY


def _result_text(item: dict[str, Any]) -> str:
    return " ".join(str(item.get(k) or "") for k in ("title", "snippet", "page_extract_text"))


def annotate_results(
    results: list[dict[str, Any]],
    requested_domains: Iterable[str] = (),
    retrieved_at: Optional[datetime] = None,
) -> list[dict[str, Any]]:
    """Tambahkan metadata audit per sumber: tier, tanggal terlihat terbaru (bukan klaim tanggal terbit), waktu ambil."""

    stamp = (retrieved_at or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")
    domains = [d for d in requested_domains if d]
    annotated = []
    for item in results or []:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "")
        seen = newest_date(_result_text(item))
        extra: dict[str, Any] = {"source_tier": classify_source_tier(url, domains), "retrieved_at": stamp}
        if seen:
            extra["date_hint"] = seen.isoformat()
        annotated.append({**item, **extra})
    return annotated


def _percent_values(text: str) -> set[str]:
    values: set[str] = set()
    for m in _PERCENT_RE.finditer(text or ""):
        try:
            values.add(format(float(m.group(1).replace(",", ".")), "g"))
        except ValueError:
            continue
    return values


@dataclass
class SourceAssessment:
    required: str
    total: int = 0
    distinct_domains: int = 0
    official: int = 0
    credible: int = 0
    other: int = 0
    independent: int = 0  # domain berbeda dari sumber primer (atau dari satu sama lain bila tanpa primer)
    newest_visible_date: Optional[str] = None
    stale: bool = False
    possible_conflict: bool = False
    conflict_detail: str = ""
    meets_policy: bool = True
    notes: list[str] = field(default_factory=list)
    official_required: bool = False

    def as_dict(self) -> dict[str, Any]:
        return {
            "required": self.required,
            "total": self.total,
            "distinct_domains": self.distinct_domains,
            "official": self.official,
            "official_required": self.official_required,
            "credible": self.credible,
            "independent": self.independent,
            "newest_visible_date": self.newest_visible_date,
            "stale": self.stale,
            "possible_conflict": self.possible_conflict,
            "meets_policy": self.meets_policy,
            "instructions": list(self.notes),
        }


def assess_sources(
    results: list[dict[str, Any]],
    *,
    message: str = "",
    risk: str = "low",
    recency_required: bool = True,
    today: Optional[date] = None,
    requested_domains: Iterable[str] = (),
) -> SourceAssessment:
    """Nilai kecukupan sumber terhadap kebijakan bertingkat + usang + kemungkinan konflik."""

    level = required_level(message, risk)
    tiered = annotate_results(results, requested_domains)
    a = SourceAssessment(
        required=level,
        total=len(tiered),
        official_required=source_access_checks_enabled() and official_required(message),
    )
    hosts = [host_of(str(r.get("url") or "")) for r in tiered]
    a.distinct_domains = len({h for h in hosts if h})
    for r in tiered:
        tier = r["source_tier"]
        if tier == TIER_OFFICIAL:
            a.official += 1
        elif tier == TIER_CREDIBLE:
            a.credible += 1
        else:
            a.other += 1

    official_hosts = {h for h, r in zip(hosts, tiered) if r["source_tier"] == TIER_OFFICIAL}
    if official_hosts:
        a.independent = len({h for h, r in zip(hosts, tiered) if h and h not in official_hosts})
        credible_independent = len({h for h, r in zip(hosts, tiered) if r["source_tier"] == TIER_CREDIBLE and h not in official_hosts})
    else:
        a.independent = max(0, a.distinct_domains - 1)
        credible_independent = max(0, len({h for h, r in zip(hosts, tiered) if r["source_tier"] == TIER_CREDIBLE}) - 1)

    if level == LEVEL_SINGLE_PRIMARY:
        a.meets_policy = a.official >= 1 or a.credible >= 1
    elif level == LEVEL_PRIMARY_CREDIBLE:
        credible_hosts = {h for h, r in zip(hosts, tiered) if h and r["source_tier"] == TIER_CREDIBLE}
        a.meets_policy = (a.official >= 1 and credible_independent >= 1) or len(credible_hosts) >= 2
    else:
        a.meets_policy = a.official >= 1 and a.independent >= 1
    if a.official_required:
        a.meets_policy = a.meets_policy and a.official >= 1

    dates = [d for d in (newest_date(_result_text(r)) for r in tiered) if d]
    if dates:
        newest = max(dates)
        a.newest_visible_date = newest.isoformat()
        if recency_required and (today or date.today()) - newest > _days(STALE_DAYS):
            a.stale = True

    # Kemungkinan konflik: dua domain berbeda menyebut persentase yang tidak beririsan (heuristik; hanya saran).
    by_host: dict[str, set[str]] = {}
    for h, r in zip(hosts, tiered):
        vals = _percent_values(_result_text(r))
        if h and vals:
            by_host.setdefault(h, set()).update(vals)
    hosts_with_values = list(by_host.items())
    for i in range(len(hosts_with_values)):
        for j in range(i + 1, len(hosts_with_values)):
            (h1, v1), (h2, v2) = hosts_with_values[i], hosts_with_values[j]
            if v1 and v2 and not (v1 & v2):
                a.possible_conflict = True
                a.conflict_detail = f"{h1} vs {h2}"
                break
        if a.possible_conflict:
            break

    a.notes = _instructions(a)
    return a


def _days(n: int):
    from datetime import timedelta

    return timedelta(days=n)


def _instructions(a: SourceAssessment) -> list[str]:
    notes: list[str] = []
    if not a.meets_policy:
        if a.required == LEVEL_PRIMARY_INDEPENDENT:
            notes.append(
                "Kebijakan sumber belum terpenuhi (butuh sumber resmi/primer + satu sumber independen). Bila pencarian kedua "
                "tidak menemukannya, katakan eksplisit bahwa klaim ini hanya terkonfirmasi satu sumber, turunkan kepastian, "
                "dan arahkan pengguna ke sumber resmi."
            )
        elif a.required == LEVEL_PRIMARY_CREDIBLE:
            notes.append(
                "Kebijakan sumber belum terpenuhi (klaim waktu/biaya butuh sumber primer + satu sumber kredibel). Bila pencarian "
                "kedua gagal, katakan bahwa jawaban hanya terkonfirmasi satu sumber."
            )
        else:
            notes.append("Belum ada sumber resmi/kredibel; katakan keterbatasan sumber dan arahkan ke sumber resmi.")
        if a.official_required:
            notes.append(
                "Topik ini aturan/kebijakan/data resmi: jawaban harus bersandar pada situs lembaga penerbitnya. "
                "Cari lagi dengan `domains` berisi situs resmi lembaga itu (mis. lpdp.kemenkeu.go.id, "
                "kemdikbud.go.id, bi.go.id). Bila tetap tidak ditemukan, katakan bahwa jawaban bersandar pada "
                "pemberitaan media, sebut medianya, dan arahkan ke situs resmi."
            )
    if a.stale:
        notes.append(
            f"Tanggal terbaru yang terlihat di hasil ({a.newest_visible_date}) sudah lama untuk pertanyaan terkini: sebut "
            "'per <tanggal>' dan peringatkan bahwa data mungkin usang."
        )
    if a.possible_conflict:
        notes.append(
            f"Sumber tampak berbeda angka ({a.conflict_detail}). Jangan menggabungkannya diam-diam: laporkan kedua nilai, "
            "sumber, dan tanggalnya, lalu nyatakan mana yang lebih otoritatif/terbaru."
        )
    return notes


DISCLOSURE_SINGLE_SOURCE_RE = re.compile(
    r"(satu sumber|hanya (?:satu|1) sumber|single[- ]source|one source|belum (?:ada )?(?:terkonfirmasi|dikonfirmasi|"
    r"dikonfirmasikan)|tidak (?:menemukan|ditemukan) (?:sumber|konfirmasi) (?:independen|lain|kedua|tambahan)|"
    r"sumber (?:independen|lain|kedua) (?:belum|tidak)|(?:belum|tidak) (?:ditemukan|menemukan|ada) sumber (?:independen|lain|kedua)|"
    r"tidak dapat (?:dikonfirmasi|diverifikasi) (?:silang|dari sumber lain)|"
    r"(?:belum|tidak) (?:ada |ditemukan |menemukan )?(?:sumber|konfirmasi|rujukan) (?:resmi|primer|otoritatif)|"
    r"sumber resmi (?:belum|tidak)|tanpa (?:sumber|konfirmasi) resmi|bukan (?:dari )?sumber resmi|belum (?:dapat )?(?:diverifikasi|terverifikasi)|"
    # AB-03-01: padanan Inggris.
    r"only (?:one|a single) source|\bunconfirmed\b|(?:has|have|is|are|was|were)? ?not (?:yet )?(?:been )?(?:confirmed|verified) by|"
    r"not (?:yet )?(?:confirmed|verified)|no (?:official|independent|second|additional) (?:source|confirmation)|"
    r"(?:could not|couldn'?t|cannot|can'?t|did not) (?:find|confirm|verify)[^.\n]{0,40}(?:official|independent|second|another) (?:source|confirmation)|"
    r"not (?:from )?(?:an )?official source|without (?:an )?official (?:source|confirmation))",
    re.IGNORECASE,
)
DISCLOSURE_STALE_RE = re.compile(
    r"(per \d|per (?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)|as of|"
    r"mungkin (?:sudah )?(?:usang|berubah|tidak (?:lagi )?(?:terkini|berlaku))|belum tentu terkini|tidak (?:lagi )?terkini|"
    r"data (?:terbaru )?(?:yang terlihat|yang ditemukan)|tanggal terbaru|"
    r"(?:may|might)(?: have)? (?:already )?(?:be )?(?:out ?of ?date|outdated|changed)|(?:may|might) no longer be (?:current|valid|accurate)|"
    r"(?:no longer|not) (?:current|up[- ]to[- ]date)|(?:newest|latest) (?:visible |dated )?(?:date|source)|(?:as|per) (?:of )?(?:january|february|march|april|may|june|july|august|september|october|november|december))",
    re.IGNORECASE,
)
DISCLOSURE_CONFLICT_RE = re.compile(
    r"(berbeda|perbedaan|bertentangan|konflik|selisih|tidak konsisten|tidak sama|berselisih|discrepan|differ|disagree|conflict|inconsisten|contradict)",
    re.IGNORECASE,
)
