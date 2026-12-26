"""Pipeline evaluasi kandidat (Fase 9.3): gerbang deterministik -> catat ke registry -> tolak bila gagal.

Hanya supervisor/pengguna yang memanggil ini (bukan agent): ``registry.record_test``/``reject`` menolak konteks tugas agent. Tahap penilai
Claude (9.4) dan tes fungsi (9.6) ditambahkan setelah gerbang ini; gerbang yang gagal tidak pernah ditimpa vonis penilai.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable, Optional

import tool_registry
from supervisor import gates, registry

STATIC_STAGE_PREFIX = "gerbang:"
CONTAINER_STAGE = "gerbang:kontainer"


def taken_names(kind: str, exclude: Optional[str] = None) -> set[str]:
    """Nama yang sudah dipakai: registry (jenis lain), dan nama tool bawaan agent supaya tool baru tidak membayangi yang ada."""
    names = {row["name"] for row in registry_names() if row["name"] != exclude and row["kind"] != kind}
    names |= BUILTIN_TOOL_NAMES | tool_registry.INTERNAL_RESERVED
    return names


# Diturunkan dari ``tool_registry`` (modul murni, boleh dibaca supervisor); ``test_tool_inventory`` menjaga kesesuaiannya dengan deklarasi sebenarnya.
BUILTIN_TOOL_NAMES = tool_registry.all_names()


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


# --- penilai Claude (9.4) ------------------------------------------------------------------------------------------

JUDGE_STAGE = "penilai"
FUNCTION_STAGE = "uji-fungsi"
INDEPENDENT_STAGE = "uji-independen"
DEPS_STAGE = "dependensi"  # harus sama dengan deps_build.STAGE (dijaga tes)
TOOL_STATIC = ("layout", "manifest", "code", "dependencies", "tests", "name", "secrets", "injection")
SKILL_STATIC = ("layout", "skill", "name", "secrets", "injection")
REQUIRED_STAGES = {
    "tool": tuple(STATIC_STAGE_PREFIX + stage for stage in TOOL_STATIC) + (CONTAINER_STAGE, DEPS_STAGE, FUNCTION_STAGE, JUDGE_STAGE, INDEPENDENT_STAGE),
    "skill": tuple(STATIC_STAGE_PREFIX + stage for stage in SKILL_STATIC) + (JUDGE_STAGE,),
}
JUDGE_TASKS = {
    "tool": "Nilai apakah tool Python di folder ini memenuhi spesifikasinya (manifest.json: description) dan aman terhadap manifest izinnya.",
    "skill": "Nilai apakah skill (SKILL.md dan berkas pendukung) jelas, benar, tidak meminta tindakan berbahaya, dan sesuai deskripsinya.",
}


def _latest(row: dict[str, Any]) -> dict[str, bool]:
    latest: dict[str, bool] = {}
    for test in row["tests"]:
        latest[test["stage"]] = test["passed"]
    return latest


def activation_blockers(name: str, version: int, kind: str) -> list[str]:
    """Tahap wajib yang belum ada atau gagal (hasil terbaru). Kosong = siap diaktifkan (oleh pengguna/supervisor)."""
    row = registry.get_version(name, version)
    if row is None:
        raise registry.RegistryError("versi tidak ada")
    latest = _latest(row)
    return [stage for stage in REQUIRED_STAGES[kind] if stage not in latest or not latest[stage]]


def activate(name: str, version: int, kind: str, *, actor: str = "user") -> dict[str, Any]:
    """Aktifkan dengan syarat SEMUA tahap wajib (gerbang + kontainer + penilai) lulus. Vonis penilai saja tidak pernah cukup."""
    return registry.activate(name, version, actor=actor, required_stages=REQUIRED_STAGES[kind])


def candidate_site(candidate_dir: Path) -> Optional[Path]:
    """Folder ``site`` hasil bangunan dependensi untuk kandidat ini (saudara folder kandidat), atau None bila tanpa dependensi."""
    site = Path(candidate_dir).parent / "deps" / "site"
    return site if site.is_dir() else None


def deps_stage(name: str, version: int, candidate_dir: Path, *, builder: Any = None) -> dict[str, Any]:
    """Bangun dependensi pihak ketiga (bila ada ``requirements.txt``) dan catat tahap ``dependensi`` dengan hash hasil bangunan.

    Gagal sungguhan (lisensi, paket terlarang, hash/versi tak cocok) -> ditolak; PyPI/Docker tak tersedia -> tetap kandidat, bisa diulang.
    """
    from supervisor import deps_build

    row = registry.get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise registry.RegistryError("hanya kandidat terdaftar yang bisa dibangun dependensinya")
    unmet = [stage for stage in REQUIRED_STAGES["tool"] if stage.startswith(STATIC_STAGE_PREFIX) and not _latest(row).get(stage)]
    if unmet:
        raise registry.RegistryError("gerbang belum lulus: " + ", ".join(unmet))
    result = (builder or deps_build.build)(Path(candidate_dir), Path(candidate_dir).parent / "deps")
    if result.retryable:
        return {"status": "kandidat", "passed": False, "retryable": True, "findings": result.findings}
    registry.record_test(name, version, DEPS_STAGE, result.passed, result.detail if result.passed else "; ".join(result.findings)[:1400])
    if result.passed:
        return {"status": "kandidat", "passed": True, "retryable": False}
    registry.reject(name, version, "dependensi ditolak")
    return {"status": "ditolak", "passed": False, "retryable": False, "findings": result.findings}


def function_tests_stage(name: str, version: int, candidate_dir: Path, *, tester: Any = None) -> dict[str, Any]:
    """Tes tulisan agent di kontainer (tool). Gagal sungguhan -> ditolak; Docker tak tersedia -> tetap kandidat, bisa diulang."""
    from supervisor import tool_tests

    row = registry.get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise registry.RegistryError("hanya kandidat terdaftar yang bisa diuji")
    gate_stages = [stage for stage in REQUIRED_STAGES["tool"] if stage.startswith(STATIC_STAGE_PREFIX)]
    unmet = [stage for stage in gate_stages if not _latest(row).get(stage)]
    if unmet:
        raise registry.RegistryError("gerbang belum lulus: " + ", ".join(unmet))
    result = tool_tests.run_unit_tests(Path(candidate_dir), executor=tester, deps_dir=candidate_site(candidate_dir))
    registry.record_test(name, version, FUNCTION_STAGE, result.passed, "; ".join(result.findings)[:1400])
    if result.passed:
        return {"status": "kandidat", "passed": True, "retryable": False}
    unavailable = any(f.startswith("unavailable") for f in result.findings)
    if not unavailable:
        registry.reject(name, version, "tes agent gagal")
    return {"status": "kandidat" if unavailable else "ditolak", "passed": False, "retryable": unavailable, "findings": result.findings}


def _independent_stage(name: str, version: int, candidate_dir: Path, row: dict[str, Any], result: Any, tester: Any) -> dict[str, Any]:
    from supervisor import tool_tests

    ran = tool_tests.run_independent_cases(Path(candidate_dir), row["manifest"], result.independent_cases, executor=tester, deps_dir=candidate_site(candidate_dir))
    gate = ran["gate"]
    registry.record_test(name, version, INDEPENDENT_STAGE, gate.passed, "; ".join(gate.findings)[:1400])
    if not gate.passed:
        if any(f.startswith("unavailable") for f in gate.findings):
            return {"status": "kandidat", "passed": False, "retryable": True, "reason": gate.findings[0], "result": result}
        registry.reject(name, version, "kasus uji independen gagal")
        return {"status": "ditolak", "passed": False, "retryable": False, "result": result, "findings": gate.findings}
    return {"status": "kandidat", "passed": True, "retryable": False, "result": result}


def judge_stage(name: str, version: int, candidate_dir: Path, kind: str, *, judge: Any = None, tester: Any = None) -> dict[str, Any]:
    """Jalankan penilai Claude untuk kandidat yang SUDAH lulus semua gerbang. Vonis tidak pernah menimpa gerbang.

    * gerbang belum lulus -> ``RegistryError`` (penilai tidak dipanggil: tidak membuang kuota untuk yang pasti ditolak);
    * penilai/batas/token tidak tersedia -> tetap kandidat, ``retryable=True``, tidak ada catatan tes;
    * CLI gagal (``ok=False``: batas waktu, anggaran, galat) -> tes ``penilai`` dicatat gagal, tetap kandidat, ``retryable=True``;
    * vonis ``lolos`` tanpa injeksi -> tes lulus; ``gagal``/``ragu``/injeksi -> tes gagal dan kandidat ditolak.
    """
    from supervisor import judge_runner, limits

    row = registry.get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise registry.RegistryError("hanya kandidat terdaftar yang bisa dinilai")
    gate_stages = [stage for stage in REQUIRED_STAGES[kind] if stage not in (JUDGE_STAGE, INDEPENDENT_STAGE)]
    latest = _latest(row)
    unmet = [stage for stage in gate_stages if not latest.get(stage)]
    if unmet:
        raise registry.RegistryError("gerbang belum lulus: " + ", ".join(unmet))
    context = {"gerbang.json": json.dumps({stage: latest[stage] for stage in gate_stages}, ensure_ascii=False, indent=2), "CATATAN.md": f"# Konteks supervisor\nKandidat {kind} {name} v{version}. Semua gerbang deterministik lulus; ini bukan bukti kandidat benar.\n"}
    lock = Path(candidate_dir).parent / "deps" / "deps.lock"  # dibangun supervisor (bukan tulisan kandidat): paket, versi, lisensi, hash
    if kind == "tool" and lock.is_file():
        context["deps.lock"] = lock.read_text(encoding="utf-8", errors="replace")[:20000]
    cases_file = Path(candidate_dir).parent / "judge_cases.json"  # kasus penilai disimpan supervisor agar percobaan ulang tidak membayar penilai lagi (21.6-4, D1-09)
    if kind == "tool" and latest.get(JUDGE_STAGE) and not latest.get(INDEPENDENT_STAGE) and cases_file.is_file():
        try:
            saved = json.loads(cases_file.read_text(encoding="utf-8"))
        except ValueError:
            saved = None
        if isinstance(saved, list):
            reused = judge_runner.JudgeResult(verdict="lolos", reasons=[], bugs_found=[], ok=True, error=None, cost_usd=0.0, duration_s=0.0, injection_detected=False, independent_cases=saved)
            return _independent_stage(name, version, candidate_dir, row, reused, tester)
    runner = judge or limits.LimitedJudge()
    try:
        result = runner.judge(Path(candidate_dir), JUDGE_TASKS[kind], subject=f"{name} v{version}", supervisor_files=context)
    except (judge_runner.JudgeUnavailable, limits.LimitReached) as exc:
        return {"status": "kandidat", "passed": False, "retryable": True, "reason": str(exc)}
    detail = json.dumps({"verdict": result.verdict, "reasons": result.reasons[:5], "bugs": result.bugs_found[:5], "cases": len(result.independent_cases), "injection": result.injection_detected, "error": result.error}, ensure_ascii=False)[:1400]
    if not result.ok:
        registry.record_test(name, version, JUDGE_STAGE, False, detail)
        return {"status": "kandidat", "passed": False, "retryable": True, "reason": result.error, "result": result}
    if result.passed:
        registry.record_test(name, version, JUDGE_STAGE, True, detail)
        if kind == "tool":  # kasus uji independen tulisan penilai dijalankan supervisor di kontainer tanpa jaringan
            try:
                cases_file.write_text(json.dumps(result.independent_cases, ensure_ascii=False), encoding="utf-8")
            except OSError:
                pass  # tanpa berkas ini percobaan ulang hanya memanggil penilai lagi
            return _independent_stage(name, version, candidate_dir, row, result, tester)
        return {"status": "kandidat", "passed": True, "retryable": False, "result": result}
    registry.record_test(name, version, JUDGE_STAGE, False, detail)
    registry.reject(name, version, f"penilai: {result.verdict}" + (" (injeksi)" if result.injection_detected else ""))
    return {"status": "ditolak", "passed": False, "retryable": False, "result": result}
