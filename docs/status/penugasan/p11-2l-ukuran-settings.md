# p11-2l-ukuran-settings

- **Judul:** 14b 11.2l Ukuran modal Settings Small/Medium/Big
- **Branch:** `fase-14b-p11-2l-ukuran-settings`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md), keputusan P9)

## Brief

Keputusan pemilik P9 (2026-11-14): modal Settings sekarang tetap 900×600 (`apps/ui/src/routes/settings.tsx:106`, `h-[min(600px,calc(100vh-32px))] w-[min(900px,calc(100vw-32px))]`). Tambahkan pilihan ukuran:

| Pilihan | Ukuran |
|---|---|
| Small | 760 × 520 |
| Medium | 900 × 600 (bawaan, sama dengan sekarang) |
| Big | 1100 × 760 |

Semua ukuran tetap menyusut bila jendela lebih kecil (`min(…, 100vw − 32px)` / `min(…, 100vh − 32px)`). Kontrolnya ada di Settings › Appearance › General: baris **"Settings size"** dengan segmented **Small / Medium / Big**, ditaruh tepat di bawah "Transcript width", dengan pola baris yang sama (`Row` dari `@/components/kit`, segmented varian yang dipakai baris lain).

Kerjakan:
1. `lib/appearance.ts`:
   - tambah field `settingsSize: { attr: "data-settings-size", values: ["medium", "small", "large"] }` (nilai pertama = bawaan, tanpa atribut);
   - samakan di `public/theme-init.js` (paritas dijaga `appearance.test.ts`).
2. `styles.css`: token `--settings-w`/`--settings-h` (bawaan 900/600) ditimpa untuk `[data-settings-size="small"|"large"]`.
3. `routes/settings.tsx` memakai token itu, misalnya `w-[min(var(--settings-w),calc(100vw-32px))]`. Mode mobile (`max-md`) tidak berubah.
4. `appearance-section.tsx`: baris baru. Deskripsi di bawah label, ikut pola baris lain: "Settings window: 760 × 520, 900 × 600 or 1100 × 760 px." Teks lain adalah pilihan visual: usulkan, lalu tanya main chat.
5. Uji:
   - vitest: paritas `theme-init`, nilai tak dikenal jatuh ke bawaan, atribut terpasang;
   - Electron 1280 dan 1712, terang+gelap: tiga ukuran terukur benar, Big menyusut di 1280×800;
   - PNG.
6. Laporan `docs/status/uji-14b/p11-2l/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `lib/appearance.ts`, `public/theme-init.js`, `styles.css` (token saja), `routes/settings.tsx` (ukuran saja), `appearance-section.tsx` (satu baris), beserta tesnya. Sesi 11.2j (`desktop-section.tsx`, `updates.mjs`, `main.mjs`, `preload.cjs`) berjalan paralel; jangan sentuh berkas itu.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (P9);
- `docs/status/uji-14b/p11-2d/laporan.md` (API kit).

Aturan:
- DB nyata tidak disentuh.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan;
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Perbaikan masukan demo 11.2 sudah merge. 11.2j (progres update) sedang dikerjakan. Pemilik menambah P9: ukuran modal Settings bisa dipilih. Sesudah 11.2j dan 11.2l: demo ulang 11.2k, lalu 11.3. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
