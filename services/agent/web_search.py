"""Klien Tavily Search (web & image search).

Modul ini murni fungsi pemanggilan HTTP ke Tavily Search API, tidak ada
dependensi ke pipeline AI/router/prompt_builder/gemini_client. Kegagalan
apa pun (network, timeout, quota habis, kredensial belum diset) SELALU
mengembalikan list kosong, TIDAK PERNAH raise -- pencarian gagal tidak
boleh menghentikan jawaban chatbot.
"""

import os
import re
from urllib.parse import quote, urlparse

import requests

import secret_store

import logging

logger = logging.getLogger(__name__)

_TAVILY_ENDPOINT = "https://api.tavily.com/search"
_BRAVE_ENDPOINT = "https://api.search.brave.com/res/v1/web/search"
_TAVILY_EXTRACT_ENDPOINT = "https://api.tavily.com/extract"
_TIMEOUT_SECONDS = 8

# Isi hasil pencarian untuk MODEL. Dulu dipotong 400 karakter sehingga fakta yang berada di
# bagian halaman berikutnya (mis. tanggal keputusan) tidak pernah sampai ke model. Dapat
# diubah lewat AI_WEB_SNIPPET_MAX_CHARS (200-4000).
UI_SNIPPET_MAX_CHARS = 400


def web_snippet_max_chars() -> int:
    try:
        value = int(os.getenv("AI_WEB_SNIPPET_MAX_CHARS", "1500"))
    except ValueError:
        value = 1500
    return max(200, min(value, 4000))


def trim_sources_for_ui(results: list) -> list:
    """Salinan hasil pencarian dengan snippet dipotong ke ukuran UI/penyimpanan (perilaku lama)."""

    trimmed = []
    for item in results or []:
        if isinstance(item, dict) and isinstance(item.get("snippet"), str):
            item = {**item, "snippet": item["snippet"][:UI_SNIPPET_MAX_CHARS]}
        trimmed.append(item)
    return trimmed


_DOMAIN_RE = re.compile(r"^(?=.{4,100}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")
MAX_INCLUDE_DOMAINS = 3


def sanitize_domains(domains) -> list:
    """Domain yang aman untuk `include_domains` Tavily: hostname murni, maksimal 3, tanpa duplikat."""

    clean: list = []
    if not isinstance(domains, (list, tuple)):
        return clean
    for raw in domains:
        if not isinstance(raw, str):
            continue
        host = raw.strip().lower()
        if "//" in host:
            host = urlparse(host).netloc
        host = host.split("/")[0].removeprefix("www.")
        if _DOMAIN_RE.match(host) and host not in clean:
            clean.append(host)
        if len(clean) >= MAX_INCLUDE_DOMAINS:
            break
    return clean


def _domain_from_url(url: str) -> str:
    try:
        netloc = urlparse(url).netloc
        return netloc[4:] if netloc.startswith("www.") else netloc
    except Exception:
        return ""


def tavily_key() -> str | None:
    """Kunci Tavily: GUI menang atas .env (dibaca tiap panggilan sehingga perubahan langsung berlaku)."""
    return secret_store.resolve_env("TAVILY_API_KEY")


def tavily_configured() -> bool:
    return bool(tavily_key())


def brave_key() -> str | None:
    """Kunci Brave Search (cadangan Tavily); GUI menang atas .env."""
    return secret_store.resolve_env("BRAVE_API_KEY")


def web_search_configured() -> bool:
    return tavily_configured() or bool(brave_key())


def _tavily_request(query: str, num: int, extra_params: dict) -> dict | None:
    """Respons Tavily, atau None bila gagal (kunci kosong, kuota/429, kunci ditolak, batas waktu, galat jaringan)."""
    api_key = tavily_key()
    if not api_key:
        return None

    payload = {
        "api_key": api_key,
        "query": query,
        "search_depth": "basic",
        "max_results": max(1, min(num, 10)),
        **extra_params,
    }

    try:
        response = requests.post(_TAVILY_ENDPOINT, json=payload, timeout=_TIMEOUT_SECONDS)
        response.raise_for_status()
        return response.json()
    except Exception as exc:
        logger.warning(f"TAVILY SEARCH ERROR: {type(exc).__name__}")
        return None


