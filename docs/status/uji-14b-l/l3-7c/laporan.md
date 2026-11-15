# Laporan 14b-L L3.7c: cari/filter daftar Tasks

Branch `fase-14b-l3-7c-cari-tasks` (base `fase-14b-3c-integrasi`). Keputusan: [keputusan-3c/l3-7c.md](../../keputusan-3c/l3-7c.md). Backend tidak diubah.

## Dikerjakan
- `lib/list-filter.ts` (baru): `LIST_TOOLBAR_MIN = 10`, `matchText`.
- `components/tasks/jobs-tab.tsx`, `reminders-tab.tsx`, `workflows-tab.tsx`: `ListToolbar` (cari + Status + "N of M") bila daftar > 10 atau sedang difilter; "No results" bila tak ada yang cocok; daftar kosong asli tetap memakai teks lama.
- Tes: `components/tasks/tasks-search.test.tsx` (5: ambang, cari nama/instruksi, filter status, hitungan, No results, tiga tab).
- Electron: `apps/desktop/test/l3-7c-cari-tasks-interaksi.mjs` (seed 12 tugas, 12 pengingat, 12 workflow lewat API sementara).

## Hasil
- vitest `components/tasks` + `tabs-toolbar` 37/37; `design-tokens` 117, `motion` 6; `tsc` bersih; lint 0 galat.
- Electron nyata 1280x800 terang + gelap: **20/20**. PNG: `scheduled-*`, `scheduled-noresults-*`, `reminders-*`, `workflows-*`.
- `side-chat-window.test.tsx`: tanpa timeout tambahan (lihat keputusan).
