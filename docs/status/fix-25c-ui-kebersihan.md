# Perbaikan kebersihan UI pasca-audit Fase 25c (L-25c-1 & L-25c-3)
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 21:33 WIB (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fix-25c-ui-kebersihan` di `D:\Works-AI-Agent\fix-25c-ui-kebersihan`
- Langkah terakhir selesai: hapus kode mati L-25c-1 (`panel-resize-handle.tsx`, `use-panel-width.ts`), perbarui placeholder & petunjuk Gemini di `key-import-dialog.tsx` (L-25c-3), tambah tes di `keys-section.test.tsx`, seluruh gerbang lokal hijau (`typecheck` 0 galat, `lint` 0 galat, Vitest `settings` 40/40 file / 391/391 tes lulus termasuk `keys-section.test.tsx` 17/17)
- Langkah berikutnya: commit, push `fix-25c-ui-kebersihan`, buka PR, pantau `ci-ok` hingga hijau, lalu kirim `worker_done`
- Menunggu: tidak ada
- Rencana disetujui: `docs/status/audit-fase-25c.md` (baris L-25c-1 & L-25c-3; perintah pemilik 2026-11-27)
- Bahan: `docs/status/audit-fase-25c.md`, `docs/design/mockup-fase-25c.html` (T3)
- Aturan khusus alur: hanya L-25c-1 dan L-25c-3; jangan sentuh L-25c-2, L-25c-5, backend, workflow CI, atau berkas rilis

## Catatan
- L-25c-1: `rg "PanelResizeHandle|usePanelWidth|panel-resize-handle|use-panel-width" apps/ui docs services` mengonfirmasi tidak ada impor maupun tes terkait di `apps/ui`, dan keduanya tidak tercantum di `code-map.md` (`docs/design/code-map.md` tidak ada). Kedua berkas dihapus dan verifikasi ulang `rg "PanelResizeHandle|usePanelWidth" apps/ui/src` = 0 hasil.
- L-25c-3: di `apps/ui/src/components/settings/key-import-dialog.tsx`, placeholder Gemini diubah menjadi `"AIza… or AQ.…"` dan ditambahkan petunjuk `Works accepts both Gemini key forms: AIza… and AQ.….` khusus `provider.kind === "gemini"` tanpa mengubah `KEY_VALUE_PATTERNS` maupun logika validasi/impor.
- Uji lokal:
  - `npm run typecheck -w @works/ui`: 0 galat
  - `npm run lint -w @works/ui`: 0 galat (55 warning bawaan)
  - `npx --workspace @works/ui vitest run src/components/settings --maxWorkers=2`: 40/40 file, 391/391 tes lulus (`keys-section.test.tsx` 17/17 lulus)
