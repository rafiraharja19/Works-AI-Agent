# p14bl-l0-1-landing

- **Judul:** 14b-L L0.1 Mockup landing
- **Branch:** `fase-14b-l0-1-landing`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L tahap L0 (mockup; boleh sebelum P11 selesai). L0.1–L0.7 berurutan (berkas sama).

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/design/rencana-14b-lanjutan.md` bagian "L0" (pola visual, L0.1, titik berhenti) dan catatan P4 di baris 5: chip saran **dihapus**; landing hanya sapaan + composer (sudah dibangun di 11.2g);
- `docs/design/apple-design.md`;
- seksi yang ada di `docs/design/mockup-14b.html` (`settings`, `inbox`, `sidebar-kanal`) sebagai pola.

Kerjakan: tambah seksi `landing` di `docs/design/mockup-14b.html` dengan tombol `.ctl` per keadaan:
- sapaan di tengah (h1 26/600), composer di tengah (`.cmp` radius 20, lebar `--chat-column-width`), dan keadaan sesudah pesan pertama (composer turun; hanya posisi vertikal, 250 ms `--ease-standard`, lebar tetap);
- **tanpa chip saran** (P4);
- keadaan "tanpa kunci": kartu peringatan dengan tombol "Open Models & keys" (bentuk kartu menurut deskripsi L0.4 di rencana);
- halaman `#/pair` kosong: langkah "Open Settings › Remote on your computer" + tombol Back.

Bandingkan dengan landing Works sekarang (`graphify query "landing greeting composer centered"`). Bila Works sekarang berbeda dari rencana L0.1 dan rencana diam atau bertentangan, catat di laporan sebagai pertanyaan; jangan memilih sendiri.

Selesai bila:
- PNG terang + gelap tiap keadaan (browser headless, **bukan Electron**) di `docs/status/uji-14b-l/l0-1/`;
- laporan `docs/status/uji-14b-l/l0-1/laporan.md`: keadaan, beda dengan Works sekarang, pertanyaan untuk pemilik, "Belum/Tidak dicek";
- PR dokumen terbuka. **Jangan merge.** Titik berhenti L0: pemilik menyetujui screenshot.

Batas: `docs/design/mockup-14b.html` (seksi baru saja), PNG, laporan. Tanpa kode aplikasi. Jangan jalankan `scripts/mockup-spec.mjs` (itu L0.8).

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal). Fase 14b-L (lanjutan 14b sampai rilis 1.10.0) disetujui pemilik 2026-11-06. Tahap L0 menggambar permukaan yang belum ada di mockup sebelum UI-nya dibangun, dan boleh mulai sebelum gerbang P11 selesai. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
