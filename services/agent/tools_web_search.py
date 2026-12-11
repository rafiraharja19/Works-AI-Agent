"""Native function-calling tools untuk web search & image search (Tavily).

Tool ini bersifat read-only (tidak ada staged operation seperti reminder
create/update) -- hasil langsung dikembalikan sebagai function_response
ke Gemini lewat generate_agentic_stream.
"""

import re
from datetime import datetime
from urllib.parse import urlparse
from typing import Any, Callable, Dict, List, Optional, Tuple

from providers.tools import FunctionDeclaration, Tool

from source_policy import annotate_results, assess_sources
from web_search import sanitize_domains, tavily_extract, tavily_search

import logging

logger = logging.getLogger(__name__)


WEB_SEARCH_DECL = FunctionDeclaration(
    name="web_search",
    description=(
        "Search the public web for current, factual, or verifiable "
        "information -- news, recent events, prices, schedules, "
        "definitions that need a citable source, or anything the user "
        "explicitly asks to look up or verify online. Can also fetch "
        "relevant images in the same call via include_images when the "
        "subject would benefit from a photo. Do NOT use this for "
        "Works's own reminders/agenda/tasks (use the Works data tools "
        "for that instead)."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "query": {
                "type": "STRING",
                "description": "Search query in natural language.",
            },
            "domains": {
                "type": "ARRAY",
                "items": {"type": "STRING"},
                "description": (
                    "Optional, at most 3 hostnames (e.g. bi.go.id, ftc.gov, "
                    "ojk.go.id) to restrict the search to an official or "
                    "primary source. Use it on a SECOND search when the first "
                    "results were off-topic, secondary, or outdated and the "
                    "entity in the question has an official website."
                ),
            },
            "include_images": {
                "type": "BOOLEAN",
                "description": (
                    "Set to true only when the user asks to see "
                    "something, or the whole question is about ONE "
                    "visually-identifiable entity (a person, place, "
                    "building, landmark, animal, plant, product, or "
                    "artwork) where a photo helps -- not for news, "
                    "trends, scores, events, comparisons, abstract "
                    "concepts, definitions, or non-visual topics. "
                    "Defaults to false."
                ),
            },
        },
        "required": ["query"],
    },
)

WEB_SEARCH_TOOL = Tool(function_declarations=[WEB_SEARCH_DECL])


