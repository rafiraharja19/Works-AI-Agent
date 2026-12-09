# Fase 28.2: paket font lokal offline 🔒

- Status: **selesai implementasi, audit npm (0 kerentanan pada paket baru), verifikasi typecheck/lint/Vitest penuh, dan uji Electron offline 720/1280/1920 lulus; PR terbuka ke `main` menunggu `ci-ok` hijau dan tinjauan pemilik atas dependensi dan lisensi sebelum merge**
- Diperbarui: 2026-12-09 WIB (Works UI, Gemini 4 Neon, item papan 70)
- Branch / worktree: `fase-28-2-paket-font` di `D:\Works-AI-Agent\fase-28-2-paket-font`
- Acuan: `docs/design/rencana-fase-27-36.md` (§2, §3 butir G5, §5 Fase 28 irisan 28.2)

## Perubahan utama

1. **Dependensi npm dipin versi eksak (`apps/ui/package.json` + `package-lock.json`):**
   - `@fontsource-variable/geist@5.3.1` (SIL OFL-1.1)
   - `@fontsource-variable/geist-mono@5.3.1` (SIL OFL-1.1)
   - `@fontsource-variable/fira-code@5.3.1` (SIL OFL-1.1)
   - `@fontsource/noto-sans-symbols-2@5.3.1` (SIL OFL-1.1)
   - `@fontsource-variable/inter` dan `@fontsource-variable/jetbrains-mono` tetap dipertahankan.
2. **Aset lokal `Symbols Nerd Font Mono` (`apps/ui/public/fonts/`):**
   - Diunduh dari rilis resmi GitHub `ryanoasis/nerd-fonts` `v3.5.1` (`NerdFontsSymbolsOnly.zip`, sha256 `fdca3682534f6f65e1ccb2345b0362ccf67d9b8eca7c8025330946e93e2473bc`) ke direktori sementara terpisah tanpa mengeksekusi skrip di dalamnya, dikompres dari `SymbolsNerdFontMono-Regular.ttf` (2,610,012 B) ke `apps/ui/public/fonts/symbols-nerd-font-mono.woff2` (1,229,388 B, sha256 `b9e4e6812ea40d1a4679ecc349a74d38792acc8382f235c30b69a820bfef4109`).
   - Salinan lisensi MIT disimpan di `apps/ui/public/fonts/LICENSE-NerdFonts.txt`.
3. **Deklarasi `@font-face` dan fallback stack (`apps/ui/src/styles.css`):**
   - Hanya menambah deklarasi `@font-face` (`font-display: swap`) untuk `Geist`, `Geist Mono`, `Fira Code` (subset `latin` saja), `Noto Sans Symbols 2` (subset `symbols` saja), dan `Symbols Nerd Font Mono` (PUA `U+E000-F8FF, U+F0000-FFFFD, U+100000-10FFFD`).
   - Menambahkan `"Symbols Nerd Font Mono"` dan `"Noto Sans Symbols 2"` ke fallback `--font-mono`, serta `"Noto Sans Symbols 2"` ke fallback `--font-sans`/`--font-display`/`--font-serif`.
   - Blok warna `styles.css`, `lib/appearance.ts`, `appearance-section.tsx`, `theme-init.js`, dan `apps/desktop` tidak disentuh.
4. **Pencatatan lisensi (`THIRD_PARTY_NOTICES.md`):**
   - Menambah 4 paket `@fontsource*` ke tabel `## npm` dan tabel rinci `## Paket font lokal (28.2, bundel offline)` (nama, versi, sumber, lisensi, tanggal, SHA-256, dan teks MIT Nerd Fonts).
5. **Uji otomatis (`apps/ui/src/fonts.test.ts`):**
   - Memverifikasi semua `@font-face` lokal (tanpa URL jaringan), `font-display` aman, header biner `wOF2` valid, subset terkendali, versi eksak, dan kelengkapan `THIRD_PARTY_NOTICES.md`.

## Ukuran bundel (`apps/ui/dist`)

| Berkas font baru | Lokasi di `dist/` | Ukuran |
|---|---|---|
| `geist-latin-wght-normal-*.woff2` | `dist/assets/` | 29,400 B (28.7 KiB) |
| `geist-mono-latin-wght-normal-*.woff2` | `dist/assets/` | 23,128 B (22.6 KiB) |
| `fira-code-latin-wght-normal-*.woff2` | `dist/assets/` | 36,276 B (35.4 KiB) |
| `noto-sans-symbols-2-symbols-400-normal-*.woff2` | `dist/assets/` | 382,424 B (373.5 KiB) |
| `symbols-nerd-font-mono.woff2` | `dist/fonts/` | 1,229,388 B (1,200.6 KiB) |
| **Total tambahan bundel font** | | **1,700,616 B (1.62 MiB)** |

## Verifikasi

- `npm audit`: 0 kerentanan pada 4 paket font baru (total repo tidak bertambah kerentanan tinggi/kritis baru).
- `npm run typecheck -w @works/ui`: 0 galat.
- `rtk lint` (ESLint `apps/ui`): 0 galat.
- `npm run build -w @works/ui`: lulus (`dist/` hanya memuat subset latin/simbol).
- Vitest penuh (`@works/ui`, `--maxWorkers=2`): **777/777 suite, 2.116/2.116 uji, 0 gagal** (termasuk `src/fonts.test.ts` 5 uji baru dan `src/design-tokens.test.ts`).
- Uji Electron offline (`Network.emulateNetworkConditions({ offline: true })`, `WORKS_DATA_DIR` terisolasi, `NO_PROXY=127.0.0.1,localhost`): 16/16 lulus — seluruh 6 font (`Geist`, `Geist Mono`, `Fira Code`, `JetBrains Mono Variable`, `Symbols Nerd Font Mono`, `Noto Sans Symbols 2`) `status=loaded`, 0 permintaan jaringan eksternal, 0 horizontal scroll di `light` & `dark` pada lebar `720`/`1280`/`1920`.
- Screenshot: `docs/design/screenshots/fase-28-2-paket-font/`.
