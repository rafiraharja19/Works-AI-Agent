import os
from dotenv import load_dotenv

import logging

from release_guard import allow_opt_in

logger = logging.getLogger(__name__)

load_dotenv()


# =========================
# Supabase
# =========================

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")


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

if not SUPABASE_URL:
    raise RuntimeError("SUPABASE_URL belum diset")

if not SUPABASE_SERVICE_ROLE_KEY:
    raise RuntimeError("SUPABASE_SERVICE_ROLE_KEY belum diset")

if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY belum diset")


# =========================
# CORS
# =========================

_PRODUCTION_CORS_ORIGINS = [
    "https://taskuhub.app",
    "https://www.taskuhub.app",
    "https://rafiraharja19-tasku-buddy.rafiraharja19.workers.dev",
    "https://tasku-development.rafiraharja19.workers.dev",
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
# Rate limit (BE-2)
# =========================

# DAILY_TEXT_CALL_LIMIT <= 0 berarti tanpa batas kuota harian chat.
DAILY_TEXT_CALL_LIMIT = int(os.getenv("DAILY_TEXT_CALL_LIMIT", "200"))
# Phase 284 M2: kuota harian TTS (`ai_usage.tts_calls`); <= 0 berarti tanpa batas.
DAILY_TTS_CALL_LIMIT = int(os.getenv("DAILY_TTS_CALL_LIMIT", "100"))
BURST_GUARD_SECONDS = float(os.getenv("BURST_GUARD_SECONDS", "3"))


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
RESEARCH_DAILY_LIMIT_PER_USER = int(os.getenv("RESEARCH_DAILY_LIMIT_PER_USER", "5"))
RESEARCH_GLOBAL_CONCURRENCY = int(os.getenv("RESEARCH_GLOBAL_CONCURRENCY", "2"))
