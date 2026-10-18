"""Sakelar Phase 292 conversation tree.

Skema SQLite lokal (`store/schema.sql`) selalu memuat kolom/fungsi pohon (`parent_id`, `active_leaf_id`,
`summary_leaf_id`, `store.rpc.conversation_active_path`), jadi tidak ada lagi deteksi kapabilitas seperti pada
Postgres bersama: hanya flag `AI_CONVERSATION_TREE` yang menentukan.
"""

import os

from release_guard import allow_opt_in


def flag_enabled() -> bool:
    requested = os.getenv("AI_CONVERSATION_TREE", "off").strip().lower() in ("1", "true", "yes", "on")
    return allow_opt_in(requested, "tree")


def enabled(db: object = None) -> bool:
    """True bila flag pohon aktif. Argumen ``db`` sisa jalur Supabase: diabaikan, dihapus bersama chat_file_memory."""

    return flag_enabled()
