"""Pipeline evaluasi kandidat (Fase 9.3): gerbang deterministik -> catat ke registry -> tolak bila gagal.

Hanya supervisor/pengguna yang memanggil ini (bukan agent): ``registry.record_test``/``reject`` menolak konteks tugas agent. Tahap penilai
Claude (9.4) dan tes fungsi (9.6) ditambahkan setelah gerbang ini; gerbang yang gagal tidak pernah ditimpa vonis penilai.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable, Optional

from supervisor import gates, registry

STATIC_STAGE_PREFIX = "gerbang:"
CONTAINER_STAGE = "gerbang:kontainer"


def taken_names(kind: str, exclude: Optional[str] = None) -> set[str]:
    """Nama yang sudah dipakai: registry (jenis lain), dan nama tool bawaan agent supaya tool baru tidak membayangi yang ada."""
    names = {row["name"] for row in registry_names() if row["name"] != exclude and row["kind"] != kind}
    names |= BUILTIN_TOOL_NAMES
    return names


BUILTIN_TOOL_NAMES = frozenset(
    {
        "read_file", "write_file", "list_dir", "run_shell", "memory_search", "memory_save", "use_skill", "delegate", "ask_user_question", "web_search",
        "calculate", "propose_skill", "report_skill_outcome", "open_file", "personal_reminders", "define_calculation", "mcp",
    }
)


def registry_names() -> list[dict[str, Any]]:
    from store import db

    return db.rows("SELECT name, kind FROM registry_items")


def evaluate(
    name: str,
    version: int,
    candidate_dir: Path,
    kind: str,
    *,
    extra_taken: Iterable[str] = (),
    container: bool = True,
    container_gate: Any = None,
) -> dict[str, Any]:
    """Jalankan gerbang untuk satu kandidat terdaftar. Gerbang statis gagal -> ``ditolak``. Kontainer tidak tersedia -> tetap kandidat (bisa diulang).

    Mengembalikan ``{"status", "passed", "retryable", "report"}``; ``status`` = status registry setelahnya.
    """
    row = registry.get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise registry.RegistryError("hanya kandidat terdaftar yang bisa dievaluasi")
    report = gates.run_static_gates(candidate_dir, kind, taken_names=set(extra_taken) | taken_names(kind, exclude=name), name=name)
    for result in report.results:
        registry.record_test(name, version, STATIC_STAGE_PREFIX + result.name, result.passed, "; ".join(result.findings)[:1400])
    if not report.passed:
        registry.reject(name, version, "gerbang statis gagal: " + ", ".join(report.failed))
        return {"status": "ditolak", "passed": False, "retryable": False, "report": report.as_dict()}
    if kind == "tool" and container:
        manifest = gates.load_manifest(Path(candidate_dir))[0] or {}
        _findings, third_party = gates.analyze_python(Path(candidate_dir), manifest)
        result = (
            container_gate(candidate_dir)
            if container_gate
            else gates.run_container_gate(candidate_dir, entry=manifest.get("entry"), smoke_import=not third_party)
        )
        report.results.append(result)
        registry.record_test(name, version, CONTAINER_STAGE, result.passed, "; ".join(result.findings)[:1400])
        if not result.passed:
            unavailable = any(f.startswith("unavailable") for f in result.findings)
            if not unavailable:
                registry.reject(name, version, "uji kontainer gagal")
            return {"status": "kandidat" if unavailable else "ditolak", "passed": False, "retryable": unavailable, "report": report.as_dict()}
    return {"status": "kandidat", "passed": True, "retryable": False, "report": report.as_dict()}
