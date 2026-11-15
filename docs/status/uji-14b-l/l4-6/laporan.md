# Laporan 14b-L L4.6 — Knowledge

Branch `fase-14b-l4-6-knowledge`. Keputusan: [keputusan-3c/l4-6.md](../../keputusan-3c/l4-6.md). Tanpa teks UI baru; backend tidak disentuh.

## Perubahan
- `routes/knowledge.tsx`: tab Search dihapus; tersisa Memory + segmen "Skills & tools".
- `components/knowledge/search-tab.tsx` dihapus (tidak ada pemakai lain).
- Tes `tabs-toolbar.test.tsx`: dua segmen, klik Skills & tools membuka `/skills-tools`, `?tab=search` jatuh ke Memory.

## Uji (bertahap, `--maxWorkers=2`)
- `routes` 47, `components/knowledge` 28, `lib` 398: lulus. `tsc` bersih, `eslint` 0 galat.
- Electron nyata terang + gelap 1280: 12/12 (`apps/desktop/test/l4-6-knowledge-interaksi.mjs`), PNG `l4-6-{light,dark}-{knowledge-memory,skills-tools}.png`.
- Suite penuh: CI.
