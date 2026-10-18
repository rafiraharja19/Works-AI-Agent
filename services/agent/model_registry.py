"""Registry model aktif: peta kelas tugas -> model, anggaran output, dan rollback.

Semua pemetaan bersumber dari keputusan Phase 4 (`.orchestration/phase-103.md`,
commit 3a4b25b/18df6f9) dan persetujuan pengguna untuk memulai Phase 5
(2026-09-25). Angka batas model diambil dari dokumentasi Gemini API bertanggal
(lihat ``MODELS``); tidak ada placeholder. Model Pro tidak terdaftar sehingga tidak
pernah dianggap aktif.

Modul ini murni data + fungsi kecil: tidak memanggil jaringan dan tidak mengimpor
router/planner, supaya mudah diuji dan aman diimpor dari mana saja.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Optional

ROUTING_MODE_ENV = "AI_ROUTING_MODE"
ROUTING_MODE_REGISTRY = "registry"
ROUTING_MODE_LEGACY = "legacy"

MODEL_31 = "gemini-3.1-flash-lite"
MODEL_35 = "gemini-3.5-flash-lite"

STATUS_APPROVED = "APPROVED"
STATUS_UNAPPROVED_DEFAULT = "UNAPPROVED_DEFAULT"
STATUS_UNBENCHMARKED_DEFAULT = "UNBENCHMARKED_DEFAULT"


@dataclass(frozen=True)
class ModelSpec:
    id: str
    family: str
    input_token_limit: int
    max_output_tokens: int
    source_url: str
    source_date: str


MODELS: dict[str, ModelSpec] = {
    MODEL_31: ModelSpec(
        id=MODEL_31,
        family="gemini-3.1",
        input_token_limit=1_048_576,
        max_output_tokens=65_536,
        source_url="https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite",
        source_date="2026-07-21",
    ),
    MODEL_35: ModelSpec(
        id=MODEL_35,
        family="gemini-3.5",
        input_token_limit=1_048_576,
        max_output_tokens=65_536,
        source_url="https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite",
        source_date="2026-07-30",
    ),
}


# ------------------------------------------------------------------
# Output budget (token) per response profile
# ------------------------------------------------------------------

PROFILE_COMPACT = "compact"
PROFILE_STANDARD = "standard"
PROFILE_DEEP = "deep"

# Dasar angka (benchmark Phase 4 + regenerasi Phase 99/100, 450 sampel; finish_reason
# STOP 450/450; token keluaran maksimum per kelas: simple_stable 271, multi_source 366,
# high_risk 463, current_web 593, long_format 924, calculation 1.297, file_extraction
# 1.824, complex_stable 2.677). Batas model (65.536) dari ``MODELS``.
OBSERVED_MAX_OUTPUT_TOKENS = 2_677

# Phase 144 (2026-10-01): default jawaban lengkap & berlapis untuk pengguna awam, biaya token diabaikan
# (keputusan user), sehingga standard/deep dilonggarkan 2x agar jawaban berlapis tidak terpotong. Angka
# benchmark di atas mengukur gaya lama yang ringkas; pemotongan dipantau lewat finish_reason di telemetri.
OUTPUT_BUDGET_TOKENS: dict[str, int] = {
    PROFILE_COMPACT: 2_048,   # permintaan ringkas eksplisit/obrolan santai/kebiasaan ringkas
    PROFILE_STANDARD: 8_192,  # jawaban lengkap berlapis (default)
    PROFILE_DEEP: 16_384,     # kompleks/rinci/multi-berkas/format panjang; 25% dari batas model
}


def output_budget(profile: str, model: str) -> int:
    """Anggaran token untuk (profil, model); tidak pernah melebihi batas model."""

    tokens = OUTPUT_BUDGET_TOKENS.get(profile, OUTPUT_BUDGET_TOKENS[PROFILE_STANDARD])
    spec = MODELS.get(model)
    return min(tokens, spec.max_output_tokens) if spec else tokens


# ------------------------------------------------------------------
# Tabel routing: kelas tugas -> model
# ------------------------------------------------------------------

@dataclass(frozen=True)
class RouteDecision:
    task_class: str
    primary: str
    fallback: Optional[str]
    status: str
    fallback_verified: bool
    evidence: str


def _decision(task_class, primary, fallback, status, fallback_verified, evidence) -> RouteDecision:
    return RouteDecision(task_class, primary, fallback, status, fallback_verified, evidence)


_E = ".orchestration/phase-103.md"

ROUTING_TABLE: dict[str, RouteDecision] = {
    # Layak menurut aturan Phase 4 (0 critical, rata-rata >= 4,0, dimensi inti >= 4,0);
    # bila kedua model layak, dipilih yang lulus per-sampel lebih banyak pada kelas itu.
    "calculation": _decision("calculation", MODEL_31, MODEL_35, STATUS_APPROVED, False,
                             f"{_E}: 3.1 layak; 3.5 ditolak (CA-004 NPV critical) -> fallback tidak terverifikasi"),
    "simple_stable": _decision("simple_stable", MODEL_31, MODEL_35, STATUS_APPROVED, True,
                               f"{_E}: keduanya layak; lulus 21/24 (3.1) vs 18/24 (3.5)"),
    "complex_stable": _decision("complex_stable", MODEL_31, MODEL_35, STATUS_APPROVED, True,
                                f"{_E}: keduanya layak; lulus 19/24 vs 18/24"),
    # 2026-09-27: verifikasi ulang Codex (paket afad1f2b12, R1+R2 sepakat): 3.5 mendapat 1 critical `fabricated_file_data` (FI-005 r3, tahun 2026 dikarang)
    # sehingga tidak lagi layak (aturan Phase 4: 0 critical); 3.1 bersih (0 critical, rata-rata 4,72-4,76) -> primer 3.1, fallback 3.5 tidak terverifikasi.
    "file_extraction": _decision("file_extraction", MODEL_31, MODEL_35, STATUS_APPROVED, False,
                                 "evaluation/results (Codex afad1f2b12): 3.1 layak (0 critical); 3.5 ditolak (1 critical fabricated_file_data, FI-005)"),
    "long_format_artifact": _decision("long_format_artifact", MODEL_35, MODEL_31, STATUS_APPROVED, True,
                                      f"{_E}: keduanya layak; lulus 24/24 vs 23/24"),
    "multi_source_ambiguity": _decision("multi_source_ambiguity", MODEL_35, MODEL_31, STATUS_APPROVED, False,
                                        f"{_E}: 3.5 layak; 3.1 ditolak (AM-005 bulan rilis usang) -> fallback tidak terverifikasi"),
    # Tidak ada model layak (BLOCKED di Phase 4): TIDAK diklaim disetujui. Primer dipertahankan
    # dari bukti terbaik yang ada, dan jawaban wajib melewati quality gate (Phase 6).
    # 2026-09-26: pipeline produksi penuh (planner 3.19.0 + gate + web nyata), 24 sampel per model. 3.5: 23/24 lolos, 0 critical, penilaian buta Claude
    # (penilai tunggal; verifikasi ulang Codex menunggu kuota) rata-rata tertimbang 4,40, dimensi inti >= 4,17. 3.1: 21/24, 3 critical -> tidak layak, fallback tidak terverifikasi.
    "high_risk": _decision("high_risk", MODEL_35, MODEL_31, STATUS_APPROVED, False,
                           "evaluation/results/pipeline-final3.jsonl + pipeline-final3-blind-hr35.json: 3.5 layak (0 critical, rata-rata 4,40); 3.1 ditolak (3 critical)"),
    "current_web": _decision("current_web", MODEL_35, MODEL_31, STATUS_UNAPPROVED_DEFAULT, False,
                             f"{_E}: kedua model BLOCKED; regenerasi planner 3.14.0: critical 1 (3.5) vs 3 (3.1)"),
    # Data TasKU (pengingat/tugas/kalender) tidak termasuk korpus Phase 4.
    "tasku_data": _decision("tasku_data", MODEL_31, MODEL_35, STATUS_UNBENCHMARKED_DEFAULT, False,
                            "tidak ada di korpus Phase 4; mempertahankan default produksi (3.1)"),
}

DEFAULT_TASK_CLASS = "simple_stable"


def decide(task_class: str) -> RouteDecision:
    return ROUTING_TABLE.get(task_class) or ROUTING_TABLE[DEFAULT_TASK_CLASS]


# ------------------------------------------------------------------
# Rollback: routing lama berbasis panjang teks (dipertahankan apa adanya)
# ------------------------------------------------------------------

LEGACY_ROUTE = {"HIGH": MODEL_35, "MEDIUM": MODEL_31, "LOW": MODEL_31}


def legacy_model(complexity: str) -> str:
    return LEGACY_ROUTE.get(complexity, MODEL_31)


# Phase 224: kuota harian per model; 429 pada 3.1 menggagalkan jawaban meski 3.5 masih bisa menjawab.
# Fallback hanya untuk recovery error kuota/transien sebelum chunk pertama.
# Kualitas fallback rute legacy belum terverifikasi benchmark (fallback_verified=False).
LEGACY_FALLBACK: dict[str, str] = {MODEL_31: MODEL_35, MODEL_35: MODEL_31}


def legacy_fallback(model: str) -> Optional[str]:
    return LEGACY_FALLBACK.get(model)


def routing_mode() -> str:
    from rollout import is_legacy_request

    if is_legacy_request():  # kohort legacy (Phase 12): routing lama, apa pun nilai flag
        return ROUTING_MODE_LEGACY
    raw = (os.getenv(ROUTING_MODE_ENV) or ROUTING_MODE_REGISTRY).strip().lower()
    return ROUTING_MODE_LEGACY if raw == ROUTING_MODE_LEGACY else ROUTING_MODE_REGISTRY
