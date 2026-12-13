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
   - `apps/desktop/test/32-7-sapuan-teks-interaksi.mjs`: memperbarui pemeriksaan `overflowY === "auto"` agar membaca `[data-settings-pane-scroll]` dengan fallback `nav`.
3. **Penghapusan header judul dan deskripsi pane Settings (revisi pemilik PR #962):**
   - `apps/ui/src/routes/settings.tsx`: menghapus seluruh bar header pane kanan (`active.label`, `<p data-pane-blurb>`, dan pembatas `border-b-[0.5px]`) serta properti `blurb` yang tidak lagi dipakai dari `Pane` dan `PANES`. Pembungkus pane kanan diubah menjadi `relative flex min-h-0 min-w-0 flex-1 flex-col`, tombol `<DialogPrimitive.Close>` (`×`, `sr-only` `"Close"`) diposisikan melayang di sudut kanan atas (`absolute right-3 top-3 z-(--z-raised)`), dan wadah isi `ref={body}` diberi `px-5 pb-4 pt-12` agar konten dan kontrol kanan atas semua pane bersih dari tumpang tindih tombol `×`.
   - `apps/ui/eslint-arbitrary-sizes.js`: menghapus entri `"min-h-[52px]"` yang tidak lagi dipakai setelah penghapusan bar header pane kanan (`arbitrary-sizes.test.ts`).
   - `apps/ui/src/routes/settings-panes.test.tsx`: memperbarui `Settings frame (22U)` agar memastikan `[data-pane-blurb]` tidak dirender pada seluruh 17 pane, header judul pane kanan tidak ada, dan tombol `Close` tetap hadir serta menutup modal saat diklik.
   - `apps/desktop/test/fix-settings-sidebar-header-interaksi.mjs`: menghapus ketergantungan `waitFor` pada `[data-pane-blurb]` dan menambah verifikasi tombol `Close` terlihat, dapat diklik, serta bebas overlap di `Chat`, `Appearance`, `Models & keys`, `Access`, `Remote`, `Desktop`, dan `Diagnostics` (`1280x800` dan `720x800`).
   - `apps/desktop/test/u-settings-manual-interaksi.mjs`: menghapus pemeriksaan `!st.blurb` yang usang.

## Bukti Verifikasi
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui`: 0 errors (73 warning `react-refresh/only-export-components` pra-ada di berkas lain).
- Vitest terfokus (`rtk vitest run --maxWorkers=2 src/settings-font-scale.test.ts src/routes/settings-panes.test.tsx src/design-tokens.test.ts src/arbitrary-sizes.test.ts`): **4/4 berkas lulus**.
- `npm run build -w @works/ui`: lulus.
- Uji Electron nyata (`node apps/desktop/test/fix-settings-sidebar-header-interaksi.mjs`): **42/42 cek lulus**:
  - Judul `"Settings"` terukur `19px` di `light` dan `dark` (UI size default).
  - `nav` memiliki `overflowY: hidden` dan `[data-settings-pane-scroll]` memiliki `overflowY: auto`.
  - `scrollBox.top >= searchInput.bottom` (selisih `4px`).
  - Pada `scrollTop === 0`, grup `GENERAL` berada di bawah lapisan pudar (`pointer-events: none`).
  - Pada `scrollTop > 0` (`1280x800` `scrollTop=127.2`, `1280x480` `scrollTop=180`), item tergulir memudar di dalam `scrollBox` tanpa overlap `searchInput` (`elementFromPoint` pada searchbox tetap `searchInput`).
  - `720x800` dan `720x600` (`light` & `dark`): strip horizontal dapat digulir (`overflowX: auto`, `scrollWidth > clientWidth`), `0` horizontal scroll halaman, dan `0` teks terpotong.
  - Tanpa `[data-pane-blurb]` dan tanpa header kanan; tombol `Close` terlihat, dapat diklik (`elementFromPoint`), dan `0` overlap pada `Chat`, `Appearance`, `Models & keys`, `Access`, `Remote`, `Desktop`, dan `Diagnostics` (`1280x800` & `720x800`).

## Daftar Screenshot (`docs/design/screenshots/fix-settings-sidebar-header/`)
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x800-top.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x800-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-1280x480-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-720x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-light-720x600.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-models-light-1280x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-models-light-720x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x800-top.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x800-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-1280x480-scrolled.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-720x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-sidebar-dark-720x600.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-models-dark-1280x800.png`
- `docs/design/screenshots/fix-settings-sidebar-header/settings-models-dark-720x800.png`
