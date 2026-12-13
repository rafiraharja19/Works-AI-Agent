# Status Fase 33.6 — `ChatLandingState` di Tab Workspace

**Status:** Selesai implementasi, pengujian, & pemeriksaan visual 12 screenshot — PR siap ditinjau  
**Branch:** `fase-33-6-chat-landing-state` (basis `origin/main` @ `3a1bd559`, pasca merge PR `#967`)  
**Item papan:** `#147` (`uid: 86a8097f-a8d4-4041-85bc-e3ad51aa676f`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.2, §15.2.5), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.6), `docs/design/works-design.md` (`KU-1`, `KB-10`), `D:\Obsidian-Vaults\mockup-works-unified.html` (`L596-634`), `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html` (`L389-399`)

## Ringkasan Perubahan
- **`WorkspaceLandingFrame` & `ChatLandingState` (`apps/ui/src/components/chat-landing-state.tsx`, `apps/ui/src/components/chat-composer.tsx`, `apps/ui/src/styles.css`):**
  - Mengekspor `WorkspaceLandingFrame` (`data-workspace-landing-frame=""`) sebagai kerangka vertikal terpusat bersama (dipakai `ChatLandingState`, pratinjau kosong `WorkspaceInactiveChatPane`, dan siap untuk `BotFirstScreen` Fase 35.6).
  - Menambahkan atribut `data-chat-landing=""` pada akar `ChatLandingState` serta dukungan penuh prop opsional perintah slash/mode/model (`onMode`, `onModel`, `onLearn`, `onGoal`, `onBackground`, `onCompact`, `onSideChat`, `pluginCommands`, `onDraftChange`, `slashHint`) dan `DockHint` bila `slashHint` aktif.
  - Memastikan klik 4 chip saran `KU-1` mengisi composer tanpa langsung mengirim serta memindahkan fokus & kursor ke akhir teks di `[data-composer-input]`.
  - Menambahkan fokus otomatis lembut (`autoFocusKey`) saat tab `chat` kosong baru aktif (menjaga state lipat KD-2) tanpa mencuri fokus dari dialog modal atau `NewTabMenu` terbuka; mencegah `NewTabMenu` (`apps/ui/src/components/workspace/new-tab-menu.tsx`) mengembalikan fokus ke tombol `+` setelah meluncurkan tab.
  - Menambahkan `@container workspace-pane (max-width: 440px)` dan `(max-width: 340px)` serta `@container composer (max-width: 350px)` di `styles.css` agar split pane sempit (`2x1`, `2x2`, `4x1`) bebas overflow horizontal dan tombol Send utuh di dalam `.composer-shell`.
- **Integrasi `routes/chat.tsx`, `WorkspaceProvider`, & `WorkspaceInactiveChatPane`:**
  - Meneruskan penangan perintah slash/mode/model & `slashHint` ke `<ChatLandingState />` di `routes/chat.tsx`, serta memastikan `⋯` `ConversationMenu` dan toggle `◫` `SessionRail` tetap tersembunyi di `isLanding && !openingConversation && !incognito` dan muncul bersama sinkronisasi judul chip (tanpa menimpa `customTitle`) saat percakapan aktif.
  - Memperbaiki inisialisasi `WorkspaceProvider` (`initialSyncedRef`) saat rute awal `/` dialihkan ke `/chat` agar tab `New chat` kosong tidak tertimpa `initChat()`.
  - Memperbarui `WorkspaceInactiveChatPane` untuk tab `chat` kosong tanpa `conversationId` agar merender pratinjau landing baca-saja seragam via `WorkspaceLandingFrame` (`data-inactive-chat-landing=""`, `"Hi there! What can I help with?"` + `"Click pane to start chatting"`) tanpa memasang `ChatComposer` kedua dan tanpa mengulang judul tab.
- **Pengujian & Dokumentasi:**
  - Memperbarui unit test `chat-landing-state.test.tsx` dan `workspace-split-view.test.tsx`.
  - Menambah uji Electron nyata `apps/desktop/test/fase-33-6-chat-landing-state-interaksi.mjs` beserta 12 screenshot terang/gelap di `docs/design/screenshots/fase-33-6-chat-landing-state/`.
  - Menyinkronkan `docs/ARCHITECTURE.md` §15.2.5, `docs/design/rencana-fase-27-36.md`, dan `docs/PLAN.md`.
