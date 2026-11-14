# p14bl-l2-10-logo-loader

- **Judul:** 14b-L L2.10 Logo loader
- **Branch:** `fase-14b-l2-10-logo-loader`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 2 (2026-11-15), setelah L0.5 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2 (aturan kerja), §5 L2 (L2.10) dan L7.1; `docs/design/rencana-14b-l-paralel.md`; `docs/status/uji-14b-l/l0-5/laporan.md` (keputusan pemilik) dan seksi `splash` di `docs/design/mockup-14b.html`; `docs/design/apple-design.md` (motion, reduced motion).

Keputusan pemilik L0.5 (2026-11-15): ubin biru + huruf W (seperti ikon aplikasi, path dari `apps/desktop/assets/icon.svg`); gerak putar 360° + lompat 14 px + bayangan, siklus 1,2 dtk; reduced motion = pulse; fade keluar 250 ms (`--ease-standard`).

Kerjakan:
1. `apps/ui/src/components/ui/logo-loader.tsx`: loader logo sesuai mockup; `role="status"` + label teks tersembunyi; reduced motion = pulse (pakai pola `motion-safe`/`motion-reduce` atau konstanta di `lib/motion.ts` bila ada).
2. Path W sebagai konstanta yang diekspor + tes kesamaan dengan path di `apps/desktop/assets/icon.svg` (baca berkas di tes).
3. Pasang hanya untuk muat halaman penuh: cari spinner/indikator muat halaman penuh yang ada (mis. boot/route pending di `apps/ui/src/routes/__root.tsx` atau sejenis). Bila tempat pasang tidak jelas atau lebih dari satu kandidat: pasang tidak dulu, laporkan kandidatnya.
4. Tes vitest: render, `role="status"`, kelas reduced motion, kesamaan path.

Selesai bila: vitest UI hijau untuk berkas baru; `npm run lint` (apps/ui) tanpa galat baru; laporan `docs/status/uji-14b-l/l2-10/laporan.md` (berkas, tempat pasang, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron (splash Electron = L7.1).

Batas: `components/ui/logo-loader.tsx` (+ tes), satu titik pasang muat halaman penuh, `lib/motion.ts` hanya bila perlu konstanta. Keyframe baru boleh di komponen (Tailwind arbitrary/inline style); **jangan menambah token di `styles.css`** (bila keyframe wajib di `styles.css`: berhenti dan tanya). Jangan sentuh `apps/desktop` (L7.1).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0.5; berkas di luar batas; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; banyak sesi berjalan bersamaan di berkas berbeda. Mockup splash L0.5 sudah disetujui dan merge; L2.10 membuat komponen loader logo untuk UI, splash Electron menyusul di L7.1. Main chat (Opus) memeriksa laporan + CI; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
