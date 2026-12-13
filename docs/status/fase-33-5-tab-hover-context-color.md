# Status Fase 33.5 — Hover Card Tab, TabContextMenu Lengkap, Warna Tab & Pop Out Side Chat

**Status:** Selesai implementasi, pengujian, & pemeriksaan visual 14 screenshot — PR siap ditinjau  
**Branch:** `fase-33-5-tab-hover-context-color` (basis `origin/main` @ `8726f2bd`, pasca merge PR `#966`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.2, §15.2.4), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.5), `D:\Obsidian-Vaults\mockup-works-unified.html` (`L156-169`, `L234`, `L560-570`, `L960-986`)

## Ringkasan Perubahan

### 1. Store, Actions & Pintasan `WorkspaceProvider`
- Menambahkan wrapper store `setWorkspaceTabColor` dan `togglePinWorkspaceTab` di `apps/ui/src/lib/workspace/store.ts` serta mengekspornya di `apps/ui/src/lib/workspace/index.ts`.
- Menambahkan aksi `renameTab`, `requestRenameTab`, `setTabColor`, `togglePinTab`, dan `popOutSideChatTab` di `apps/ui/src/components/workspace/workspace-context.ts` & `workspace-provider.tsx`.
- Memasang satu `<PromptDialog title="Change tab title" label="Tab title" confirmLabel="Save" ...>` terkendali di `WorkspaceProvider` (tanpa `window.prompt()`), yang otomatis membersihkan `customTitle` (`undefined`) jika input hasil trim sama persis dengan judul asal.
- Memasang pintasan `/chat` (non-dialog, non-input): `Ctrl+\` / `Cmd+\` (membelah tab aktif non-pinnedHome ke kanan selama pane `< MAX_WORKSPACE_PANES`) dan `F2` (membuka dialog rename untuk tab aktif).

### 2. KP-4 Pop Out Side Chat ke Jendela OS (`window-bridge.ts`)
- Menambahkan `popOutWorkspaceSideChat`, `restorePoppedOutWorkspaceSideChat`, `clearWindowHandoff`, dan `resetPoppedOutWorkspaceSideChats` di `apps/ui/src/lib/side-chat/window-bridge.ts`.
- Memakai ulang IPC desktop `window.works?.desktop?.openSideChatWindow(handoffId)` (`apps/desktop/src/side-chat-window.mjs`) beserta `writeWindowHandoff`, melepas tab `side-chat` dari strip saat jendela OS terbuka agar tidak duplikat, dan memulihkannya kembali ke grup asal ketika event `onSideChatWindowClosed` / `onSideChatSentToMain` diterima `WorkspaceProvider`.

### 3. `WorkspaceTabContextMenu` Lengkap (`workspace-tab-context-menu.tsx`)
- Melengkapi menu klik kanan pil tab: `Move tab to split > Right` (`Ctrl+\`), `Layout presets >`, **butir kondisional KP-4 `Pop out to window`** (`data-tab-ctx-pop-out`, **hanya dirender** bila `tab.kind === "side-chat"` dan `window.works?.desktop?.openSideChatWindow` tersedia), `Pin tab` / `Unpin tab` (nonaktif pada `isPinnedHome`), `Change title…` (`F2`) dengan guard fokus penutupan menu (`openingDialogRef`), bagian **`Tab color`** dengan 6 swatch lingkaran token semantik (`No color`, `Blue`, `Green`, `Yellow`, `Red`, `Purple`), `Close` (`Ctrl+W`), serta `Close others` bergaya destruktif.

### 4. `WorkspaceTabHoverCard` & Pil Tab (`workspace-tab-hover-card.tsx`, `workspace-tab-pill.tsx`, `pinned-home-tab-slot.tsx`)
- Membungkus `WorkspaceTabBar` dengan `<TooltipProvider delayDuration={350} skipDelayDuration={120}>` dan membuat `WorkspaceTabHoverCard` di `side="bottom"`, `align="start"`, `sideOffset={12}` (`>= 48px` di bawah strip kontrol jendela OS) menggunakan kelas permukaan popover token tema.
- Menampilkan header ikon provider/jenis tab + color dot + judul penuh + baris `Original: ...` (saat direname), badge jenis/pinned/status/dormant, serta detail kontekstual (`browser` URL, `file-preview` `filePath`, `terminal` shell, `side-chat` judul percakapan induk, dan konteks provider/bot `chat`/`bot-chat`/`bot-settings`).
- Memperbarui `WorkspaceTabPill` memakai `forwardRef` dan atribut `data-tab-color` tanpa atribut `title` bawaan HTML pada `[role="tab"]`, menutup hover card otomatis saat klik kanan atau drag tab, dan memasang hover card juga pada `PinnedHomeTabSlot`.

## Berkas yang Ditambah / Diubah
- **Kode UI:** `apps/ui/src/lib/workspace/{store.ts,index.ts}`, `apps/ui/src/lib/side-chat/window-bridge.ts`, `apps/ui/src/components/workspace/{tab-meta.tsx,workspace-context.ts,workspace-provider.tsx,workspace-tab-context-menu.tsx,workspace-tab-hover-card.tsx,workspace-tab-pill.tsx,pinned-home-tab-slot.tsx,workspace-tab-bar.tsx,index.ts}`
- **Pengujian:** `apps/ui/src/lib/workspace/model.test.ts`, `apps/ui/src/components/workspace/{workspace-tab-bar.test.tsx,workspace-tab-hover-card.test.tsx,workspace-tab-context-menu.test.tsx}`, `apps/desktop/test/fase-33-5-tab-hover-context-color-interaksi.mjs`
- **Dokumen:** `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, `docs/status/fase-33-5-tab-hover-context-color.md`

