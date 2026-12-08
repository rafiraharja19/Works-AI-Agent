# Fase 28.1: palet tema gelap Orca Dark (blok gelap `styles.css`)

- Status: **selesai implementasi, uji Vitest/typecheck/lint dan uji Electron 720/1280/1920 lulus; PR terbuka ke `main` menunggu `ci-ok` hijau dan tinjauan pemilik**
- Diperbarui: 2026-12-09 WIB (Works UI, Gemini 4 Neon, item papan 69)
- Branch / worktree: `fase-28-1-palet-gelap` di `D:\Works-AI-Agent\fase-28-1-palet-gelap`
- Acuan: `docs/design/works-design.md` §2.1 (PR #886; keputusan pemilik `K28-1` A, `K28-2` B, `K28-3` A, `K28-4` A, `K28-5` C), `docs/design/rencana-fase-27-36.md` (§5 Fase 28 irisan 28.1)

## Ringkasan perubahan
1. **`apps/ui/src/styles.css` (hanya blok tema gelap; tema `light` dan `tasku-light` tidak disentuh):**
   - Seluruh token blok `:root, :root[data-theme="dark"]` diperbarui ke nilai target §2.1.2 (`--bg` `#0a0a0a`, `--bg-elev`/`--card`/`--pop`/`--disabled-bg` `#171717`, `--bg-elev-2`/`--pop-hl` `#262626`, `--fg`/`--code-fg` `#f0f0f0`, `--muted` `#acacac`, `--tertiary` `rgba(240, 240, 240, 0.67)`, `--border` `rgba(255, 255, 255, 0.08)`, `--border-strong` `rgba(255, 255, 255, 0.16)`, `--border-emphasis`/`--switch-off` `#737373`, `--accent`/`--accent-link`/`--primary` `#e5e5e5`, `--accent-foreground`/`--primary-foreground`/`--switch-knob` `#171717`, `--accent-rgb` `229, 229, 229`, `--accent-soft-bg` `rgba(255, 255, 255, 0.12)`, `--destructive` `#ff6568`, `--destructive-foreground` `#450a0a`, `--overlay` `rgba(0, 0, 0, 0.72)`, `--disabled-fg` `#9e9e9e`, `--code-bg` `#111111`; token status dan chart dipertahankan).
   - Blok kontras lebih gelap (`:root[data-contrast="more"]:not([data-theme="light"], [data-theme="tasku-light"])` dan `@media (prefers-contrast: more)`) dinetralkan tanpa tint biru (`--muted` `#d4d4d4`, `--border` `#9e9e9e`, `--border-strong` `#b8b8b8`, `--border-emphasis` `#e5e5e5`, `--disabled-fg` `#d4d4d4`, `--accent`/`--accent-link` `#ffffff`, `--accent-rgb` `255, 255, 255`).
   - Aturan garis bawah permanen khusus tema gelap untuk tautan teks (`:root:not([data-theme="light"], [data-theme="tasku-light"]) :is(.chat-prose a, a.text-accent-link)` dengan `text-decoration: underline; text-underline-offset: 2px;`) sesuai `K28-1` Opsi A / WCAG 1.4.1 tanpa memengaruhi tema terang atau `tasku-light`.
2. **`apps/ui/src/components/ui/button.tsx` (1 baris perbaikan §2.1.3 E #5):**
   - Mengubah `active:bg-destructive/80` menjadi `active:bg-destructive/90` pada varian `destructive` agar kontras `#450a0a` di atas `#ff6568` 90% tetap ≥ 4.67:1 (AA) di seluruh permukaan gelap (sebelumnya 3.83–4.11:1).
   - Pemeriksaan §2.1.3 E #6 mengonfirmasi tidak ada pemakaian `text-destructive` mentah (seluruh teks bahaya sudah memakai `text-destructive-text`) maupun `text-white` di atas `bg-destructive`.
3. **`apps/desktop/src/theme.mjs` & `apps/desktop/test/units.test.mjs` (sinkronisasi tema gelap jendela desktop):**
   - Menyelaraskan `THEME_COLORS.dark` (`#0a0a0a` / `#f0f0f0` / `#acacac`) dan `DIM_ALPHA.dark` (`0.72`, dikunci tes terhadap `--overlay` `styles.css`) agar krom jendela, titleBarOverlay, dan splash desktop cocok dengan palet Orca Dark tanpa kilatan warna lama.
4. **`apps/ui/src/design-tokens.test.ts`:**
   - Memperbarui uji tint aksen gelap (`rgba(255, 255, 255, 0.12)`) dan uji `Switch` agar membandingkan `--switch-knob` terhadap `--switch-on` (bukan `#ffffff` tetap).
   - Menambahkan suite `Orca Dark (Fase 28.1, works-design.md §2.1)` yang memverifikasi seluruh 30 nilai token §2.1.2, seluruh pasangan matriks kontras WCAG 2.x §2.1.3 A–D (termasuk permukaan `selected` `#353535`, `destructive/90`, `destructive/15`, `destructive/10`, non-teks ≥ 3:1), pagar perbaikan E #5–#6, dan paritas blok `data-contrast="more"` gelap.

## Verifikasi
- `npm run typecheck -w @works/ui`: lulus (0 error).
- `npm run lint -w @works/ui`: lulus (0 error, 67 warning lama).
- `vitest run --maxWorkers=2` (`apps/ui`): **775/775 berkas, 2.111/2.111 uji lulus (0 gagal)**.
- **Uji Electron nyata (`WORKS_DATA_DIR` terisolasi + `NO_PROXY=127.0.0.1,localhost`):**
  - Perbandingan tema `light` sebelum vs sesudah: seluruh 30 token CSS terkomputasi 100% identik; tautan `light` tidak dipaksa bergaris bawah.
  - Tema `dark` aktif (`data-theme="dark"`, `colorScheme="dark"`, `body` `rgb(10, 10, 10)`), seluruh 30 token sesuai §2.1.2, 0 horizontal scroll dan 0 teks sewarna latar pada lebar `720`, `1280`, `1920`, serta `720×600`, tautan `a.text-accent-link` bergaris bawah permanen (`underline`, offset `2px`).
  - Tangkapan layar di `docs/design/screenshots/fase-28-1-palet-gelap/`: `light-before-1280.png`, `light-after-1280.png`, `dark-chat-720.png`, `dark-chat-1280.png`, `dark-chat-1920.png`, `dark-settings-720.png`, `dark-settings-1280.png`, `dark-settings-1920.png`.
