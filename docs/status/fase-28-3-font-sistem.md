# Fase 28.3: font sistem — IPC daftar font OS + `FontAutocomplete`

- Status: **selesai implementasi, uji IPC desktop, typecheck/lint/Vitest penuh, dan uji Electron terang/gelap 720/1280/1920 lulus; PR terbuka ke `main` menunggu `ci-ok` hijau dan tinjauan pemilik**
- Diperbarui: 2026-12-09 WIB (Works UI, Gemini 4 Neon, item papan 72)
- Branch / worktree: `fase-28-3-font-sistem` di `D:\Works-AI-Agent\fase-28-3-font-sistem`
- Acuan: `docs/design/rencana-fase-27-36.md` (§2, §3 butir G5, §5 Fase 28 irisan 28.3), `docs/design/works-design.md` (§2.1 palet gelap)

## Ringkasan perubahan

1. **IPC daftar font OS yang aman di Electron (`apps/desktop/src/system-fonts.mjs`, `apps/desktop/src/main.mjs`, `apps/desktop/src/preload.cjs`, `apps/ui/src/lib/api.ts`)**
   - Kanal `desktop:list-system-fonts` di proses utama memakai `assertTrusted(event)` dan menolak semua argumen dari renderer (`validateListSystemFontsArgs`).
   - Memanggil utilitas sistem dengan jalur absolut terpin tanpa shell (`powershell.exe -NoProfile -NonInteractive` `InstalledFontCollection` di Windows; `system_profiler` di macOS; `fc-list` di Linux) dan cache TTL 60 detik.
   - `sanitizeFontFamilies` hanya meloloskan nama keluarga font aman (`FONT_FAMILY_PATTERN`, tanpa path/ekstensi berkas), deduplikasi case-insensitive, terurut abjad; kegagalan perintah atau OS tak didukung jatuh kembali aman ke `[]`.
   - `preload.cjs` mengekspos `window.works.desktop.listSystemFonts()` tanpa meneruskan argumen; `DesktopBridge` di `apps/ui/src/lib/api.ts` disinkronkan.
2. **Konfigurasi font bundel & preferensi font OS (`apps/ui/src/lib/local-fonts.ts`, `apps/ui/src/lib/appearance.ts`, `apps/ui/public/theme-init.js`)**
   - `BUNDLED_FONTS` dan `getBundledFonts()` menyediakan daftar font bundel yang bisa diperluas tanpa menyentuh `styles.css`, `apps/ui/package.json`, atau `THIRD_PARTY_NOTICES.md` (irisan paralel 28.2).
   - `loadSystemFonts()` memakai IPC Electron sebagai sumber utama dengan cadangan `window.queryLocalFonts()`; `loadMonospaceFonts()` menyaring hasil `loadSystemFonts()` dengan heuristik canvas.
   - `Appearance` menambah `uiFontFamily` (selaras dengan `codeFont` dan tetap mempertahankan perilaku 28.4 `textSize` 1 px, `Ctrl+Scroll`, `settingsSize: "fullscreen"`). `applyAppearance()` dan `public/theme-init.js` menerapkan `--font-sans`/`--font-display` dan `--font-code-user` secara sinkron tanpa FOUC, dan listener `storage` (27.3) menyinkronkan perubahan ke semua jendela termasuk side chat.
   - `resolveAvailableFont()` menjatuhkan font tersimpan yang tidak lagi ada di OS/bundel kembali ke bawaan (`""`) tanpa galat.
3. **`FontAutocomplete` dan integrasi Appearance (`apps/ui/src/components/settings/font-autocomplete.tsx`, `apps/ui/src/components/settings/appearance-section.tsx`)**
   - Komponen baru `FontAutocomplete` dengan pencarian real-time, pengelompokan `Presets` / `Bundled` / `System`, navigasi keyboard penuh, indikator memuat, dan panel pratinjau langsung (`data-testid="font-live-preview"`) yang berubah saat hover atau navigasi keyboard.
   - Terpasang pada `Interface font` dan `Code font` di `Settings > Appearance`.

## Verifikasi

- `npm run typecheck -w @works/ui`: lulus (0 galat)
- `npm run lint -w @works/ui`: lulus (0 error)
- `vitest run --maxWorkers=2` penuh: **779 berkas, 2.134 tes lulus, 0 gagal** (termasuk `font-autocomplete.test.tsx`, `appearance.test.ts`, `local-fonts.test.ts`, `appearance-section.test.tsx`)
- `npm test -w @works/desktop`: **95/95 lulus** (termasuk 4 uji IPC `system-fonts`)
- Uji Electron nyata (`light` + `dark`, lebar `720`/`1280`/`1920`, `WORKS_DATA_DIR` terisolasi): **20/20 lulus, 0 gagal** (IPC mengembalikan 362 font OS aman, 0 horizontal scroll di semua ukuran, pencarian + pratinjau langsung + pilihan `Segoe UI` & `Consolas` bertahan setelah reload, font tak ada di OS jatuh kembali ke bawaan tanpa galat)
- Bukti tangkapan layar: `docs/design/screenshots/fase-28-3-font-sistem/` (`light` & `dark` pada `1280` autocomplete, `720`, `1920`)
