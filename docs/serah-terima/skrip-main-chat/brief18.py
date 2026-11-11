import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
R = "docs/design/rencana-14b-21.md"
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"
ui = "- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).\n"
b97 = f"""Kerjakan sub-phase **9.7 Data tema kode dan mesin penyorot Shiki (14b.21f-1), TAHAP UKUR SAJA**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.1–9.6). Baca:
- `CLAUDE.md`;
- `{R}`: bagian **9.7** di §11, §3–§7, dan §12 nomor 3 (keputusan pemilik 2026-11-11);
- "Aturan kerja tiap sub-phase" di `{M}`;
- mockup `appearance-kode` (daftar tema di pop), `appearance-tema-terang`, `appearance-tema-gelap` di `docs/design/mockup-14b.html` dan `docs/design/mockup-14b-spec/settings.md`;
- `apps/ui/src/components/prism-light.ts` dan `apps/ui/src/lib/appearance.ts`.

**Tugas sesi ini (berhenti sesudahnya):**
1. Pasang `shiki` (versi stabil terbaru, terpin) di `apps/ui/package.json`. Pengecualian dependensi ini sudah disetujui (K-h = A).
2. Verifikasi nama tema `pierre-*` dan 32 nama tema di rencana ada di versi yang dipasang. Catat yang tidak ada.
3. Ukur dan catat (gzip, KB), terpisah:
   - mesin Shiki inti (core + engine regex/oniguruma yang dipakai, termasuk wasm bila ada);
   - tiap tema (32 baris);
   - tiap grammar bahasa yang dipakai Works sekarang (dari `prism-light.ts`);
   - total chunk awal yang bertambah bila tema dimuat malas per mode (satu tema terang + satu gelap);
   - perbandingan dengan ukuran Prism sekarang.
   Ukur dengan build produksi `apps/ui` (`vite build` + analisis chunk, mis. `gzip -c | wc -c` per chunk), bukan perkiraan.
4. Tulis angka ke `docs/status/uji-14b/p9-7/ukuran-shiki.md` (tabel + perintah pengukuran).
5. Commit `package.json`, lockfile, dan dokumen angka. Push, buka PR ke `main` berjudul "14b 9.7a: ukur Shiki (BERHENTI: batas pemilik)", dengan tabel angka di bagian **Status**.
6. **BERHENTI.** Jangan menulis `lib/code-themes.ts`, `lib/code-highlight.ts`, atau mengganti Prism sebelum pemilik menetapkan batas ukuran. Lapor angka ke main chat.

**Uji:**
{ui}- Build produksi `apps/ui` sukses.

**Titik berhenti:** setelah langkah 6; atau nama `pierre-*` tidak ada; atau `shiki` butuh skrip pasang / dependensi asli. Berhenti dan lapor ke main chat.
"""
b107 = f"""Kerjakan sub-phase **10.7 Tes 20.3 (profil subagen)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P10 10.7 di `{M}` dan "Aturan kerja tiap sub-phase";
- `docs/uji-kapabilitas.md` baris **C19-20, C19-22 s.d. C19-28** (kasus yang belum ☑);
- `docs/design/audit-ekosistem-2.md` (tahap B/C 20.3);
- kode: `services/agent/subagents.py` (`_profile_guard`), `store/subagents.py`, `choose_models`, pane `apps/ui/src/components/settings/subagents-section.tsx`. Pakai `graphify query "subagent profile delegate guard choose_models"`.

**Tugas:**
1. Kasus **[C]** (C19-20, C19-22, C19-23, C19-24, C19-25): tulis tes otomatis backend, tanpa model sungguhan (model palsu yang memanggil tool sesuai skenario). C19-20 diuji untuk tiap profil bawaan: hanya tool dalam daftar profil yang boleh dipakai.
2. Kasus **[P]** (C19-26, C19-27, C19-28): siapkan tes otomatis sejauh mungkin (C19-26 lewat vitest/Electron dengan `WORKS_DATA_DIR` sementara), lalu tulis langkah uji manual untuk pemilik di `docs/status/uji-14b/p10-7/uji-manual.md`.
   - **C19-27 (keputusan pemilik 2026-11-11):** uji bahwa profil yang dipilih model tampil di baris delegasi ("Delegated to <profil> · <tugas>") dan dipakai saat menjalankan. **Jangan** membuat pemilih profil baru di kartu.
3. Perbarui kolom status `docs/uji-kapabilitas.md`: ☑ + tanggal + nama tes hanya untuk kasus yang lulus otomatis. Kasus [P] tetap ☐ dengan rujukan ke berkas uji manual.
4. Bila sebuah tes membuktikan bug produk (mis. tool di luar profil lolos, profil pemilik tertimpa), **jangan perbaiki diam-diam**: tulis tes merah, berhenti, dan lapor.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (sekali saja), dengan angka.
{ui}- `test_docs_sync` lulus.

**Selesai bila:** semua kasus [C] punya tes yang lulus; langkah uji manual [P] tertulis; tabel uji diperbarui.

**Titik berhenti (berhenti dan lapor ke main chat):** bug produk ditemukan; butuh migrasi; butuh UI baru; lebih dari 8 berkas.
"""
items = [
 ("p9-7-ukur-shiki", "14b 9.7a Ukur Shiki (berhenti: batas pemilik)", "fase-14b-p9-7-shiki", "P9 jalur A", b97,
  "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.6, 9.12, 9.13 sudah merge. 9.7 mengganti penyorot Prism dengan Shiki (32 tema), tetapi pemilik memutuskan ukuran paket diukur dulu dan batas ditetapkan pemilik. Sesi ini hanya mengukur, lalu berhenti. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."),
 ("p10-7-tes-20-3", "14b 10.7 Tes 20.3 profil subagen", "fase-14b-p10-7-tes-20-3", "P10", b107,
  "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog non-UI. Fase 20.3 (profil subagen, 30 profil bawaan, penjaga tool, usulan profil) sudah terbit di 1.9.6–1.9.7, tetapi kasus uji C19-20 dan C19-22..28 di `docs/uji-kapabilitas.md` belum dites. 10.7 menulis tesnya. Pemilik memutuskan C19-27 diuji tanpa pemilih profil baru. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."),
]
for n, t, b, bt, bd, lt in items:
    open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, b, "Sonnet 5.5", "medium", bt, bd, lt))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p10-5b-celah-deteksi](p10-5b-celah-deteksi.md)"
i = s.index(a); j = s.index("\n", i) + 1
s = s[:j] + "".join(f"| 2026-11-11 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n" for n, t, *_ in items) + s[j:]
assert "## Penugasan (153)" in s
s = s.replace("## Penugasan (153)", "## Penugasan (155)")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
