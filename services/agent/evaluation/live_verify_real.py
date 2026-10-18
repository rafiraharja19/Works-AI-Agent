"""Verifikasi LIVE dengan auth + database NYATA pada proyek/branch Supabase UJI (Phase 12). BELUM PERNAH DIJALANKAN.

Skrip ini sengaja TIDAK memakai `.env` produksi. Ia membaca kredensial proyek uji dari berkas env terpisah (`--env-file`) dan
MENOLAK berjalan bila URL-nya sama dengan proyek produksi (yang terbaca dari `.env` backend) atau bila berkas tidak lengkap.

Berkas env uji (contoh `test-branch.env`, jangan di-commit):
    SUPABASE_URL=https://<ref-branch>.supabase.co
    SUPABASE_SERVICE_ROLE_KEY=...
    SUPABASE_ANON_KEY=...
(GEMINI_API_KEY/TAVILY_API_KEY tetap dari `.env` biasa; hanya kunci Supabase yang ditimpa.)

Pra-syarat pada proyek uji: migrasi repo termasuk Phase 9/10 sudah diterapkan (`supabase db push` atau migrasi manual) dan
`supabase/tests/*.sql` sudah lulus di sana. Skrip membuat DUA pengguna uji lewat admin API, menjalankan skenario end-to-end lewat
`/api/chat/stream` dengan JWT nyata, memeriksa baris di database, lalu MENGHAPUS pengguna uji (cascade membersihkan data).

Pemakaian (dari Backend/ai):
    python evaluation/live_verify_real.py --env-file ../../../test-branch.env [--keep-users] [--out results/live-real.json]
    python evaluation/live_verify_real.py --env-file x.env --dry-run     # hanya cek guard + kelengkapan env, tanpa jaringan
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

AI_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

REQUIRED_KEYS = ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY")


def project_ref(url: str) -> str:
    host = urlparse(url or "").hostname or ""
    return host.split(".")[0]


def load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def production_ref() -> str:
    """Ref proyek produksi dari `.env` backend (tanpa mengimpor `main`, jadi tidak ada koneksi)."""

    from dotenv import dotenv_values

    env_path = AI_DIR.parents[1] / ".env"
    return project_ref(str(dotenv_values(env_path).get("SUPABASE_URL") or ""))


def validate_target(values: dict[str, str], prod_ref: str) -> list[str]:
    """Daftar masalah yang MENOLAK eksekusi (kosong = aman)."""

    problems = [f"kunci hilang: {k}" for k in REQUIRED_KEYS if not values.get(k)]
    ref = project_ref(values.get("SUPABASE_URL", ""))
    if not ref:
        problems.append("SUPABASE_URL tidak valid")
    if prod_ref and ref == prod_ref:
        problems.append("SUPABASE_URL adalah proyek PRODUKSI; jalankan hanya pada proyek/branch uji")
    if values.get("SUPABASE_SERVICE_ROLE_KEY", "") == values.get("SUPABASE_ANON_KEY", "x"):
        problems.append("service role key dan anon key identik (salah salin)")
    return problems


def _check(name: str, ok: bool, detail: str = "") -> dict:
    return {"check": name, "ok": bool(ok), "detail": detail}


def run(values: dict[str, str], out: Path, keep_users: bool) -> int:
    for key in REQUIRED_KEYS:
        os.environ[key] = values[key]  # harus sebelum `import main` (config membaca env saat impor)
    from supabase import create_client  # noqa: PLC0415

    import live_verify as lv  # noqa: PLC0415
    import main  # noqa: PLC0415
    from fastapi.testclient import TestClient  # noqa: PLC0415

    admin = create_client(values["SUPABASE_URL"], values["SUPABASE_SERVICE_ROLE_KEY"])
    tag = uuid.uuid4().hex[:8]
    users = {}
    for name in ("a", "b"):
        email = f"live-verify-{tag}-{name}@example.test"
        password = f"Lv!{uuid.uuid4().hex}"
        created = admin.auth.admin.create_user({"email": email, "password": password, "email_confirm": True})
        anon = create_client(values["SUPABASE_URL"], values["SUPABASE_ANON_KEY"])
        session = anon.auth.sign_in_with_password({"email": email, "password": password}).session
        users[name] = {"id": created.user.id, "token": session.access_token, "email": email}

    client = TestClient(main.app)
    report = {"date": time.strftime("%Y-%m-%d %H:%M:%S"), "target_ref": project_ref(values["SUPABASE_URL"]), "scenarios": {}}
    failed = 0

    def post(user: str, message: str, conversation_id: Optional[str] = None, protocol: str = "2") -> dict:
        data = {"message": message}
        if conversation_id:
            data["conversation_id"] = conversation_id
        os.environ["AI_CANARY_MODE"] = "all"
        response = client.post(
            "/api/chat/stream", data=data,
            headers={"Authorization": f"Bearer {users[user]['token']}", "X-Response-Protocol": protocol},
        )
        return {"http": response.status_code, "frames": lv.sse_frames(response.text)}

    def done(result: dict) -> dict:
        return lv.done_frame(result)

    scenarios = []

    def r1_persist_and_reload():
        result = post("a", "Bandingkan tiga paket internet dalam tabel: A Rp10.000 1GB, B Rp20.000 2GB, C Rp30.000 3GB, lalu beri rekomendasi.")
        d = done(result)
        conv = d.get("conversation_id")
        rows = admin.table("messages").select("role,content,artifacts,segments,response_protocol_version").eq("conversation_id", conv).order("created_at").execute().data or []
        bot = next((r for r in rows if r["role"] == "assistant"), {})
        streamed = [s["type"] for s in (d.get("segments") or [])]
        stored = [s.get("type") for s in (bot.get("segments") or [])]
        return [
            _check("http 200 + response_done", result["http"] == 200 and d.get("type") == "response_done"),
            _check("baris assistant versi 2 tersimpan", bot.get("response_protocol_version") == 2, str(bot.get("response_protocol_version"))),
            _check("urutan segmen tersimpan = yang di-stream", streamed == stored and bool(stored), f"{streamed} vs {stored}"),
            _check("dual-write: content tanpa tag + artifacts legacy", "<artifact" not in (bot.get("content") or "") and isinstance(bot.get("artifacts"), (list, type(None)))),
        ], conv

    def r2_memory_flow(conv_a):
        result = post("a", "Mulai sekarang jawab selalu singkat dan formal.", conversation_id=conv_a)
        events = [f for f in result["frames"] if f.get("type") == "preference_saved"]
        prefs = admin.table("account_preferences").select("preference_key,preference_value,version,source_conversation_id,source_message_id").eq("user_id", users["a"]["id"]).execute().data or []
        keys = {p["preference_key"]: p for p in prefs}
        checks = [
            _check("event preference_saved dikirim", bool(events), str([e.get("key") for e in events])),
            _check("baris tersimpan dengan provenance milik user", bool(prefs) and all(p.get("source_conversation_id") == conv_a for p in prefs), str(list(keys))),
        ]
        # percakapan BARU akun yang sama: preferensi dipakai (blok prompt) -> dipastikan lewat API memory
        listing = client.get("/api/memory/preferences", headers={"Authorization": f"Bearer {users['a']['token']}"})
        checks.append(_check("GET /api/memory/preferences milik A terlihat", listing.status_code == 200 and bool(listing.json().get("preferences")), str(listing.status_code)))
        # isolasi: user B tidak melihat preferensi A lewat API
        other = client.get("/api/memory/preferences", headers={"Authorization": f"Bearer {users['b']['token']}"})
        checks.append(_check("user B tidak melihat preferensi A (API)", other.status_code == 200 and other.json().get("preferences") == [], other.text[:120]))
        # Undo mengembalikan/menghapus
        if events:
            e = events[0]
            undo = client.post(f"/api/memory/preferences/{e['key']}/undo", json={"expected_version": e["version"], "previous_value": e.get("previous_value")}, headers={"Authorization": f"Bearer {users['a']['token']}"})
            checks.append(_check("Undo berhasil", undo.status_code == 200, undo.text[:120]))
        # provenance lintas user ditolak: A mencoba PUT dengan sumber milik B tidak tersedia lewat API (sumber hanya internal);
        # cek langsung: klien anon B mencoba membaca baris A lewat PostgREST dengan JWT B (RLS)
        anon_b = create_client(values["SUPABASE_URL"], values["SUPABASE_ANON_KEY"])
        anon_b.postgrest.auth(users["b"]["token"])
        seen = anon_b.table("account_preferences").select("id").execute().data or []
        checks.append(_check("RLS PostgREST: B tidak melihat baris A", seen == [], f"{len(seen)} baris"))
        return checks

    def r3_conversation_isolation(conv_a):
        anon_b = create_client(values["SUPABASE_URL"], values["SUPABASE_ANON_KEY"])
        anon_b.postgrest.auth(users["b"]["token"])
        convs = anon_b.table("conversations").select("id").eq("id", conv_a).execute().data or []
        msgs = anon_b.table("messages").select("id").eq("conversation_id", conv_a).execute().data or []
        blocked = post("b", "lanjutkan", conversation_id=conv_a)
        return [
            _check("RLS: B tidak melihat percakapan/pesan A", not convs and not msgs, f"conv={len(convs)} msgs={len(msgs)}"),
            _check("API menolak B memakai percakapan A (404)", blocked["http"] == 404, str(blocked["http"])),
        ]

    conv_id = None
    try:
        for key, fn in (("R1 simpan+reload v2", "r1"), ("R2 memory lintas chat + isolasi + Undo", "r2"), ("R3 isolasi percakapan", "r3")):
            try:
                if fn == "r1":
                    checks, conv_id = r1_persist_and_reload()
                elif fn == "r2":
                    checks = r2_memory_flow(conv_id)
                else:
                    checks = r3_conversation_isolation(conv_id)
            except Exception as exc:  # noqa: BLE001
                checks = [_check("skenario berjalan", False, f"{type(exc).__name__}: {exc}")]
            report["scenarios"][key] = {"checks": checks}
            bad = [c for c in checks if not c["ok"]]
            failed += 1 if bad else 0
            print(f"[{key}] {'PASS' if not bad else 'FAIL'}")
            for c in checks:
                print(f"    {'ok ' if c['ok'] else 'XX '} {c['check']}" + ("" if c["ok"] else f" -> {c['detail'][:160]}"))
    finally:
        if not keep_users:
            for u in users.values():
                try:
                    admin.auth.admin.delete_user(u["id"])
                except Exception as exc:  # noqa: BLE001
                    print(f"peringatan: gagal menghapus pengguna uji {u['email']}: {exc}")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nRingkasan: {3 - failed}/3 skenario lulus. Laporan: {out}")
    return 0 if failed == 0 else 1


def main_cli(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--env-file", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "results" / "live-real.json")
    parser.add_argument("--keep-users", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if not args.env_file.exists():
        print(f"Berkas env uji tidak ditemukan: {args.env_file}")
        return 2
    values = load_env_file(args.env_file)
    problems = validate_target(values, production_ref())
    if problems:
        print("DITOLAK:\n - " + "\n - ".join(problems))
        return 2
    print(f"Target uji: {project_ref(values['SUPABASE_URL'])} (bukan produksi)")
    if args.dry_run:
        print("dry-run: guard dan kelengkapan env OK; tidak ada koneksi dibuat.")
        return 0
    sys.stdout.reconfigure(encoding="utf-8")
    return run(values, args.out, args.keep_users)


if __name__ == "__main__":
    raise SystemExit(main_cli())
