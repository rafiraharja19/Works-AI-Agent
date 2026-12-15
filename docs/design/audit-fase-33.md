# Audit Fase 33 (33.9): Workspace Shell (`WorkspaceLayoutModel`, `WorkspaceTabBar`, split kolase, menu `+`, interaksi tab, `ChatLandingState`)

Dokumen saja; tidak ada kode produk diubah. Basis: `origin/main` @ `e36c582d` (`e36c582d587b15655decab0acab48dd8bc95b944`, setelah PR `#968` merge), tanggal 2026-12-14.
Cakupan PR: `#961` (`33.0` ADR §15), `#963` (`33.1` model), `#964` (`33.2` `WorkspaceTabBar`), `#965` (`33.3` split & kolase), `#966` (`33.4` menu `+` & ikon chip), `#967` (`33.5` hover card, `TabContextMenu`, warna tab, pop-out side chat), `#968` (`33.6` `ChatLandingState` & `WorkspaceLandingFrame`).
Klaim diverifikasi langsung dari kode aktual pada basis `e36c582d`, bukan dari ringkasan `docs/status/fase-33-*.md`.
Skala tingkat keparahan (sama dengan [audit-fase-31.md](audit-fase-31.md) dan [audit-fase-32.md](audit-fase-32.md)): `Kritis` (kerusakan data/eksekusi/keamanan segera), `Tinggi` (celah keamanan/fungsional utama yang memblokir), `S` = Sedang (perlu perbaikan atau keputusan pemilik), `R` = Rendah (catatan teknis/kebersihan kecil). **Tidak ada temuan `Kritis` atau `Tinggi`.**

