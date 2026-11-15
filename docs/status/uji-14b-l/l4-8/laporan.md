# Laporan 14b-L L4.8 — Catalog ringkas

Branch `fase-14b-l4-8-catalog-ringkas`. Keputusan: [keputusan-3c/l4-8.md](../../keputusan-3c/l4-8.md). Backend tidak disentuh.

## Perubahan
- `catalog-tab.tsx`: `RecommendedRow` jadi baris satu baris + detail terlipat; `RecommendedView` mendapat `ListToolbar` (cari + filter Kind/Status/Windows/Source, hitungan "x of y") dan batas 30 baris + "Show more".

## Uji (bertahap, `--maxWorkers=2`)
- `components/knowledge` 29, `routes` 47, `components/inspector` 64: lulus (tes baru: daftar 40 item, 30 pertama, Show more, cari; tes lama disesuaikan agar membuka detail). `tsc` bersih, `eslint` 0 galat.
- Electron nyata terang + gelap 1280, 144 item bawaan: 16/16 (`apps/desktop/test/l4-8-catalog-ringkas-interaksi.mjs`): 30 baris, tinggi baris 38,8 px, tanpa URL/SHA di daftar, halaman 1710 px (< 3 viewport), detail memuat repo @ SHA, cari menyaring. PNG `l4-8-{light,dark}-{catalog-ringkas,catalog-detail,catalog-cari}.png`.
- Suite penuh: CI.
