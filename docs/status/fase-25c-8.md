# 25c.8 Tooltip side chat di bawah (UI)

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai; siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25c-8-tooltip-side-chat` di `D:\Works-AI-Agent\fase-25c-8-tooltip-side-chat`
- Langkah terakhir selesai:
  - Menambahkan prop `tooltipSide` pada `IconButton` (`apps/ui/src/components/icon-button.tsx`) yang diteruskan ke `TooltipContent` tanpa mengubah bawaan (`top`) untuk pemakai lain.
  - Menyetel `collisionPadding` atas di `apps/ui/src/components/ui/tooltip.tsx` mengikuti token `--window-controls-h` (48 px, fallback 48 px) dengan ruang tepi 8 px agar tooltip tidak tertutup tombol jendela minimize/maximize/close maupun terpotong di tepi jendela.
  - Memasang `tooltipSide="bottom"` pada tombol-tombol header side chat: `New side chat`, `Expand`/`Collapse`, `Close Side Chat panel` (`apps/ui/src/components/chat-side-chat.tsx`), serta `Side Chat layout` (`apps/ui/src/components/side-chat-layout-menu.tsx`).
  - Menambah pengujian Vitest di `apps/ui/src/components/icon-button.test.tsx` (bawaan tetap `top` saat ada ruang di atas, `tooltipSide="bottom"` diteruskan, serta pembalikan otomatis ke `bottom` saat dekat strip jendela) dan `apps/ui/src/components/chat-side-chat.test.tsx` (tombol header side chat memakai `data-side="bottom"`).
  - Menjalankan `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest (`icon-button.test.tsx`, `chat-side-chat.test.tsx`, `side-chat-layout.test.tsx`, `side-chat-window.test.tsx`, `design-tokens.test.ts` — semuanya lulus), `npm run build -w @works/ui`, dan uji interaksi Electron nyata `apps/desktop/test/25c-8-tooltip-side-chat-interaksi.mjs` (78/78 cek lulus, 0 error konsol; tema `light`, `dark`, `tasku-light`; ukuran `1280x800`, `720x800`, `720x600`; bukti di `docs/status/komparasi/bukti/fase-25c-8/`).
- Langkah berikutnya: merge `origin/main` bila ada pembaruan, commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: tidak ada.
