# Status Fase 33.3 — Split dan kolase 1–4 pane (F5)

**Status:** PR #965 berjalan (`fase-33-3-split-collage` -> `main`, item papan `#144`, revisi pemilik 5 poin perilaku Orca `e1827`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.1, §15.2.2, §15.2.6, §15.6 O-4), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.3), `mockup-works-unified.html`, `mockup-workspace-tabs-orca-works.html`

## Ringkasan Perubahan (Termasuk Revisi Pemilik 5 Poin)

### 1. Tinggi `48 px` (`h-12`), Warna `bg-background` & Split *Edge-to-Edge* (`y = 0`)
- **`apps/ui/src/components/workspace/workspace-tab-bar.tsx` & `workspace-tab-pill.tsx`:** `WorkspaceTabBar` menggunakan tinggi `h-12` (`48 px`, setara `TOOLBAR_HEIGHT` & `AppToolbar`) dengan latar `bg-background` agar menyatu mulus dengan kontrol jendela OS (`dark` `#0a0a0a`, `light` `#ffffff`, `tasku-light` `#f3ecdc`). Pil tab diperbesar ke `h-8` (`32 px`), tombol `+`/`⤢`/`⤡` ke `size-8`, pegangan `⋮⋮` ke `h-8 w-5`, dan tombol `PanelLeftOpen` (`Open navigation`, `size={28}`) hanya tampil di pane kiri atas (`isTopRow && isLeftEdge`) saat viewport `< 900 px` (`!docked`).
- **`apps/ui/src/components/workspace/workspace-split-view.tsx` & `workspace-resizer.tsx`:** Menghapus `WorkspacePresetBar`, `WorkspaceLayoutTrigger`, padding kanvas `p-1.5`, serta kartu membulat antar pane. Kanvas split mengisi 100% area utama rata tepi sejak `y = 0`, dibatasi garis pembagi tipis `1 px` (`w-px` / `h-px` `bg-border`) dengan area seret melayang `8 px`. Penempatan rekursif `PaneEdgePlacement` memastikan `.workspace-top-drag` berlaku pada seluruh pane baris atas (`isTopRow`), sedangkan `.workspace-titlebar-clearance` hanya dipasang pada pane kanan atas (`isTopRow && isRightEdge`) maupun mode Fill.
- **`apps/ui/src/styles.css`:** Memisahkan `.workspace-top-drag` dan `.workspace-titlebar-clearance`, menambahkan `.workspace-tab-bar-active`, menyembunyikan track scrollbar strip tab (`.workspace-tab-strip`), mengompres label `PinnedHomeTabSlot` pada pane `<= 380 px` (`workspace-tab-bar`), dan menjaga kontrol `ChatComposer` (termasuk tombol Send `↑`) tetap utuh di pane sempit `4×1` hingga `190 px` lewat `@container`.

### 2. Menu Klik Kanan Tab (`WorkspaceTabContextMenu`) & `Move Tab to Split`
- **`apps/ui/src/lib/workspace/model.ts`, `store.ts`, `index.ts`, `workspace-context.ts`, `workspace-provider.tsx`:** Menambahkan `moveTabToNewSplit(model, sourceGroupId, tabId, edge)` (bekerja baik pada grup multi-tab maupun grup 1-tab, menolak `isPinnedHome`, dibatasi maksimal 4 pane O-4), serta mengekspor `moveWorkspaceTabToSplit` dan `closeOtherWorkspaceTabs`. Menjaga perbaikan `openParallel` yang mereset `filledGroupId` dan sinkronisasi percakapan saat fokus pane berpindah.
- **`apps/ui/src/components/workspace/workspace-tab-context-menu.tsx` & `workspace-presets.ts`:** Menu klik kanan `@/components/ui/context-menu` pada tiap pil tab (plus fallback area kosong strip) menyediakan:
  - `Move Tab to Split` → `Right` / `Left` / `Down` / `Up`
  - `Layout Presets` → `1 · Single pane`, `2×1 · 2 columns`, `1×2 · 2 rows`, `1+3 · 1 left + 3 right`, `2×2 · 2×2 grid`, `4×1 · 4 columns` (dengan auto-rail `4×1` & ekspansi `1`/`2×1`), `Restore split layout` (saat Fill aktif), dan `Reset proportions` (memulihkan rasio split & lebar sidebar `245 px`)
  - `Close` (`Ctrl+W`) dan `Close Others`.
