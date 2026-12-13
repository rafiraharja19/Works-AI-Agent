# Status Fase 33.3 — Split dan kolase 1–4 pane (F5)

**Status:** PR berjalan (`fase-33-3-split-collage` -> `main`, item papan `#144`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.1, §15.2.2, §15.2.6, §15.6 O-4), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.3), `mockup-works-unified.html`, `mockup-workspace-tabs-orca-works.html`

## Ringkasan Perubahan

### 1. Model, Store & Provider Workspace
- **`apps/ui/src/lib/workspace/model.ts`:** `openTab` mereset `filledGroupId` menjadi `null` saat `options.openParallel === true` pada tab yang sudah terbuka di pane lain, sambil menjaga invarian 1-pane-1-tab agar `g0` tidak kosong.
- **`apps/ui/src/lib/workspace/store.ts` & `index.ts`:** Menambahkan dan mengekspor 10 wrapper reaktif `commitModel` (`activateWorkspaceGroup`, `moveWorkspaceTabToGroup`, `splitWorkspaceGroup`, `dragWorkspaceTabToSplit`, `resizeWorkspaceSplit`, `resizeWorkspaceSplitDivider`, `swapWorkspaceGroups`, `toggleWorkspaceFillGroup`, `applyWorkspacePreset`, `resetWorkspaceProportions`).
- **`apps/ui/src/components/workspace/workspace-context.ts` & `workspace-provider.tsx`:** Mengekspos aksi pane/split di `WorkspaceActions`, mendukung `openNewChat(groupId?)` langsung pada pane target, dan menyinkronkan percakapan tab `chat` aktif saat berpindah fokus pane.

### 2. Sidebar Auto-Rail, Reset Lebar & O-4 `Open parallel`
- **`apps/ui/src/lib/app-shell.tsx` & `apps/ui/src/components/app-sidebar.tsx`:** Menambahkan `setRail(rail)` dan `resetSidebarWidth()` (`245 px` + custom event `"works:sidebar-width-reset"` agar `AppSidebar` di jendela yang sama langsung kembali ke `245 px`).
- **`apps/ui/src/components/sidebar-recents.tsx`:** Menambahkan aksi `Open parallel` (ikon `Columns2`) pada menu `⋯` setiap baris percakapan untuk membuka/memfokuskan percakapan di pane paralel tanpa mengubah perilaku klik baris normal.

### 3. Desain `WorkspacePresetBar` vs Layout 1-Pane & `.workspace-top-bar`
- **`apps/ui/src/styles.css`:** Memisahkan aturan `-webkit-app-region: drag` dan clearance kanan `titleBarOverlay` (`padding-right: max(0.375rem, calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw)))`) ke kelas `.workspace-top-bar` agar `WorkspaceTabBar` pada pane kiri/bawah di mode multi-pane tidak membawa padding kosong maupun wilayah drag jendela.
- **1-pane (`visiblePanes === 1 && filledGroupId === null`):** `WorkspaceTabBar` mengenakan `.workspace-top-bar` (`36 px` hemat ruang) dengan tombol pemicu `LayoutGrid` (`data-workspace-layout-trigger`) membuka popover preset (`1`, `2×1`, `1×2`, `1+3`, `2×2`, `4×1`, `Reset`).
- **Multi-pane (`visiblePanes > 1`, termasuk saat mode Fill aktif):** `WorkspacePresetBar` (`h-9`, `.workspace-top-bar`) membentang di bagian atas `/chat` dengan tombol 1-klik `1`, `2×1`, `1×2`, `1+3`, `2×2`, `4×1`, indikator `Custom`, tombol `Exit fill` saat Fill aktif, dan `Reset` (mereset proporsi split + lebar sidebar `245 px`).
- **Auto-rail:** Preset `4×1` memanggil `setRail(true)` (~`56 px`), sedangkan `1` dan `2×1` memanggil `setRail(false)` (`expanded`). Berpindah ke preset lebih kecil (mis. `2×2` -> `1`) mempertahankan tab pada grup tersembunyi di `model.groups`.

