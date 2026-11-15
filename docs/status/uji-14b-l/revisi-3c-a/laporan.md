# Laporan 14b-L revisi 3c A: filter Webhooks dan Tool hooks (R3)

- Branch: `fase-14b-revisi-3c-a` (base `fase-14b-3c-integrasi`). Berkas: `components/settings/webhooks-card.tsx`, `tool-hooks-card.tsx` + tes.
- `ListToolbar` filter (pola Tasks/Catalog): Tool hooks "Event" (All / Before a tool / After a tool); Webhooks "Last result" (All / Running / Finished / Failed / Needs approval / Not run yet). Filter digabung dengan cari; hitungan "N of M" mengikuti. Toolbar tetap hanya tampil bila > 10 baris.
- Teks baru: lihat `docs/status/keputusan-3c/revisi-a.md`.
- Tes: `webhooks-card.test.tsx` dan `tool-hooks-card.test.tsx` (filter + gabungan), `src/components/settings` 266 lulus, tsc bersih, `design-tokens` + `motion` 125 lulus, lint 0 galat.
- Electron nyata (`apps/desktop/test/revisi-3c-a-filter-interaksi.mjs`, 12 baris per daftar): 12/12 lulus terang + gelap 1280. Tangkapan: `light|dark-last-result[-menu].png`, `light|dark-event[-menu].png`.
