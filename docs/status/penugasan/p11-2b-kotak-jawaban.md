# p11-2b-kotak-jawaban

- **Judul:** 14b 11.2b Hapus kotak jawaban AI
- **Branch:** `fase-14b-p11-2b-kotak-jawaban`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 gelombang 1 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md))

## Brief

Keputusan P1: hapus semua tampilan kotak di jawaban AI, yaitu saat diam, hover, dan terpilih (foto 1). Klik jawaban **tetap** memilih jawaban untuk kartu Sources ("Answer N of M"), hanya tanpa sorotan.

Akar (laporan 11.2a §1): `apps/ui/src/components/chat-message-item.tsx:140-148`. Pembungkus jawaban memakai `-mx-1.5 rounded-lg px-1.5 py-0.5`, ditambah `bg-surface` saat terpilih dan `hover:bg-surface/55`.

Kerjakan:
1. Hapus kelas latar, hover, padding, dan margin negatif itu. Logika pilih (`source-answer.ts`) tidak diubah. Fokus keyboard tetap terlihat bila jawaban bisa difokus (aksesibilitas).
2. Perbarui tes yang mengunci kelas itu, mis. tes sources, chat-bubble, app-sidebar.
3. Mockup `docs/design/mockup-14b.html` seksi `sources`: hapus latar `.msel` (diam/hover/`.cur`) supaya mockup ikut P1. Lalu jalankan `scripts/mockup-spec.mjs` dan `test_docs_sync`.
4. Uji:
   - vitest;
   - `npm run gerbang:mockup -- --section sources --state all` 1280/1712 terang+gelap;
   - PNG jawaban diam/hover/terpilih tanpa kotak;
   - kartu Sources tetap berganti saat jawaban lain diklik.
5. Laporan `docs/status/uji-14b/p11-2b/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `chat-message-item.tsx`, tesnya, seksi mockup `sources`. Settings dan landing milik sesi lain.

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
