# p14bl-l0-8-spec

- **Judul:** 14b-L L0.8 Tint ungu + lembar spesifikasi mockup
- **Branch:** `fase-14b-l0-8-spec`
- **Model / effort:** claude-haiku-5-5 / medium
- **Batch:** 14b-L gelombang 2 (2026-11-15), setelah L0.5–L0.7 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L0 (L0.8); `docs/status/uji-14b-l/l0-2/laporan.md` (permukaan 9, pemilih ikon subagen); bagian "Tint" di laporan L1.1 (`git show origin/fase-14b-l1-1-identitas-subagen:docs/status/uji-14b-l/l1-1/laporan.md` bila PR 547 belum merge; setelah merge ada di `docs/status/uji-14b-l/l1-1/laporan.md`).

Kerjakan:
1. Keputusan pemilik 2026-11-15: tint subagen = set DB yang ada `neutral`, `blue`, `green`, `amber`, `violet`. Merah bukan tint (khusus galat). Di `docs/design/mockup-14b.html` seksi pemilih ikon subagen (L0.2 permukaan 9): ganti tint **merah → ungu**. Pakai warna ungu yang sudah ada di `:root` mockup (token "pro"/violet; cari dulu). Bila tidak ada token ungu sama sekali: **berhenti dan tanya main chat**. Ubah juga tabel laporan L0.2 baris 9 ("netral, biru, hijau, oranye, ungu") dan catat koreksinya di bagian Keputusan pemilik laporan L0.2.
2. Render ulang PNG permukaan 9 (`09-ikon-subagen`, terang + gelap) dengan cara yang sama seperti sesi L0.2 (lihat laporan L0.2 untuk perintah/skrip).
3. Jalankan `node scripts/mockup-spec.mjs`; commit seluruh keluaran `docs/design/mockup-14b-spec/` (berkas baru untuk seksi splash, side-chat-tata-letak, export, dll.).
4. Pastikan tes skrip lulus bila ada (`node --test scripts/` atau tes yang memakai `mockup-spec.mjs`; cari dengan grep).

Selesai bila: mockup tanpa tint merah di pemilih ikon; PNG 09 terbarui; spec dibuat ulang dan di-commit; catatan singkat di `docs/status/uji-14b-l/l0-8/laporan.md` (berkas spec yang berubah, Belum/Tidak dicek); PR terbuka.

Batas: `docs/design/mockup-14b.html` (seksi pemilih ikon saja), `docs/status/uji-14b-l/l0-2/` (laporan + PNG 09), `docs/design/mockup-14b-spec/`, `docs/status/uji-14b-l/l0-8/`. Jangan ubah `scripts/mockup-spec.mjs` kecuali skrip gagal (bila gagal: berhenti dan lapor).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual lain; token ungu tidak ada; skrip gagal; lebih dari satu seksi mockup perlu diubah.

Aturan:
- jangan menyentuh kode aplikasi, DB, atau kunci API;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Mockup L0.1–L0.7 sudah disetujui pemilik dan merge. L0.8 menutup tahap L0: koreksi tint pemilih ikon (keputusan L1.1: tanpa migrasi, merah diganti ungu) lalu lembar spesifikasi dibuat ulang agar sesi L2–L7 membaca spec terbaru. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
