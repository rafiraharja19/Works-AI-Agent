# Perbaikan kartu pratinjau berkas berkedip (Irisan 1, UI)

- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 22:14 WIB (worker Antigravity `orca_session_id:2880088f`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fix-preview-kedip` di `D:\Works-AI-Agent\fix-preview-kedip`
- Langkah terakhir selesai: perbaikan UI selesai (`chat-artifact-document.tsx`, `chat-store.ts`, `chat-file-preview-panel.tsx`, `chat.tsx`), unit test Vitest + `typecheck` + `lint` hijau, dan uji Electron nyata 3 tema (`light`, `dark`, `tasku-light`) >10 detik lulus 0 remount & gulir utuh
- Langkah berikutnya: commit, push cabang `fix-preview-kedip`, buka PR, pantau CI (`ci-ok`) hingga hijau, lalu kirim `worker_done`
- Menunggu: tidak ada (CI PR)
- Rencana disetujui: `docs/status/investigasi-preview-berkas.md` §4 Irisan 1 (diperintahkan pemilik 2026-11-27, item 38)
- Bahan: `docs/status/investigasi-preview-berkas.md` (§1, §2 Gejala 1, §4 Irisan 1, §5 risiko 3 & 4)

## Ringkasan perubahan
1. `apps/ui/src/components/chat-artifact-document.tsx`:
   - Memindahkan `[remarkGfm, remarkMath]` ke konstanta modul `DOCUMENT_MARKDOWN_PLUGINS`.
   - Membungkus `files`, `normalizedContent`, dan objek `components` (`h1`, `code`, `pre`) dalam `useMemo` mengikuti pola `chat-markdown.tsx`.
   - Membungkus `ChatArtifactDocument` dengan `memo`.
2. `apps/ui/src/lib/chat-store.ts`:
   - Menambahkan pembanding field `sameConversationRow` / `sameConversationList` (`id`, `title`, `updated_at`, `ai_status`, `unread`, `pinned`, `archived`, `active_leaf_id`) di `refreshConversationList()`.
   - Melewati `setState` saat `conversationsLoaded` sudah `true` dan daftar/metadata aktif ekuivalen; tetap memanggil `setState` saat `!conversationsLoaded` atau ada perubahan field mana pun.
3. `apps/ui/src/components/chat-file-preview-panel.tsx` & `apps/ui/src/routes/chat.tsx`:
   - Membungkus `ArtifactPreviewModal` dengan `memo` dan menstabilkan callback `onSend` lewat `useCallback` (`handlePreviewSend`).

## Verifikasi
- `npm run typecheck -w @works/ui`: 0 galat.
- `npm run lint -w @works/ui`: 0 galat.
- Vitest (`chat-artifact-document.test.tsx`, `chat-file-preview-panel.test.tsx`, dan 8 berkas `chat-store-*.test.ts`): **10/10 berkas, 49/49 tes lulus**, termasuk:
  - re-render parent `ChatArtifactDocument` (referensi sama maupun objek baru dengan `content` sama) tidak memutus `<pre data-code-view>` (`preBefore.isConnected === true`, `preAfter === preBefore`);
  - `refreshConversationList()` dengan data identik tidak memicu re-render `useChatStore()`, tetapi tetap memicu `setState` saat `!conversationsLoaded` atau saat field berubah.
- Uji Electron nyata (`apps/desktop/test/fix-preview-kedip-interaksi.mjs`, data terisolasi `.tmp-works-data`, 1 sesi):
  - Bukti tersimpan di `docs/status/komparasi/bukti/fix-preview-kedip/` (`report.json`, `light-1280-doc.png`, `light-720x800-doc.png`, `light-720x600-doc.png`, `dark-1280-doc.png`, `tasku-light-1280-doc.png`).
  - Ketiga tema terverifikasi aktif (`light` `rgb(255, 255, 255)`, `dark` `rgb(28, 28, 30)`, `tasku-light` `rgb(243, 236, 220)`).
  - Setelah >10 detik (>2 siklus polling 4 detik): `samePreNode: true`, `preConnected: true`, `remounts: 0`, `initialScrollTop: 240`, `finalScrollTop: 240`, `hScroll: false` (termasuk `720x800` & `720x600`), `0` console/page error.
