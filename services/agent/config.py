import os
from dotenv import load_dotenv

import logging

from release_guard import allow_opt_in

logger = logging.getLogger(__name__)

load_dotenv()


# =========================
# Pengguna tunggal (aplikasi lokal)
# =========================

# Works dipakai satu orang tanpa login. Banyak fungsi masih menerima parameter `user_id`
# (sisa desain multi-pengguna); nilainya selalu ini sampai parameter itu dihapus bertahap.
LOCAL_USER_ID = "local"
LOCAL_USER = {"user_id": LOCAL_USER_ID, "email": None, "roles": []}


# =========================
# Gemini
# =========================

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


# =========================
# Tavily Search (opsional)
# =========================

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")


# =========================
# Validation
# =========================

if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY belum diset")


# =========================
# CORS
# =========================

_PRODUCTION_CORS_ORIGINS = [
    "https://workshub.app",
    "https://www.workshub.app",
    "https://rafiraharja19-works.rafiraharja19.workers.dev",
    "https://works-development.rafiraharja19.workers.dev",
]
_DEV_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://localhost:8080",
]


def is_production_environment() -> bool:
    """True di Render (variabel RENDER diset platform) atau bila APP_ENV=production."""
    return bool(os.getenv("RENDER")) or os.getenv("APP_ENV", "").strip().lower() == "production"


def resolve_cors_origins(raw: str | None, production: bool) -> list[str]:
    """CORS_ALLOWED_ORIGINS bila diset; bila kosong: produksi = origin https saja, selain itu + localhost (dev)."""
    configured = [origin.strip() for origin in (raw or "").split(",") if origin.strip()]
    if configured:
        return configured
    if production:
        logger.warning("CORS_ALLOWED_ORIGINS belum diset di produksi; memakai daftar origin produksi bawaan tanpa localhost.")
        return list(_PRODUCTION_CORS_ORIGINS)
    return _PRODUCTION_CORS_ORIGINS + _DEV_CORS_ORIGINS


CORS_ALLOWED_ORIGINS = resolve_cors_origins(os.getenv("CORS_ALLOWED_ORIGINS"), is_production_environment())


# =========================
# Riset mendalam (Phase 293)
# =========================
# Satu-satunya sakelar aktivasi. Default off menjaga endpoint dan worker tidak
# terlihat pada rollout sebelum migrasi DB tersedia.
AI_DEEP_RESEARCH = allow_opt_in(
    os.getenv("AI_DEEP_RESEARCH", "off").strip().lower() in ("1", "true", "yes", "on"),
    "research",
)
RESEARCH_MAX_SUBQUESTIONS = int(os.getenv("RESEARCH_MAX_SUBQUESTIONS", "6"))
RESEARCH_MAX_SEARCHES = int(os.getenv("RESEARCH_MAX_SEARCHES", "24"))
RESEARCH_MAX_FETCHES = int(os.getenv("RESEARCH_MAX_FETCHES", "30"))
RESEARCH_MAX_PROVIDER_CALLS = int(os.getenv("RESEARCH_MAX_PROVIDER_CALLS", "9"))
RESEARCH_TIME_CAP_SECONDS = int(os.getenv("RESEARCH_TIME_CAP_SECONDS", "420"))
RESEARCH_GLOBAL_CONCURRENCY = int(os.getenv("RESEARCH_GLOBAL_CONCURRENCY", "2"))
