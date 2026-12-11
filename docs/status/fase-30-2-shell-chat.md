# Fase 30.2: shell chat (B2, B4, B6, B12)

- Status: **kode + uji selesai; menunggu CI dan persetujuan screenshot pemilik di PR**
- Branch / worktree: `fase-30-2-shell-chat` di `D:\Works-AI-Agent\fase-30-2-shell-chat`

## Perubahan
- B2: `routes/chat.tsx` merender `AppToolbar` hanya bila bukan New Chat (landing); tetap tampil saat incognito (menu incognito) dan saat membuka percakapan.
- B4: `SessionRail` memakai `bg-surface` (mockup `mockup-14b.html:374` `.rail` = `--surface-1`).
- B6: dock chat `absolute inset-x-0 bottom-0` (mockup `mockup-14b.html:3304`), fade gradient tetap; transkrip menyisakan ruang lewat `--dock-h` (ResizeObserver).
- B12: `-ml-2` dihapus dari `ChatActionBar`. Mockup `mockup-14b.html:1510` memakai `-8px`; rencana §3 B12 minta dihapus. Pemilik memilih rencana.

## Verifikasi
- Vitest `chat-dock`, `inspector`, `routes/chat`: 84 lulus. Lint 0 galat. `tsc`: hanya galat lingkungan `@radix-ui/react-context-menu` (node_modules bersama main checkout tak memuatnya, bukan dari irisan ini).
- Electron `apps/desktop/test/30-2-shell-chat-interaksi.mjs`: 49/49, terang+gelap x 720/1280/1920; screenshot di `docs/design/screenshots/fase-30-2-shell-chat/`.

## Perbaikan item 83: inspector mati di New Chat
- `routes/chat.tsx`: satu gerbang `inspectorOff = isLanding && !openingConversation`. Di New Chat `SessionRail` (dan semua kartu `components/inspector/*`, termasuk `ConnectorsCard`) tidak dirender sehingga tak ada pemanggilan datanya; `railShown` false; toggle rail (`ChatToolbarActions`, prop `onToggleRail` kini opsional) tidak dirender; item menu "Background tasks" nonaktif. Tidak ada pintasan keyboard inspector (Ctrl+\ = sidebar). Setelah pesan pertama perilaku tak berubah. Incognito tanpa pesan ikut aturan New Chat.
- Uji penjaga: `routes/chat-inspector-gating.test.tsx` (New Chat tanpa rail/toggle/Connectors/toolbar) dan `routes/chat-inspector-gating-conversation.test.tsx` (percakapan nyata: toggle dan rail ada). Dipisah per berkas karena state route bocor antar uji.
- Rujukan desain: `docs/design/mockup-acuan.md`; `D:\Obsidian-Vaults\mockup-works-unified.html` (ChatLandingState/BotFirstScreen) dan `mockup-workspace-tabs-orca-works.html` tidak menggambar inspector/rail pada New Chat (diam), konsisten dengan permintaan pemilik.
- Electron: 55/55, screenshot New Chat diambil ulang (terang/gelap x 720/1280/1920).
