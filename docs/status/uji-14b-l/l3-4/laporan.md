# Laporan 14b-L L3.4 Tool activity Collapsed/Expanded

- Branch: `fase-14b-l3-4-tool-activity`. Acuan: L0.2 permukaan 10 (`act-collapsed`, `act-expanded`).
- Backend: tanpa perubahan. Kunci `ui.tool_activity_view` (`collapsed`|`expanded`, bawaan collapsed) sudah ada di `app_settings` lewat `GET|PUT /api/ui-settings` (tes `test_b3_data.py`). Tanpa migrasi.
- UI: pane baru **Chat** (grup General, paling atas sesuai nav mockup) di `components/settings/chat-section.tsx`: kartu "Messages" dengan baris Tool activity (Segmented Collapsed/Expanded, simpan otomatis + toast Saved) dan kartu "Preview" ("Ran 3 commands", daftar git status / pytest -q / git diff --stat saat Expanded, catatan mengikuti mockup).
- `lib/tool-activity-view.ts`: `useToolActivityView()` (query `["ui-settings"]`, bawaan collapsed sampai terbaca).
- `activity-group.tsx` (`ToolGroup`): keadaan awal grup selesai-OK = setelan; grup berjalan/galat/dibatalkan tetap terbuka; klik per giliran dan Collapse/Expand all tetap menang (`manual`).
- Di luar lingkup (mockup juga menggambar baris "Show timestamps" dan "Show reasoning" di pane Chat): tidak ada setelan itu di Works, tidak dibuat. Perlu keputusan pemilik bila diinginkan.
- Tes: vitest `chat-section.test.tsx` (2), `activity-group.test.tsx` (+2 expanded/collapsed), `settings-panes.test.tsx` diperbarui; `design-tokens.test.ts` 117 lulus; `eslint src` 0 galat; `tsc --noEmit` bersih.
- Uji Electron nyata (`apps/desktop/test/l3-4-tool-activity-interaksi.mjs`, data seed sementara, terang + gelap): 24/24 lulus: pane terbuka, pilihan tersimpan setelah muat ulang, grup giliran baru mengikuti setelan, toggle per giliran, galat selalu terbuka.
- Tangkapan: `*-pane-{collapsed,expanded}.png`, `*-giliran-{collapsed,expanded}.png` (light/dark) di folder ini.
