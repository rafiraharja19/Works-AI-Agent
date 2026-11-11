import sys
root = sys.argv[1]
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"

def rules(model, push_note="Pemilik mengizinkan commit, push, dan PR untuk branch ini."):
    return f"""**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude {model} <noreply@anthropic.com>`. {push_note}
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.
"""

def doc(name, title, branch, model, effort, batch, body, latar):
    mid = {"Sonnet 5.5": "claude-sonnet-5-5", "Haiku 5.5": "claude-haiku-5-5"}[model]
    return f"""# {title}

- Nama sesi: `{name}`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: {mid} / {effort}
- Konteks: fresh
- Branch: `{branch}`
- Batch: {batch}
- PR: (belum)

## Brief

{body}
{rules(model)}
## Latar (background)

{latar}

## Catatan main chat
"""

b90 = f"""Kerjakan sub-phase **9.0 Dokumen P9** (hanya dokumen, tanpa kode).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P9 dan "Aturan kerja tiap sub-phase" di `{M}`; keputusan K7 dan K14 di dokumen yang sama;
- PR 211 (`gh pr view 211`, branch `fase-14b-rencana-pra-eksekusi`): `docs/design/rencana-14b-17.md` (rencana 17a–17l);
- mockup 0.4 (Appearance + Notifications): `docs/status/uji-14b/p0-4/` dan seksi terkait di `docs/design/mockup-14b-spec/`;
- format brief contoh: `docs/status/penugasan/p8-2e-automations.md`.

**Tugas:**
1. Salin rencana 17a–17l dari PR 211 ke main sebagai `docs/design/rencana-14b-21.md` (14b.21a–l), dengan penyesuaian:
   - 17j dibuang (duplikat 14b.12f), dengan satu baris catatan;
   - 17k mengikuti K14 (Notifications);
   - `lib/code-surface.ts` diberi nama lain karena bentrok dengan berkas yang sudah ada (cek `apps/ui/src/lib/`); catat nama barunya.
2. Pecah tiap butir menjadi usulan sub-phase 9.1 … 9.n di dokumen yang sama: tiap butir memuat berkas, acuan mockup (seksi/keadaan), logika, uji (termasuk Electron bila UI), kriteria selesai, titik berhenti, model usulan (Sonnet medium; Haiku medium untuk butir mekanis), dan urutan/bergantungan (berkas yang sama = berurutan).
3. Tandai butir yang tidak digambar mockup 0.4 sebagai "butuh keputusan pemilik" (jangan memutuskan sendiri).
4. Jangan menutup PR 211; main chat menutupnya setelah pemilik menyetujui pecahan.

**Uji:** `cd services/agent && .venv/Scripts/python.exe -m unittest test_docs_sync` (atau venv utama) lulus.

**Selesai bila:** PR dokumen berisi `rencana-14b-21.md` dengan pecahan 9.1 … 9.n siap ditinjau main chat.

**Titik berhenti:** isi PR 211 bertentangan dengan mockup 0.4 atau K7/K14 → catat di dokumen dan lapor; jangan mengubah keputusan lama.
"""

b101 = f"""Kerjakan sub-phase **10.1 Taint per giliran (15.7c)** di backend (`services/agent`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P10 (10.1) dan "Aturan kerja tiap sub-phase" di `{M}`;
- rencana 15.7 di PR 42 (`gh pr view 42`; branch `plan-15-7-browser-cdp`, `git show origin/plan-15-7-browser-cdp:docs/PLAN.md`, cari 15.7);
- kode izin yang ada: cari dengan `graphify query "permission approval smart approval auto mode"` dan `zvec_grep_search` (root repo) untuk "auto mode approval", "browser tool", "web fetch".

**Logika (acuan §10.1):**
- Konten dari browser/web (hasil tool browser, web fetch, web search) menandai giliran berjalan sebagai "tainted".
- Pada giliran tainted, aksi tulis/exec/kirim (tulis berkas, perintah shell, `execute_code`, kirim pesan/email, aksi kanal) selalu meminta izin lewat kartu persetujuan yang ada, termasuk di mode Auto dan izin yang biasanya lolos otomatis.
- Taint berlaku per giliran (reset di giliran pengguna berikutnya). Catat ke audit aksi.
- Tanpa migrasi: simpan status taint di state giliran yang sudah ada.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes baru: injeksi dari halaman (hasil browser berisi perintah) → aksi tulis/exec/kirim meminta izin di mode Auto; giliran tanpa konten web tetap seperti semula; taint reset di giliran berikutnya. Tes mutasi: matikan penanda taint → tes gagal.

**Selesai bila:** tes hijau, termasuk tes injeksi.

**Titik berhenti (berhenti dan lapor ke main chat):**
- butuh migrasi;
- perubahan mengubah perilaku izin di luar giliran tainted;
- desain 15.7c di PR 42 bertentangan dengan kode sekarang (keputusan keamanan = pemilik);
- lebih dari 8 berkas.
"""