def dispatch_web_search_tool_call(
    name: str, args: Dict[str, Any]
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Titik masuk untuk ``generate_agentic_stream`` khusus tool ``web_search``."""

    query = (args or {}).get("query", "").strip()
    if not query:
        return {"error": "query is empty."}, None

    include_images = bool((args or {}).get("include_images", False))
    domains = (args or {}).get("domains")

    try:
        if name == "web_search":
            return tavily_search(query, include_images=include_images, include_domains=domains), None
    except Exception as exc:
        logger.warning(f"{name} error: {type(exc).__name__}")
        return {"error": "Something went wrong while searching."}, None

    return {"error": f"Unknown tool: {name}"}, None


MAX_WEB_SEARCH_CALLS = 2

_WHEN_RE = re.compile(
    r"\b(kapan|tanggal|mulai berlaku|berlaku sejak|sejak kapan|efektif|when|date|effective|since when)\b", re.I
)
_OFFICIAL_HOST_RE = re.compile(r"(\.go\.id|\.gov|\.gov\.[a-z]{2}|\.gob\.[a-z]{2}|\.gouv\.[a-z]{2}|\.europa\.eu)$")
MAX_MERGED_RESULTS = 8

_QUERY_STOPWORDS = frozenset(
    "yang dan atau untuk dengan dari pada dalam adalah apa siapa kapan berapa bagaimana saat ini "
    "terbaru terkini the and for with from what who when how latest current now new".split()
)
_RECENCY_RE = re.compile(r"\b(terbaru|terkini|latest|current|currently|saat ini|sekarang|hari ini|now|newest)\b", re.I)
_YEAR_RE = re.compile(r"\b(20\d\d)\b")
# Permintaan foto: server memaksa include_images (model sering lupa pada tindak lanjut seperti "coba cari fotonya").
_PHOTO_RE = re.compile(r"\b(foto\w*|gambar(nya)?|pict(ure)?s?|photos?|images?|pics?)\b", re.I)

_HINT_IRRELEVANT = (
    "Hasil pencarian pertama tampak tidak relevan dengan pertanyaan. Lakukan SATU pencarian kedua "
    "dengan kueri lebih spesifik (nama entitas/dokumen resmi) dan isi `domains` dengan situs resmi "
    "entitas tersebut. Jangan menyimpulkan bahwa sesuatu tidak ada hanya karena hasil ini kosong."
)
_HINT_OUTDATED = (
    "Hasil pencarian pertama tampaknya usang untuk pertanyaan 'terbaru' (tahun terbaru yang terlihat: {year}). "
    "Lakukan SATU pencarian kedua yang menyebut tahun berjalan dan isi `domains` dengan situs resmi "
    "penerbit angka/keputusan tersebut (mis. bank sentral, regulator) sebelum menjawab."
)
_LIMIT_MESSAGE = (
    "Batas pencarian tercapai. Jawab sekarang dari hasil yang sudah ada; bila fakta yang ditanya "
    "belum terkonfirmasi, katakan tidak ditemukan dalam hasil pencarian (bukan bahwa hal itu tidak ada)."
)


def _query_terms(query: str) -> List[str]:
    words = re.findall(r"[a-z0-9]+", (query or "").lower())
    return [w for w in dict.fromkeys(words) if len(w) >= 3 and w not in _QUERY_STOPWORDS and not w.isdigit()]


def assess_results(query: str, response: Dict[str, Any], now: Optional[datetime] = None) -> Optional[str]:
    """Petunjuk untuk model bila hasil pertama tampak tidak relevan atau usang; None bila tampak wajar."""

    results = (response or {}).get("results") or []
    if not results:
        return _HINT_IRRELEVANT
    blobs = [" ".join(str(item.get(k) or "") for k in ("title", "snippet", "url")).lower() for item in results]
    terms = _query_terms(query)
    relevant_blobs = blobs
    if terms:
        relevant_blobs = [b for b in blobs if sum(1 for t in terms if t in b) / len(terms) >= 0.5]
        if not relevant_blobs:
            return _HINT_IRRELEVANT
    # Singkatan/nama diri di kueri (FTC, OJK, BI) yang tidak muncul di satu pun hasil = hasil salah sasaran.
    for anchor in re.findall(r"[A-Z]{3,}", query or ""):
        if not any(anchor.lower() in b for b in blobs):
            return _HINT_IRRELEVANT
    if _RECENCY_RE.search(query or ""):
        this_year = (now or datetime.now()).year
        years_per_result = [[int(y) for y in _YEAR_RE.findall(b)] for b in relevant_blobs]
        if any(years_per_result):
            fresh = sum(1 for ys in years_per_result if ys and max(ys) >= this_year)
            if fresh / len(years_per_result) < 1 / 3:
                return _HINT_OUTDATED.format(year=max(max(ys) for ys in years_per_result if ys))
    return None


def _host(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
    except Exception:
        return ""
    return host[4:] if host.startswith("www.") else host


def _official_result(results: List[Dict[str, Any]], domains: List[str]) -> Optional[Dict[str, Any]]:
    """Hasil pertama dari situs resmi: domain yang diminta model, atau domain pemerintah (.go.id, .gov, ...)."""

    for item in results:
        host = _host(str(item.get("url") or ""))
        if host and (any(host == d or host.endswith("." + d) for d in domains) or _OFFICIAL_HOST_RE.search(host)):
            return item
    return None


def _merge_results(primary: List[Dict[str, Any]], secondary: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    merged: List[Dict[str, Any]] = []
    for item in [*primary, *secondary]:
        url = str(item.get("url") or "")
        if url and url in seen:
            continue
        seen.add(url)
        merged.append(item)
    return merged[:MAX_MERGED_RESULTS]


class WebSearchSession:
    """Anggaran pencarian per permintaan (maks ``max_calls`` panggilan model) dengan bantuan server.

    - Bila hasil pertama tampak tidak relevan/usang, server menjalankan sendiri satu pencarian
      lanjutan (kedalaman advanced, kueri sama) dan menggabungkan hasilnya (tidak menghabiskan anggaran model).
    - Bila pertanyaan menyangkut waktu ("kapan", "tanggal", ...), potongan halaman resmi teratas
      diambil (``page_extract``) agar tanggal keputusan terbaca dari sumber primer, bukan hanya cuplikan.
    """

    def __init__(
        self,
        search_fn: Optional[Callable[..., Dict[str, Any]]] = None,
        max_calls: int = MAX_WEB_SEARCH_CALLS,
        user_message: str = "",
        extract_fn: Optional[Callable[[str, str], str]] = None,
        auto_second: bool = True,
        auto_extract: bool = True,
        risk: str = "low",
    ) -> None:
        self.search_fn = search_fn or tavily_search
        self.extract_fn = extract_fn or tavily_extract
        self.max_calls = max_calls
        self.user_message = user_message or ""
        self.auto_second = auto_second
        self.auto_extract = auto_extract
        self.calls = 0
        self.extracted = False
        self.risk = risk
        self._numbers: Dict[str, int] = {}
        self._seen_results: Dict[str, Dict[str, Any]] = {}
        self._requested_domains: List[str] = []
        self._extract: Dict[str, Any] = {}
        self._images_requested = False

    def _number(self, response: Dict[str, Any]) -> Dict[str, Any]:
        """Beri tiap hasil nomor sitasi `n` yang berlanjut antar-panggilan (nomor pertama kali terlihat = urutan sumber di UI)."""

        results = []
        for item in (response or {}).get("results") or []:
            url = str(item.get("url") or "")
            if url and url not in self._numbers:
                self._numbers[url] = len(self._numbers) + 1
            results.append({**item, "n": self._numbers.get(url)} if url else item)
        return {**response, "results": results} if "results" in (response or {}) else response

    def _search(self, query: str, domains: List[str], include_images: bool = False) -> Dict[str, Any]:
        return self.search_fn(
            query,
            include_images=include_images,
            include_domains=domains,
            search_depth="advanced" if domains else "basic",
        )

    def dispatch(self, name: str, args: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
        if name != "web_search":
            return {"error": f"Unknown tool: {name}"}, None
        query = str((args or {}).get("query") or "").strip()
        if not query:
            return {"error": "query is empty."}, None
        if self.calls >= self.max_calls:
            return {"results": [], "images": [], "error": _LIMIT_MESSAGE}, None
        self.calls += 1
        domains = sanitize_domains((args or {}).get("domains"))
        include_images = bool((args or {}).get("include_images", False))
        if not include_images and not self._images_requested and _PHOTO_RE.search(f"{self.user_message} {query}"):
            include_images = True  # satu panggilan saja yang membawa gambar
        self._images_requested = self._images_requested or include_images
        try:
            response = self._search(query, domains, include_images)
            hint = assess_results(query, response)
            if hint and self.calls == 1 and self.auto_second:
                extra = self.search_fn(query, include_images=False, include_domains=[], search_depth="advanced")
                merged = _merge_results((extra or {}).get("results") or [], (response or {}).get("results") or [])
                response = {**response, "results": merged}
                hint = assess_results(query, response)
                response["auto_second_search"] = True
            if hint and self.calls < self.max_calls:
                response = {**response, "note": hint}
            if self.auto_extract and not self.extracted and _WHEN_RE.search(f"{self.user_message} {query}"):
                official = _official_result(response.get("results") or [], domains)
                if official:
                    text = self.extract_fn(str(official.get("url")), f"{self.user_message} {query}".strip()[:300])
                    self.extracted = True
                    if text:
                        response = {**response, "page_extract": {"url": official.get("url"), "content": text}}
        except Exception as exc:
            logger.warning(f"web_search error: {type(exc).__name__}")
            return {"error": "Something went wrong while searching."}, None
        return self._finalize(response, domains), None

    def _finalize(self, response: Dict[str, Any], domains: List[str]) -> Dict[str, Any]:
        """Beri nomor sitasi, metadata sumber (tier/tanggal/waktu ambil), dan penilaian kebijakan sumber kumulatif."""

        for d in domains:
            if d not in self._requested_domains:
                self._requested_domains.append(d)
        response = self._number(response)
        if "results" not in (response or {}):
            return response
        extract = (response or {}).get("page_extract")
        if isinstance(extract, dict) and extract.get("content"):
            self._extract = extract
        results = annotate_results(response.get("results") or [], self._requested_domains)
        for item in results:
            if item.get("url"):
                self._seen_results[str(item["url"])] = item
        assess_input = [
            {**item, "page_extract_text": self._extract.get("content", "")} if item.get("url") == self._extract.get("url") else item
            for item in self._seen_results.values()
        ]
        assessment = assess_sources(
            assess_input,
            message=self.user_message,
            risk=self.risk,
            requested_domains=self._requested_domains,
        )
        return {**response, "results": results, "source_assessment": assessment.as_dict()}
