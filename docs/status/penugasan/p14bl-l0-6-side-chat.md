# p14bl-l0-6-side-chat

- **Judul:** 14b-L L0.6 Mockup tata letak side chat
- **Branch:** `fase-14b-l0-6-side-chat`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 1 paralel (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` bagian 2 (aturan kerja), bagian 5 sub-phase ini, bagian 7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md` (lajur dan batas berkas gelombang ini); `docs/design/apple-design.md`.

Kerjakan: Tambah seksi `side-chat-tata-letak` sesuai L0.6 (menu tata letak `.menu` 250 px: kiri/kanan/atas/bawah, Fill, Split, mengapung; tiap posisi gaya v3; Expand 640 px; item "Open in window"). Keputusan pemilik L2 (bagian 3): panel kanan 380 px + Expand 640 px bawaan. Tanpa kode aplikasi. PNG terang + gelap tiap keadaan lewat browser headless (**bukan Electron**) di `docs/status/uji-14b-l/l0-6/`; laporan `docs/status/uji-14b-l/l0-6/laporan.md` (keadaan, beda dengan Works sekarang, pertanyaan pilihan ganda untuk pemilik dengan rekomendasi pertama, "Belum/Tidak dicek"). Ikuti pola dan keputusan L0.1–L0.4 (laporan di `docs/status/uji-14b-l/l0-1..l0-4/`). Sesi L0 lain berjalan paralel di berkas mockup yang sama: tambah seksi baru saja, jangan menyunting seksi lain; bentrok daftar isi diselesaikan dengan `git rebase origin/main` sebelum minta merge. Jangan jalankan `scripts/mockup-spec.mjs` (L0.8).

Batas: `docs/design/mockup-14b.html` (seksi baru), PNG, laporan.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0; migrasi; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- migrasi baru: berhenti dan minta nomor ke main chat (beberapa sesi backend berjalan paralel);
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin: L1 dan L2 mulai bersamaan dengan sisa gerbang P11, L0.5–L0.7 paralel. Banyak sesi berjalan bersamaan di berkas berbeda; uji Electron paling banyak 3 sesi bersamaan. Mockup (`docs/design/mockup-14b.html`) adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
