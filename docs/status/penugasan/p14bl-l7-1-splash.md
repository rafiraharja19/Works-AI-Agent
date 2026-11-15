# p14bl-l7-1-splash

- **Judul:** 14b-L L7.1 Splash Electron
- **Branch:** `fase-14b-l7-1-splash`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3a (2026-11-15), setelah L0.5, L2.10, L1.7 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L7 (L7.1); `docs/status/uji-14b-l/l0-5/laporan.md` + seksi `splash` di `docs/design/mockup-14b-spec/`; `docs/status/uji-14b-l/l2-10/laporan.md` (path W konstanta di `apps/ui/src/components/ui/logo-loader.tsx`); `docs/design/apple-design.md` (motion, reduced motion).

Keputusan pemilik L0.5: ubin biru + huruf W (path dari `apps/desktop/assets/icon.svg`); putar 360° + lompat 14 px + bayangan, siklus 1,2 dtk; reduced motion = pulse; fade keluar 250 ms (`--ease-standard`).

Kerjakan:
1. `apps/desktop/src/theme.mjs` `splashHtml`: SVG inline logo (path W sama dengan `icon.svg`, dengan tes kesamaan) + keyframe CSS; `prefers-reduced-motion` = pulse; latar mengikuti tema (tanpa kilatan putih/hitam saat jendela utama muncul).
2. `apps/desktop/src/csp.mjs`: CSP splash aman (tanpa skrip; gaya inline hanya bila perlu, catat alasannya). CSP aplikasi utama tidak berubah.
3. Fade keluar 250 ms saat jendela utama siap, tanpa kilatan.
4. `apps/desktop/test/units.test.mjs`: `splashHtml` (SVG, path, reduced motion, CSP), terang + gelap.
5. Uji Electron nyata (1 slot): splash terang + gelap, reduced motion; build `win-unpacked` dengan skrip build yang ada (catat bila gagal karena lingkungan).

Selesai bila: `units.test.mjs` hijau; tangkapan layar terang/gelap di `docs/status/uji-14b-l/l7-1/`; laporan `docs/status/uji-14b-l/l7-1/laporan.md` (berkas, CSP, Belum/Tidak dicek); PR terbuka.

Batas: `apps/desktop/src/theme.mjs`, `csp.mjs`, `main.mjs` (hanya alur splash/fade), `apps/desktop/test/*`, laporan. Jangan sentuh `apps/ui`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual di luar laporan L0.5; CSP aplikasi utama perlu diubah; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
