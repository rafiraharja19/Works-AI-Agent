# L4.7c Activity: chip kategori + cari

Branch `fase-14b-l4-7c-activity-chip-cari`. Acuan: mockup seksi Tasks › Activity (kotak "Search activity…", chip All/Chats/Jobs/Subagents/Coding agents berhitungan).

## Dikerjakan
- `components/tasks/activity-tab.tsx`: `ListToolbar` (cari judul + ringkasan, hitungan "N of M") dan 5 chip kategori berhitungan. Kategori dari `source` item yang sudah ada: Chats = `task`; Jobs = `job_run`, `workflow_run`, `background_run`; Subagents = `subagent_run`; Coding agents = `agent_run`. Tanpa endpoint baru.
- Chip + cari + filter status lama (All/Waiting/Running/Failed) bergabung (AND); hitungan chip mengikuti cari + status. Tanpa hasil: "No results".
- Teks baru di luar mockup: hanya "No results" (pola L3.6/L3.7a) dan nama aksesibel "Search activity"/"Activity category".
- Tidak dikerjakan: kotak "Show:" status ala mockup (tombol status lama dipertahankan), "Open in Inbox". Kandidat sub-fase terpisah.

## Hasil
- vitest `components/tasks` 21/21 (+3: chip per kategori, cari + chip + status, No results); `design-tokens` + `motion` hijau; `tsc` bersih; `npm run lint` 0 galat (39 peringatan lama).
- Electron nyata 1280x800 terang + gelap: 14/14 (`apps/desktop/test/l4-7c-activity-chip-cari-interaksi.mjs`, seed L4.7a). Seed tidak punya item Chats/Jobs (hitungan 0); kategori itu dicakup vitest. PNG: `activity-*.png`, `chip-coding-*.png`, `noresults-*.png`.
