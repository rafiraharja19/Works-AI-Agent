# p11-2g-landing

- **Judul:** 14b 11.2g Halaman awal: sapaan + composer
- **Branch:** `fase-14b-p11-2g-landing`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 gelombang 1 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md))

## Brief

Keputusan P4: halaman awal chat hanya berisi sapaan dan composer (foto 8). Hapus:
- kartu "What I can help with" dan "Limits";
- chip saran "Set a reminder" / "Summarize a document" / "Plan my week";
- catatan "No conversation yet. Your history is kept until you delete it."

Akar (laporan 11.2a §4): `apps/ui/src/components/chat-landing-state.tsx`. Kartu ada di baris 63-82, chip di 84-101, catatan di 105. Kunci i18n `bot.landingCanHelp*`, `bot.landingLimit*`, `bot.suggestSchedule/Tasks/Plan`, dan `bot.empty` hanya dipakai di berkas ini.

Kerjakan:
1. Hapus ketiganya beserta kunci i18n yang tidak terpakai lagi (EN/ID) di `lib/i18n.tsx`. Pastikan `bot.emptyHistory` (sidebar) tidak ikut terhapus.
2. Periksa jarak vertikal sapaan + composer tetap di tengah dan transisi composer turun ke bawah saat pesan pertama tetap berjalan. SetupBanner (tanpa kunci) tidak diubah.
3. Uji:
   - vitest;
   - `test:ui-sweep` seksi landing/`composer-landing`;
   - PNG Electron 1280/1712 terang+gelap.
4. Laporan `docs/status/uji-14b/p11-2g/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `chat-landing-state.tsx`, `lib/i18n.tsx` (hanya kunci landing), tes terkait.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (keputusan P1–P7);
- laporan audit `docs/status/uji-14b/p11-2a/laporan.md`;
- masukan pemilik `docs/design/foto-11-2-pemilik/masukan.md` beserta fotonya;
- `docs/design/gerbang-mockup.md`.

Aturan:
- Keputusan P1–P7 di rencana mengalahkan mockup lama. Bila mockup diam atau ada pilihan visual baru, berhenti dan tanya main chat.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Gelombang 1 berjalan paralel (11.2b, 11.2d, 11.2g). Jangan sentuh berkas milik sesi lain (lihat tabel rencana).
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Demo 11.2 memunculkan masukan pemilik 2026-11-14. Audit 11.2a (PR 474) dan keputusan P1–P7 (PR 475) sudah merge. Gelombang 1 = 11.2b, 11.2d, 11.2g, paralel. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
