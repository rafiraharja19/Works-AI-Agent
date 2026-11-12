# 14b 9.9a-m Mockup kartu izin berdiff bertema kode

- Nama sesi: `p9-9a-m-mockup-diff`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-9a-m-mockup-diff`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.9a-m mockup sisipan: kartu izin berdiff dengan tema kode** (keputusan pemilik 2026-11-11).

Keputusan pemilik: `CodeView` diperluas dengan **dua kolom nomor (lama + baru) dan kolom tanda +/−**, lalu dipakai juga di kartu izin. Kartu izin ikut tema kode (Claude Light/Dark dan tema lain). Karena ini menyimpang dari mockup sekarang (kartu izin berlatar `--surface-1`, warna tambah/hapus sendiri), **mockup diperbarui dulu** dan disetujui pemilik sebelum kode.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md` §11 bagian 9.8–9.9a dan §12;
- `docs/design/apple-design.md`, lembar `docs/design/mockup-14b-spec/kartu-inline.md` dan `settings.md`;
- mockup: keadaan `approvalFile` (seksi `kartu-inline`, "kartu izin selalu baris bernomor"), kartu Code + "Line highlight" (9.8a, varian A) di Settings Appearance;
- `apps/ui/src/components/code-view.tsx` (9.8) dan `apps/ui/src/components/question-card/approval-blocks.tsx` (`DiffBlock`, `CommandBlock`);
- pola mockup sisipan: `docs/status/penugasan/p9-8a-mockup-sorotan.md`.

Hanya mockup dan lembar spesifikasi, tanpa kode aplikasi.
- Perbarui keadaan kartu izin berdiff (dan kartu izin perintah bila memakai blok yang sama) di `docs/design/mockup-14b.html`: blok diff memakai warna tema kode Claude Light (mode terang) / Claude Dark (mode gelap), tetap dengan **dua kolom nomor + kolom tanda**, nomor selalu tampil, sorotan tambah/hapus dari tema kode. Ukuran huruf mengikuti `--code-font-size` (bawaan 13px) atau tetap 12px seperti mockup sekarang; tampilkan keduanya bila ragu dan beri label.
- Tambahkan juga contoh **diff chat** (ChatDiffView) dengan gaya yang sama, supaya satu gaya diff dipakai di semua permukaan.
- Perbarui `docs/design/mockup-14b-spec/` dengan `node scripts/mockup-spec.mjs` (tes determinisme lulus).
- Render terang + gelap, 1280 dan 1712, ke `docs/status/uji-14b/p9-9a-m/` dengan `apps/desktop/scripts/gerbang-mockup.mjs ... --only mockup`. Sertakan render "sebelum" (keadaan lama) untuk perbandingan.
- PR berhenti di **persetujuan pemilik atas tampilan**.

**Uji:** tes determinisme lembar spesifikasi lulus; `test_docs_sync` lulus; render terang + gelap 1280/1712.

**Titik berhenti:** keputusan visual lain yang tidak bisa diturunkan dari tema kode atau mockup yang ada. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance. 9.8 (`CodeView`, satu kolom nomor) sudah merge. Sesi 9.9a berhenti: mockup kartu izin berdiff memakai dua kolom nomor + kolom tanda dan tidak memakai tema kode. Pemilik memutuskan CodeView diperluas dan kartu izin ikut tema kode, dengan mockup diperbarui dulu. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) menunjukkan render ke pemilik. Balas bahasa Indonesia, ringkas.

## Catatan main chat
