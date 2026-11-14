# p14bl-l0-4-keadaan

- **Judul:** 14b-L L0.4 Mockup keadaan (peringatan, 404, skeleton, EmptyState)
- **Branch:** `fase-14b-l0-4-keadaan`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L tahap L0. L0.1–L0.3 merge (PR 521, 523, 526); L0.4–L0.7 berurutan (berkas mockup sama).

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/design/rencana-14b-lanjutan.md` bagian "L0" (pola visual, **L0.4**, titik berhenti);
- `docs/design/apple-design.md`;
- seksi `landing` (L0.1, kartu "tanpa kunci" sudah memakai pola kartu peringatan), `settings-lanjutan` (L0.2), `halaman` (L0.3) di `docs/design/mockup-14b.html`; laporan L0.1–L0.3 di `docs/status/uji-14b-l/` (format + keputusan pemilik);
- kartu izin gagal yang sudah dibangun (teks sebab galat 11.2za, `docs/status/uji-14b/p11-2za/laporan.md`) agar kotak "di bawah jawaban" selaras.

Kerjakan: tambah seksi `keadaan` di `docs/design/mockup-14b.html`, satu `.ctl` per keadaan:
1. kartu peringatan tunggal (hairline danger/warning, radius 10, padding 8×12, 13 px, tombol 12 px) dalam tiga penempatan: kotak di bawah jawaban (≤ 3 baris + Retry), toast, banner "backend offline" di atas kolom chat;
2. halaman 404 (ikon, satu kalimat, "Go to Chat");
3. skeleton riwayat sidebar dan pembukaan percakapan;
4. satu Spinner;
5. EmptyState (ikon 30 px `--surface-1`, kalimat 13 px, aksi), dengan contoh untuk Installed kosong, Reminders kosong, Catalog gagal sinkron (sisa L0.3);
6. keadaan gagal gambar dan artifact;
7. DockHint (strip tunggal K1).

Bandingkan dengan Works sekarang (`graphify query "<keadaan> empty state skeleton toast banner offline"`). Bila Works sudah punya versi lain dan rencana diam/bertentangan, catat sebagai pertanyaan pilihan ganda di laporan; jangan memilih sendiri. Teks UI baru ditulis dalam bahasa Inggris (seperti UI lain) dan masuk daftar pertanyaan bila belum ada di rencana.

Selesai bila:
- PNG terang + gelap tiap keadaan (browser headless, **bukan Electron**) di `docs/status/uji-14b-l/l0-4/`;
- laporan `docs/status/uji-14b-l/l0-4/laporan.md`: daftar keadaan, beda dengan Works sekarang, pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama), "Belum/Tidak dicek";
- PR dokumen terbuka. **Jangan merge.** Titik berhenti L0: pemilik menyetujui screenshot.

Batas: `docs/design/mockup-14b.html` (seksi baru saja), PNG, laporan. Tanpa kode aplikasi. Jangan jalankan `scripts/mockup-spec.mjs` (L0.8).

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal). Fase 14b-L (lanjutan 14b sampai rilis 1.10.0) dimulai dengan L0: menggambar permukaan yang belum ada di mockup sebelum UI dibangun. L0.1–L0.3 sudah disetujui pemilik dan merge. L0.4 menggambar keadaan bersama (peringatan, kosong, memuat, gagal) yang dipakai banyak permukaan. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
