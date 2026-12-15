# Status Fase 33.9b — Perbaikan 4 Temuan Sedang Audit Fase 33

- **Status:** Selesai implementasi & verifikasi penuh — PR dibuka ke `main` (menunggu tinjauan pemilik; tidak di-merge)
- **Item papan:** `#149` (`Fase 33.9b: Perbaikan 4 temuan sedang audit Fase 33`)
- **Branch:** `fase-33-9b-audit-fixes` (basis `origin/main` @ `8c6e016f`, pasca merge PR `#969`)
- **Acuan audit:** [docs/design/audit-fase-33.md](../design/audit-fase-33.md) (`F33-1`, `F33-2`, `F33-3`, `F33-5`)

---

## Ringkasan 4 Perbaikan

1. **`F33-1` — `THIRD_PARTY_NOTICES.md` & Cakupan `BRAND_LOGOS`:**
   - Menambahkan blok lisensi MIT penuh + hak cipta `vscode-icons` (`Copyright (c) 2016 Roberto Huertas`) untuk `apps/ui/src/assets/logos/powershell.svg` serta mencantumkan `git.svg` & `wsl.svg` pada bagian `simple-icons` (CC0-1.0) di [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
   - Memperluas [provider-logo-provenance.test.ts](../../apps/ui/src/components/provider-logo-provenance.test.ts) agar memverifikasi seluruh kunci `BRAND_LOGOS` (keberadaan berkas, kecocokan SHA-256 di `PROVENANCE.md`, kebersihan SVG, dan `viewBox`).

2. **`F33-2` — Sambungan Aman `pruneMissingTargets` saat Startup Restore:**
   - Menambahkan `CONVERSATION_LIST_LIMIT = 30` ([conversations.ts](../../apps/ui/src/lib/conversations.ts)), flag `conversationsComplete` pada `ChatState` ([types.ts](../../apps/ui/src/lib/chat/types.ts), [chat-store.ts](../../apps/ui/src/lib/chat-store.ts)), dan `pruneWorkspaceMissingTargets` ([store.ts](../../apps/ui/src/lib/workspace/store.ts), [index.ts](../../apps/ui/src/lib/workspace/index.ts)).
   - Menyambungkan `pruneWorkspaceMissingTargets` di [workspace-provider.tsx](../../apps/ui/src/components/workspace/workspace-provider.tsx) hanya setelah `conversationsLoaded` bertransisi dari belum termuat menjadi termuat **dan** `conversationsComplete` bernilai `true` (`fetched.length < CONVERSATION_LIST_LIMIT`), menjaga tab `New chat` kosong, `PinnedHome`, dan tab non-chat tetap utuh.
   - Menambahkan uji Vitest di [workspace-provider.test.tsx](../../apps/ui/src/components/workspace/workspace-provider.test.tsx) (dan mock `/api/conversations` di [workspace-split-view.test.tsx](../../apps/ui/src/components/workspace/workspace-split-view.test.tsx)).

3. **`F33-3` — Keputusan Pemilik: Sidebar `Ctrl+B`, `Ctrl+\` Khusus Belah Tab di `/chat`:**
   - Memindahkan `toggle-sidebar` dari `mod+\` ke `mod+b` di [app-commands.json](../../apps/desktop/src/app-commands.json), [app-menu.mjs](../../apps/desktop/src/app-menu.mjs), [desktop-commands.ts](../../apps/ui/src/lib/desktop-commands.ts), [works-design.md](../design/works-design.md), serta skrip uji desktop ([p11-2h-sidebar-no-drag-interaksi.mjs](../../apps/desktop/test/p11-2h-sidebar-no-drag-interaksi.mjs), [p5-1-wadah-sidebar-interaksi.mjs](../../apps/desktop/test/p5-1-wadah-sidebar-interaksi.mjs)).
   - Mengubah `useShortcut("mod+\\", splitActiveTabRight, ...)` di [workspace-provider.tsx](../../apps/ui/src/components/workspace/workspace-provider.tsx) menjadi `allowInInput: true` dengan guard modal (`[role="dialog"][aria-modal="true"]`) dan popover `[data-new-tab-menu]` (termasuk cabang `metaKey` fallback).
   - Menambahkan/memperbarui uji Vitest di [workspace-provider.test.tsx](../../apps/ui/src/components/workspace/workspace-provider.test.tsx) dan [workspace-tab-context-menu.test.tsx](../../apps/ui/src/components/workspace/workspace-tab-context-menu.test.tsx) yang memverifikasi `Ctrl+\` di dalam `[data-composer-input]` dan di luar input pada `/chat`, `Ctrl+B` di `/chat` dan `/inbox`, serta `ShortcutHelpDialog` menampilkan `Ctrl+B` + satu entri `Ctrl+\`.

4. **`F33-5` — Stabilitas Uji Electron (`33.4` & `33.6`) & Pembulatan Virtualizer:**
   - Mengubah pembulatan tinggi terukur di [chat-message-viewport.tsx](../../apps/ui/src/components/chat-message-viewport.tsx) dari `Math.ceil(measured)` ke `Math.round(measured)` untuk mencegah pergeseran kumulatif pada percakapan panjang, disertai tes unit di [chat-message-viewport.test.tsx](../../apps/ui/src/components/chat-message-viewport.test.tsx).
   - Menambahkan `input.focus()` + tunggu `document.activeElement === input` di `setOmniboxValue` pada [fase-33-4-new-tab-menu-interaksi.mjs](../../apps/desktop/test/fase-33-4-new-tab-menu-interaksi.mjs).
   - Menambahkan tunggu kestabilan scroll bawah `[data-page-scroll]` (`gap <= 24`) sebelum tangkapan `landing-to-chat` pada [fase-33-6-chat-landing-state-interaksi.mjs](../../apps/desktop/test/fase-33-6-chat-landing-state-interaksi.mjs) serta memperbarui screenshot `light-1280x800-landing-to-chat.png` dan `dark-1280x800-landing-to-chat.png`.

---

## Hasil Verifikasi Akhir (Setelah Edit Terakhir)

| Suite / Cek | Perintah | Hasil |
|---|---|---|
| Typecheck UI | `npm run -w @works/ui typecheck` | **Lulus** (`exit 0`) |
| Lint UI | `npm run lint` (`apps/ui`) | **Lulus** (`0` error, `75` warning pra-eksis) |
| Vitest penuh UI | `vitest run` (`apps/ui`) | **Lulus** (`867/867` suites, `2380/2380` tests, `0` failed) |
| Tes unit desktop | `npm run -w @works/desktop test` | **Lulus** (`exit 0`) |
| Build UI | `npm run -w @works/ui build` | **Lulus** (`exit 0`) |
| Electron E2E `33.4` (run 1 & 2) | `node apps/desktop/test/fase-33-4-new-tab-menu-interaksi.mjs` (2x) | **27/27** & **27/27** (0 flake) |
| Electron E2E `33.6` | `node apps/desktop/test/fase-33-6-chat-landing-state-interaksi.mjs` | **14/14** |
| Electron E2E `33.3` | `node apps/desktop/test/fase-33-3-split-collage-interaksi.mjs` | **26/26** |
| Electron E2E `33.2` | `node apps/desktop/test/fase-33-2-workspace-tab-bar-interaksi.mjs` | **43/43** |
| Hygiene & docs sync | `.venv/Scripts/python.exe -m unittest test_repo_hygiene.py test_docs_sync.py` | **13/13** OK |
| Link checker | `python -I ~/.agents/skills/icm-architect/scripts/links.py docs/design/audit-fase-33.md docs/design/works-design.md` | **0 broken** |