## Gerbang Verifikasi (Pasca Edit Terakhir)
- `npm run typecheck -w @works/ui` (`0` error)
- ESLint `@works/ui` (`npm run lint -w @works/ui`, `0` error)
- Vitest penuh `@works/ui` (`864/864` file uji, `2369/2369` kasus uji lulus termasuk `text-sweep`, `no-indonesian-strings`, `design-tokens`, `a11y-14-5-a`, `model.test.ts`, `workspace-tab-bar.test.tsx`, `workspace-tab-hover-card.test.tsx`, dan `workspace-tab-context-menu.test.tsx`)
- `npm run build -w @works/ui` (`vite build` sukses)
- `npm test -w @works/desktop` (`99/99` lulus)
- Uji Electron nyata: `apps/desktop/test/fase-33-5-tab-hover-context-color-interaksi.mjs` (`22/22` lulus + 14 screenshot terang/gelap diperiksa visual); regresi `fase-33-3-split-collage-interaksi.mjs` (`26/26` OK), `fase-33-2-workspace-tab-bar-interaksi.mjs` (`43/43` lulus), `fase-33-4-new-tab-menu-interaksi.mjs` (`25/27` lulus)
- Python & tautan: `services/agent/.venv/Scripts/python.exe -m unittest test_repo_hygiene test_docs_sync` (`13/13` OK) + `links.py` (`0` broken pada berkas terkait)

## Daftar Screenshot (`docs/design/screenshots/fase-33-5-tab-hover-context-color/`)
1. `light-1280x800-hover-card.png`
2. `dark-1280x800-hover-card.png`
3. `light-1280x800-context-menu-side-chat.png`
4. `dark-1280x800-context-menu-side-chat.png`
5. `light-1280x800-rename-dialog.png`
6. `dark-1280x800-rename-dialog.png`
7. `light-1280x800-colored-pinned-tabs.png`
8. `dark-1280x800-colored-pinned-tabs.png`
9. `light-720x800-hover-card.png`
10. `dark-720x800-hover-card.png`
11. `light-720x800-context-menu.png`
12. `dark-720x800-context-menu.png`
13. `light-1920x1080-hover-card.png`
14. `dark-1920x1080-context-menu.png`
