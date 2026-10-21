import os
from dotenv import load_dotenv

import logging


logger = logging.getLogger(__name__)

load_dotenv()


# =========================
# Gemini
# =========================

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


# =========================
# Tavily Search (opsional)
# =========================

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")


# =========================
# Validation (kunci API kini bisa diisi dari GUI, jadi tidak lagi wajib saat impor)
# =========================

# Kunci Gemini boleh belum ada di .env: pengguna dapat mengisinya lewat GUI (secret_store, menang atas .env).


# =========================
# CORS
# =========================

# Hanya renderer lokal: dev server Vite dan Electron (app://works). Origin lain ditolak oleh `local_access`.
_LOCAL_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "app://works",
]


def is_production_environment() -> bool:
    """True bila APP_ENV=production."""
    return os.getenv("APP_ENV", "").strip().lower() == "production"


def resolve_cors_origins(raw: str | None) -> list[str]:
    """CORS_ALLOWED_ORIGINS bila diset (daftar dipisah koma); bila kosong: origin renderer lokal."""
    configured = [origin.strip() for origin in (raw or "").split(",") if origin.strip()]
    return configured or list(_LOCAL_CORS_ORIGINS)


CORS_ALLOWED_ORIGINS = resolve_cors_origins(os.getenv("CORS_ALLOWED_ORIGINS"))


