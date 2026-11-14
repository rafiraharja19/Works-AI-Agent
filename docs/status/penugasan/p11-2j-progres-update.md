# p11-2j-progres-update

- **Judul:** 14b 11.2j Progres update di Settings › Desktop
- **Branch:** `fase-14b-p11-2j-progres-update`
- **Model / effort:** claude-sonnet-5-5 / high (IPC desktop + updater)
- **Batch:** P11 11.2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md), keputusan P8)

## Brief

Keputusan pemilik P8 (2026-11-14): Settings › Desktop menampilkan progres update.
- Satu baris "Updates" di kartu Desktop dengan status teks:
  - Checking…
  - Downloading <versi> · N% · X of Y MB
  - Ready to install
  - Installing…
- Bar progres tipis di bawah teks status.
- Tombol berubah sesuai keadaan: "Check for updates" / "Restart and install".
- Dialog OS yang sudah ada tetap.

Kerjakan (urutan dan berkas sesuai baris 11.2j di rencana):
1. `apps/desktop/src/updates.mjs`:
   - status `onStatus` ditambah fase `checking`/`installing` dan byte (`transferred`/`total`);
   - tes unit untuk tiap transisi.
2. `main.mjs`: kirim status ke renderer lewat IPC push `desktop:update-status`, hanya ke jendela tepercaya. Tanpa argumen dari renderer, kecuali aksi yang sudah ada (cek / pasang). Catatan keamanan di PR.
3. `preload.cjs`: langganan status (`onUpdateStatus` + fungsi berhenti langganan). Tipe di `lib/api.ts`.
4. `desktop-section.tsx`:
   - baris Updates + bar progres memakai `Row` dari `@/components/kit` (fondasi 11.2d, gaya foto 3);
   - teks di `i18n.tsx`;
   - bar menghormati reduced motion.
5. Uji:
   - unit desktop dan vitest;
   - server feed lokal tiruan (`WORKS_UPDATE_FEED` ke folder berisi `latest.yml` + installer uji) di build terpasang `win-unpacked`/installer, **bukan** feed R2 nyata;
   - PNG tiap keadaan, terang+gelap, 1280/1712.

   Bila uji unduhan nyata tidak bisa diotomasi, tulis langkah uji manual untuk pemilik.
6. Laporan `docs/status/uji-14b/p11-2j/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `updates.mjs`, `main.mjs` (bagian update), `preload.cjs`, `desktop-section.tsx`, `lib/api.ts`, `i18n.tsx`, beserta tesnya. Penerbitan R2 tidak disentuh. Teks status selain yang tertulis di P8 adalah pilihan visual: usulkan, lalu tanya main chat.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (P8, baris 11.2j);
- `docs/status/uji-14b/p11-2d/laporan.md` (API kit).

Aturan:
- Keamanan IPC: push hanya ke jendela tepercaya, tanpa argumen bebas. Bila ada keputusan keamanan baru, berhenti dan tanya.
- DB nyata dan instalasi Works pemilik tidak disentuh. Pakai `WORKS_DATA_DIR` sementara dan build uji sendiri.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan;
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Perbaikan masukan demo 11.2 (11.2b–11.2i) sudah merge. Pemilik menambahkan P8 (PR 487). Sesudah 11.2j: demo ulang 11.2k, lalu 11.3. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
