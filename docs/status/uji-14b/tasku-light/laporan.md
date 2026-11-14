# Uji tema Tasku light (P27, implementasi)

Branch `fase-14b-tasku-light`. Sumber nilai: [laporan audit](../../../design/tasku-light/laporan.md) §2–§4. Skrip uji: `apps/desktop/test/p27-tasku-light-interaksi.mjs` (Electron nyata, data sementara `WORKS_DATA_DIR`, DB nyata tidak disentuh). PNG di folder ini: `p27-tasku-light-<layar>-<1280|1712>.png`, regresi `p27-{light,dark,system}-settings-appearance-<w>.png`.

## Hasil
- Vitest UI penuh: 1449 lulus. `tsc --noEmit` UI bersih. `apps/desktop` `node --test test/units.test.mjs`: 71 lulus, 0 gagal.
- Uji Electron: 25 pemeriksaan, 0 gagal (klik pilihan Theme, token, color-scheme, tahan reload, 6 layar × 2 lebar, regresi Light/Dark/System).
- `test:ui-sweep --tier quick`: 0 kegagalan baru, 0 dikenal, 2 catatan a11y (tidak membuat gagal). Sweep memakai tema bawaannya (bukan Tasku light), jadi ini regresi Light/Dark, bukan cakupan Tasku light.

## Token yang dipakai
Blok `:root[data-theme="tasku-light"]` di `apps/ui/src/styles.css` = salinan blok light dengan nilai laporan §2: `--bg #f3ecdc`, `--bg-elev #faf3e1`, `--card`/`--grouped-card #fffaee`, `--fg #1a1610`, `--muted #6b6358`, `--accent`/`--primary #c2410c`, `--accent-link #a8360a`, status, chart, kode (`#1a1610`/`#f3ecdc`), `--overlay` 0,5. Teal `#0e7490` hanya di `--status-info`. Inter, Source Serif, radius 8/12/16 tidak diubah.

**Keputusan pemilik (2026-11-15, lewat main chat):** `--destructive-text #ae1919` dan ikon `Sunrise` disetujui. Alasan penyimpangan dari peta: `--destructive-text` `#ae1919` (peta: `#b91c1c`). Pil `text-destructive-text` di atas `bg-destructive/15` hanya 4,31:1 dengan `#b91c1c` (tes kontras yang sudah ada gagal). `#ae1919` = 4,73:1 (di `--bg`) / 5,30 (di card). `--status-danger-text` tetap `#b91c1c`.

## Rasio terukur (tes `design-tokens.test.ts`, bagian "Tasku light" + loop tema)
- fg/bg 15,30; muted/bg 5,02; accent-link `#a8360a`/bg 5,58, /card 6,31, di tint 12% 4,66.
- destructive-text `#ae1919`: /bg 6,04; pil 15% 4,73.
- Border-emphasis/bg 3,42, /card 3,86; disabled 4,76; semua pasangan teks, tint, switch, primary lolos seperti light/dark.
- Kontras tinggi (turunan TasKU): muted/bg 10,13; accent-link `#8f2f09` 6,92; border-emphasis 12,43; border 5,43.

## Selektor tema yang diubah (`styles.css`)
- Baru: `:root[data-theme="tasku-light"]`, `:root[data-theme="tasku-light"][data-contrast="more"]`, dan varian dalam `@media (prefers-contrast: more)`.
- `:root[data-contrast="more"]:not([data-theme="light"])` → `:not([data-theme="light"], [data-theme="tasku-light"])`; idem `:root:not([data-theme="light"])` di dalam `@media (prefers-contrast: more)`. Tanpa ini Tasku light kena kontras tinggi gelap.
- `@custom-variant dark` tidak berubah (hanya `data-theme="dark"`).
- Konsumen lain sudah memperlakukan non-`dark` sebagai terang tanpa perubahan: `use-code-theme.ts`, `chat-artifact-diagram.tsx`, `chat-artifact-webapp.tsx`, `chat-office-preview.tsx` (semua cek `=== "dark"`).

## Perubahan lain
- `lib/theme.ts`: `ThemeChoice`/`ResolvedTheme` + `tasku-light`; `color-scheme` = light. System tidak pernah menghasilkan Tasku light.
- `public/theme-init.js`: setara (dijaga `theme.test.ts`). `lib/api.ts`: tipe `setTheme`.
- `settings/appearance-section.tsx`: opsi keempat "Tasku light", ikon `Sunrise` (lucide). Segmented 4 opsi muat di 1280 dan 1712 (ikon saja, label sebagai nama aksesibel).
- `apps/desktop/src/theme.mjs`: `THEME_COLORS["tasku-light"]` (`#f3ecdc`, simbol `#1a1610`), `DIM_ALPHA` 0,5, `nativeThemeSource()` (Electron `nativeTheme` hanya mengenal system/light/dark, jadi Tasku light → light); `main.mjs` memakainya di 2 tempat.
- Tes: `design-tokens.test.ts`, `theme.test.ts`, `units.test.mjs`. Aturan lama "tanpa `#c2410c`" kini mengecualikan blok Tasku light.

## Belum/Tidak dicek
- Strip tombol jendela asli: CDP tidak menangkap overlay asli; hanya dicek lewat unit test (`titleBarOverlay("tasku-light")` = `#f3ecdc` + simbol `#1a1610`). Cek mata oleh pemilik disarankan.
- Sweep tidak mencakup Tasku light (lihat Hasil); Tasku light hanya diuji lewat skrip P27.
- Konten chat dengan diff dan kode: seed hanya menampilkan kartu izin shell dengan blok kode; diff/artifact tidak ada di data seed yang dibuka.
- Gelap/terang OS dengan System tidak digonta-ganti di Electron (dicek unit: `resolveTheme`).