b106 = f"""Kerjakan sub-phase **10.6 Bersih berkas sementara (21.7)** di backend (`services/agent`), dengan kartu persetujuan yang ada di UI.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P10 (10.6) dan "Aturan kerja tiap sub-phase" di `{M}`;
- `docs/design/rencana-perbaikan-fase-21.md` §21.7 dan `docs/design/audit-ulang-21-7-21-8.md` (konteks berkas sementara);
- kode checkpoint/rollback dan kartu persetujuan yang ada (cari dengan `graphify query "checkpoint approval card execute_code run_skill_script"`).

**Logika (acuan §10.6):**
1. Aturan prompt: berkas sementara ditulis di folder scratch.
2. Heuristik deteksi berkas sementara (pola nama, lokasi, dibuat pada giliran/tugas ini).
3. Di akhir tugas: kartu persetujuan hapus (memakai kartu izin yang ada, gaya 7.3) + checkpoint sebelum menghapus, sehingga bisa dipulihkan.
4. Pindai cwd juga untuk `execute_code` dan `run_skill_script`.
- Tidak pernah menghapus tanpa persetujuan; berkas pengguna yang sudah ada sebelum tugas tidak pernah masuk daftar.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes baru: deteksi (positif dan negatif, termasuk berkas pengguna lama bernama mirip), kartu muncul di akhir tugas, setuju → terhapus + checkpoint bisa dipulihkan, tolak → tetap ada, cwd `execute_code`/`run_skill_script` dipindai.
- Bila UI kartu diubah: `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree).

**Selesai bila:** tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- butuh migrasi;
- butuh tampilan kartu baru yang tidak digambar mockup (keputusan visual = pemilik);
- lebih dari 8 berkas.
"""

L = "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b perbaikan pasca-audit. Gelombang 5 (P7, P8 Settings) selesai. {x} Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."
items = [
    ("p9-0-dokumen", "14b 9.0 Dokumen P9 (Appearance + Notifications)", "fase-14b-p9-0-dokumen", "Haiku 5.5", "medium", "P9", b90, L.format(x="P9 = Appearance dan Notifications (dari PR 211, 14b.21, K7). Sub-phase ini hanya memindah dan memecah rencana; main chat meninjau pecahannya sebelum ada implementasi.")),
    ("p10-1-taint", "14b 10.1 Taint per giliran (15.7c)", "fase-14b-p10-1-taint", "Sonnet 5.5", "medium", "P10 (paralel P9)", b101, L.format(x="P10 = backlog non-UI. 10.1 menandai giliran yang memuat konten web sebagai tainted sehingga aksi berisiko selalu meminta izin. 10.2–10.5 (batas browser, kartu download/submit, banner, uji serangan) menyusul berurutan.")),
    ("p10-6-bersih-berkas", "14b 10.6 Bersih berkas sementara (21.7)", "fase-14b-p10-6-bersih-berkas", "Sonnet 5.5", "medium", "P10 (paralel P9)", b106, L.format(x="P10 = backlog non-UI. 10.6 membersihkan berkas sementara buatan agen di akhir tugas lewat kartu persetujuan + checkpoint. Paralel dengan 10.1 (berkas berbeda).")),
]
for n, t, b, m, e, bt, body, lt in items:
    open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, b, m, e, bt, body, lt))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-10 | [r1-ruang-bawah](r1-ruang-bawah.md)"
i = s.index(a); j = s.index("\n", i) + 1
mid = {"Sonnet 5.5": "claude-sonnet-5-5", "Haiku 5.5": "claude-haiku-5-5"}
s = s[:j] + "".join(f"| 2026-11-11 | [{n}]({n}.md) | {t} | {mid[m]} | {e} | — | — |\n" for n, t, b, m, e, *_ in items) + s[j:]
assert "## Penugasan (135)" in s
s = s.replace("## Penugasan (135)", "## Penugasan (138)")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