- **`apps/ui/src/components/sidebar-recents.tsx`, `app-shell.tsx`, `app-sidebar.tsx`:** Mendukung `setRail(rail)`, `resetSidebarWidth()` (`245 px`), dan aksi `Open parallel` (`⋯` di `SidebarRecents`, O-4).

## Berkas yang Ditambah / Diubah
- **Kode UI:** `apps/ui/src/styles.css`, `apps/ui/eslint-arbitrary-sizes.js`, `apps/ui/src/lib/app-shell.tsx`, `apps/ui/src/lib/workspace/{model.ts,store.ts,index.ts}`, `apps/ui/src/components/{app-sidebar.tsx,sidebar-recents.tsx}`, `apps/ui/src/components/workspace/{workspace-context.ts,workspace-provider.tsx,workspace-presets.ts,workspace-tab-context-menu.tsx,workspace-tab-bar.tsx,workspace-tab-pill.tsx,pinned-home-tab-slot.tsx,workspace-drag.ts,workspace-resizer.tsx,workspace-inactive-chat-pane.tsx,workspace-split-view.tsx,index.ts}`, `apps/ui/src/routes/chat.tsx` (`workspace-preset-bar.tsx` dihapus).
- **Pengujian:** `apps/ui/src/lib/workspace/{model.test.ts,store.test.ts}`, `apps/ui/src/components/workspace/{workspace-split-view.test.tsx,workspace-tab-bar.test.tsx}`, `apps/ui/src/components/{sidebar-recents.test.tsx,app-toolbar.test.tsx}`, `apps/desktop/test/{fase-33-3-split-collage-interaksi.mjs,fase-33-2-workspace-tab-bar-interaksi.mjs}`.
- **Dokumen & Screenshot:** `docs/ARCHITECTURE.md` (§15.2.2), `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, `docs/status/fase-33-3-split-collage.md`, dan 14 PNG di `docs/design/screenshots/fase-33-3-split-collage/`.

## Hasil Verifikasi Terbaru
- `npm run typecheck -w @works/ui`: **0 error**
- ESLint `@works/ui` (`eslint src`): **0 error** (74 warning)
- `vitest run --maxWorkers=2` (workspace, chat-inspector-gating, app-toolbar, app-sidebar, sidebar-recents, arbitrary-sizes, design-tokens, no-indonesian-strings, text-sweep): **11/11 suite lulus (247/247 test lulus)**
- `npm run build -w @works/ui`: **lulus**
- `npm test -w @works/desktop`: **99/99 test lulus**
- Electron nyata `node apps/desktop/test/fase-33-3-split-collage-interaksi.mjs`: **23/23 cek lulus**, 0 `console.error`/galat runtime
- Regresi Electron: `fase-33-2-workspace-tab-bar-interaksi.mjs` **43/43**, `activity-interaksi.mjs` **100/100**, `chat-16-lanjut-interaksi.mjs` **20/20**
- Kebersihan repo & sinkronisasi dok (`unittest test_repo_hygiene test_docs_sync` + `links.py`): **13/13 OK**, 0 tautan rusak

## Daftar Screenshot (`docs/design/screenshots/fase-33-3-split-collage/`)
1. `light-1280x800-tab-context-menu.png`
2. `dark-1280x800-tab-context-menu.png`
3. `light-1280x800-preset-2x1.png`
4. `dark-1280x800-preset-2x1.png`
5. `light-1280x800-preset-2x2.png`
6. `dark-1280x800-preset-2x2.png`
7. `light-1280x800-preset-1plus3.png`
8. `dark-1280x800-preset-1plus3.png`
9. `light-1280x800-preset-4x1-rail.png`
10. `dark-1280x800-preset-4x1-rail.png`
11. `dark-1280x800-fill-mode.png`
12. `light-720x800-preset-2x1.png`
13. `dark-720x800-preset-2x1.png`
14. `dark-1920x1080-preset-2x2.png`
