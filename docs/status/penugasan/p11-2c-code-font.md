# p11-2c-code-font

- **Judul:** 14b 11.2c Code font jadi Combobox
- **Branch:** `fase-14b-p11-2c-code-font`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 gelombang 2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md)); prasyarat 11.2d (PR 479) merge

## Brief

Keputusan P2: Code font di Settings › Appearance (foto 2) menjadi Combobox yang bisa dicari, mengikuti pola "Interface font" (foto 3):
- opsi pertama "Default (JetBrains Mono)" dengan nilai `""`;
- berikutnya font **monospace yang terpasang** dari `window.queryLocalFonts()`.

Akar (laporan 11.2a §2): input teks di `appearance-section.tsx:211-230`, `CODE_FONT_PATTERN`/`codeFontCss` di `lib/appearance.ts:36-48`.

Kerjakan:
1. `apps/desktop/src/main.mjs` `configureSession` (±624): izinkan permission `local-fonts` **hanya** untuk origin tepercaya `app://works` (dan origin dev yang sudah diizinkan untuk izin lain), lewat handler permission yang ada. Tidak ada IPC baru. Tulis catatan keamanan di PR: halaman bisa membaca nama font terpasang, tanpa jalur berkas dan tanpa akses tulis.
2. Klien:
   - ambil daftar family unik;
   - saring monospace dengan heuristik canvas (lebar "iiii" = "WWWW");
   - cache per sesi;
   - bila API tidak ada atau ditolak (web/remote), tampilkan opsi Default saja + nilai tersimpan sekarang.
3. Pratinjau nama font pada opsi (`fontFamily`, seperti `ui/select.tsx`).
4. Nilai tersimpan lama tetap terbaca. Validasi `CODE_FONT_PATTERN` tetap untuk nilai dari storage. Bila nilai tersimpan tidak ada di daftar, tampilkan tetap sebagai opsi terpilih dengan tanda "(not installed)".
5. Hapus blok galat "font tidak valid" yang tidak relevan lagi. Mockup: ganti keadaan `appearance-font-salah` di seksi `settings` mengikuti P2 (Combobox), lalu `scripts/mockup-spec.mjs` + `test_docs_sync`.
6. Pakai `Row` dari `@/components/kit` (fondasi 11.2d).
7. Uji:
   - vitest (heuristik monospace dengan canvas tiruan, cadangan tanpa API, nilai lama);
   - `units.test.mjs` untuk izin permission;
   - Electron nyata **dengan jendela terlihat**: daftar berisi font monospace terpasang (mis. Consolas, Cascadia), memilih font mengubah blok kode;
   - PNG 1280/1712 terang+gelap Combobox terbuka.
8. Laporan `docs/status/uji-14b/p11-2c/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `appearance-section.tsx` (hanya Code font), `lib/appearance.ts`, `main.mjs` (izin), tesnya, seksi mockup `settings` keadaan font. Pane lain milik 11.2e/11.2f.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (keputusan P1–P7);
- audit `docs/status/uji-14b/p11-2a/laporan.md`;
- fondasi `docs/status/uji-14b/p11-2d/laporan.md` (API `PaneHeading`/`PaneCard`/`Row`/`FormRow` di `apps/ui/src/components/kit.tsx`);
- masukan `docs/design/foto-11-2-pemilik/masukan.md` beserta fotonya (foto 3 = contoh benar).

Aturan:
- Keputusan P1–P7 mengalahkan mockup lama. Bila ada pilihan visual baru, berhenti dan tanya main chat.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Gelombang 2: 11.2c, 11.2e, 11.2f paralel; 11.2h menyusul. Jangan sentuh berkas sesi lain (tabel rencana).
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Masukan pemilik dari demo 11.2 (2026-11-14) diaudit di 11.2a; keputusan P1–P7 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 (11.2b kotak jawaban, 11.2d fondasi kartu Settings, 11.2g landing) sudah merge. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
