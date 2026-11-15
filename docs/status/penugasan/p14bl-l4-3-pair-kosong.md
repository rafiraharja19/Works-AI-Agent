# p14bl-l4-3-pair-kosong

- **Judul:** 14b-L L4.3 Keadaan kosong `#/pair`
- **Branch:** `fase-14b-l4-3-pair-kosong`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-1 (2026-11-15), setelah CI-1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L4 (L4.3); baris `3c` di `docs/design/rencana-14b.md` (§ tabel 3); seksi keadaan kosong / EmptyState di `docs/design/mockup-14b.html` dan `docs/design/mockup-14b-spec/` (acuan L0.4 keadaan bersama); laporan `docs/status/uji-14b-l/l2-6/laporan.md` (`EmptyState`); `docs/design/apple-design.md`.

Kerjakan: `apps/ui/src/routes/pair.tsx` — bila dibuka tanpa tautan/kode pasangan, tampilkan keadaan kosong memakai `EmptyState` (L2.6): satu kalimat langkah "Open Settings › Remote on your computer" (teks Inggris; tambah kunci i18n bila pola halaman memakai i18n) dan tombol kembali ke Chat. Keadaan dengan tautan tetap seperti sekarang.

Selesai bila: vitest (tanpa tautan → keadaan kosong + tombol kembali bekerja; dengan tautan → perilaku lama) hijau; `npm run lint` tanpa galat; uji Electron nyata (1 slot) buka `#/pair` tanpa tautan, terang + gelap, tangkapan di `docs/status/uji-14b-l/l4-3/`; laporan `docs/status/uji-14b-l/l4-3/laporan.md`; PR terbuka.

Batas: `routes/pair.tsx` (+ tes), kunci i18n baru di `lib/i18n.tsx` (hanya tambah). Jangan ubah `EmptyState`, `styles.css`, backend, `routes/chat.tsx`.

**Titik berhenti (berhenti dan lapor ke main chat):** mockup tidak menggambar keadaan ini dan butuh keputusan visual (ikon, letak tombol, teks lain); teks tombol kembali tidak ada di mockup; lebih dari 6 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- uji Electron paling banyak 3 sesi bersamaan di mesin ini; tutup Electron dan backend uji Anda setelah selesai, matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) memilih batch kecil 3c-1 (L3.2, L4.3, L6.4) untuk menguji alur CI-1 (path filter, job `ci-ok`). Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