def _brave_request(query: str, num: int, domains: list) -> dict | None:
    """Respons Brave Search (cadangan), atau None bila gagal. Domain diteruskan lewat operator `site:` pada `q`."""
    api_key = brave_key()
    if not api_key:
        return None
    q = query
    if domains:
        q = f"{query} ({' OR '.join('site:' + d for d in domains)})"
    try:
        response = requests.get(
            _BRAVE_ENDPOINT,
            params={"q": q[:400], "count": max(1, min(num, 20))},
            headers={"X-Subscription-Token": api_key, "Accept": "application/json"},
            timeout=_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        return response.json()
    except Exception as exc:
        logger.warning(f"BRAVE SEARCH ERROR: {type(exc).__name__}")
        return None


def _normalize_results(items: list, key: str) -> list:
    """Bentuk hasil untuk model, sama untuk semua penyedia; `key` = nama kolom isi (Tavily `content`, Brave `description`)."""
    snippet_limit = web_snippet_max_chars()
    results = []
    for item in items or []:
        url = item.get("url", "")
        domain = _domain_from_url(url)
        if not url or not domain:
            continue
        results.append({
            "title": (item.get("title") or "")[:200],
            "url": url,
            "domain": domain,
            "snippet": (item.get(key) or "")[:snippet_limit],
            "favicon": f"/api/favicon?domain={quote(domain, safe='')}",  # 11.2w: backend lokal, bukan layanan pihak ketiga
        })
    return results


SEARCH_FAILED_MESSAGE = (
    "Web search is unavailable right now (Tavily and Brave Search both failed or are not set up). "
    "Tell the user the search could not run; do not guess."
)


def tavily_search(query: str, include_images: bool = False, num: int = 5, include_domains=None, search_depth: str = "basic") -> dict:
    """Cari web, opsional sekaligus gambar terkait dalam SATU panggilan Tavily.

    Return dict {"results": [...], "images": [...]}. "results"
    ternormalisasi: title, url, domain, snippet, favicon. "images"
    (selalu list kosong bila include_images False) ternormalisasi: title,
    image_url, thumbnail_url, source_url, source_domain, width, height --
    Tavily tidak menyediakan context-link/dimensi terpisah untuk tiap
    gambar, jadi source_url/domain memakai URL gambar itu sendiri sebagai
    fallback (tetap tautan nyata, bukan rekaan), width/height selalu
    None. "results"/"images" kosong bila tidak ada hasil atau terjadi
    error apa pun -- tidak pernah raise.
    """
    extra_params: dict = {"include_images": include_images}
    if search_depth == "advanced":
        extra_params["search_depth"] = "advanced"
    domains = sanitize_domains(include_domains)
    if domains:
        extra_params["include_domains"] = domains
    if include_images:
        extra_params["include_image_descriptions"] = True

    data = _tavily_request(query, num, extra_params)
    if data is None:  # Tavily gagal (kuota/kunci/batas waktu): coba Brave; gambar tidak tersedia dari cadangan
        brave = _brave_request(query, num, domains)
        if brave is None:
            return {"results": [], "images": [], "error": SEARCH_FAILED_MESSAGE}
        found = _normalize_results((brave.get("web") or {}).get("results"), "description")
        return {"results": found, "images": [], "provider": "brave"}

    results = _normalize_results(data.get("results"), "content")

    images = []
    if include_images:
        for item in data.get("images") or []:
            image_url = item.get("url", "")
            image_domain = _domain_from_url(image_url)
            if not image_url or not image_domain:
                continue
            images.append({
                "title": (item.get("title") or item.get("description") or "")[:200],
                "image_url": image_url,
                "thumbnail_url": image_url,
                "source_url": image_url,
                "source_domain": image_domain,
                "width": None,
                "height": None,
            })

    return {"results": results, "images": images}


EXTRACT_MAX_CHARS = 2000


def tavily_extract(url: str, query: str = "", max_chars: int = EXTRACT_MAX_CHARS) -> str:
    """Ambil potongan halaman yang paling relevan dengan ``query`` (untuk tanggal/keputusan di halaman resmi).

    Mengembalikan string kosong bila gagal -- tidak pernah raise. Baris gambar/markdown navigasi dibuang.
    """

    api_key = tavily_key()
    if not api_key or not url:
        return ""
    payload = {"api_key": api_key, "urls": [url], "extract_depth": "basic"}
    if query:
        payload["query"] = query
        payload["chunks_per_source"] = 3
    try:
        response = requests.post(_TAVILY_EXTRACT_ENDPOINT, json=payload, timeout=_TIMEOUT_SECONDS + 6)
        response.raise_for_status()
        results = (response.json() or {}).get("results") or []
    except Exception as exc:
        logger.warning(f"TAVILY EXTRACT ERROR: {type(exc).__name__}")
        return ""
    if not results:
        return ""
    lines = [ln.rstrip() for ln in str(results[0].get("raw_content") or "").splitlines()]
    kept = [ln for ln in lines if ln.strip() and not ln.lstrip().startswith("![")]
    return "\n".join(kept)[:max(200, min(max_chars, 4000))]
