"""Registry supervisor (Fase 9.2): versi, hash, manifest, status, dan riwayat tes untuk skill/tool yang dibuat agent.

Aturan:

* Status: ``kandidat`` -> ``aktif`` | ``ditolak``; ``aktif`` -> ``diganti`` (versi baru aktif) | ``ditarik``. Satu versi aktif per nama (indeks unik).
* **Kandidat tidak terlihat oleh agent.** ``agent_view()`` hanya memuat versi ``aktif``.
* Agent hanya boleh ``propose``. ``record_test``, ``activate``, ``reject``, ``withdraw`` ditolak (``RegistryForbidden``) bila dipanggil dari dalam
  tugas agent (``run_context.current().task_id`` terisi), sebagai pengaman kedua di samping batas impor (``test_supervisor_registry``): tidak ada
  tool agent yang mengimpor modul ini kecuali ``propose`` lewat jalur yang disetujui di fase 9.5/9.6.
* ``activate`` hanya bila ada tes tercatat dan SEMUA lulus; ``withdraw`` memulihkan versi ``diganti`` terbaru (rollback).
* Setiap perubahan masuk ``audit_log`` (``registry:<nama>``).
"""

from __future__ import annotations

import json
import re
from typing import Any, Iterable, Optional

import run_context
from store import audit, db

NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}\Z")
HASH_RE = re.compile(r"^[0-9a-f]{64}\Z")
KINDS = ("skill", "tool")
MAX_TEST_DETAIL_CHARS = 1500
MAX_TESTS = 50


class RegistryError(ValueError):
    """Permintaan tidak valid atau transisi status yang tidak diizinkan."""


class RegistryForbidden(PermissionError):
    """Dipanggil dari dalam tugas agent: agent tidak boleh mengubah registry."""


def _guard_not_agent() -> None:
    if run_context.current().task_id is not None:
        raise RegistryForbidden("Agent tidak boleh mengubah registry; hanya supervisor atau pengguna.")


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key in ("manifest", "tests"):
        value = row.get(key)
        row[key] = json.loads(value) if isinstance(value, str) else value
    return row


def _audit(name: str, decision: str, summary: str, detail: Optional[dict[str, Any]] = None, actor: str = "system") -> None:
    audit.record(f"registry:{name}", "admin", decision, summary=summary, detail=detail, actor=actor)


def get_version(name: str, version: int) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM registry_versions WHERE name = ? AND version = ?", (name, version)))


def versions(name: str) -> list[dict[str, Any]]:
    return [_decode(r) for r in db.rows("SELECT * FROM registry_versions WHERE name = ? ORDER BY version", (name,))]  # type: ignore[misc]