### 4. Komponen Split, Resizer, Swap, Fill & Drag-to-Split
- **`apps/ui/src/components/workspace/workspace-split-view.tsx`:** Render rekursif `TabGroupLayoutNode` dengan batas minimum pane `190 px` lebar / `140 px` tinggi (`overflow-x-auto` pada kanvas terluar), Fill mode (`filledGroupId`), klik untuk aktivasi pane tidak aktif, dan overlay drop tepi `22%` (`data-split-drop-zone`) yang dibatasi hingga `MAX_WORKSPACE_PANES = 4`.
- **`apps/ui/src/components/workspace/workspace-resizer.tsx`:** Pemisah kolom/baris (`role="separator"`, target seret `8 px` dengan garis visual `2 px`), dukungan pointer drag (menjaga minimum model `14%`/`18%` dan `190 px`), keyboard `Arrow*` (`0.05`), serta double-click untuk menyamakan rasio pasangan.
- **`apps/ui/src/components/workspace/workspace-tab-bar.tsx` & `workspace-drag.ts`:** Pegangan swap `⋮⋮` (`data-pane-swap-handle`), tombol Fill/Restore `⤢/⤡` (`data-pane-fill-toggle`), perpindahan tab lintas pane via drag-and-drop, strip bebas scrollbar horizontal (`.workspace-tab-strip.flex-1`) + `scrollIntoView` tab aktif, kompresi label `PinnedHomeTabSlot` pada pane sempit (`<= 340 px`), serta tombol `PanelLeftOpen` (`Open navigation`) saat `!docked` (`< 900 px`).
- **`apps/ui/src/styles.css`:** Container query `@container composer (max-width: 320px)` & `@container workspace-pane (max-width: 340px)` agar kontrol `ChatComposer` (termasuk tombol Send `↑`) rapi di pane sempit `4×1` (~`295 px`) hingga batas minimum `190 px`.
- **`apps/ui/src/components/workspace/workspace-inactive-chat-pane.tsx` & `apps/ui/src/routes/chat.tsx`:** Hanya pane aktif yang me-mount `SideChatLayout`/`SessionRail`/`ChatComposer`; pane `chat` tidak aktif menampilkan pratinjau read-only ringkas dengan klik aktivasi instan.

## Berkas yang Ditambah / Diubah
- **Kode UI:** `apps/ui/src/styles.css`, `apps/ui/src/lib/app-shell.tsx`, `apps/ui/src/lib/workspace/{model.ts,store.ts,index.ts}`, `apps/ui/src/components/{app-sidebar.tsx,sidebar-recents.tsx}`, `apps/ui/src/components/workspace/{workspace-context.ts,workspace-provider.tsx,workspace-tab-bar.tsx,workspace-drag.ts,workspace-resizer.tsx,workspace-preset-bar.tsx,workspace-inactive-chat-pane.tsx,workspace-split-view.tsx,index.ts}`, `apps/ui/src/routes/chat.tsx`.
- **Pengujian:** `apps/ui/src/lib/workspace/{model.test.ts,store.test.ts}`, `apps/ui/src/components/workspace/workspace-split-view.test.tsx`, `apps/ui/src/components/{sidebar-recents.test.tsx,app-toolbar.test.tsx}`, `apps/desktop/test/fase-33-3-split-collage-interaksi.mjs`.
- **Dokumen & Screenshot:** `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, `docs/status/fase-33-3-split-collage.md`, dan 14 PNG di `docs/design/screenshots/fase-33-3-split-collage/`.

## Hasil Verifikasi
- `npm run typecheck -w @works/ui`: **0 error**
- ESLint `@works/ui` (`eslint src`): **0 error** (74 warning pra-eksisting/umum)
- `vitest run --maxWorkers=2` (13 suite workspace, chat-composer, sidebar, toolbar, design tokens, arbitrary sizes, no-indonesian-strings, text-sweep): **13/13 suite lulus (267/267 test lulus)**
- `npm run build -w @works/ui`: **lulus**
- Electron nyata `node apps/desktop/test/fase-33-3-split-collage-interaksi.mjs`: **20/20 cek lulus**, 0 `console.error`/galat runtime
- Regresi Electron `node apps/desktop/test/fase-33-2-workspace-tab-bar-interaksi.mjs`: **43/43 cek lulus**
- Regresi Electron `node apps/desktop/test/activity-interaksi.mjs`: **100/100 cek lulus**
- Regresi Electron `node apps/desktop/test/chat-16-lanjut-interaksi.mjs`: **20/20 cek lulus**
- Kebersihan repo & sinkronisasi dok (`unittest test_repo_hygiene test_docs_sync` + `links.py`): **13/13 OK**, 0 tautan rusak

## Daftar Screenshot (`docs/design/screenshots/fase-33-3-split-collage/`)
1. `light-1280x800-preset-1-menu.png`
2. `dark-1280x800-preset-1-menu.png`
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
