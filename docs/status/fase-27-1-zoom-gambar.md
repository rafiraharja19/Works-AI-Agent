# Fase 27.1: A1 zoom gambar (UI)

- Status: **PR terbuka, menunggu CI dan tinjauan pemilik**
- Diperbarui: 2026-12-08 (Works UI, `orca_session_id:5db7d843-bb0b-4140-b60a-4de1284f644f`)
- Branch / worktree: `fase-27-1-zoom-gambar` di `D:\Works-AI-Agent\fase-27-1-zoom-gambar`
- Item papan: 59

## Ringkasan perubahan
- `apps/ui/src/components/chat-file-preview-panel.tsx`: mengubah urutan kontrol zoom pratinjau gambar menjadi tombol `-` (`Zoom out`), label persen (`{zoom}%`), tombol `+` (`Zoom in`). Mengganti tombol zoom dari `variant="plain"` ke `variant="secondary"` dengan kelas token desain `border-emphasis bg-surface text-foreground hover:bg-surface-2` (tanpa warna lokal atau hex baru), serta label persen `min-w-10 px-1 text-center text-footnote tabular-nums text-foreground`.
- `apps/ui/src/components/chat-file-preview-panel.test.tsx`: memperbarui uji pratinjau gambar untuk memverifikasi urutan DOM (`Zoom out` → `100%` → `Zoom in`), varian `secondary`, kelas token kontras, serta interaksi klik zoom.
- `docs/design/screenshots/fase-27-1-zoom-gambar/`: 6 tangkapan layar Electron nyata (terang & gelap × lebar 720, 1280, 1920).

## Verifikasi
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui`: lulus (0 galat).
- `vitest run src/components/chat-file-preview-panel.test.tsx src/design-tokens.test.ts --maxWorkers=2`: lulus (140/140 uji).
- Uji interaksi Electron nyata (`WORKS_DATA_DIR` terisolasi, 0 console error, 0 horizontal scroll):
  - Tema `light` (720, 1280, 1920): urutan `(-, %, +)` lulus; kontras ikon 18.82:1, batas 3.26:1, label 21:1; klik `+` → `125%`, `-` → `100%`.
  - Tema `dark` (720, 1280, 1920): urutan `(-, %, +)` lulus; kontras ikon 11.35:1, batas 5.22:1, label 17.01:1; klik `+` → `125%`, `-` → `100%`.

## Langkah berikutnya
- Pantau `ci-ok` dan review pada PR; tunggu persetujuan pemilik sebelum merge.
