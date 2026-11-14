# p11-2f-settings-work-devices

- **Judul:** 14b 11.2f Settings Work + Devices ikut foto 3
- **Branch:** `fase-14b-p11-2f-settings-work-devices`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2 gelombang 2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md)); prasyarat 11.2d (PR 479) merge

## Brief

Seragamkan pane kelompok **Work, Devices**, termasuk Diagnostics dan Developer, ke contoh benar foto 3, memakai fondasi 11.2d.

Batas berkas: `automations-section`, `webhooks-card`, `proactive-card`, `tool-hooks-card`, `subagents-section`, `external-agents-section`, `plugins-section`, `browser-section`, `remote-section`, `email-card`, `whatsapp-card`, `data-section`, `desktop-section`, `diagnostics-section`, `developer-section`, beserta tes masing-masing. Pane General/Models/Safety milik 11.2e. Diagnostics/Developer harus tetap cocok dengan mockup 11.1n (PR 466) dan token 4 karakter (PR 469).

Untuk setiap pane di batas:
1. Ganti `Card` lama (deprecated) dan baris buatan sendiri dengan `PaneHeading` + `PaneCard` + `Row`/`FormRow` dari `@/components/kit`, sesuai foto 3:
   - kartu tanpa latar abu/biru, radius 12, border 0,5 px;
   - garis 0,5 px antar baris;
   - label 13/400, deskripsi 12/400 di bawah label;
   - judul kelompok 12/500 di luar kartu.
2. P3: textarea dan input lebar memakai `FormRow` (baris sendiri selebar kartu).
3. Pilihan list memakai `Select`/`Combobox` seperti "Interface font"; segmented tidak terpotong.
4. Judul turunan 14/600 di dalam kartu (mis. "Learned recently", "Waiting for you", "Allowed sites", "Paired devices") diganti header `PaneCard` 13/500 atau `PaneHeading`.
5. Setiap baris pengaturan punya deskripsi bila sebelumnya punya hint. **Jangan mengarang deskripsi baru**; bila baris tanpa deskripsi butuh penjelasan, catat sebagai pertanyaan di laporan.
6. Perilaku (simpan, validasi, toggle) tidak diubah. Hanya tata letak dan gaya.

Tabel inventaris per pane ada di laporan 11.2a §3 "Tabel per pane"; centang tiap baris yang diperbaiki.

Uji:
- vitest;
- `npm run test:ui-sweep -- --scope kontrol-seragam`;
- PNG Electron 1280/1712 terang+gelap untuk **tiap** pane, digulir sampai bawah, dibandingkan dengan foto 3;
- tes Electron `apps/desktop/test/p11-2d-kartu-interaksi.mjs` diperluas ke pane ini: tidak ada kartu berlatar surface, tidak ada radius 0, tidak ada segmented terpotong.

Hasil: laporan `docs/status/uji-14b/p11-2f/laporan.md` (tabel pane | perubahan | PNG), PR, lapor. **Jangan merge.** Bila lebih dari 20 berkas atau satu pane butuh perubahan perilaku, berhenti dan tanya main chat.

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
