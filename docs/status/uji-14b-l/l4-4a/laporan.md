# Laporan 14b-L L4.4a — Skills & tools: kerangka + tab Installed

Branch `fase-14b-l4-4a-skills-tools`. Tanpa teks UI baru: label "Skills & tools", "Installed/Catalog/Waiting/Sources", dan "Search skills and tools" (nama aksesibel) dari brief/mockup; ListToolbar memakai placeholder bawaannya ("Search…").

## Perubahan
- Rute baru `/skills-tools` (`routes/skills-tools.tsx`, `?tab=installed|catalog|waiting|sources`, bawaan installed). `routeTree.gen.ts` disunting tangan (generator tsr tak terpasang), mengikuti pola rute lain.
- Installed = `SkillsTab` (dulu Knowledge › Skills) + kartu Tools (`components/knowledge/tools-card.tsx`, dipindah dari Developer › Tools) + `PluginsSection` (dulu Settings › Connectors), dengan satu `ListToolbar` (cari) di atas yang menyaring skill, tool, dan plugin terpasang.
- Catalog/Waiting/Sources: `EmptyState` tanpa teks (ikon saja) = kerangka untuk L4.4b.
- Knowledge: tab Skills dihapus; segmen "Skills & tools" membuka halaman baru (cara masuk dari UI).

## Tautan lama → tujuan
| Lama | Tujuan |
|---|---|
| `/knowledge?tab=skills` | `/skills-tools?tab=installed` (redirect `beforeLoad`) |
| `/settings?section=plugins` (pane Connectors dihapus) | `/skills-tools?tab=installed` (validateSearch + redirect) |
| Link Inbox "Review and install" (route knowledge, tab skills) | `/skills-tools?tab=installed` langsung |
| Link di Browser & vault ("Plugins & skills") | `/skills-tools?tab=installed` |
| Developer › kartu Tools | pindah ke Installed (kartu dihapus dari Developer) |
| `/knowledge?tab=catalog&item=…` (git-row) | tidak berubah; Catalog tetap di Knowledge sampai L4.4b |

## Keputusan/catatan untuk main chat
1. **Antrean persetujuan** (skill/tool/plugin Waiting) dan form Install tetap tampil di dalam tab Installed, bukan Waiting, supaya tidak ada fitur hilang selama tab Waiting masih kerangka. L4.4b memindahkannya.
2. **`ToolList` tidak dipakai**: komponen itu berbasis pilihan (selected/onChange), tidak cocok untuk daftar terpasang. Yang dipakai `ListToolbar`.
3. Cara masuk ke halaman = segmen "Skills & tools" di toolbar Knowledge (mockup menaruhnya di Knowledge; sidebar tidak diubah). Alternatif bila pemilik mau: entri sidebar sendiri.
4. Teks lama "waits for your approval in Knowledge, Tools" di form Create tool tidak diubah (teks baru = titik berhenti).

## Hasil uji (bertahap, `--maxWorkers=2`, satu folder per kali)
- `routes` 42/42 (tes baru `skills-tools.test.tsx`: empat tab, Installed memuat tiga sumber, pencarian, tab kosong, redirect tiap tautan lama, segmen Knowledge), `components/knowledge` 26/26, `components/settings` 247/247, `lib` 380/380, tes terkait (pages, inbox, inspector, app-toolbar/sidebar, design-tokens, motion, a11y, removed-modules, eslint-rules) 281/281.
- Tes Tools dipindah dari `developer-section.test.tsx` ke `components/knowledge/tools-card.test.tsx`.
- `tsc --noEmit` bersih; `eslint src`: 0 galat.
- Electron nyata (data sementara kosong), terang + gelap 1280: 16/16 (`apps/desktop/test/l4-4a-skills-tools-interaksi.mjs`). PNG `l4-4a-{light,dark}-{installed,catalog-kosong,tautan-knowledge-skills,tautan-settings-plugins}.png`.
- Belum: suite penuh (CI). Data uji Electron kosong, jadi daftar berisi hanya diuji di vitest.
