# p14bl-l4-1-landing

- **Judul:** 14b-L L4.1 Landing
- **Branch:** `fase-14b-l4-1-landing`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3a (2026-11-15), setelah L0.1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L4 (L4.1); `docs/status/uji-14b-l/l0-1/laporan.md` (keputusan pemilik landing) + seksi landing di `docs/design/mockup-14b-spec/`; konstanta motion 4.7 (`apps/ui/src/lib/motion.ts`); `docs/design/apple-design.md`.

Kerjakan: `apps/ui/src/components/chat-landing-state.tsx` dan `chat-suggestions.tsx` mengikuti mockup L0.1: hapus kartu "Can help/Limits" dan catatan monospace; tata letak, teks, dan saran persis mockup; transisi composer (landing → percakapan) memakai konstanta 4.7; reduced motion tanpa animasi.

Selesai bila: vitest (render, saran, reduced motion) hijau; `npm run lint` tanpa galat; uji Electron nyata (1 slot) terang + gelap + reduced motion dengan data dir sementara, tangkapan layar di `docs/status/uji-14b-l/l4-1/` dibandingkan dengan PNG L0.1; laporan `docs/status/uji-14b-l/l4-1/laporan.md` (berkas, beda dengan mockup, Belum/Tidak dicek); PR terbuka.

Batas: `chat-landing-state.tsx`, `chat-suggestions.tsx` (+ tes), `lib/motion.ts` hanya bila konstanta kurang. Jangan sentuh composer selain transisinya, `routes/index.tsx`/setup (L4.2), atau `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0.1; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
