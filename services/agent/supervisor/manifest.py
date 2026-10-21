"""Izin manifest tool (Fase 9.6a): ringkasan yang ditampilkan ke pengguna dan perbandingan antarversi.

Aturan keputusan pemilik: perluasan izin (domain jaringan, mount, env, CPU/memori) SELALU butuh persetujuan baru; tool tidak memberi dirinya izin.
Selama 9.6 setiap versi tetap butuh persetujuan pengguna; ``widens`` dipakai kelak untuk mengizinkan aktivasi otomatis versi yang tidak melebar.
"""

from __future__ import annotations

from typing import Any, Optional

LIMIT_KEYS = ("cpu", "memory_mb", "timeout_seconds")
DEFAULT_LIMITS = {"cpu": 0.5, "memory_mb": 128, "timeout_seconds": 30}


def _norm(manifest: Optional[dict[str, Any]]) -> dict[str, Any]:
    manifest = manifest or {}
    mounts = {(m.get("path"), m.get("access")) for m in manifest.get("mounts", []) if isinstance(m, dict)}
    return {
        "network": sorted({str(h).lower() for h in manifest.get("network", [])}),
        "mounts": sorted(mounts, key=lambda item: (str(item[0]), str(item[1]))),
        "env": sorted({str(e) for e in manifest.get("env", [])}),
        **{key: manifest.get(key, DEFAULT_LIMITS[key]) for key in LIMIT_KEYS},
    }


def summary(manifest: Optional[dict[str, Any]]) -> dict[str, Any]:
    """Izin yang diminta, dalam bentuk datar untuk UI/persetujuan."""
    data = _norm(manifest)
    return {
        "network": data["network"],
        "mounts": [{"path": path, "access": access} for path, access in data["mounts"]],
        "env": data["env"],
        "limits": {key: data[key] for key in LIMIT_KEYS},
        "functions": [f.get("name") for f in (manifest or {}).get("functions", []) if isinstance(f, dict)],
    }


def diff(old: Optional[dict[str, Any]], new: Optional[dict[str, Any]]) -> dict[str, Any]:
    """Perbedaan izin ``new`` terhadap ``old`` (``old`` None = tool baru: semuanya dianggap tambahan)."""
    a, b = _norm(old), _norm(new)
    added_mounts = [m for m in b["mounts"] if m not in a["mounts"]]
    # ro -> rw pada path yang sama dihitung sebagai penambahan (pasangan (path, access) berbeda masuk added_mounts)
    limits_up = {key: {"from": a[key], "to": b[key]} for key in LIMIT_KEYS if old is not None and b[key] > a[key]}
    result = {
        "network_added": [h for h in b["network"] if h not in a["network"]],
        "network_removed": [h for h in a["network"] if h not in b["network"]],
        "mounts_added": [{"path": p, "access": x} for p, x in added_mounts],
        "mounts_removed": [{"path": p, "access": x} for p, x in a["mounts"] if (p, x) not in b["mounts"]],
        "env_added": [e for e in b["env"] if e not in a["env"]],
        "limits_increased": limits_up,
        "is_new": old is None,
    }
    result["widens"] = bool(result["network_added"] or result["mounts_added"] or result["env_added"] or limits_up or old is None)
    result["has_rw_mount"] = any(access == "rw" for _path, access in b["mounts"])
    return result
