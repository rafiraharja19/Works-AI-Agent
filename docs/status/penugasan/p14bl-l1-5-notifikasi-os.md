# p14bl-l1-5-notifikasi-os

- **Judul:** 14b-L L1.5 Notifikasi OS satu jalur
- **Branch:** `fase-14b-l1-5-notifikasi-os`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 1 paralel (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` bagian 2 (aturan kerja), bagian 5 sub-phase ini, bagian 7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md` (lajur dan batas berkas gelombang ini); `docs/design/apple-design.md`.

Kerjakan: Kerjakan L1.5 sesuai rencana (Web Notification dihapus, semua lewat IPC Electron, badge = item Inbox terbuka, preferensi dari pane Notifications). `units.test.mjs` + vitest. Tanpa uji Electron (slot Electron dipakai sesi lain); uji Electron dilakukan di sub-phase yang memakai komponen ini. Laporan `docs/status/uji-14b-l/l1-5/laporan.md`.

Batas: `apps/desktop/src/notifications.mjs`, `waiting-count.mjs`, `apps/ui/src/lib/chat-notifications.ts`, `desktop-notify.ts`, `notify.ts`, tes. Jangan sentuh `preload.cjs`/`main.mjs` kecuali satu kanal IPC notifikasi (L1.6 paralel di berkas itu: catat di laporan).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0; migrasi; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- migrasi baru: berhenti dan minta nomor ke main chat (beberapa sesi backend berjalan paralel);
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin: L1 dan L2 mulai bersamaan dengan sisa gerbang P11, L0.5–L0.7 paralel. Banyak sesi berjalan bersamaan di berkas berbeda; uji Electron paling banyak 3 sesi bersamaan. Mockup (`docs/design/mockup-14b.html`) adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
