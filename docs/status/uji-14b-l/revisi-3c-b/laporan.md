# Laporan revisi 3c B (R4, R5, R6)

Branch `fase-14b-revisi-3c-b`. Keputusan: [keputusan-3c/revisi-b.md](../../keputusan-3c/revisi-b.md). Backend tidak disentuh.

## Perubahan
- R4: `components/knowledge/tab-counts.ts` (`useSkillsToolsCounts`) + label tab di `routes/skills-tools.tsx`.
- R5: `Link` "Manage MCP servers" di `tools-card.tsx` → `/settings?section=access`.
- R6: `ToolList` item `disabled` (+ `useId` untuk alasan), `groupTools` menangani `source: "locked"`, form profil Subagents memuat tool terkunci di grup terkunci; paragraf "Not available to subagents: …" dihapus.

## Uji (bertahap, `--maxWorkers=2`)
- `routes` 47→49, `components/knowledge` 29, `components/ui` 113, `components/settings` 264, `lib/tool-groups` 3: lulus. Tes baru: hitungan tab, tautan MCP, ToolList disabled (aria-describedby, hitungan, Select all), groupTools locked, picker Subagents. `tsc` bersih, `eslint` 0 galat.
- Electron nyata terang + gelap 1280: 12/12 (`apps/desktop/test/revisi-3c-b-interaksi.mjs`): "Installed · 13", tautan membuka Access, >5 tool terkunci disabled dengan alasan. PNG di folder ini.
- Suite penuh: CI.
