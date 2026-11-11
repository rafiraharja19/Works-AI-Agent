# 14b 9.7a Ukur Shiki (berhenti: batas pemilik)

- Nama sesi: `p9-7-ukur-shiki`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-7-shiki`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.7 Data tema kode dan mesin penyorot Shiki (14b.21f-1), TAHAP UKUR SAJA**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.1–9.6). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.7** di §11, §3–§7, dan §12 nomor 3 (keputusan pemilik 2026-11-11);
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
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
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- Build produksi `apps/ui` sukses.

**Titik berhenti:** setelah langkah 6; atau nama `pierre-*` tidak ada; atau `shiki` butuh skrip pasang / dependensi asli. Berhenti dan lapor ke main chat.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.6, 9.12, 9.13 sudah merge. 9.7 mengganti penyorot Prism dengan Shiki (32 tema), tetapi pemilik memutuskan ukuran paket diukur dulu dan batas ditetapkan pemilik. Sesi ini hanya mengukur, lalu berhenti. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-11 (keputusan pemilik setelah PR 417)

Batas chunk awal ≤ 70 KB gzip, engine JS, tema dan grammar malas; Prism dihapus setelah 9.9. `pierre-*` dihapus dari daftar (30 tema, tanpa `@pierre/theme`). Sesi melanjutkan 9.7 penuh di PR 417.
