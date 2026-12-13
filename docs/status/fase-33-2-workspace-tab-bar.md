# Fase 33.2: `WorkspaceTabBar` dasar (`fase-33-2-workspace-tab-bar`)

- Status: siap ditinjau pemilik (PR #964 direvisi per keputusan pemilik 2026-12-13 item 143 — belum di-merge)
- Diperbarui: 2026-12-13 (sesi Antigravity, Gemini 4 Hydrogen)
- Branch / worktree: `fase-33-2-workspace-tab-bar` di `D:\Works-AI-Agent\fase-33-2-workspace-tab-bar` (berbasis `origin/main` @ `8c22cabb`)
- Langkah terakhir selesai: revisi PR #964 — hapus `<AppToolbar bare />` dari `/chat`, tambah slot `actions` kanan di `WorkspaceTabBar` (menampilkan `ChatModeBadge`, `ChatRunStatus`, `⋯` `ConversationMenu`, dan `◫` `SessionRail` toggle saat percakapan aktif; tersembunyi di `ChatLandingState` kosong), pindahkan sementara 3 aksi OS (`Show browser`, `Open work/home folder`, `Open terminal`) ke `ConversationMenu` hingga Fase 34.5/34.8, perbarui unit test Vitest, uji Electron nyata (43/43 lulus), dan ambil ulang 10 screenshot (`light` & `dark` pada `1280x800`, `1920x1080`, `720x800`, plus `dark-1280x800-chat-menu.png`)
- Langkah berikutnya: pantau `ci-ok` hijau pada PR, kirim `worker_done`, dan tunggu persetujuan screenshot pemilik sebelum merge
- Rencana disetujui: `docs/ARCHITECTURE.md` §15.2.1, §15.2.2, §15.2.6, §15.6 (O-3..O-5) dan `docs/design/rencana-fase-27-36.md` §5 baris `33.2`
- Acuan visual: `D:\Obsidian-Vaults\mockup-works-unified.html`, `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html`

## Ringkasan Perubahan
- **State & Provider (`apps/ui/src/lib/workspace/store.ts`, `apps/ui/src/components/workspace/workspace-provider.tsx`, `workspace-context.ts`):**
  - Store reaktif berbasis `useSyncExternalStore` di atas fungsi murni `apps/ui/src/lib/workspace/*` dengan persistensi `localStorage` (`works.workspaceLayout.v1`, O-5) dan restore dormant aman (O-3).
  - Sinkronisasi percakapan aktif ↔ tab `chat` aktif di grup aktif: klik `SidebarRecents` melakukan `openOrFocusWorkspaceTab` (dedupe `conversationId`, O-4); `New chat` sidebar, `Ctrl+N`, dan tombol `+` membuka tab `chat` baru + `startNewConversation`; pindah tab memuat percakapan terkait dan memperbarui judul/status tab.
  - Pintasan `/chat`: `Ctrl+Tab` / `Ctrl+Shift+Tab` memutar urutan MRU via `cycleTabMru` lalu commit via `activateTab` saat `keyup Control`; `Ctrl+W` menutup tab non-pinned tanpa memicu `Close Window` Electron (sambil tetap menghormati fokus `[data-side-chat]`).
- **Komponen Workspace (`apps/ui/src/components/workspace/`):**
  - `WorkspaceTabBar` tinggi `36 px` (`h-9`), latar `bg-surface`, garis bawah `border-b-[0.5px] border-border`, ruang aman `titleBarOverlay` (`.workspace-tab-bar` di `styles.css`), strip gulir horizontal (`overflow-x-auto`), dan tombol `+` (`size-[26px]`, `aria-label="New tab"`).
  - `PinnedHomeTabSlot` di kiri dengan garis pemisah `border-r border-border-strong` tanpa tombol tutup `×`.
  - `WorkspaceTabPill` tinggi `26 px` (`h-[26px]`), `max-w-40` (`160 px`), ikon Lucide 7 jenis tab, titik warna semantik tanpa hex mentah, indikator status (`working`/`running` berkedip patuh `prefers-reduced-motion` & `data-motion="reduced"`, `waiting`/`question`, `unread`, `done`), ikon `Pin` untuk tab pinned atau `×` (`aria-label="Close tab"`) untuk non-pinned, klik tengah `auxclick` button 1, serta drag-and-drop reorder dengan penanda drop dan proteksi slot Home.
  - `WorkspaceTabViewport` menampilkan state kosong aman (`No tabs open` + `New tab`) dan permukaan dormant/placeholder berbahasa Inggris untuk `terminal`, `browser`, `bot-chat`, `side-chat`, `file-preview`, dan `bot-settings`.
- **Integrasi Shell & Perlindungan:**
  - `WorkspaceTabBar` hanya tampil di rute `/chat` (tidak muncul di `/inbox`, `/knowledge`, `/tasks`, `/settings` aktif, atau `/side-chat-window`); `SettingsBackdrop` di `__root.tsx` dan `SideChatLayout` (`components/side-chat-layout.tsx`, `chat-side-chat.tsx`) tetap utuh sampai Fase 34.3.

- **Slot Aksi Kanan `/chat` & Pensiun `AppToolbar` di `/chat` (revisi item 143, 2026-12-13):**
  - `WorkspaceTabBar` menerima prop opsional `actions?: ReactNode` dan merender `[data-workspace-tab-actions]` di ujung kanan di luar `[role="tablist"]` (di kiri area aman `titleBarOverlay`).
  - `routes/chat.tsx` tidak lagi merender `<AppToolbar bare />` (`app-toolbar.tsx` tetap utuh untuk `/inbox`, `/knowledge`, `/tasks`, `/pair`). Saat percakapan aktif (`isChatTab && (!isLanding || openingConversation || incognito)`), slot `actions` `WorkspaceTabBar` menampilkan `ChatModeBadge`, `ChatRunStatus`, `⋯` `ConversationMenu`, dan `◫` `SessionRail` toggle (`size={28}`); di `ChatLandingState` kosong slot `actions` disembunyikan.
  - `ChatToolbarActions` dirampingkan hanya merender `menu` + `[data-rail-toggle]`; 3 aksi OS (`Show browser`, `Open work/home folder`, `Open terminal`) dipindahkan sementara ke satu kelompok berpemisah di `ConversationMenu` hingga tab terminal (Fase 34.5) dan Works Browser (Fase 34.8) aktif.

## Bukti Verifikasi
- `npm run typecheck -w @works/ui`: 0 error.
- `npm run lint -w @works/ui`: 0 error.
- `npm run build -w @works/ui`: sukses.
- `vitest run --maxWorkers=2 src/components/workspace/ src/components/chat-toolbar-actions.test.tsx src/components/conversation-menu.test.tsx src/routes/chat-inspector-gating.test.tsx src/routes/chat-inspector-gating-conversation.test.tsx src/arbitrary-sizes.test.ts src/design-tokens.test.ts src/lib/no-indonesian-strings.test.ts src/lib/text-sweep.test.ts`: lulus penuh.
- `node apps/desktop/test/fase-33-2-workspace-tab-bar-interaksi.mjs`: 43/43 pemeriksaan lulus di Electron nyata (`light` & `dark`, `1280x800`, `1920x1080`, `720x800`, tanpa `header.app-toolbar` di `/chat`, aksi kanan di dalam batas `titleBarOverlay`, menu `⋯` memuat 3 aksi OS, toggle `[data-rail-toggle]`, overflow strip, middle-click, drag reorder, `Ctrl+Tab`, rute non-tab).
- Screenshot tersimpan di `docs/design/screenshots/fase-33-2-workspace-tab-bar/`:
  - `light-1280x800-tabs.png`
  - `light-1920x1080-tabs.png`
  - `light-720x800-tabs.png`
  - `light-1280x800-overflow.png`
  - `dark-1280x800-tabs.png`
  - `dark-1920x1080-tabs.png`
  - `dark-720x800-tabs.png`
  - `dark-1280x800-overflow.png`
  - `dark-1280x800-inbox-no-tabbar.png`
  - `dark-1280x800-chat-menu.png`
