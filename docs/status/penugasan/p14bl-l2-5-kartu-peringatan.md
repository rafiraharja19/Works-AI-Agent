# p14bl-l2-5-kartu-peringatan

- **Judul:** 14b-L L2.5 Kartu peringatan + DockHint
- **Branch:** `fase-14b-l2-5-kartu-peringatan`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 1 paralel (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` bagian 2 (aturan kerja), bagian 5 sub-phase ini, bagian 7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md` (lajur dan batas berkas gelombang ini); `docs/design/apple-design.md`.

Kerjakan: Kerjakan L2.5 sesuai rencana, acuan L0.4 dan keputusan pemilik di `docs/status/uji-14b-l/l0-4/laporan.md` (teks utama, hanya border + ikon berwarna; strip offline tetap di atas composer). Satu komponen diturunkan dari `ChatStreamStatus` untuk tiga penempatan; DockHint strip tunggal. Tes. Pemasangan luas di L6.2/L6.3. Tanpa uji Electron (slot Electron dipakai sesi lain); uji Electron dilakukan di sub-phase yang memakai komponen ini. Laporan `docs/status/uji-14b-l/l2-5/laporan.md`.

Batas: komponen kartu peringatan (baru), `ChatStreamStatus`, `dock-hint.tsx`, tes. Jangan sentuh `question-card/**` (11.2zc mungkin), `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0; migrasi; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- migrasi baru: berhenti dan minta nomor ke main chat (beberapa sesi backend berjalan paralel);
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin: L1 dan L2 mulai bersamaan dengan sisa gerbang P11, L0.5–L0.7 paralel. Banyak sesi berjalan bersamaan di berkas berbeda; uji Electron paling banyak 3 sesi bersamaan. Mockup (`docs/design/mockup-14b.html`) adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
