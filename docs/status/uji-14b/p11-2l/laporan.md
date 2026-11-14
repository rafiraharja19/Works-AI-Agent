# Laporan 11.2l — Ukuran modal Settings (Small / Medium / Big)

Brief: `docs/status/penugasan/p11-2l-ukuran-settings.md` (branch `fase-14b-rencana-settings-ukuran`, keputusan pemilik P9).

## Perubahan
- `lib/appearance.ts` + `public/theme-init.js`: field `settingsSize` (`data-settings-size`, nilai `medium` (bawaan) / `small` / `large`).
- `styles.css`: token `--settings-w` / `--settings-h` (900/600; Small 760/520; Big 1100/760).
- `routes/settings.tsx`: `h-[min(var(--settings-h),calc(100vh-32px))] w-[min(var(--settings-w),calc(100vw-32px))]`; `max-md` tak berubah.
- `appearance-section.tsx`: baris "Settings size" (segmented Small / Medium / Big) tepat di bawah "Transcript width". Deskripsi: "Settings window: 760 × 520, 900 × 600 or 1100 × 760 px." (sesuai brief).
- `apps/desktop/test/p11-2l-ukuran-interaksi.mjs` + skrip npm `test:p11-2l-ukuran`.

## Uji
- vitest (`appearance.test.ts`, `appearance-section.test.tsx`, `routes`): 69/69 lulus (paritas `theme-init`, nilai tak dikenal -> bawaan, atribut terpasang, urutan baris). `tsc --noEmit` bersih.
- Electron nyata (CDP, data seed sementara), klik segmented lalu ukur modal: **60/60 OK**, terang + gelap, 1280×800, 1712×900, 1024×700.
  - Small 760×520, Medium 900×600, Big 1100×760 di 1280×800 dan 1712×900.
  - Big menyusut di 1024×700 menjadi 992×668 (`min(…, 100vw−32)` / `min(…, 100vh−32)`). Di 1280×800 Big (760 tinggi) masih muat dalam 768, jadi belum menyusut; penyusutan diuji di 1024×700.
  - Atribut `data-settings-size` tak terpasang di Medium; Big bertahan setelah reload.
- PNG: `p11-2l-sesudah-<terang|gelap>-<small|medium|large>-<1280|1712|1024>.png` di folder ini.

## Catatan
- Label UI "Big" dan nilai internal `large` (mengikuti brief).
- Berkas 11.2j tak disentuh. DB nyata tak disentuh.
