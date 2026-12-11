# 25c.4 Pratinjau berkas di tengah (UI)

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai (68/68 lulus); siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25c-4-pratinjau-tengah` di `D:\Works-AI-Agent\fase-25c-4-pratinjau-tengah`
- Langkah terakhir selesai:
  - Menghapus panel geser kanan warisan (`sheetOpen`, `ChatArtifactPanel`, `ARTIFACT_WIDTH`, `PanelResizeHandle`, `apps/ui/src/components/chat-artifact-panel.tsx`) dan seluruh teks `"This visual can't be shown."` di `apps/ui/src/lib/chat-segments.ts`.
  - Menyatukan pembuka berkas dan artefak di `apps/ui/src/lib/file-preview.ts` (`openFilePreview` + `ArtifactEntry` + `isArtifactPreview`) agar semua pembuka (rail Files, artefak non-inline, kartu berkas, lampiran, dan 25c.5 nanti) membuka modal tengah yang sama.
  - Memperbarui `apps/ui/src/components/chat-file-preview-panel.tsx` menjadi modal tengah berbingkai T4 dengan aksi per jenis sesuai mockup T5: PDF (navigasi halaman, `Download`, `Open`), DOCX/XLSX/CSV/PPTX (`Copy text`, `Download`, `Open in Word`/`Excel`/`PowerPoint`), Markdown (`Preview`/`Source`, `Copy`, `Download`), teks (`Copy`, `Download`), gambar (`zoom%`, `Zoom out`/`Zoom in`, `Copy`, `Download`), dan artefak (dirender penuh untuk seluruh jenis termasuk `options-card` / `Approach Options`, `Copy`, `Export`).
  - Memperbarui `apps/ui/src/components/chat-file-preview-panel.test.tsx`, menambahkan `apps/ui/src/lib/chat-segments.test.ts`, menyesuaikan `feature-boundary.test.tsx`, `chat-file-result.test.tsx`, `sidebar-recents.test.tsx`, mencatat keputusan di `docs/design/works-design.md` Lampiran A §11, dan menambahkan uji Electron nyata `apps/desktop/test/25c-4-pratinjau-tengah-interaksi.mjs`.
  - Verifikasi: `npm run typecheck -w @works/ui` OK, `npm run lint -w @works/ui` OK, Vitest terfokus + `src/lib` + `src/routes` + `src/components` + `src/design-tokens.test.ts` (`--maxWorkers=2`) 0 gagal, `npm run build -w @works/ui` OK, uji Electron nyata 68/68 cek lulus di `light`, `dark`, `tasku-light`, lebar 1280 & 720 (`1280x800`, `720x800`, `720x600`), bukti di `docs/status/komparasi/bukti/fase-25c-4/`.
- Langkah berikutnya: `orca orchestration check --unread`, `git diff main...HEAD --stat`, commit (`RAFI RAHARJA`), push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: izin merge pemilik setelah PR terbuka dan `ci-ok` hijau.
