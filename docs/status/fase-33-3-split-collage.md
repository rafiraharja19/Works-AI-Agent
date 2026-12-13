# Status Fase 33.3 — Split dan kolase 1–4 pane (F5)

**Status:** PR #965 berjalan (`fase-33-3-split-collage` -> `main`, item papan `#144`, revisi pemilik 5 poin Orca `e1827` + tambahan 3 poin `1A/2A/3A`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.1, §15.2.2, §15.2.6, §15.6 O-4), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.3), `mockup-works-unified.html`, `mockup-workspace-tabs-orca-works.html`

## Ringkasan Perubahan (5 Poin Orca + Revisi Tambahan 1A, 2A, 3A)

### 1. Tinggi `48 px` (`h-12`), Warna `bg-background` & Split *Edge-to-Edge* (`y = 0`)
- **`apps/ui/src/components/workspace/workspace-tab-bar.tsx` & `workspace-tab-pill.tsx`:** `WorkspaceTabBar` menggunakan tinggi `h-12` (`48 px`, setara `TOOLBAR_HEIGHT` & `AppToolbar`) dengan latar `bg-background` agar menyatu mulus dengan kontrol jendela OS (`dark` `#0a0a0a`, `light` `#ffffff`, `tasku-light` `#f3ecdc`). Pil tab diperbesar ke `h-8` (`32 px`), tombol `+`/`⤢`/`⤡` ke `size-8`, pegangan `⋮⋮` ke `h-8 w-5`, dan tombol `PanelLeftOpen` (`Open navigation`, `size={28}`) hanya tampil di pane kiri atas (`isTopRow && isLeftEdge`) saat viewport `< 900 px` (`!docked`).
- **`apps/ui/src/components/workspace/workspace-split-view.tsx` & `workspace-resizer.tsx`:** Menghapus `WorkspacePresetBar`, `WorkspaceLayoutTrigger`, padding kanvas `p-1.5`, serta kartu membulat antar pane. Kanvas split mengisi 100% area utama rata tepi sejak `y = 0`, dibatasi garis pembagi tipis `1 px` (`w-px` / `h-px` `bg-border`) dengan area seret melayang `8 px`. Penempatan rekursif `PaneEdgePlacement` memastikan `.workspace-top-drag` berlaku pada seluruh pane baris atas (`isTopRow`), sedangkan `.workspace-titlebar-clearance` hanya dipasang pada pane kanan atas (`isTopRow && isRightEdge`) maupun mode Fill.
- **`apps/ui/src/styles.css`:** Memisahkan `.workspace-top-drag` dan `.workspace-titlebar-clearance`, menambahkan `.workspace-tab-bar-active`, menyembunyikan track scrollbar strip tab (`.workspace-tab-strip`), mengompres label `PinnedHomeTabSlot` pada pane `<= 380 px` (`workspace-tab-bar`), dan menjaga kontrol `ChatComposer` (termasuk tombol Send `↑`) tetap utuh di pane sempit `4×1` hingga `190 px` lewat `@container`.

### 2. Menu Klik Kanan Tab (`WorkspaceTabContextMenu`) & `Move Tab to Split`
- **`apps/ui/src/lib/workspace/model.ts`, `store.ts`, `index.ts`, `workspace-context.ts`, `workspace-provider.tsx`:** Menambahkan `moveTabToNewSplit(model, sourceGroupId, tabId, edge)` (bekerja baik pada grup multi-tab maupun grup 1-tab, menolak `isPinnedHome`, dibatasi maksimal 4 pane O-4), serta mengekspor `moveWorkspaceTabToSplit` dan `closeOtherWorkspaceTabs`. Menjaga perbaikan `openParallel` yang mereset `filledGroupId` dan sinkronisasi percakapan saat fokus pane berpindah.
- **`apps/ui/src/components/workspace/workspace-tab-context-menu.tsx` & `workspace-presets.ts`:** Menu klik kanan `@/components/ui/context-menu` pada tiap pil tab (plus fallback area kosong strip) menyediakan:
  - `Move tab to split` → `Right` / `Left` / `Down` / `Up`
  - `Layout presets` → `1 · Single pane`, `2×1 · 2 columns`, `1×2 · 2 rows`, `1+3 · 1 left + 3 right`, `2×2 · 2×2 grid`, `4×1 · 4 columns` (dengan auto-rail `4×1` & ekspansi `1`/`2×1`), `Restore split layout` (saat Fill aktif), dan `Reset proportions` (memulihkan rasio split & lebar sidebar `245 px`)
  - `Close` (`Ctrl+W`) dan `Close others`.
- **`apps/ui/src/components/sidebar-recents.tsx`, `app-shell.tsx`, `app-sidebar.tsx`:** Mendukung `setRail(rail)`, `resetSidebarWidth()` (`245 px`), dan aksi `Open parallel` (`⋯` di `SidebarRecents`, O-4).

