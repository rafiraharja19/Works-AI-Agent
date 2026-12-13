# Status: fix-settings-sidebar-header

- Cabang: `fix-settings-sidebar-header` (basis `origin/main` @ `b074480d`)
- Diperbarui: 2026-12-13
- Status: siap ditinjau pemilik (PR dibuka, menunggu persetujuan screenshot — belum di-merge)

## Ringkasan Perubahan
1. **Ukuran judul `"Settings"` (+5 px):**
   - `apps/ui/src/styles.css`: memperbarui `--settings-modal-title` dari `var(--text-body)` menjadi `calc(var(--text-body) + 5px)` (`14px -> 19px` pada UI size default; tetap `+5px` di `small` dan `large`).
   - `apps/ui/src/settings-font-scale.test.ts`: memperbarui assertion `--settings-modal-title` ke `calc(var(--text-body) + 5px)`.
2. **Pemisahan wadah gulir sidebar Settings & lapisan pudar di bawah searchbox:**
   - `apps/ui/src/routes/settings.tsx`: mengubah `<nav aria-label="Settings panes">` menjadi kolom flex tidak menggulir (`overflow-hidden md:flex md:min-h-0 md:w-70 md:flex-col md:p-0`), memisahkan header tetap (`DialogPrimitive.Title` `"Settings"` + `Search settings`) di luar kontainer gulir, serta menempatkan `#settings-results` dan `<ul>` daftar pane di kontainer gulir dalam `[data-settings-pane-scroll]` (`ref={paneList}`, `overflow-x-auto md:h-full md:overflow-x-hidden md:overflow-y-auto md:px-3 md:pb-3.5 md:pt-5`) dengan lapisan pudar `pointer-events-none hidden h-5 bg-gradient-to-b from-surface to-transparent md:block` di tepi atas wadah daftar.
   - Pada `scrollTop === 0`, `GENERAL` dan hasil pencarian dimulai di bawah area pudar sehingga tetap tajam penuh; saat `scrollTop > 0`, item yang tergulir memudar halus di bawah searchbox dan terklip di dalam `[data-settings-pane-scroll]` tanpa melewati belakang searchbox. Tampilan sempit (`< md`, `720px`) tetap menjadi strip horizontal yang dapat digulir.
   - `apps/ui/src/routes/settings-panes.test.tsx`: menambah uji struktur header tetap, `[data-settings-pane-scroll]`, lapisan pudar, serta penempatan `#settings-results` dan `<ul>`.
   - `apps/desktop/test/32-7-sapuan-teks-interaksi.mjs`: memperbarui pemeriksaan `overflowY === "auto"` agar membaca `[data-settings-pane-scroll]` dengan fallback `nav`.
   - `apps/desktop/test/fix-settings-sidebar-header-interaksi.mjs`: skrip uji Electron nyata dengan `WORKS_DATA_DIR` sementara, `NO_PROXY=127.0.0.1,localhost`, dan port CDP bebas (`freePort()`).

## Bukti Verifikasi
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui` (diverifikasi penuh via `rtk bypass`): 0 errors (73 warning `react-refresh/only-export-components` pra-ada di berkas lain).
- Vitest terfokus (`--maxWorkers=2 src/settings-font-scale.test.ts src/routes/settings-panes.test.tsx src/design-tokens.test.ts`): **3/3 berkas, 169/169 tes lulus**.
- `npm run build -w @works/ui`: lulus (`vite build` selesai dalam 2.04s).
- Uji Electron nyata (`node apps/desktop/test/fix-settings-sidebar-header-interaksi.mjs`): **22/22 cek lulus**:
  - Judul `"Settings"` terukur `19px` di `light` dan `dark` (UI size default).
  - `nav` memiliki `overflowY: hidden` dan `[data-settings-pane-scroll]` memiliki `overflowY: auto`.
  - `scrollBox.top >= searchInput.bottom` (selisih `4px`).
  - Pada `scrollTop === 0`, grup `GENERAL` berada di bawah lapisan pudar (`pointer-events: none`).
  - Pada `scrollTop > 0` (`1280x800` `scrollTop=127.2`, `1280x480` `scrollTop=180`), item tergulir memudar di dalam `scrollBox` tanpa overlap `searchInput` (`elementFromPoint` pada searchbox tetap `searchInput`).
  - `720x800` dan `720x600` (`light` & `dark`): strip horizontal dapat digulir (`overflowX: auto`, `scrollWidth > clientWidth`), `0` horizontal scroll halaman, dan `0` teks terpotong.

## Daftar Screenshot (`docs/design/screenshots/fix-settings-sidebar-header/`)
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x800-top.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x800-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x480-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-720x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-720x600.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x800-top.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x800-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x480-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-720x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-720x600.png`
