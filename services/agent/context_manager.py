import os
from typing import Dict, List, Optional, Sequence

from schemas import ContextResult


MAX_RECENT_TURNS = 6  # jendela minimum lama; sekarang hanya dasar/kompatibilitas
FETCH_TURNS = 200  # pesan yang diambil dari DB (= fetch_limit ringkasan); jendela akhir ditentukan token budget
MIN_RECENT_TURNS = 4  # selalu dipertahankan agar koherensi lokal tidak hilang
DEFAULT_HISTORY_TOKEN_BUDGET = 6000  # juga batas bawah 10% jendela; dipakai bila jendela model tidak diketahui
MAX_HISTORY_TOKEN_BUDGET = 48000
LEGACY_ENV = "AI_CONTEXT_BUDGET"  # "legacy"/"off": kembali ke enam pesan terakhir


def _window(model: str) -> Optional[int]:
    import context_usage

    limit, source = context_usage.limit_for(model)
    # ``estimate`` = maksimum arsitektur Ollama, bukan num_ctx efektif: diperlakukan tidak diketahui.
    return None if source == "estimate" else limit


def history_token_budget(models: Sequence[str] = ()) -> int:
    """Anggaran riwayat (ADR 31c §2.1). ``models``: model utama lalu cadangannya; ``AI_HISTORY_TOKEN_BUDGET`` menimpa penuh.

    10% jendela model utama (6.000-48.000), dipagari 40% jendela terkecil yang diketahui di rantai.
    """
    try:
        return max(1000, min(int(os.getenv("AI_HISTORY_TOKEN_BUDGET", "")), MAX_HISTORY_TOKEN_BUDGET))
    except ValueError:
        pass
    windows = [_window(model) for model in models]
    budget = DEFAULT_HISTORY_TOKEN_BUDGET
    if windows and windows[0]:
        budget = max(budget, min(windows[0] // 10, MAX_HISTORY_TOKEN_BUDGET))
    known = [window for window in windows if window]
    return min(budget, min(known) * 2 // 5) if known else budget


def adaptive_enabled() -> bool:
    from rollout import is_legacy_request

    if is_legacy_request():
        return False
    return (os.getenv(LEGACY_ENV) or "adaptive").strip().lower() not in {"legacy", "off", "0", "false"}


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text or "") * 2 + 6) // 7)


def get_recent_history(
    history: List[Dict],
    limit: int = MAX_RECENT_TURNS,
) -> List[Dict]:
    if not history:
        return []

    return history[-limit:]


def select_recent_turns(
    history: List[Dict],
    budget_tokens: Optional[int] = None,
    min_turns: int = MIN_RECENT_TURNS,
) -> List[Dict]:
    """Jendela recent turns adaptif: dari yang terbaru mundur selama muat di token budget.

    ``min_turns`` pesan terbaru SELALU ikut (walau besar) supaya koherensi lokal terjaga; pesan lebih lama
    hanya ikut bila muat. Pesan yang keluar jendela dicakup ``conversation_summary``, bukan dibuang diam-diam.
    """

    if not history:
        return []
    budget = budget_tokens if budget_tokens is not None else history_token_budget()
    chosen: List[Dict] = []
    used = 0
    for turn in reversed(history):
        cost = _estimate_tokens(str(turn.get("text") or ""))
        if len(chosen) >= min_turns and used + cost > budget:
            break
        chosen.append(turn)
        used += cost
    return list(reversed(chosen))


def build_context(
    current_message: str,
    history: List[Dict],
    current_intent: Optional[str] = None,
    summary: Optional[str] = None,
    models: Sequence[str] = (),
) -> ContextResult:
    budget = None
    if adaptive_enabled():
        budget = history_token_budget(models)
        recent_history = select_recent_turns(history, budget)
    else:
        recent_history = get_recent_history(history)

    return ContextResult(
        recent_history=recent_history,
        current_intent=current_intent,
        summary=summary,
        history_budget=budget,
    )