### 3. Status Giliran Inline `1A`, Hapus Ulang Judul, serta Logo Provider & Avatar Bot `2A`
- **Poin 1 (`1A`) — Status inline di `[data-chat-column]`:** Menghapus `ChatRunStatus` & `ChatModeBadge` dari slot kanan `WorkspaceTabBar` (`routes/chat.tsx`) dan memindahkannya ke komponen baru `apps/ui/src/components/activity/activity-run-status.tsx` (`ActivityRunStatus`) secara inline di akhir `[data-chat-column]`. Saat giliran berjalan tampil `[data-activity-header]` (`Working…`, spinner `Loader2`, badge `Plan` `[data-plan-badge]`, jam `m:ss`), saat menunggu tampil `[data-run-status="waiting"]` (`Waiting for you`), dan hilang saat giliran selesai digantikan `TurnSummary`. `chat-run-status.tsx` mengekspor ulang alias ke `ActivityRunStatus`.
- **Poin 2 — Hapus pengulangan judul di badan pane:**
  - `workspace-inactive-chat-pane.tsx`: menghapus baris header `<Sparkles /> {title} {tab.status}` di atas pratinjau pesan.
  - `workspace-tab-viewport.tsx`: menghapus elemen `<h2>{title}</h2>` dari viewport `terminal`, `browser`, dan placeholder lainnya.
  - `chat-side-chat.tsx` & `side-chat-window.tsx`: mengubah baris `data-side-chat-reads` menjadi `"Reads this conversation · nothing here is added to it"` tanpa menyisipkan judul percakapan.
- **Poin 3 (`2A`) — Logo provider & foto profil bot pada chip tab:**
  - Menambahkan field opsional `providerId` dan `botAvatarUrl` pada `WorkspaceTab` & `OpenTabInput` beserta `sanitizeProviderId` / `sanitizeBotAvatarUrl` (menolak `javascript:`, `vbscript:`, `file:`, `data:text/html`) yang kompatibel mundur saat memulihkan `localStorage`.
  - Menambahkan `use-workspace-tab-provider.ts` dengan urutan prioritas: (1) model eksplisit percakapan (`["conversation-model", id]` / `pendingModel` untuk draft), (2) model pesan asisten terakhir (`MessageRow.model`), (3) role default chat dari `/api/roles` (`chat`/`main`/`agent_step`) + `/api/models`, (4) fallback `tab.providerId` / `undefined` (`Sparkles`).
  - `tab-meta.tsx` & `workspace-tab-pill.tsx`: menampilkan `<ProviderLogo />` pada tab `chat` (fallback `Sparkles`) dan `<img data-tab-bot-avatar="" />` `size-4` pada tab `bot-chat`/`bot-settings` dengan fallback `onError` ke ikon `Bot`.

## Berkas yang Ditambah / Diubah
- **Kode UI:** `apps/ui/src/styles.css`, `apps/ui/eslint-arbitrary-sizes.js`, `apps/ui/src/lib/app-shell.tsx`, `apps/ui/src/lib/workspace/{types.ts,model.ts,persistence.ts,store.ts,index.ts}`, `apps/ui/src/components/{app-sidebar.tsx,sidebar-recents.tsx,chat-side-chat.tsx,side-chat-window.tsx}`, `apps/ui/src/components/activity/{activity-run-status.tsx,activity-stream-header.tsx,chat-run-status.tsx}`, `apps/ui/src/components/workspace/{workspace-context.ts,workspace-provider.tsx,workspace-presets.ts,workspace-tab-context-menu.tsx,workspace-tab-bar.tsx,workspace-tab-pill.tsx,pinned-home-tab-slot.tsx,tab-meta.tsx,use-workspace-tab-provider.ts,workspace-drag.ts,workspace-resizer.tsx,workspace-inactive-chat-pane.tsx,workspace-tab-viewport.tsx,workspace-split-view.tsx,index.ts}`, `apps/ui/src/routes/chat.tsx` (`workspace-preset-bar.tsx` dihapus).
- **Pengujian:** `apps/ui/src/lib/workspace/{model.test.ts,persistence.test.ts,store.test.ts}`, `apps/ui/src/components/activity/activity-run-status.test.tsx`, `apps/ui/src/components/workspace/{workspace-split-view.test.tsx,workspace-tab-bar.test.tsx,use-workspace-tab-provider.test.tsx}`, `apps/ui/src/components/{chat-side-chat.test.tsx,side-chat-window.test.tsx,sidebar-recents.test.tsx,app-toolbar.test.tsx}`, `apps/desktop/test/{fase-33-3-split-collage-interaksi.mjs,fase-33-2-workspace-tab-bar-interaksi.mjs,activity-interaksi.mjs,chat-16-lanjut-interaksi.mjs}`.
- **Dokumen & Screenshot:** `docs/ARCHITECTURE.md` (§15.2.2), `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, `docs/status/fase-33-3-split-collage.md`, dan 14 PNG di `docs/design/screenshots/fase-33-3-split-collage/`.

## Hasil Verifikasi Terbaru
- `npm run typecheck -w @works/ui`: **0 error**
- ESLint `@works/ui` (`eslint src`): **0 error**
- Vitest terfokus (`src/design-tokens.test.ts` + `src/components/workspace/`): **4/4 file lulus (170/170 test lulus)** pasca-edit clamp `.workspace-titlebar-clearance` (suite penuh 285/285 file / 2342/2342 test lulus sebelumnya)
- `npm run build -w @works/ui`: **lulus**
- Electron nyata `node apps/desktop/test/fase-33-3-split-collage-interaksi.mjs`: **26/26 cek lulus** (`1920×1080` `g1` tab width `160 px`, `paddingRight` `176 px`), 0 `console.error`/galat runtime
- Regresi Electron & desktop sebelum edit 1 baris CSS: `@works/desktop` **99/99**, `fase-33-2-workspace-tab-bar-interaksi.mjs` **43/43**, `activity-interaksi.mjs` **100/100**, `chat-16-lanjut-interaksi.mjs` **20/20**
- Kebersihan repo & sinkronisasi dok (`unittest test_repo_hygiene test_docs_sync` + `links.py`): **13/13 OK**, 5 file / 29 tautan dicek, **0 tautan rusak**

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
