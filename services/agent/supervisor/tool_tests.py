"""Uji fungsi kandidat tool di kontainer (Fase 9.6a): tes tulisan agent dan kasus uji independen tulisan penilai.

Semuanya berjalan di ``DockerExecutor`` tanpa jaringan (non-root, root read-only, workspace ``:ro``). Kode kandidat TIDAK dijalankan di proses
supervisor. Tes agent dijalankan dengan ``unittest``; kasus independen dijalankan oleh harness milik supervisor (``HARNESS``) yang dimasukkan ke
SALINAN kandidat di ``_supervisor/``.
"""

from __future__ import annotations

import json
import re
import shutil
import tempfile
from pathlib import Path
from typing import Any, Optional

import executor as host_executor
from supervisor.gates import GateResult

UNIT_COMMAND = "PYTHONPATH=/workspace:/mnt/deps python -B -m unittest discover -s /workspace/tests -q"
HARNESS_COMMAND = "python -I -B /workspace/_supervisor/harness.py"  # -I: folder skrip dan PYTHONPATH tidak masuk sys.path (kandidat tak bisa menimpa modul harness)
MAX_CASES = 10
RESULT_MARK = "HASIL:"
TIMEOUT_SECONDS = 120

HARNESS = '''import importlib
import json
import os
import sys

functions = json.load(open("/workspace/_supervisor/functions.json", encoding="utf-8"))
cases = json.load(open("/workspace/_supervisor/cases.json", encoding="utf-8"))
for leftover in ("functions.json", "cases.json"):
    try:
        os.remove("/workspace/_supervisor/" + leftover)
    except OSError:
        pass
sys.path.insert(0, "/workspace")
sys.path.append("/mnt/deps")
out = []
for index, case in enumerate(cases):
    entry = {"index": index, "name": str(case.get("name", ""))[:80], "status": "skipped", "detail": ""}
    try:
        spec = json.loads(case["input"])
        function, args = spec["function"], spec.get("args", {})
        expected = json.loads(case["expected"])
        target = functions[function]
        if not isinstance(args, dict):
            raise TypeError("args harus objek")
    except Exception as exc:
        entry["detail"] = "kasus tidak dapat dijalankan: " + type(exc).__name__
        out.append(entry)
        continue
    try:
        module_name, function_name = target.split(":")
        result = getattr(importlib.import_module(module_name), function_name)(**args)
        result = json.loads(json.dumps(result))
        entry["status"] = "passed" if result == expected else "failed"
        if entry["status"] == "failed":
            entry["detail"] = ("harapan " + repr(expected) + ", hasil " + repr(result))[:200]
    except Exception as exc:
        entry["status"] = "failed"
        entry["detail"] = ("galat " + type(exc).__name__ + ": " + str(exc))[:200]
    out.append(entry)
print("HASIL:" + json.dumps(out))
'''


def _executor(executor: Any = None, deps_dir: Optional[Path] = None) -> Any:
    """Tanpa jaringan; dependensi hasil bangunan supervisor (``deps_dir`` = folder ``site``) dipasang hanya-baca di ``/mnt/deps``."""
    if executor:
        return executor
    mounts = [(Path(deps_dir).resolve().as_posix(), "/mnt/deps", "ro")] if deps_dir else None
    return host_executor.DockerExecutor(network=False, mounts=mounts)


def _detail(result: Any) -> str:
    return " ".join((result.stderr or result.stdout or "gagal").split())[:300]


def run_unit_tests(candidate_dir: Path, executor: Any = None, deps_dir: Optional[Path] = None) -> GateResult:
    """Jalankan ``tests/test_*.py`` milik kandidat. Lulus bila exit 0, ``OK``, dan minimal satu tes berjalan. Docker tidak ada = ``unavailable``."""
    try:
        result = _executor(executor, deps_dir).run(UNIT_COMMAND, Path(candidate_dir), timeout=TIMEOUT_SECONDS, writable=False)
    except host_executor.ExecutorError as exc:
        return GateResult("uji-fungsi", False, [f"unavailable: {exc}"])
    output = (result.stderr or "") + (result.stdout or "")
    ran = re.search(r"Ran (\d+) tests?", output)
    if result.timed_out:
        return GateResult("uji-fungsi", False, ["tes melewati batas waktu"])
    if result.exit_code != 0 or "OK" not in output:
        return GateResult("uji-fungsi", False, [f"tes agent gagal: {_detail(result)}"])
    if not ran or int(ran.group(1)) < 1:
        return GateResult("uji-fungsi", False, ["tidak ada tes yang berjalan"])
    return GateResult("uji-fungsi", True, [])


def run_independent_cases(candidate_dir: Path, manifest: dict[str, Any], cases: list[dict[str, str]], executor: Any = None, deps_dir: Optional[Path] = None) -> dict[str, Any]:
    """Jalankan kasus uji penilai (``input`` = JSON ``{"function", "args"}``, ``expected`` = nilai JSON) lewat harness supervisor.

    Lulus bila minimal satu kasus dapat dijalankan dan tidak ada yang gagal. Kasus yang tidak terbaca dilewati dan dilaporkan.
    """
    selected = [c for c in cases[:MAX_CASES] if isinstance(c, dict)]
    functions = {f["name"]: f["callable"] for f in manifest.get("functions", []) if isinstance(f, dict) and "name" in f and "callable" in f}
    with tempfile.TemporaryDirectory(prefix="works-cases-") as scratch:
        copy = Path(scratch) / "kandidat"
        shutil.copytree(candidate_dir, copy, symlinks=False, ignore=shutil.ignore_patterns(".git", "_supervisor"))  # folder milik supervisor tidak boleh dibawa kandidat
        extra = copy / "_supervisor"
        extra.mkdir()
        (extra / "harness.py").write_text(HARNESS, encoding="utf-8")
        (extra / "functions.json").write_text(json.dumps(functions), encoding="utf-8")
        (extra / "cases.json").write_text(json.dumps(selected, ensure_ascii=False), encoding="utf-8")
        try:
            result = _executor(executor, deps_dir).run(HARNESS_COMMAND, copy, timeout=TIMEOUT_SECONDS, writable=False)
        except host_executor.ExecutorError as exc:
            return {"gate": GateResult("uji-independen", False, [f"unavailable: {exc}"]), "results": []}
    marked = [line for line in (result.stdout or "").splitlines() if line.startswith(RESULT_MARK)]
    if result.timed_out or not marked or result.exit_code != 0:
        return {"gate": GateResult("uji-independen", False, [f"harness gagal: {_detail(result)}"]), "results": []}
    try:
        results = json.loads(marked[-1][len(RESULT_MARK):])
    except ValueError:
        return {"gate": GateResult("uji-independen", False, ["keluaran harness tidak terbaca"]), "results": []}
    if not isinstance(results, list) or len(results) != len(selected) or not all(isinstance(r, dict) for r in results):
        return {"gate": GateResult("uji-independen", False, ["hasil harness tidak sesuai jumlah kasus"]), "results": []}
    executed = [r for r in results if r.get("status") in ("passed", "failed")]
    failed = [r for r in executed if r["status"] == "failed"]
    findings = [f"kasus {r.get('name') or r.get('index')}: {r.get('detail')}" for r in failed][:8]
    if not executed:
        findings.append("tidak ada kasus uji independen yang dapat dijalankan")
    return {"gate": GateResult("uji-independen", bool(executed) and not failed, findings), "results": results}
