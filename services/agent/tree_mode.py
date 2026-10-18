"""Flag dan deteksi kapabilitas untuk Phase 292 conversation tree.

Mode harus fail-closed: flag saja tidak cukup. Ketika migrasi belum diterapkan,
satu probe read-only menandai kapabilitas tidak tersedia dan seluruh pemanggil
tetap memakai jalur linear lama.
"""

import logging
import os
from typing import Any, Optional

from release_guard import allow_opt_in

logger = logging.getLogger(__name__)

_capability_supported: Optional[bool] = None
_MISSING_MARKERS = (
    "active_leaf_id", "summary_leaf_id", "parent_id", "conversation_active_path",
    "set_active_branch", "advance_active_leaf", "PGRST202", "42703",
)


def flag_enabled() -> bool:
    requested = os.getenv("AI_CONVERSATION_TREE", "off").strip().lower() in ("1", "true", "yes", "on")
    return allow_opt_in(requested, "tree")


def _is_missing_capability(exc: Exception) -> bool:
    text = str(exc)
    return any(marker in text for marker in _MISSING_MARKERS)


def enabled(db: Any = None) -> bool:
    """True hanya bila flag aktif dan DB telah menyediakan kolom/fungsi pohon.

    Probe dijalankan sekali per proses seperti capability lease pending. Tidak
    menulis data dan kegagalan skema selalu fail-closed; galat jaringan tidak
    disembunyikan sebagai "migrasi belum ada" agar observabilitas tetap jelas.
    """

    global _capability_supported
    if not flag_enabled():
        return False
    if _capability_supported is not None:
        return _capability_supported
    if db is None:
        from rag import supabase as db
    try:
        db.table("conversations").select("id, active_leaf_id, summary_leaf_id").limit(1).execute()
        # RPC dengan UUID yang sengaja tidak ada tetap read-only dan membuktikan fungsi tersedia.
        db.rpc("conversation_active_path", {"p_conversation_id": "00000000-0000-0000-0000-000000000000"}).execute()
    except Exception as exc:
        if _is_missing_capability(exc):
            _capability_supported = False
            logger.warning("kapabilitas conversation tree belum tersedia; memakai jalur linear (%s)", type(exc).__name__)
            return False
        raise
    _capability_supported = True
    return True


def reset_capability_cache() -> None:
    """Hook test offline; produksi tidak perlu mereset probe proses."""

    global _capability_supported
    _capability_supported = None
