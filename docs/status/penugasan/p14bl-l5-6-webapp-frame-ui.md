# p14bl-l5-6-webapp-frame-ui

- **Judul:** 14b-L L5.6 WebAppFrame UI
- **Branch:** `fase-14b-l5-6-webapp-frame-ui`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3b (2026-11-15), setelah L1.7 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L5 (L5.6), §7; `docs/design/rencana-14b.md` baris 10b-4 (W5.1–W5.4, F9: "From <source>", batas waktu muat → galat + Retry / Open in panel, baris izin "This app can suggest messages · Allow", satu radius dan border); `docs/status/uji-14b-l/l1-7/laporan.md` (mekanisme `webapp-frame.html`, CSP, protokol `postMessage`); kartu web-app di `docs/design/mockup-14b-spec/`; `docs/design/apple-design.md` K5.

Kerjakan: tampilan `apps/ui/src/components/chat-artifact-webapp.tsx` sesuai mockup dan K5 di atas mekanisme L1.7: placeholder sebelum terlihat, status muat, batas waktu muat → status galat dengan "Retry" dan "Open in panel" (bukan spinner tanpa akhir), "From <source>", baris izin saran pesan. Jangan ubah protokol/CSP L1.7.

Selesai bila: vitest (placeholder, batas waktu → galat, Retry, izin) hijau; `npm run lint` tanpa galat; uji Electron nyata (1 slot): widget interaktif jalan, terang + gelap, `fetch` keluar gagal, batas waktu tampil; tangkapan di `docs/status/uji-14b-l/l5-6/`; laporan `docs/status/uji-14b-l/l5-6/laporan.md` (berkas, Belum/Tidak dicek); PR terbuka.

Batas: `chat-artifact-webapp.tsx` (+ tes), `apps/desktop/test/*` untuk skrip uji. Jangan sentuh `webapp-frame.html`, `csp.mjs`, `main.mjs`, `remote_access.py`, `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan rencana 10b-4; protokol L1.7 perlu diubah; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. L1.7 (WebAppFrame berjalan di Electron) sudah merge setelah tinjauan keamanan pemilik. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
