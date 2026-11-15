# Laporan 14b-L L4.4b — Catalog / Waiting / Sources

Branch `fase-14b-l4-4b-catalog-waiting`. Tanpa teks UI baru (semua judul/catatan dipindah dari komponen lama). Keputusan: [keputusan-3c/l4-4b.md](../../keputusan-3c/l4-4b.md).

## Perubahan
- Tab **Waiting**: `SkillsWaiting` (antrean skill + "Install a skill" + antrean tool agen) + `PluginsWaiting` ("Add a plugin" + antrean plugin) + `CatalogTab view="waiting"` (antrean katalog).
- Tab **Catalog**: `CatalogTab view="catalog"` (Recommended + Installed from the catalog).
- Tab **Sources**: `CatalogTab view="sources"` (Your manifest folder + Import from a repository).
- Tab **Installed**: tool aktif, skill terpasang, plugin terpasang (`PluginsInstalled`); antrean dan form Install tidak ada lagi di sini.
- `ToolsSection` dibelah (`part="waiting" | "in-use"`), `PluginsSection` dibelah (`PluginsWaiting`, `PluginsInstalled`), `CatalogTab` menerima `view`.
- Knowledge: tab Catalog dihapus; tautan `?tab=catalog&item=` (dan link PR di kartu Git session rail) → `/skills-tools?tab=catalog&item=`.

## Hasil uji (bertahap, `--maxWorkers=2`)
- `routes` 45, `components/knowledge` 26, `components/settings` 251, `components/inspector` 64, plus design-tokens/motion/pages/removed-modules 137: semua lulus. `tsc` bersih, `eslint` 0 galat.
- Electron nyata (data sementara), terang + gelap 1280: 26/26 (`apps/desktop/test/l4-4b-catalog-waiting-interaksi.mjs`); PNG `l4-4b-{light,dark}-{installed,waiting,catalog,sources,tautan-*}.png`.
- Suite penuh: CI.
