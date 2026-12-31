"""Pemroses permintaan skill dari agent (Fase 9.5), dijalankan supervisor, bukan agent.

Alur satu permintaan ``create``/``update``: daftarkan kandidat di registry -> gerbang deterministik (``pipeline.evaluate``) -> penilai Claude
(``pipeline.judge_stage``) -> bila semua lulus, ajukan ke antrean persetujuan PENGGUNA (``skills_store.stage``). Tidak ada yang aktif sebelum
pengguna menyetujui, dan persetujuan itu sendiri memeriksa ``pipeline.activation_blockers`` (lihat ``routers/supervisor.py``).
``delete``: hapus lunak skill buatan agent (bisa dipulihkan pemilik) dan tarik dari registry.

Kegagalan yang bisa diperbaiki agent (gerbang/penilai menolak) dikembalikan sebagai ``findings`` pada permintaan (dibaca tool ``skill_requests``).
Kegagalan infrastruktur (penilai tidak tersedia, batas kuota) membuat permintaan menunggu dan dicoba lagi, maksimal ``MAX_ATTEMPTS`` kali.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import uuid
from pathlib import Path
from typing import Any, Optional

import full_speed
import skill_format
import skills_store
from permissions import is_link_like
from store import audit
from store import skill_requests as requests_store
from supervisor import gates, pipeline, registry

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 5
POLL_SECONDS = 20
MAX_FINDINGS = 12
MAX_FIX_ROUNDS = 3  # putaran penilai-fixer per permintaan (keputusan pemilik 2026-10-21); setelah itu ditolak dan dilaporkan ke agent
UNFIXABLE_PREFIXES = ("secrets", "injection", "layout", "gerbang:secrets", "gerbang:injection", "gerbang:layout")


def _flatten(report: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for result in report.get("results", []):
        if not result.get("passed"):
            out += [f"{result['name']}: {finding}" for finding in result.get("findings", [])] or [f"{result['name']}: gagal"]
    return out[:MAX_FINDINGS]


def _owned_container(folder: str) -> Optional[Path]:
    """Wadah ``<data>/skill-requests/<id>`` dari ``folder`` permintaan, atau None bila folder itu tidak boleh menjadi sasaran penghapusan."""
    try:
        path = Path(folder)
        container = path.parent
        if path.is_absolute() and not is_link_like(path) and not is_link_like(container) and container.resolve().parent == requests_store.requests_dir().resolve():
            return container
    except (OSError, ValueError):
        pass
    logger.warning("folder calon di luar folder permintaan; tidak disentuh")
    return None


def _finish(request: dict[str, Any], status: str, findings: Optional[list[str]] = None, note: Optional[str] = None, **extra: Any) -> dict[str, Any]:
    report = {**request.get("report", {}), "findings": (findings or [])[:MAX_FINDINGS]}
    if note:
        report["note"] = note
    if status in ("ditolak", "gagal", "selesai") and request.get("folder"):
        container = _owned_container(request["folder"])
        if container is not None:
            shutil.rmtree(container, ignore_errors=True)  # calon folder tidak diperlukan lagi
    return requests_store.update(request["id"], status=status, report=report, **extra)


def _process_delete(request: dict[str, Any]) -> dict[str, Any]:
    name = request["name"]
    row = skills_store.get(name)
    if row is None or row["source"] != "proposed" or row.get("deleted_at"):
        return _finish(request, "ditolak", note="skill tidak ada, sudah dihapus, atau bukan buatan agent")
    skills_store.soft_delete(name, actor="system", reason=request.get("reason") or "")
    try:
        registry.withdraw(name, actor="system")
    except registry.RegistryError:
        pass  # tidak terdaftar di registry (mis. dibuat sebelum 9.5): hapus lunak sudah cukup
    return _finish(request, "selesai", note="dihapus lunak; pemilik dapat memulihkan")


def _process_authoring(request: dict[str, Any], judge: Any, container_gate: Any) -> dict[str, Any]:
    name, folder = request["name"], request.get("folder")
    if not folder or not Path(folder).is_dir():
        return _finish(request, "gagal", note="calon folder skill hilang")
    candidate = Path(folder)
    content_hash = skill_format.tree_hash(candidate)
    installed = skills_store.get(name)
    if installed is not None and not installed.get("deleted_at") and installed["content_hash"] == content_hash:
        return _finish(request, "selesai", note="tidak berubah dari skill terpasang")
    try:
        version_row = registry.get_version(name, request["registry_version"]) if request.get("registry_version") else None
        if version_row is None or version_row["status"] != "kandidat" or version_row["content_hash"] != content_hash:
            frontmatter, _body, _problem = skill_format.split_frontmatter((candidate / skill_format.SKILL_FILE).read_text(encoding="utf-8", errors="replace"))
            description = str((frontmatter or {}).get("description", ""))[:300]
            version_row = registry.propose(name, "skill", content_hash, {"description": description}, proposed_by="agent")
            requests_store.update(request["id"], registry_version=version_row["version"])
    except registry.RegistryError as exc:
        return _finish(request, "gagal", note=str(exc))
    version = version_row["version"]
    latest = {t["stage"]: t["passed"] for t in version_row["tests"]}
    if not all(latest.get(stage) for stage in pipeline.REQUIRED_STAGES["skill"] if stage != pipeline.JUDGE_STAGE):
        evaluated = pipeline.evaluate(name, version, candidate, "skill", container=False, container_gate=container_gate)
        if not evaluated["passed"]:
            return _finish(request, "ditolak", _flatten(evaluated["report"]), "gerbang otomatis menolak; perbaiki lalu ajukan lagi", registry_version=version)
    judged = pipeline.judge_stage(name, version, candidate, "skill", judge=judge)
    if judged["status"] == "ditolak":
        result = judged["result"]
        findings = [*result.bugs_found, *result.reasons][:MAX_FINDINGS]
        return _finish(request, "ditolak", findings, "penilai menolak" + (" (indikasi injeksi)" if result.injection_detected else ""), registry_version=version)
    if judged["retryable"]:
        attempts = request["attempts"] + 1
        if attempts >= MAX_ATTEMPTS:
            return _finish(request, "gagal", [], f"penilai tidak tersedia setelah {attempts} percobaan: {judged.get('reason')}", registry_version=version, attempts=attempts)
        return requests_store.update(request["id"], status="menunggu_penilai", attempts=attempts, report={**request.get("report", {}), "note": f"menunggu penilai: {judged.get('reason')}"})
    staged = skills_store.stage(candidate, source="proposed", origin="agent", proposed_by="agent", task_id=request.get("task_id"))
    if not staged["ok"]:
        return _finish(request, "gagal", staged["report"].get("errors", []), "gagal diajukan ke antrean pengguna", registry_version=version)
    if staged.get("unchanged"):
        registry.reject(name, version, "isi sama dengan skill terpasang")
        return _finish(request, "selesai", note="tidak berubah dari skill terpasang", registry_version=version)
    audit.record(f"skill:{name}", "admin", "asked", summary="lolos pipeline supervisor; menunggu persetujuan pengguna", detail={"version": version, "request": request["id"]}, actor="system")
    return requests_store.update(request["id"], status="menunggu_persetujuan", registry_version=version, report={**request.get("report", {}), "findings": [], "note": "menunggu persetujuan pengguna"})


def _wait(request: dict[str, Any], version: int, reason: Optional[str]) -> dict[str, Any]:
    attempts = request["attempts"] + 1
    if attempts >= MAX_ATTEMPTS:
        return _finish(request, "gagal", [], f"infrastruktur tidak tersedia setelah {attempts} percobaan: {reason}", registry_version=version, attempts=attempts)
    return requests_store.update(request["id"], status="menunggu_penilai", attempts=attempts, report={**request.get("report", {}), "note": f"menunggu: {reason}"}, registry_version=version)


def _process_tool_delete(request: dict[str, Any]) -> dict[str, Any]:
    name = request["name"]
    try:
        restored = registry.withdraw(name, actor="system")
    except registry.RegistryError:
        return _finish(request, "ditolak", note="tidak ada versi aktif untuk ditarik")
    note = f"versi aktif ditarik; v{restored['version']} aktif kembali" if restored else "versi aktif ditarik"
    return _finish(request, "selesai", note=note)


def _replace_tree(source: Path, target: Path) -> None:
    """Ganti ``target`` dengan salinan ``source``: salin dulu ke folder sementara, baru tukar; kegagalan menyalin tidak menghilangkan ``target`` (21.6-5, D1-29)."""
    token = uuid.uuid4().hex[:8]
    fresh, old = target.parent / f".swap-{token}", target.parent / f".old-{token}"
    try:
        shutil.copytree(source, fresh, symlinks=False)
        os.replace(target, old)
        os.replace(fresh, target)
    except BaseException:
        shutil.rmtree(fresh, ignore_errors=True)
        if old.exists() and not target.exists():
            os.replace(old, target)
        raise
    shutil.rmtree(old, ignore_errors=True)


def _fix_or_finish(request: dict[str, Any], candidate: Path, findings: list[str], note: str, version: int, ctx: dict[str, Any], *, fixable: bool = True) -> dict[str, Any]:
    """Kandidat ditolak: bila fixer tersedia dan putaran belum habis, perbaiki di salinan lalu jalankan pipeline LENGKAP dari awal (versi registry baru).

    Fixer tidak pernah dipercaya: hasilnya hanya kandidat baru. Rahasia, injeksi, dan tata letak yang rusak tidak diperbaiki (ditolak apa adanya).
    """
    fixer = ctx.get("fixer")
    rounds = int((request.get("report") or {}).get("fix_rounds", 0))
    blocked = (not fixable) or any(f.lower().startswith(UNFIXABLE_PREFIXES) for f in findings)
    if fixer is None or blocked or rounds >= MAX_FIX_ROUNDS:
        suffix = f" (setelah {rounds} putaran perbaikan)" if rounds else ""
        return _finish(request, "ditolak", findings, note + suffix, registry_version=version)
    manifest = gates.load_manifest(candidate)[0] or {}
    task = f"Perbaiki tool {request['name']} agar memenuhi spesifikasinya: {manifest.get('description', '')}"[:1500]
    try:
        fixed = fixer.fix(candidate, findings, task, subject=f"{request['name']} putaran {rounds + 1}")
    except Exception as exc:  # noqa: BLE001 - fixer tidak tersedia/batas/token: penolakan awal tetap benar
        logger.info("fixer tidak dipakai: %s", type(exc).__name__)
        return _finish(request, "ditolak", findings, note + " (fixer tidak tersedia)", registry_version=version)
    if not fixed.ok or fixed.unfixable or fixed.output_dir is None:
        reason = fixed.error or fixed.summary or "fixer tidak dapat memperbaiki"
        return _finish(request, "ditolak", [*findings, f"fixer: {reason}"][:MAX_FINDINGS], note + " (perbaikan otomatis gagal)", registry_version=version)
    try:
        _replace_tree(fixed.output_dir, candidate)
        shutil.rmtree(candidate.parent / "deps", ignore_errors=True)  # requirements bisa berubah: dependensi dibangun ulang
    finally:
        shutil.rmtree(fixed.output_dir, ignore_errors=True)
    report = {**(request.get("report") or {}), "fix_rounds": rounds + 1, "last_findings": findings[:MAX_FINDINGS]}
    audit.record(f"tool:{request['name']}", "admin", "asked", summary=f"putaran perbaikan {rounds + 1}: kandidat baru masuk pipeline penuh", detail={"request": request["id"], "from_version": version}, actor="system")
    refreshed = requests_store.update(request["id"], status="diproses", report=report, registry_version=None)
    return _process_tool(refreshed, ctx["judge"], ctx["container_gate"], ctx["tester"], ctx.get("builder"), fixer)


def _process_tool(request: dict[str, Any], judge: Any, container_gate: Any, tester: Any, builder: Any = None, fixer: Any = None) -> dict[str, Any]:
    """Kandidat tool: gerbang + kontainer -> tes agent -> penilai -> kasus independen -> menunggu persetujuan pengguna (tool belum dijalankan di 9.6a)."""
    name, folder = request["name"], request.get("folder")
    if not folder or not Path(folder).is_dir():
        return _finish(request, "gagal", note="calon folder tool hilang")
    if _owned_container(folder) is None:  # pipeline tool menulis dan menghapus di samping calon (deps, perbaikan)
        return _finish(request, "gagal", note="calon folder tool di luar folder permintaan")
    candidate = Path(folder)
    ctx = {"judge": judge, "container_gate": container_gate, "tester": tester, "builder": builder, "fixer": fixer}
    content_hash = skill_format.tree_hash(candidate)
    manifest = gates.load_manifest(candidate)[0] or {}
    try:
        row = registry.get_version(name, request["registry_version"]) if request.get("registry_version") else None
        if row is None or row["status"] != "kandidat" or row["content_hash"] != content_hash:
            row = registry.propose(name, "tool", content_hash, manifest, proposed_by="agent")
            requests_store.update(request["id"], registry_version=row["version"])
    except registry.RegistryError as exc:
        return _finish(request, "gagal", note=str(exc))
    version = row["version"]
    latest = {t["stage"]: t["passed"] for t in row["tests"]}
    static_and_container = [s for s in pipeline.REQUIRED_STAGES["tool"] if s.startswith(pipeline.STATIC_STAGE_PREFIX)]
    if not all(latest.get(stage) for stage in static_and_container):
        evaluated = pipeline.evaluate(name, version, candidate, "tool", container_gate=container_gate)
        if not evaluated["passed"] and not evaluated["retryable"]:
            return _fix_or_finish(request, candidate, _flatten(evaluated["report"]), "gerbang atau uji kontainer menolak; perbaiki lalu ajukan lagi", version, ctx)
        if evaluated["retryable"]:
            return _wait(request, version, "Docker tidak tersedia")
        latest = {t["stage"]: t["passed"] for t in registry.get_version(name, version)["tests"]}
    if not latest.get(pipeline.DEPS_STAGE):
        built = pipeline.deps_stage(name, version, candidate, builder=builder)
        if built["status"] == "ditolak":
            return _fix_or_finish(request, candidate, built.get("findings", []), "dependensi ditolak (lisensi, paket terlarang, atau versi tidak cocok)", version, ctx)
        if built["retryable"]:
            return _wait(request, version, "PyPI atau Docker tidak tersedia")
    if not latest.get(pipeline.FUNCTION_STAGE):
        tested = pipeline.function_tests_stage(name, version, candidate, tester=tester)
        if tested["status"] == "ditolak":
            return _fix_or_finish(request, candidate, tested.get("findings", []), "tes yang kamu tulis gagal; perbaiki kode atau tes", version, ctx)
        if tested["retryable"]:
            return _wait(request, version, "Docker tidak tersedia")
    if not latest.get(pipeline.JUDGE_STAGE) or not latest.get(pipeline.INDEPENDENT_STAGE):
        judged = pipeline.judge_stage(name, version, candidate, "tool", judge=judge, tester=tester)
        if judged["status"] == "ditolak":
            result = judged["result"]
            findings = judged.get("findings") or [*result.bugs_found, *result.reasons][:MAX_FINDINGS]
            return _fix_or_finish(request, candidate, findings, "penilai atau kasus uji independen menolak" + (" (indikasi injeksi)" if result.injection_detected else ""), version, ctx, fixable=not result.injection_detected)
        if judged["retryable"]:
            return _wait(request, version, judged.get("reason"))
    audit.record(f"tool:{name}", "admin", "asked", summary="lolos pipeline supervisor; menunggu persetujuan pengguna", detail={"version": version, "request": request["id"]}, actor="system")
    return requests_store.update(request["id"], status="menunggu_persetujuan", registry_version=version, report={**request.get("report", {}), "findings": [], "note": "menunggu persetujuan pengguna"})


def tool_link(name: str) -> Optional[dict[str, Any]]:
    """Permintaan tool yang menunggu persetujuan untuk ``name`` beserta versi kandidat registry-nya (hash cocok dengan folder), atau None."""
    for request in requests_store.waiting("tool"):
        if request["name"] == name and request["registry_version"]:
            row = registry.get_version(name, request["registry_version"])
            folder = request.get("folder")
            if row is not None and row["status"] == "kandidat" and folder and Path(folder).is_dir() and skill_format.tree_hash(Path(folder)) == row["content_hash"]:
                return {"request": request, "version": row["version"], "row": row}
    return None


def process_one(judge: Any = None, container_gate: Any = None, tester: Any = None, builder: Any = None, fixer: Any = None) -> Optional[dict[str, Any]]:
    """Proses satu permintaan tertua yang siap. Mengembalikan baris hasilnya atau None bila tidak ada."""
    request = requests_store.next_pending()
    if request is None:
        return None
    with full_speed.active():
        return _process_one(request, judge, container_gate, tester, builder, fixer)


def _process_one(request: dict[str, Any], judge: Any, container_gate: Any, tester: Any, builder: Any, fixer: Any) -> Optional[dict[str, Any]]:
    requests_store.update(request["id"], status="diproses")
    request = requests_store.get(request["id"])  # type: ignore[assignment]
    try:
        if request.get("item_kind") == "tool":
            if request["kind"] == "delete":
                return _process_tool_delete(request)
            return _process_tool(request, judge, container_gate, tester, builder, fixer)
        if request["kind"] == "delete":
            return _process_delete(request)
        return _process_authoring(request, judge, container_gate)
    except Exception as exc:  # noqa: BLE001 - satu permintaan buruk tidak boleh menghentikan worker
        logger.warning("permintaan skill %s gagal diproses: %s", request["id"], type(exc).__name__)
        return _finish(request, "gagal", note=f"galat internal: {type(exc).__name__}")


def link_for_proposal(name: str) -> Optional[dict[str, Any]]:
    """Permintaan yang menjadi sumber usulan pengguna ``name`` (status menunggu persetujuan, hash cocok), atau None."""
    proposal = skills_store.get_proposal(name)
    if proposal is None:
        return None
    for request in requests_store.waiting():
        if request["name"] == name and request["registry_version"]:
            row = registry.get_version(name, request["registry_version"])
            if row is not None and row["status"] == "kandidat" and row["content_hash"] == proposal["staged_hash"]:
                return {"request": request, "version": row["version"]}
    return None


class SkillWorker:
    def __init__(self, poll_seconds: float = POLL_SECONDS) -> None:
        self.poll_seconds = poll_seconds
        self.task: Optional[asyncio.Task] = None

    def start(self) -> None:
        loop = asyncio.get_running_loop()
        if self.task is not None and (self.task.done() or self.task.get_loop() is not loop):
            self.task = None  # sisa dari event loop lain (mis. lifespan berulang di tes)
        if self.task is None:
            try:
                requeued = requests_store.requeue_interrupted()
                if requeued:
                    logger.info("%d permintaan skill yang terputus dikembalikan ke antrean", requeued)
            except Exception as exc:  # noqa: BLE001 - gagal memulihkan tidak boleh mencegah worker berjalan
                logger.warning("pemulihan permintaan skill gagal: %s", type(exc).__name__)
            self.task = loop.create_task(self._loop())

    async def stop(self) -> None:
        task, self.task = self.task, None
        if task is not None and task.get_loop() is asyncio.get_running_loop():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def _loop(self) -> None:
        while True:
            try:
                handled = await asyncio.to_thread(lambda: process_one(fixer=default_fixer()))
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning("worker skill: %s", type(exc).__name__)
                handled = None
            await asyncio.sleep(1 if handled else self.poll_seconds)


def default_fixer() -> Any:
    """Fixer produksi (``LimitedFixer``); ``WORKS_FIXER=off`` mematikannya. Tes memanggil ``process_one`` tanpa fixer sehingga tidak pernah menyentuh Claude."""
    import os

    if (os.getenv("WORKS_FIXER") or "on").strip().lower() in {"off", "0", "false", "no"}:
        return None
    from supervisor import limits

    return limits.LimitedFixer()
