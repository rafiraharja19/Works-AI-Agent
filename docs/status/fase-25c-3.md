# 25c.3 Code block diperluas tidak menutup tombol jendela (UI)

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai; siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25c-3-codeblock-diperluas` di `D:\Works-AI-Agent\fase-25c-3-codeblock-diperluas`
- Langkah terakhir selesai:
  - Modal code block diperluas di `apps/ui/src/components/chat-code-block.tsx` memakai `DialogPortal` + `DialogOverlay` + `DialogPrimitive.Content` (tanpa mengubah `ui/dialog.tsx` global) dengan `max-h-[calc(100vh-var(--window-controls-h)-16px)]` dan `top-[calc(50%+var(--window-controls-h)/2)] -translate-y-1/2`; tombol `×` menjadi `ToolbarButton` di ujung kanan header toolbar (`CodeBlockHeader` prop `onClose`), sejajar dan sewarna dengan aksi lain, dipisah garis tipis `w-px bg-border`.
  - Modal pratinjau berkas diperluas di `apps/ui/src/components/chat-file-preview-panel.tsx` diselaraskan memakai bingkai T4 (`pt-[calc(var(--window-controls-h)+8px)]`, `max-h-[calc(100vh-var(--window-controls-h)-16px)]`, `w-[min(96vw,72rem)]`, `border-hairline-strong`, `shadow-popover`) agar siap dipakai ulang oleh 25c.4.
  - Menambahkan `apps/ui/src/components/chat-code-block.test.tsx`, `apps/ui/src/components/chat-file-preview-panel.test.tsx`, pembaruan `docs/design/works-design.md` Lampiran A §11, dan uji interaksi Electron nyata `apps/desktop/test/25c-3-codeblock-diperluas-interaksi.mjs`.
  - Verifikasi: `npm run typecheck -w @works/ui` OK, `npm run lint -w @works/ui` OK, Vitest terfokus (5 berkas, 133 tes) + folder `src/components/` (`--maxWorkers=2`) 0 gagal, uji Electron nyata 50/50 cek lulus di `light`, `dark`, `tasku-light`, lebar 720 & 1280 (`1280x800`, `720x800`, `720x600`), bukti di `docs/status/komparasi/bukti/fase-25c-3/`.
- Langkah berikutnya: `orca orchestration check --unread`, `git fetch origin && git merge origin/main`, `git diff main...HEAD --stat`, commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: izin merge pemilik setelah PR terbuka dan `ci-ok` hijau.