def active(name: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM registry_versions WHERE name = ? AND status = 'aktif'", (name,)))


def propose(name: str, kind: str, content_hash: str, manifest: Optional[dict[str, Any]] = None, *, proposed_by: str = "agent") -> dict[str, Any]:
    """Daftarkan versi baru sebagai ``kandidat`` (belum terlihat agent, belum aktif). Satu-satunya operasi yang boleh dari agent."""
    if not NAME_RE.match(name or ""):
        raise RegistryError("the name must use lowercase letters, digits, or hyphens, at most 64 characters")
    if kind not in KINDS:
        raise RegistryError("kind must be skill or tool")
    if not HASH_RE.match(content_hash or ""):
        raise RegistryError("content_hash must be a hexadecimal SHA-256")
    if proposed_by not in ("agent", "user", "system"):
        raise RegistryError("proposed_by is not valid")
    manifest_json = json.dumps(manifest or {}, ensure_ascii=False, sort_keys=True)
    if len(manifest_json) > 20_000:
        raise RegistryError("the manifest is too large")
    with db.transaction():
        existing = db.row("SELECT kind FROM registry_items WHERE name = ?", (name,))
        if existing is not None and existing["kind"] != kind:
            raise RegistryError(f"{name} is already registered as {existing['kind']}")
        if existing is None:
            db.execute("INSERT INTO registry_items (name, kind) VALUES (?, ?)", (name, kind))
        duplicate = db.row("SELECT version FROM registry_versions WHERE name = ? AND content_hash = ? AND status IN ('kandidat', 'aktif')", (name, content_hash))
        if duplicate is not None:
            raise RegistryError(f"the same content is already version {duplicate['version']}")
        version = int(db.scalar("SELECT COALESCE(MAX(version), 0) FROM registry_versions WHERE name = ?", (name,))) + 1
        db.execute(
            "INSERT INTO registry_versions (name, version, content_hash, manifest, status, proposed_by) VALUES (?, ?, ?, ?, 'kandidat', ?)",
            (name, version, content_hash, manifest_json, proposed_by),
        )
    _audit(name, "asked", f"usulan {kind} {name} v{version}", {"hash": content_hash[:16], "proposed_by": proposed_by}, actor="agent" if proposed_by == "agent" else "system")
    return get_version(name, version)  # type: ignore[return-value]


def record_test(name: str, version: int, stage: str, passed: bool, detail: str = "") -> dict[str, Any]:
    _guard_not_agent()
    row = get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise RegistryError("only a candidate can receive test results")
    if not stage or len(stage) > 40:
        raise RegistryError("the test stage name is not valid")
    tests = row["tests"]
    if len(tests) >= MAX_TESTS:
        raise RegistryError("too many test records")
    tests.append({"stage": stage, "passed": bool(passed), "detail": (detail or "")[:MAX_TEST_DETAIL_CHARS], "at": db.now_iso()})
    db.execute("UPDATE registry_versions SET tests = ? WHERE name = ? AND version = ?", (json.dumps(tests, ensure_ascii=False), name, version))
    return get_version(name, version)  # type: ignore[return-value]


def reject(name: str, version: int, reason: str = "", *, actor: str = "system") -> dict[str, Any]:
    _guard_not_agent()
    row = get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise RegistryError("only a candidate can be rejected")
    db.execute("UPDATE registry_versions SET status = 'ditolak', decided_at = ? WHERE name = ? AND version = ?", (db.now_iso(), name, version))
    _audit(name, "denied", f"tolak {name} v{version}", {"reason": reason[:300]}, actor=actor)
    return get_version(name, version)  # type: ignore[return-value]


def activate(name: str, version: int, *, actor: str = "system", required_stages: Optional[Iterable[str]] = None) -> dict[str, Any]:
    """Aktifkan kandidat yang SEMUA tesnya lulus (dan ada minimal satu tes). Versi aktif sebelumnya menjadi ``diganti``.

    ``required_stages``: tahap yang HARUS ada dan lulus (hasil terbaru); pipeline mengisinya supaya vonis penilai saja tidak cukup dan
    tidak pernah menggantikan gerbang deterministik.
    """
    _guard_not_agent()
    if actor not in ("system", "user"):
        raise RegistryError("only the supervisor or the user can activate")
    row = get_version(name, version)
    if row is None or row["status"] != "kandidat":
        raise RegistryError("only a candidate can be activated")
    if not row["tests"]:
        raise RegistryError("there are no test results yet")
    latest: dict[str, bool] = {}
    for test in row["tests"]:  # hasil terbaru per tahap yang menentukan (tahap yang gagal karena infrastruktur boleh diulang)
        latest[test["stage"]] = test["passed"]
    missing = [stage for stage in (required_stages or ()) if stage not in latest]
    if missing:
        raise RegistryError("required stages are missing: " + ", ".join(missing))
    failed = [stage for stage, passed in latest.items() if not passed]
    if failed:
        raise RegistryError("some tests failed: " + ", ".join(failed))
    now = db.now_iso()
    with db.transaction():
        db.execute("UPDATE registry_versions SET status = 'diganti', decided_at = ? WHERE name = ? AND status = 'aktif'", (now, name))
        db.execute("UPDATE registry_versions SET status = 'aktif', decided_at = ? WHERE name = ? AND version = ?", (now, name, version))
    _audit(name, "approved", f"aktifkan {name} v{version}", {"hash": row["content_hash"][:16], "tests": [t["stage"] for t in row["tests"]]}, actor=actor)
    return get_version(name, version)  # type: ignore[return-value]


def withdraw(name: str, *, actor: str = "user") -> Optional[dict[str, Any]]:
    """Tarik versi aktif; versi ``diganti`` terbaru dipulihkan menjadi aktif (rollback). Mengembalikan versi yang dipulihkan atau None."""
    _guard_not_agent()
    current = active(name)
    if current is None:
        raise RegistryError("there is no active version")
    now = db.now_iso()
    with db.transaction():
        db.execute("UPDATE registry_versions SET status = 'ditarik', decided_at = ? WHERE name = ? AND version = ?", (now, name, current["version"]))
        previous = db.row("SELECT version FROM registry_versions WHERE name = ? AND status = 'diganti' ORDER BY version DESC LIMIT 1", (name,))
        if previous is not None:
            db.execute("UPDATE registry_versions SET status = 'aktif', decided_at = ? WHERE name = ? AND version = ?", (now, name, previous["version"]))
    restored = get_version(name, previous["version"]) if previous is not None else None
    _audit(name, "denied", f"tarik {name} v{current['version']}", {"restored": restored["version"] if restored else None}, actor=actor)
    return restored


def agent_view() -> list[dict[str, Any]]:
    """Yang boleh dilihat agent: hanya versi aktif, tanpa riwayat tes dan tanpa kandidat."""
    rows = db.rows(
        "SELECT i.name, i.kind, v.version, v.content_hash, v.manifest FROM registry_items i JOIN registry_versions v ON v.name = i.name AND v.status = 'aktif' ORDER BY i.name"
    )
    return [{"name": r["name"], "kind": r["kind"], "version": r["version"], "hash": r["content_hash"][:16], "manifest": json.loads(r["manifest"])} for r in rows]


def list_all() -> list[dict[str, Any]]:
    """Tampilan pemilik: semua item dengan semua versi dan riwayat tesnya."""
    out = []
    for item in db.rows("SELECT name, kind, created_at FROM registry_items ORDER BY name"):
        out.append({**item, "versions": versions(item["name"])})
    return out