**Tidak dicek:**
- Uji Electron E2E nyata (`apps/desktop/test/fase-33-*.mjs`) tidak dijalankan ulang dalam audit dokumen-saja ini (pemilik membuka sesi Electron manual; merujuk laporan hasil terakhir pada PR `#964`–`#968`, khususnya flake `25/27` pada `fase-33-4-new-tab-menu-interaksi.mjs` dan timing tangkapan `landing-to-chat` pada `fase-33-6-chat-landing-state-interaksi.mjs` yang diaudit dari sumbernya di §7).
- Fetch jaringan nyata ke situs eksternal untuk `/api/favicon` dan backend offline penuh Python (`run_offline_tests.py`) tidak dijalankan (tidak ada perubahan kode di `services/` selama Fase 33.1–33.6).
- Perilaku spesifik macOS / Linux (`Cmd+W`, `Cmd+\`, `titleBarOverlay`) tidak dijalankan (hanya verifikasi kode Windows dan `isMacPlatform()`).
- Nilai kontras piksel dan tangkasan screenshot PNG tidak diukur ulang dengan instrumen piksel (mengandalkan token `styles.css` dan `design-tokens.test.ts`).

---

## 1. Evaluasi "Selesai bila" per Irisan (`33.0` s.d. `33.6`)

| Irisan | Selesai bila (`rencana-fase-27-36.md`) | Bukti kode aktual (`origin/main` @ `e36c582d`) | Hasil |
|---|---|---|---|
| `33.0` (`#961`) | Pemilik menyetujui revisi ADR §15 & keputusan O-1..O-6 | `docs/ARCHITECTURE.md:611-866` (§15, status disetujui 2026-12-13 item `#140`, O-1..O-6 di `:857-866`) | **Lulus** |
| `33.1` (`#963`) | Model murni 7 jenis tab, MRU, split, restore aman lulus uji tanpa UI | `apps/ui/src/lib/workspace/{types.ts,model.ts,persistence.ts,index.ts}`; `model.test.ts` & `persistence.test.ts` lulus di Vitest; namun `pruneMissingTargets` (`persistence.ts:350`) belum dipanggil di kode produksi (`F33-2`) | **Lulus dengan catatan** (`F33-2`) |
| `33.2` (`#964`) | Tab dapat dibuka, ditutup (klik tengah), diurutkan ulang, `Ctrl+Tab`, tanpa bocor ke rute non-tab | `apps/ui/src/components/workspace/{workspace-tab-bar.tsx,workspace-tab-pill.tsx,pinned-home-tab-slot.tsx,workspace-provider.tsx}`; `Ctrl+Tab`/`Ctrl+W` di `workspace-provider.tsx:292-311`; `WorkspaceSplitView` hanya di `routes/chat.tsx:1022` | **Lulus** |
| `33.3` (`#965`) | Split & kolase 1–4 pane, drag-to-split, resize tepi, preset sesuai mockup | `workspace-split-view.tsx:50-387` (`MAX_WORKSPACE_PANES=4`, `MIN_PANE_WIDTH_PX=190`, `MIN_PANE_HEIGHT_PX=140`), `workspace-resizer.tsx:23-177` (tepi 1 px + target seret 8 px), `model.ts:927-1215` (preset `1`/`2x1`/`1x2`/`1+3`/`2x2`/`4x1` + `4x1` auto-rail di `workspace-presets.ts:24-28`); `aria-valuemin`/`max` split vertikal statis (`F33-8`) | **Lulus dengan catatan** (`F33-8`) |
| `33.4` (`#966`) | Menu `+` 3 lapis, `TabTypeRegistry`, & ikon dinamis chip tab semua kondisi | `lib/workspace/tab-registry.ts:77-348` (7 jenis + shell + CLI), `components/workspace/new-tab-menu.tsx:95-891` (Omnibox + accordion `Create tab` + konteks Bot/CLI), `tab-meta.tsx:127-281` + `provider-logo.tsx:144-239`; namun `THIRD_PARTY_NOTICES.md` belum mencantumkan `vscode-icons` MIT & `git`/`wsl` CC0 (`F33-1`) dan flake `omnibox-Enter` pada skrip Electron (`F33-5`) | **Lulus dengan catatan** (`F33-1`, `F33-5`) |
| `33.5` (`#967`) | Hover card, `TabContextMenu` lengkap, warna tab, & `Pop out to window` side chat sesuai mockup | `workspace-tab-hover-card.tsx:67-216`, `workspace-tab-context-menu.tsx:99-338` (split, preset, pop-out kondisional KP-4, pin, rename `F2` `PromptDialog`, 6 warna token, close/others), `window-bridge.ts:49-116`; namun state pop-out hanya di memori (`F33-4`) dan bentrokan `Ctrl+\` di composer (`F33-3`) | **Lulus dengan catatan** (`F33-3`, `F33-4`) |
| `33.6` (`#968`) | `ChatLandingState` & `WorkspaceLandingFrame`, 4 chip `KU-1`, slash/mode/model, responsif split sempit, `WorkspaceInactiveChatPane`, sembunyi/tampil aksi kanan | `chat-landing-state.tsx:31-173`, `workspace-inactive-chat-pane.tsx:38-49`, `workspace-provider.tsx:130-148` (`initialSyncedRef`), `routes/chat.tsx:787-802, 1025`, `styles.css:660-705`; timing `landing-to-chat` 300 pesan (`F33-5`) | **Lulus dengan catatan** (`F33-5`) |

---

## 2. Keamanan, Isolasi, & Lisensi Aset

### 2.1 O-3 Dormant Restore & Ketahanan `localStorage` (`persistence.ts` & pemanggilnya)
- **Pemulihan dormant (`persistence.ts:118-127`):** `parseTab()` memaksa `tab.dormant = true` dan `tab.status = "idle"` untuk seluruh tab `kind === "terminal"` serta `kind === "browser"`, dan memaksa `tab.url = sanitizeBrowserUrl(raw.url)` untuk `browser`.
  - Di `WorkspaceTabViewport` (`workspace-tab-viewport.tsx:41-115`), tab `terminal` dormant hanya menampilkan tombol `"Start session"` (tanpa spawn PTY), dan `browser` dormant hanya menampilkan tombol `"Load page"` (tanpa navigasi/fetch).
  - Di `WorkspaceTabIcon` (`tab-meta.tsx:145-166`), `isDormantBrowser = kind !== "browser" || dormant !== false`, sehingga saat tab `browser` di-restore dari `localStorage`, `publicHttpsHost` bernilai `null` dan **nol permintaan `/api/favicon`** terjadi di latar belakang.
- **Ketahanan skema & batas pane (`persistence.ts:44-280`):**
  - `deserializeWorkspaceLayout` (`:222-280`) jatuh aman ke `createDefaultWorkspaceLayout()` pada string kosong, JSON korup (`try/catch`), `version !== 1`, `groups` bukan plain object, `group.id` tidak cocok kunci, duplikasi leaf di pohon layout, atau `visibleLeaves.length < 1 || visibleLeaves.length > MAX_WORKSPACE_PANES` (`4`).
  - `loadWorkspaceLayout` (`:293-301`) dan `saveWorkspaceLayout` (`:303-312`) membungkus `localStorage.getItem`/`setItem` dalam `try/catch` (aman saat storage diblokir atau `QuotaExceededError`).
  - **Pemanggil di produksi:** hanya `apps/ui/src/lib/workspace/store.ts:68, 106` (`ensureInitialized`, `reloadWorkspaceLayoutFromStorage`) yang dipanggil oleh `WorkspaceProvider` (`workspace-provider.tsx:113`).
- **Dua celah yang ditemukan:**
  - **F33-2 (Sedang):** `pruneMissingTargets` (`persistence.ts:350-388`) sudah diimplementasikan dan diuji di `persistence.test.ts:201-268`, namun **belum pernah dipanggil di `WorkspaceProvider` maupun `store.ts`** (terverifikasi lewat pencarian seluruh `apps/ui/src/`). Tab percakapan yang sudah dihapus di DB tidak otomatis dibuang saat startup restore.
  - **F33-7 (Rendah):** `deserializeWorkspaceLayout` (`:240-244`) tidak membatasi jumlah kunci grup tersembunyi atau jumlah total tab per payload `localStorage`; dampak hanya lokal satu origin.

### 2.2 Sanitasi URL, Avatar, Provider ID, & Jalur `/api/favicon` (SSRF / XSS / CSP)
- **`sanitizeBrowserUrl` (`persistence.ts:60-76`):** menolak non-string, karakter kontrol ASCII (`hasControlChar`, `:48-54`), dan hanya mengizinkan `http:`, `https:`, atau tepat `works://new-tab` (`SAFE_NEW_TAB_URL`). Skema `javascript:`, `vbscript:`, `file:`, dan `data:` ditolak dan diganti ke `SAFE_NEW_TAB_URL`.
- **`sanitizeBotAvatarUrl` (`model.ts:53-72`):** menolak karakter kontrol (`:34-40`), menolak protocol-relative `//` (`:57`), hanya mengizinkan path relatif aman (`/…`, `./…`, `assets/…`), `http://`, `https://`, `app://`, serta `SAFE_DATA_IMAGE_URL` (`/^data:image\/(?:png|jpe?g|gif|webp|avif);(?:[a-z0-9=+.-]+;)*base64,[A-Za-z0-9+/=]+$/i`, `:32`) — secara ketat memblokir `data:image/svg+xml`, `data:text/html`, `javascript:`, `vbscript:`, dan `file:`.
- **`sanitizeProviderId` (`model.ts:42-47`):** menolak karakter kontrol dan membatasi panjang `<= 64`.
- **Jalur `/api/favicon` & `loadLocalFavicon`:**
  - Klien (`tab-meta.tsx:147, 155-166`; `tab-registry.ts:430-464`): hanya hostname `https://` publik (`isPublicFaviconHostname` menolak `localhost`, `.localhost`, `.local`, `.internal`, IPv4 literal, dan IPv6 `:`) yang diteruskan ke `loadLocalFavicon(faviconUrl(publicHttpsHost))` (`apps/ui/src/lib/favicon-cache.ts:24-46`). `loadLocalFavicon` hanya menerima awalan `/api/favicon?domain=` dan mengembalikan `blob:` URL (patuh CSP `img-src 'self' blob:`).
  - Server (`services/agent/routers/favicon.py:13-25` & `services/agent/favicon.py:50-231`): `valid_domain` (`:50-55`) memvalidasi host publik; `resolve_public` (`:82-91`) memeriksa **semua** alamat DNS hasil resolve melalui `_is_public_ip` (menolak privat, loopback, link-local, multicast, reserved, unspecified, dan IPv4-mapped IPv6 non-global) lalu menyambung langsung ke IP hasil resolve dengan `server_hostname=host` / `assert_hostname=host` (`_get`, `:94-118`, anti DNS-rebinding); redirect manual `<= 3` (`:121-150`) memvalidasi ulang tiap lompatan; hanya PNG/ICO/GIF/JPEG/WebP berdasarkan magic byte (`sniff_image`, `:58-64`, SVG ditolak); respons HTTP mengembalikan `X-Content-Type-Options: nosniff` dan `Content-Security-Policy: default-src 'none'; sandbox` (`routers/favicon.py:24`). Rute `/api/favicon` tidak ada di `services/agent/remote_access.py`. **Sehat.**

### 2.3 `PROVENANCE.md` & `THIRD_PARTY_NOTICES.md` untuk 3 Aset SVG Baru (PR `#966`)
- **Hash SHA-256 aktual berkas di `apps/ui/src/assets/logos/` (dihitung ulang di worktree audit):**
  - `powershell.svg`: `b944f4a1673acbbd9a9f3a3d10cfabc5c97b3ed114d165ad88035fcbed509dba` — cocok dengan `PROVENANCE.md:94` (MIT `vscode-icons`).
  - `git.svg`: `a9c42466568603e54aa238db3e49292ae35fa94d12f966989395b7a24b204f62` — cocok dengan `PROVENANCE.md:78` (CC0-1.0 `simple-icons`).
  - `wsl.svg`: `ad64d0329f6ffafe7186bc29c2274b230103e27af1bb12fbb9da4ddf22212fc8` — cocok dengan `PROVENANCE.md:101` (CC0-1.0 `simple-icons` Ubuntu).
- **Keamanan SVG & cakupan tes:** pembacaan langsung ketiga berkas (`powershell.svg`, `git.svg`, `wsl.svg`) memastikan **0** `<script>`, event handler `on*`, `<foreignObject>`, `<image>`, maupun atribut `href=`/`xlink:href=`. `powershell.svg` memakai `<linearGradient id="ps-grad-a">` & `ps-grad-b` unik dengan `<stop>` inline. `apps/ui/src/components/provider-logo-provenance.test.ts:13-39` memeriksa seluruh berkas `.svg`/`.png` di `assets/logos/` terhadap pola berbahaya, `viewBox`, keunikan ID internal, dan SHA-256 di `PROVENANCE.md` (lulus di Vitest). Namun tes baris `:10-12` hanya memeriksa `KNOWN_PROVIDER_LOGOS`, belum memeriksa kunci `BRAND_LOGOS` (`provider-logo.tsx:144-174`).
- **F33-1 (Sedang — kesenjangan `THIRD_PARTY_NOTICES.md`):** `THIRD_PARTY_NOTICES.md:299-443` **belum diperbarui** pada PR `#966`: blok lisensi MIT + hak cipta `vscode-icons` (`powershell.svg`) belum ditambahkan, dan `git.svg`/`wsl.svg` belum dicantumkan di bagian `simple-icons` CC0-1.0. Aman selama pemakaian pribadi lokal, wajib dilengkapi sebelum distribusi/rilis publik `1.13.1`.
  *(Catatan path: acuan di prompt menyebut `apps/ui/public/provider-logos/PROVENANCE.md`, sedangkan lokasi aktual di repo adalah `apps/ui/src/assets/logos/PROVENANCE.md`.)*

### 2.4 KP-4 Desktop-only `Pop out to window` (`window-bridge.ts` & `apps/desktop/`)
- **Penyembunyian ketat web remote:** `workspace-tab-context-menu.tsx:114-119, 223-233` hanya merender item `Pop out to window` (`data-tab-ctx-pop-out`) bila `tab.kind === "side-chat"` dan `window.works?.desktop?.openSideChatWindow` tersedia (`undefined` di web remote).
- **Validasi `handoffId` & IPC:** `window-bridge.ts:8, 54-60` dan `apps/desktop/src/side-chat-window.mjs:4, 15-18` sama-sama memvalidasi `/^[A-Za-z0-9_-]{1,64}$/` (`validateTabId` di main process; `assertTrusted(event)` pada `apps/desktop/src/main.mjs:787`). Konten pesan hanya melalui `localStorage` satu origin (`works.sideChatWindow.${tabId}`), tidak lewat IPC (`:6-7`).
- **Pembersihan saat gagal / tutup / reload:**
  - Bila `open(handoffId)` gagal atau melempar error (`window-bridge.ts:74-84`), tab legacy (jika ada) dipasang kembali dan `clearWindowHandoff(handoffId)` membersihkan `localStorage`; tab workspace tetap di strip (`closeWorkspaceTab` hanya dipanggil setelah `await open(handoffId)` mengembalikan `true`, `:75-76`).
  - **F33-4 (Sedang):** `poppedOutWorkspaceTabs` (`window-bridge.ts:9`) hanya berupa `Map` in-memory. Bila jendela utama di-reload (`F5`) saat jendela OS side chat terbuka, `poppedOutWorkspaceTabs` hilang sementara tab sudah dihapus dari `works.workspaceLayout.v1`. Saat jendela OS ditutup nanti, `restorePoppedOutWorkspaceSideChat(handoffId)` (`:88-90`) mengembalikan `false` dan `useSideChatWindowReturn` (`:144-154`) jatuh ke jalur store drawer lama alih-alih memulihkan tab `side-chat` ke workspace (serta berisiko menyisakan key `works.sideChatWindow.${handoffId}` bila `handoff` tidak cocok store lama).

---

## 3. Kesesuaian Desain, Mockup Vault, `works-design.md`, & Aksesibilitas

1. **Tinggi tab bar & titlebar Windows:**
   - `workspace-tab-bar.tsx:305-307`: `WorkspaceTabBar` memakai tinggi `h-12` (`48 px`) dan latar `bg-background` (`--bg`: `#0a0a0a` dark, `#ffffff` light, `#f3ecdc` tasku-light), selaras kontrol `titleBarOverlay` (`48 px`).
   - `workspace-split-view.tsx:335-345`: penempatan rekursif `PaneEdgePlacement` memastikan `.workspace-top-drag` (`-webkit-app-region: drag`, `styles.css:628-630`) hanya dipasang pada pane baris atas (`isTopRow`), tombol `Open navigation` (`!docked`) hanya pada `isTopRow && isLeftEdge`, dan `.workspace-titlebar-clearance` (`padding-right: clamp(0.375rem, calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw)), 11rem)`, `styles.css:631-633`) hanya dipasang pada `isTopRow && isRightEdge` (atau mode Fill). Clamp `11rem` (`176 px`) menjaga jarak kontrol jendela tanpa menekan tab strip di `720`/`1280`/`1920`.
2. **Token, ukuran arbitrer, & bahasa UI:**
   - Pemindaian regex `#([0-9a-fA-F]{3,8})` di seluruh `apps/ui/src/components/workspace/*.ts*`, `apps/ui/src/lib/workspace/*.ts*`, `chat-landing-state.tsx`, dan `activity-run-status.tsx` menghasilkan **0** raw hex pada kode produk (hanya 4 assertion warna `FileTypeIcon` di `tab-meta.test.tsx:144-157`).
   - `eslint src` (`works/arbitrary-size`, daftar izin di `apps/ui/eslint-arbitrary-sizes.js`) dan `arbitrary-sizes.test.ts` serta `design-tokens.test.ts` lulus penuh dengan **0 error**.
   - `no-indonesian-strings.test.ts` dan `text-sweep.test.ts` lulus penuh (`0` string Indonesia di kode UI produk, sentence case konsisten). *(Catatan: residu `R1` dari `audit-fase-32.md` di `chat-file-changes.tsx:270` tetap berada di luar lingkup Fase 33.)*
3. **Pintasan keyboard & fokus (`Ctrl+Tab`, `Ctrl+W`, `F2`, `Ctrl+\`):**
   - `Ctrl+Tab` / `Ctrl+Shift+Tab` (`workspace-provider.tsx:292-297, 334-346`): memutar MRU via `cycleWorkspaceTabMru` dan melakukan commit MRU hanya saat `keyup Control` atau `window blur`.
   - `Ctrl+W` (`:299-311`): memanggil `event.preventDefault()` di `/chat` (menghormati `event.defaultPrevented` dan fokus `[data-side-chat]`) agar tidak menutup jendela Electron; hanya menutup tab non-pinned.
   - `F2` (`:325-331`): membuka `<PromptDialog>` tunggal di luar target input/modal.
   - **F33-3 (Sedang — bentrokan `Ctrl+\` di `/chat`):**
     - `apps/desktop/src/app-commands.json:4` mendaftarkan `toggle-sidebar` pada `mod+\` (menu Electron memakai `registerAccelerator: false` di `app-menu.mjs:22`, sehingga event ditangani di renderer).
     - `apps/ui/src/lib/desktop-commands.ts:82-90` mendaftarkan `mod+\` (`toggle-sidebar`) dengan `scope: "global"` dan **`allowInInput: true`**.
     - `apps/ui/src/components/workspace/workspace-provider.tsx:279-284` mendaftarkan `mod+\` (`splitActiveTabRight`) dengan `scope: "page"`, `enabled: pathname === "/chat"`, dan **`allowInInput: false`**.
     - Konsekuensi aktual berdasarkan `use-shortcut.ts:84-93`:
       - Di `/inbox`, `/knowledge`, `/tasks`, `/settings`: `splitActiveTabRight` nonaktif, sehingga `Ctrl+\` selalu memutar sidebar (di dalam maupun luar input).
       - Di `/chat` **di luar input**: `scope: "page"` mengalahkan `scope: "global"`, sehingga `Ctrl+\` membelah tab ke kanan (dan `Ctrl+\` tidak lagi memutar sidebar di `/chat`).
       - Di `/chat` **saat fokus berada di dalam `[data-composer-input]`** (`contentEditable`, `isTextInput` = `true`): `splitActiveTabRight` dilewati karena `allowInInput: false`, sehingga `toggle-sidebar` (`allowInInput: true`) justru menang dan menyembunyikan/memutar sidebar alih-alih membelah tab. Selain itu `ShortcutHelpDialog` (`shortcut-help-dialog.tsx:11-29`) menampilkan dua entri `Ctrl+\` sekaligus tanpa penjelasan perbedaan konteks.
4. **Komposisi Radix Slot & Overlay Interaktif:**
   - `WorkspaceTabContextMenu` (`ContextMenuTrigger asChild`) membungkus `WorkspaceTabHoverCard` (`TooltipTrigger asChild`) yang membungkus `WorkspaceTabPill` (`forwardRef`).
   - `WorkspaceTabPill` (`workspace-tab-pill.tsx:94-97`) memanggil `event.stopPropagation()` sebelum `onContextMenu?.(event)` sehingga klik kanan pada pil tab tidak memicu menu konteks area kosong strip (`workspace-tab-bar.tsx:350`), sementara `WorkspaceTabHoverCard` (`workspace-tab-hover-card.tsx:118-126`) menutup tooltip seketika saat `onContextMenu` atau `onDragStart` berjalan.
   - `WorkspaceTabContextMenu` memakai `openingDialogRef` (`:108, 172-177, 246`) untuk mencegah `onCloseAutoFocus` menu konteks mencuri fokus dari `<PromptDialog>` saat `Change title…` (`F2`) dipilih.
   - **F33-6 (Rendah):** `workspace-tab-pill.tsx:86-89` menyertakan fallback `(rest as { onDragStart?: ... }).onDragStart?.(event)` padahal `onDragStart` sudah di-destructure di `:46` (kode mati).
5. **Responsivitas, Rute, & Transisi `ChatLandingState`:**
   - Pane sempit: `@container workspace-tab-bar (max-width: 380px)` (`styles.css:651-659`) menyembunyikan teks `PinnedHomeTabSlot`; `@container workspace-pane (max-width: 440px)` dan `(max-width: 340px)` (`:660-705`) menyesuaikan padding/gap/font greeting `[data-workspace-landing-frame]` & `[data-chat-landing]`; `WorkspaceSplitView` memakai `minWidth: minHorizontalSlots(child) * 190` dan `overflow-x-auto` (`workspace-split-view.tsx:329, 382`).
   - Sinkronisasi rute awal `/` → `/chat`: `WorkspaceProvider` (`workspace-provider.tsx:130-148`) memakai `initialSyncedRef` dan `hadSavedWorkspaceLayout()` agar tab `New chat` kosong tersimpan membatalkan `initChat()` sehingga tidak tertimpa percakapan lama.
   - `KU-1` & `KB-10`: `WorkspaceSplitView` hanya dirender di `routes/chat.tsx:1022` (0 kebocoran ke `/inbox`, `/knowledge`, `/tasks`, `/settings`); `<ChatComposer variant="landing" />` memakai kontainer `rounded-2xl` (16 px) dan 4 chip `KU-1` mengisi tanpa mengirim otomatis (`chat-landing-state.tsx:23-28, 164-170`).
   - Transisi `ChatLandingState` → percakapan tervirtualisasi 300 pesan (`routes/chat.tsx:523-551` & `chat-message-viewport.tsx:18-72`): jalur produksi memanggil `scrollToBottom("auto")` saat percakapan dimuat (`previousCount === 0`, `isNewTurn === false`) sehingga tidak macet di tengah transisi. Namun periksa analisis pembulatan tinggi `Math.ceil(measured)` dan timing skrip uji pada §7 (`F33-5`).

---

## 4. Arsitektur & Kesiapan Transisi ke Fase 34 & Fase 35

1. **Kesiapan Fase 34.1–34.3 (`SidePanel` & `WebContentsView`):**
   - `TabTypeRegistry` (`lib/workspace/tab-registry.ts:77-348`) telah menyediakan kerangka deklaratif lengkap (`id`, `kind`, `label`, `group`, `isAvailable`, `canCreate`, `createDefault`) untuk seluruh 7 jenis tab, termasuk `side-chat`, `terminal`, dan `browser`.
   - Transisi pensiun `SidePanel` (`routes/chat.tsx:956-1004`) bersih: `activeChatPaneBody` dan `WorkspaceTabViewport` sudah dipisahkan pada `WorkspaceSplitView` (`:1062-1078`), dan `popOutSideChatTab` sudah terpasang di `WorkspaceActions`.
   - **Risiko `WebContentsView` pada Fase 34.6:** saat ini semua overlay workspace (`WorkspaceTabHoverCard`, `WorkspaceTabContextMenu`, `NewTabMenu`) memakai `z-(--z-menu)` (`100`), dialog modal memakai `z-(--z-modal)` (`90`), dan toast memakai `z-(--z-toast)` (`110`). Karena `WebContentsView` Electron berada di lapisan native di atas DOM, Fase 34.6 wajib menyinkronkan visibilitas/bounds `WebContentsView` **tidak hanya** untuk menu `+`, `TabContextMenu`, dan `Settings`, melainkan juga untuk **`WorkspaceTabHoverCard`**, **`PromptDialog` (`F2`)**, **`ChatHistorySearchModal`**, **`ShortcutHelpDialog`**, **`ConfirmHost`**, dan **`AppToaster`**.
2. **Kesiapan Fase 35.6 (`BotFirstScreen`):**
   - `WorkspaceLandingFrame` (`apps/ui/src/components/chat-landing-state.tsx:31-47`) dan selektor `@container workspace-pane` (`styles.css:660-705`) bersih dari asumsi `general-chat`, `useWorksChat()`, atau `LANDING_CHIPS`. **Siap dipakai ulang** langsung oleh `BotFirstScreen`.

---

## 5. Konsistensi Dokumen

- **`docs/ARCHITECTURE.md` §15 (`:611-866`):** selaras dengan kode aktual `e36c582d` pada §15.2.1–§15.2.6, kecuali klaim pembersihan target terhapus saat restore (§15.2.1 `:742`) yang belum disambungkan ke `WorkspaceProvider` (`F33-2`).
- **`docs/PLAN.md` (`:76`) & `docs/design/rencana-fase-27-36.md` (`:159-160`):** di `origin/main` @ `e36c582d`, status `33.6` masih tertulis PR berjalan/menunggu tinjauan meski PR `#968` sudah merge, dan `33.9` belum berstatus berjalan — **disinkronkan langsung dalam PR audit ini**.
- **`docs/design/works-design.md`:** belum memiliki entri Lampiran A §11 tersendiri untuk merangkum keputusan visual baru Fase 33 (48 px tab bar, `bg-background`, status inline `ActivityRunStatus`, 6 warna tab semantik), meski aturan utamanya sudah tertulis di `docs/ARCHITECTURE.md` §15.2.
- **`apps/ui/src/assets/logos/PROVENANCE.md` vs `THIRD_PARTY_NOTICES.md`:** `PROVENANCE.md` sudah mutakhir (`powershell.svg`, `git.svg`, `wsl.svg` + SHA-256), sedangkan `THIRD_PARTY_NOTICES.md` tertinggal (`F33-1`).
- **`docs/status/fase-33-0..6*.md`:** berkas `33.5` memakai nama `docs/status/fase-33-5-tab-hover-context-color.md` (bukan `fase-33-5-tab-interaction.md`). Catatan tinggi tab bar `36 px` di `fase-33-2-workspace-tab-bar.md:17` telah digantikan oleh revisi `48 px` pada `fase-33-3-split-collage.md:9` dan kode aktual (`workspace-tab-bar.tsx:305`).

---

## 6. Kesehatan Tes & Hasil Eksekusi Suite di Worktree Audit

### 6.1 Investigasi Khusus 2 Kasus Skrip Electron (Baca Kode Sumber)
1. **Flake 2/27 `omnibox-Enter` pada `apps/desktop/test/fase-33-4-new-tab-menu-interaksi.mjs`:**
   - **Akar penyebab di skrip uji (`:401-411, 685-688, 703-706`):** `setOmniboxValue(value)` mengisi `input.value` lewat setter native dan mengirim `Event('input')`, **tanpa memanggil `input.focus()`** maupun menunggu `document.activeElement === input` sebelum `Input.dispatchKeyEvent(Enter)`. Karena `openPlusMenu("g0")` (`:394-399`) memicu klik via DOM `.click()` dan dipanggil sesaat setelah menutup popover lain & memindahkan pane aktif ke `g1` (`5a`), pemanggilan `requestAnimationFrame(() => inputRef.current?.focus())` di `new-tab-menu.tsx:133-135` dapat kalah balap dengan transisi fokus/animasi popover Radix. Handler `handleInputKeyDown` (`new-tab-menu.tsx:639-658`) sendiri valid bila fokus berada di `<input data-new-tab-omnibox>`.
2. **Timing tangkapan `landing-to-chat` pada `apps/desktop/test/fase-33-6-chat-landing-state-interaksi.mjs`:**
   - **Akar penyebab (`:234-246, 391-418`):** skrip mengambil percakapan pertama dari `/api/conversations?limit=10` (mencakup percakapan seed 300 pesan yang mengaktifkan virtualisasi `messages.length > 40`, `chat-message-viewport.tsx:7`), lalu memotret `landing-to-chat` tepat `250 ms` setelah `[id^="msg-"]` pertama muncul — bersamaan dengan berakhirnya animasi `TWEEN_BASE` (`250 ms`, `motion.ts:3`) pada `LandingGreetingGhost` & `dock` (`routes/chat.tsx:446-456`) serta siklus pengukuran `ResizeObserver` + pelepasan `IntersectionObserver` di `ChatMessageViewport` (`:35-59`). Selain itu, `chat-message-viewport.tsx:43` memakai `Math.ceil(measured)`, sehingga bila ~280 pesan di atas viewport dibulatkan ke atas hingga ~0,5–1 px per pesan setelah `scrollToBottom("auto")`, posisi dasar scroll dapat bergeser sedikit di atas ujung bawah sesudah virtualizer melepas pesan-pesan atas.

### 6.2 Hasil Suite Non-Electron di Worktree Audit (`origin/main` @ `e36c582d`)
*Catatan lingkungan: `node_modules` checkout utama kosong (junction worktree dilepas dan `npm ci --ignore-scripts` dijalankan lokal di worktree audit; artefak sementara `.vitest/` dihapus setelah baca hasil).*

| Suite | Perintah | Hasil aktual |
|---|---|---|
| Typecheck UI | `npm run -w @works/ui typecheck` (`tsc --noEmit`) | **Lulus** (`exit 0`) |
| Lint UI | `eslint src` (`@works/ui`) | **Lulus** (`0` error, `75` warning pra-eksis `react-refresh/only-export-components` di 40 file) |
| Vitest penuh UI | `vitest run` (`apps/ui`) | **Lulus** (`864/864` test suites, `2374/2374` test kasus lulus, `0` failed, `0` skipped) |
| Tes desktop (unit/IPC) | `npm run -w @works/desktop test` | **Lulus** (`99/99` tes lulus, `0` fail, `0` skipped; `1464 ms`) |
| Hygiene & docs sync | `services/agent/.venv/Scripts/python.exe -m unittest test_repo_hygiene.py test_docs_sync.py` | **Lulus** (`13/13` tes OK; `3.769 s`) |
| Pemeriksa tautan dokumen | `python -I ~/.agents/skills/icm-architect/scripts/links.py docs` *(berkas repo tidak memiliki `scripts/links.py`, `F33-11`)* | **0 broken pada berkas Fase 33.9** (`1064 files, 1647 links and inputs checked, 21 broken` pra-eksis pada arsip/dokumen lama termasuk 1 entri lama di `PLAN.md`) |

---

## 7. Residu Terbuka Lintas Fase

- Dari [audit-fase-31.md](audit-fase-31.md): checklist prasyarat rilis publik lisensi logo (`audit-fase-31.md` §7) tetap terbuka hingga distribusi publik; temuan `31.9b`–`31.9g` berada di jalurnya masing-masing (tidak diaudit ulang di sini).
- Dari [audit-fase-32.md](audit-fase-32.md): `R1` (`apps/ui/src/components/chat-file-changes.tsx:270` masih mengandung `"Files the agent changed ..."` dan lolos regex `text-sweep.test.ts:41`), `S1` (tampilan view-only halaman remote), dan `R10` (salinan lengkap MPL-2.0 sebelum rilis publik) tetap terbuka untuk rilis publik/irisan terkait.

---

## 8. Tabel Temuan Ringkas

| ID | Tingkat | Ringkas | Lokasi | Keputusan pemilik |
|---|---|---|---|---|
| `F33-1` | `S` — **Ditutup (`33.9b`)** | `THIRD_PARTY_NOTICES.md` belum mencantumkan `vscode-icons` (MIT, `powershell.svg`) & `git.svg`/`wsl.svg` (CC0-1.0 `simple-icons`); `provider-logo-provenance.test.ts` hanya cek `KNOWN_PROVIDER_LOGOS`, belum `BRAND_LOGOS` | `THIRD_PARTY_NOTICES.md:363-402`, `apps/ui/src/assets/logos/PROVENANCE.md:61-63`, `apps/ui/src/components/provider-logo-provenance.test.ts` | Ya (`33.9b` selesai) |
| `F33-2` | `S` — **Ditutup (`33.9b`)** | `pruneMissingTargets` disambungkan ke `WorkspaceProvider` / `store.ts` (`pruneWorkspaceMissingTargets`) dan hanya berjalan setelah `conversationsLoaded && conversationsComplete` (`fetched.length < CONVERSATION_LIST_LIMIT`) | `apps/ui/src/lib/workspace/store.ts`, `apps/ui/src/components/workspace/workspace-provider.tsx`, `apps/ui/src/lib/chat-store.ts` | Tidak |
| `F33-3` | `S` — **Ditutup (`33.9b`)** | Keputusan pemilik: **Sidebar pindah ke `Ctrl+B` (`mod+b`)** di `app-commands.json` & seluruh rujukan; `Ctrl+\` (`mod+\`) khusus belah tab kanan di `/chat` (`allowInInput: true`, guard modal & `[data-new-tab-menu]`) | `apps/desktop/src/app-commands.json:4`, `apps/ui/src/components/workspace/workspace-provider.tsx`, `docs/design/works-design.md` | Ya — **Sidebar pindah ke `Ctrl+B`** |
| `F33-4` | `S` | `poppedOutWorkspaceTabs` hanya di memori (`Map`), sehingga tab `side-chat` yang di-pop-out hilang jika jendela utama reload sebelum jendela OS ditutup | `apps/ui/src/lib/side-chat/window-bridge.ts:9, 74-116, 140-163` | Tidak (wajib tutup saat/sebelum `34.3`) |
| `F33-5` | `S` — **Ditutup (`33.9b`)** | Skrip Electron `33.4` (`setOmniboxValue` + `input.focus()` & wait `activeElement`) & `33.6` (stabilkan tunggu `TWEEN_BASE` + scroll bawah) diperbaiki; virtualizer `chat-message-viewport.tsx:43` diubah ke `Math.round(measured)` | `apps/desktop/test/fase-33-4-new-tab-menu-interaksi.mjs`, `apps/desktop/test/fase-33-6-chat-landing-state-interaksi.mjs`, `apps/ui/src/components/chat-message-viewport.tsx:43` | Tidak |
| `F33-6` | `R` | Kode mati `(rest as ...).onDragStart` pada `WorkspaceTabPill` karena prop `onDragStart` sudah di-destructure | `apps/ui/src/components/workspace/workspace-tab-pill.tsx:46, 86-89` | Tidak |
| `F33-7` | `R` | `deserializeWorkspaceLayout` belum membatasi jumlah grup tersembunyi / total tab pada JSON `localStorage` kebesaran | `apps/ui/src/lib/workspace/persistence.ts:240-244` | Tidak |
| `F33-8` | `R` | `WorkspaceResizer` memakai `aria-valuemin={14}` & `aria-valuemax={86}` statis, padahal batas vertikal `MIN_SPLIT_RATIO_VERTICAL` adalah `18%` (`18`–`82`) | `apps/ui/src/components/workspace/workspace-resizer.tsx:144-145`, `apps/ui/src/lib/workspace/model.ts:27` | Tidak |
| `F33-9` | `R` | Jalur cadangan `SideChatLayout` / `SideChatPanel` masih terpasang sementara di `routes/chat.tsx` sesuai jadwal transisi `§15.2.6` sampai `34.3` | `apps/ui/src/routes/chat.tsx:956-1004` | Tidak (ditutup di `34.3`) |
| `F33-10` | `R` | Sinkronisasi judul `conversations` di `WorkspaceProvider` menimpa `tab.title` dasar meski `customTitle` aktif (tampilan chip aman, hanya label `Original:` di hover card ikut berubah) | `apps/ui/src/components/workspace/workspace-provider.tsx:252-266` | Tidak |
| `F33-11` | `R` | Repo memakai `~/.agents/skills/icm-architect/scripts/links.py` (tidak ada `scripts/links.py` di repo) | `AGENTS.md:33` | Tidak |
| `F33-12` | `R` | Swatch warna di `WorkspaceTabContextMenu` memakai `aria-checked` di atas `ContextMenuPrimitive.Item` (`role="menuitem"`) alih-alih `menuitemradio` | `apps/ui/src/components/workspace/workspace-tab-context-menu.tsx:262-265` | Tidak |

---

## 9. Daftar Irisan Usulan & Rekomendasi Tegas ke Pemilik

**Rekomendasi:** **`Fase 34.1 🔒` (backend tool penuh side chat) BOLEH langsung dimulai** karena **tidak ada temuan `Kritis` atau `Tinggi`** yang menghalangi lapisan backend/pipeline `34.1 🔒`. Namun, disarankan menjadwalkan satu irisan perbaikan kecil **`33.9b`** (dapat berjalan paralel dengan `34.1 🔒`, wajib selesai sebelum `34.3` dan rilis `1.13.1`):

| Prioritas | Irisan | Isi | Temuan | Ukuran |
|---|---|---|---|---|
| 1 | `33.9b` | UI + tes + lisensi: (a) panggil `pruneMissingTargets` saat startup restore di `WorkspaceProvider`; (b) terapkan keputusan pemilik atas `Ctrl+\` di `/chat` (`allowInInput` atau pemisahan tombol); (c) lengkapi `THIRD_PARTY_NOTICES.md` (`vscode-icons` MIT & `git`/`wsl`) + cek `BRAND_LOGOS` di `provider-logo-provenance.test.ts`; (d) tambah `input.focus()` di `setOmniboxValue` (`33-4`) & stabilkan tangkapan `landing-to-chat` (`33-6`) + evaluasi `Math.round` pada tinggi virtualizer | `F33-1`, `F33-2`, `F33-3`, `F33-5` | `S-s` |
| 2 | `34.3` *(bawaan)* | Persistensi `poppedOutWorkspaceTabs` ke `localStorage` agar tahan reload & pensiunkan `SideChatLayout`/`useSideChatWindowReturn` lama; verifikasi sinkronisasi `WebContentsView` terhadap seluruh overlay DOM (`WorkspaceTabHoverCard`, `PromptDialog`, modal, toast) di `34.6` | `F33-4`, `F33-9`, §4 | Masuk `34.3` / `34.6` |
| 3 | Opsional / R | Bersihkan kode mati `rest.onDragStart`, `aria-valuemin`/`max` vertikal dinamis, `menuitemradio` warna tab, serta batas grup tersembunyi | `F33-6`, `F33-7`, `F33-8`, `F33-10`, `F33-12` | `S-s` |

---

## 10. Checklist Uji Manual Pemilik (Electron Nyata — Light & Dark, `1280×800` & `720×800`)

Jalankan dengan `WORKS_DATA_DIR` terisolasi dan `NO_PROXY=127.0.0.1,localhost`:
1. **Tab bar & titlebar Windows (`33.2`–`33.3`):** buka Works pada `1280×800` dan `720×800` (Light & Dark); pastikan tinggi tab bar `48 px` menyatu dengan tombol minimize/maximize/close Windows tanpa tumpang-tindih, dan area kosong strip dapat menggeser jendela.
2. **Split & kolase 1–4 pane (`33.3`):** klik kanan tab → `Layout presets` → `2×1`, `2×2`, `1+3`, `4×1` (pastikan `AppSidebar` otomatis melipat ke rail saat `4×1`, lalu kembali terbuka saat `1` atau `2×1`); uji drag pembatas pane, swap `⋮⋮`, Fill `⤢`/`⤡`, dan `Move tab to split > Right`.
3. **Menu `+` 3 lapis & ikon chip (`33.4`):** klik tombol `+` tepat di kanan tab terakhir; ketik URL (`docs.dev/guide`), path berkas (`README.md`), dan nama tab terbuka; buka accordion `Create tab` + `Customize` lalu reload untuk memastikan preferensi bertahan; cek ikon provider, shell (`PowerShell`, `Git Bash`, `WSL`), `FileTypeIcon`, dan `Globe` pada tab dormant.
4. **Restore aman O-3:** buka tab `PowerShell` dan tab `Works browser` ke URL `https://example.com`, lalu reload aplikasi (`Ctrl+R`); pastikan keduanya pulih dalam status **Dormant** (tanpa terminal jalan otomatis atau memuat ulang halaman web otomatis).
5. **Hover card, ContextMenu, warna tab, & Pop out (`33.5`):** diamkan kursor pada pil tab hingga hover card tampil di bawah tab bar; klik kanan tab → uji `Change title…` (`F2`), 6 warna `Tab color`, `Pin tab`, dan pada tab `Side chat` pastikan `Pop out to window` membuka jendela OS terpisah lalu kembali ke grup asal saat jendela ditutup.
6. **Landing state & rute non-tab (`33.6`):** buka tab `New chat` kosong (`ChatLandingState`), klik salah satu chip `KU-1` (teks masuk composer tanpa terkirim, kursor di akhir), pastikan `⋯` & `SessionRail` tersembunyi lalu muncul setelah pesan dikirim; buka `/inbox`, `/knowledge`, `/tasks`, `/settings` dan pastikan `WorkspaceTabBar` tidak muncul di sana.
7. **Uji `Ctrl+\` (`F33-3`):** di `/chat`, coba tekan `Ctrl+\` saat kursor berada di dalam composer vs saat fokus di luar composer dan putuskan perilaku yang diinginkan untuk `33.9b`.
