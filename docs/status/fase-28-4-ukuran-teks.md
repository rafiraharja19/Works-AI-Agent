# Fase 28.4: ukuran teks per 1 px, Ctrl+Scroll, dan Full Screen Settings

- Status: **selesai implementasi, Vitest/typecheck/lint dan uji Electron terang/gelap 720/1280/1920 lulus; PR terbuka ke `main` menunggu `ci-ok` hijau dan tinjauan pemilik**
- Diperbarui: 2026-12-09 WIB (Works UI, Gemini 4 Neon, item papan 71)
- Branch / worktree: `fase-28-4-ukuran-teks` di `D:\Works-AI-Agent\fase-28-4-ukuran-teks`
- Acuan: `docs/design/rencana-fase-27-36.md` (§2, §3 butir C8 & H4, §5 Fase 28 irisan 28.4), `docs/design/works-design.md` (§2.1 palet gelap)

## Ringkasan perubahan
- `apps/ui/src/lib/appearance.ts`:
  - `textSize` kini angka per 1 px dengan batas `TEXT_SIZE_MIN = 10`, `TEXT_SIZE_MAX = 28`, bawaan `DEFAULT_TEXT_SIZE = 16`, preset `xs=12`, `sm=14`, `md=16`, `lg=18`.
  - `parseTextSize` & `clampTextSize` memigrasikan nilai lama (`xs`/`sm`/`md`/`lg` maupun kunci lama `works.textSize` `small`/`default`/`large`) serta string angka (`"15"`, `"15px"`) secara aman; masukan tak valid jatuh ke `16`.
  - `applyAppearance` memasang `data-text-size` + inline `--chat-body-size: <px>px` (menghapus keduanya saat bawaan `16`) dan saat `settingsSize === "fullscreen"` memasang `data-settings-size="fullscreen"` serta lima properti `--settings-w/h/top/shift/room` tanpa menyentuh `styles.css`.
  - `stepTextSize` & `handleTextSizeWheel` dipasang di `subscribeAppearanceStorage()` (`wheel` `{ passive: false }`): `Ctrl+Scroll` menggeser ukuran ±1 px sampai batas min/maks tanpa mengganggu scroll biasa tanpa `Ctrl`, dan sinkron antar-jendela (termasuk side chat) tetap aktif.
- `apps/ui/public/theme-init.js`: menyelaraskan parsing `textSize` (termasuk migrasi kunci lama), pemasangan `--chat-body-size`, dan variabel `settingsSize="fullscreen"` sebelum render agar tanpa kedip.
- `apps/ui/src/components/settings/appearance-section.tsx`:
  - Baris `Transcript text size` menambah segmen `Custom` dengan stepper per 1 px (`−`, input angka 10–28 `px`, `+`) dan menyinkronkan tampilan live lewat `APPEARANCE_EVENT` (saat diubah lewat `Ctrl+Scroll` atau jendela lain).
  - Baris `Settings size` menambah pilihan `Full screen` (`fullscreen`).
- Uji Vitest: `apps/ui/src/lib/appearance.test.ts`, `apps/ui/src/components/settings/appearance-section.test.tsx`, `apps/ui/src/components/side-chat-window.test.tsx`.

## Verifikasi
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui`: lulus (0 galat).
- Vitest (`appearance.test.ts`, `appearance-section.test.tsx`, `side-chat-window.test.tsx`, `settings-panes.test.tsx`, `design-tokens.test.ts`): 93/93 lulus.
- Uji Electron nyata (terang & gelap, `720x800`, `1280x800`, `1920x1080`, `WORKS_DATA_DIR` terisolasi): 29/29 lulus (Custom +1 px, Ctrl+Scroll +1 px, scroll biasa diabaikan, Full Screen Settings tepat di bawah strip kontrol 48 px, 0 horizontal scroll, persistensi setelah reload tanpa kedip, Ctrl+Scroll di chat).
- Screenshot: `docs/design/screenshots/fase-28-4-ukuran-teks/`.
