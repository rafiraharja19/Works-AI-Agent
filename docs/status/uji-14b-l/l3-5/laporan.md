# Laporan 14b-L L3.5 — Pakai ToolList

Branch `fase-14b-l3-5-toollist`. Keputusan: [keputusan-3c/l3-5.md](../../keputusan-3c/l3-5.md). Backend tidak disentuh.

## Perubahan
- `ToolList`: prop `readOnly`.
- `lib/tool-groups.ts` (`groupTools`): Built-in, satu grup per server MCP (awalan `server__` dibuang dari label), Created; tier ≠ read → "Write tools".
- Subagents › form profil: kotak centang datar diganti `ToolList` (pilihan tetap `form.tools`; peringatan izin dan baris "Not available to subagents" tetap).
- Skills & tools › Installed › Tools: daftar datar diganti `ToolList` read-only.

## Uji (bertahap, `--maxWorkers=2`)
- Folder `components/settings` 256, `components/knowledge` 26, `components/ui` 111, `lib` 383, `routes` + design-tokens + motion 170: lulus. Tes baru: `tool-groups.test.ts`, readOnly di `tool-list.test.tsx`, picker di `subagents-section.test.tsx`, ToolsCard (grup, tanpa checkbox, cari). `tsc` bersih, `eslint` 0 galat.
- Electron nyata terang + gelap 1280: 14/14 (`apps/desktop/test/l3-5-toollist-interaksi.mjs`), PNG `l3-5-{light,dark}-{installed,subagents}-toollist.png`.
- Suite penuh: CI.
