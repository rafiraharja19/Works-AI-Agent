# Perbaikan pratinjau berkas checkpoint & view diff khusus (`fix-preview-checkpoint`, irisan 3 UI)

- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 23:16 WIB (worker Antigravity `orca_session_id:62823f9f`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fix-preview-checkpoint` di `D:\Works-AI-Agent\fix-preview-checkpoint`
- Langkah terakhir selesai: implementasi A1 (pratinjau visual checkpoint via `GET /api/checkpoints/{id}/content`), B1 (`DiffPreviewModal` khusus memakai `ChatDiffView` tanpa `ChatArtifactDocument`), perbaikan hunk header `invertRestoreDiff()`, unit test Vitest baru `checkpoint-preview.test.ts`, verifikasi `typecheck`/`lint`/Vitest/build, dan uji Electron nyata 3 tema (`light`, `dark`, `tasku-light`) + 2 ukuran (`1280x800`, `720x800`)
- Langkah berikutnya: commit, push `fix-preview-checkpoint`, buka PR, pantau gerbang CI (`ci-ok`) hingga hijau, lalu kirim `worker_done`
- Menunggu: gerbang CI (`ci-ok`) lalu keputusan pemilik untuk merge
- Rencana disetujui: keputusan pemilik 2026-11-27 (item 38, Opsi A1 & B1) atas `docs/status/investigasi-preview-berkas.md` §4 Irisan 3 & §6
- Bahan: `docs/status/investigasi-preview-berkas.md` (§2 Gejala 2, §4 Irisan 3, §6 A1 & B1), `docs/status/fix-preview-biner.md`, `services/agent/docs/api-endpoints.md`
- Aturan khusus alur: UI saja (tidak menyentuh backend, workflow CI, maupun berkas rilis)

## Ringkasan perubahan
1. **`apps/ui/src/lib/file-preview.ts`:** menambahkan field `checkpointId`, `conversationId`, `filePath` pada `FilePreviewTarget`, serta tipe baru `DiffPreviewTarget` (`kind: "diff"`) dan guard `isDiffPreview`.
2. **`apps/ui/src/lib/conversations.ts`:** menambahkan `downloadCheckpointFile(checkpointId, conversationId)` yang memanggil `GET /api/checkpoints/{id}/content?conversation_id=`, serta memetakan status `403`, `413` (`too_large`), dan `415` (`unsupported`) pada `chatFileDownloadError`.
3. **`apps/ui/src/lib/checkpoint-preview.ts`:**
   - Saat `findMatchingFileArtifact` bernilai `null` dan `previewKind(name)` termasuk pratinjau visual (`pdf`, `image`, `docx`, `xlsx`, `csv`, `pptx`, `audio`, `video`), langsung membuka `FilePreviewModal` memakai `checkpointId` (A1) tanpa memanggil `checkpointsApi.diff`.
   - Berkas biner non-visual (`unsupported`) langsung membuka pesan `"No preview for binary files."` di modal diff khusus tanpa memanggil `checkpointsApi.diff`.
   - Diff berkas teks dibuka sebagai `DiffPreviewTarget` (`kind: "diff"`, B1), tidak lagi dibungkus `ChatArtifactDocument`.
   - `invertRestoreDiff()` membalik header hunk `@@ -old +new @@` menjadi `@@ -new +old @@` (termasuk teks konteks setelah `@@`) selaras dengan pembalikan tanda baris `-`/`+`.
4. **`apps/ui/src/components/chat-file-preview-panel.tsx`:**
   - Menambahkan `DiffPreviewModal` khusus (`ChatDiffView`, jalur berkas monospaced, aksi `Copy` + `Open` desktop, tanpa toolbar `Download (Markdown/PDF/Word)` dan tanpa `Request revision`).
   - Memperluas `FilePreviewModal` agar mendukung sumber `checkpointId` via `downloadCheckpointFile`, membuka jalur disk `file.filePath` pada tombol `Open` desktop, dan menampilkan pesan galat jelas untuk `403`/`404`/`413`/`415`.
5. **`apps/ui/src/components/inspector/files-card.tsx` & `apps/ui/src/components/chat-file-changes.tsx`:** meneruskan `conversationId` ke `openCheckpointInPreview()` dan menyelaraskan status `active` pada `FilesCard` untuk `DiffPreviewTarget` serta `checkpointId`.
6. **Tes & dokumen:** menambah `apps/ui/src/lib/checkpoint-preview.test.ts`, skrip uji Electron `apps/desktop/test/fix-preview-checkpoint-interaksi.mjs`, bukti di `docs/status/komparasi/bukti/fix-preview-checkpoint/`, serta entri di `docs/design/works-design.md` Lampiran A §11.

## Verifikasi
- `npm run typecheck -w @works/ui`: 0 galat.
- `npm run lint -w @works/ui`: 0 galat.
- Vitest terfokus (`checkpoint-preview.test.ts`, `chat-file-preview-panel.test.tsx`, `chat-file-changes.test.tsx`, `session-cards-5e.test.tsx`): seluruh suite lulus.
- `npm run build -w @works/ui`: lulus.
- Uji Electron nyata (`apps/desktop/test/fix-preview-checkpoint-interaksi.mjs`, data terisolasi `.tmp-works-data`, 1 sesi): bukti di `docs/status/komparasi/bukti/fix-preview-checkpoint/` (`report.json`, tangkapan layar 3 tema & `720x800`).
