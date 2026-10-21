"""Sakelar percakapan bercabang (pohon): edit/regenerate membuat cabang baru.

Skema SQLite lokal (`store/schema.sql`) selalu memuat kolom/fungsi pohon (`parent_id`, `active_leaf_id`,
`summary_leaf_id`, `store.rpc.conversation_active_path`), jadi tidak ada deteksi kapabilitas. Fase 12: **menyala bawaan**;
`AI_CONVERSATION_TREE=off` mematikannya.
"""

import os


def flag_enabled() -> bool:
    return os.getenv("AI_CONVERSATION_TREE", "on").strip().lower() in ("1", "true", "yes", "on")


def enabled() -> bool:
    """True bila percakapan bercabang aktif."""

    return flag_enabled()
