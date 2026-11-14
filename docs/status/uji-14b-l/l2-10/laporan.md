# Laporan 14b-L L2.10: logo loader

## Berkas
- `apps/ui/src/components/ui/logo-loader.tsx`: `LogoLoader` (`role="status"`, label `sr-only`, default "Loading page…") + konstanta `LOGO_W_PATH`. Keyframe di komponen (`<style>`), `styles.css` tidak disentuh. Gerak: rotateY 360° + lompat 14 px + bayangan, 1,2 dtk, `--ease-standard` (`motion-safe`); reduced motion = denyut opasitas 100→45→100 (`motion-reduce`), bayangan disembunyikan.
- `apps/ui/src/components/ui/logo-loader.test.tsx`: render + `role="status"`, kelas motion-safe/reduce, path sama dengan `apps/desktop/assets/icon.svg` (berkas dibaca).
- `apps/ui/src/routes/index.tsx`: satu titik pasang (menunggu `useSetupStatus` saat boot di `/`) menggantikan `Spinner`.

## Tempat pasang
Hanya kandidat muat halaman penuh: `routes/index.tsx` (satu-satunya). Spinner lain adalah bagian kecil, tidak diubah.

## Hasil
- vitest `logo-loader.test.tsx` + `states.test.tsx`: 10 lulus. `npm run lint`: 0 galat (37 peringatan lama, tidak ada dari berkas baru). `tsc --noEmit`: bersih.
- Label default bukan "Loading…" karena `states.test.tsx` melarang teks itu di luar Spinner.

## Belum/Tidak dicek
- Gradien ubin memakai token `--accent` → `--primary` (bukan hex ikon `#0a84ff`→`#0066d6`; lint melarang hex). Terang: `#007aff` di atas, sedikit beda dari ikon.
- Animasi nyata (rotateY, perspektif, reduced motion OS) belum dilihat di browser/Electron; tanpa uji Electron (L7.1). Terang/gelap tidak dicek visual.
- Bayangan memakai `bg-foreground` (hitam terang/putih gelap) opasitas .25: warna bayangan di mode gelap tidak dibandingkan dengan mockup.
- Sapuan UI (`test:ui-sweep`) tidak dijalankan; vitest penuh tidak dijalankan (hanya berkas terkait).

## Keputusan pemilik (2026-11-15)
- Gradien ubin memakai token `--accent` → `--primary`; beda kecil dari hex ikon diterima.
- Label default "Loading page…" disetujui.
