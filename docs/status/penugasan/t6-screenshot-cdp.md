# 14b T6 Timeout CDP Page.captureScreenshot di uji Electron

- Nama sesi: `t6-screenshot-cdp`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t6-screenshot-cdp`
- Batch: 4C (sisipan; tes goyah)
- PR: (belum)

## Brief

Kerjakan sub-phase **T6: timeout `Page.captureScreenshot` di uji Electron**. Lingkupnya alat uji (`apps/desktop/test/`), kecuali akarnya ada di kode aplikasi.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/status/penugasan/t4-suite-macet.md` dan `t5-vitest-goyah.md`;
- `apps/desktop/test/cdp.mjs`: `send()` punya batas 30 detik, galat `timeout CDP <method>` di baris 68.

**Gejala (2026-11-09):**
1. CI PR 361 (`ui-desktop`, job 129098614468): `test:activity-interaksi` gagal dengan `Error: timeout CDP Page.captureScreenshot`. Semua cek sebelumnya OK. PR 361 tidak menyentuh skrip itu.
2. Sesi 6.4 (`p6-4-files-interaksi.mjs`): galat yang sama muncul dua kali, hanya pada jalan penuh berurutan dalam satu Electron (terang/gelap × 1280/1712). Jalan terpisah untuk dark-1712 lulus 8/8 dua kali.
3. Sebelumnya, `activity-interaksi` lambat (13+ menit) dan pernah macet (T5, PR 355).

Log job: `gh api repos/rafiraharja19/Works-AI-Agent/actions/jobs/<job>/logs --allow-escape-sequences`.

**Logika:**
1. Cari kenapa `Page.captureScreenshot` tidak menjawab. Kemungkinan:
   - jendela tersembunyi, terhalang, atau di luar layar, sehingga compositor tidak menghasilkan frame (`backgroundThrottling`, `show: false`, minimize);
   - layar dikunci atau sesi runner tanpa desktop;
   - frame tidak pernah di-commit setelah ganti ukuran atau tema;
   - beban CPU saat beberapa Electron berjalan;
   - kebocoran setelah banyak screenshot dalam satu proses.
2. Bandingkan cara skrip uji membuka jendela dan mengambil screenshot. Cari helper bersama yang dipakai semua skrip.
3. Perbaiki akarnya di helper bersama, satu tempat. Contoh: pastikan frame ada sebelum capture (mis. `Page.bringToFront`, menunggu `requestAnimationFrame`, `Emulation.setFocusEmulationEnabled`, `webContents.capturePage` lewat jalur uji yang sudah ada).
   - Jangan menaikkan batas 30 detik.
   - Jangan menambah retry tes.
   - Jangan menghapus screenshot.
4. Bila akarnya di kode produksi (main process Electron), berhenti dan lapor.

**Uji:**
- `activity-interaksi` 3× lulus.
- `p6-4-files-interaksi.mjs` jalan penuh 3× lulus.
- Satu jalan dengan 3 Electron bersamaan sebagai beban. Maksimal 3 Electron bersamaan.
- `WORKS_DATA_DIR` sementara; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`.
- Catat angka dan durasi sebelum dan sesudah.

**Titik berhenti:**
- akar di kode produksi;
- butuh mengubah lebih dari 5 berkas;
- tidak bisa direproduksi setelah upaya wajar (laporkan analisis dan usulan).

**Aturan:**
- Jangan sentuh DB nyata. Jangan melonggarkan tes.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (akar, uji + angka, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, akar, angka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4C. CI berjalan di 2 runner self-hosted yang berbagi mesin (RAM 11,7 GB) dengan sesi uji. Aturan pemilik: tes goyah diperbaiki lewat sub-phase T-n dan tidak dilonggarkan (T1 PR 313 sampai T5 PR 355). Pemilik menyetujui T6 pada 2026-11-09. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09 — dihentikan pemilik
Sesi dihentikan saat menunggu 3 run `activity-interaksi` dengan flag occlusion (dugaan akar: jendela terhalang tidak menghasilkan frame). Belum ada push atau PR. Loop uji `%TEMP%/t6/loop.sh` dimatikan main chat.

### 2026-11-10 — merge
PR 368 merge (2194d7a5). CI hijau. Akar: jendela uji diminimalkan OS (`IsIconic`); `restoreWindow` di `cdp.mjs`.
