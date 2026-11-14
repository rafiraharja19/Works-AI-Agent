# p14bl-l2-1-list-toolbar

- **Judul:** 14b-L L2.1 Komponen ListToolbar
- **Branch:** `fase-14b-l2-1-list-toolbar`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 1 paralel (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` bagian 2 (aturan kerja), bagian 5 sub-phase ini, bagian 7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md` (lajur dan batas berkas gelombang ini); `docs/design/apple-design.md`.

Kerjakan: Kerjakan L2.1 sesuai rencana, acuan L0.2/L0.3 (keputusan pemilik: Kind dan Sort tombol terpisah). Komponen + tes unit + a11y (vitest). Belum dipasang ke halaman (itu L3/L4). Tanpa uji Electron (slot Electron dipakai sesi lain); uji Electron dilakukan di sub-phase yang memakai komponen ini. Laporan singkat `docs/status/uji-14b-l/l2-1/laporan.md`.

Batas: `apps/ui/src/components/ui/list-toolbar.tsx` (baru) + tes. Jangan sentuh `styles.css` (sesi Tasku light); token yang belum ada → berhenti.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0; migrasi; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- migrasi baru: berhenti dan minta nomor ke main chat (beberapa sesi backend berjalan paralel);
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin: L1 dan L2 mulai bersamaan dengan sisa gerbang P11, L0.5–L0.7 paralel. Banyak sesi berjalan bersamaan di berkas berbeda; uji Electron paling banyak 3 sesi bersamaan. Mockup (`docs/design/mockup-14b.html`) adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
