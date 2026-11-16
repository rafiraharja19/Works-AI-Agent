# L8.3 Tautan markdown tema gelap → `accent-link` (N14b-35)

Perubahan: `apps/ui/src/components/chat-markdown.tsx` `[&_a]:text-primary` → `[&_a]:text-accent-link`. Tes baru di `design-tokens.test.ts` (kelas dan kontras token terang/gelap).

Ukur dari warna yang dirender di Electron nyata, 1280, data seed sementara (`apps/desktop/test/l8-3-tautan-interaksi.mjs`: warna `a` dinormalkan via canvas, latar dikomposisikan dari leluhur):

| Tema | Sebelum (`primary`) | Sesudah (`accent-link`) |
|---|---|---|
| Gelap | rgb(0,102,214) di atas rgb(28,28,30) = **3,14:1** | rgb(77,163,255) = **6,48:1** |
| Terang | rgb(0,102,214) di atas putih = 5,42:1 | rgb(0,98,204) = 5,80:1 (tidak turun) |

Selesai bila gelap ≥ 4,5:1 dan terang tidak turun: terpenuhi. PNG: `l8-3-tautan-*`.

Catatan: pengukuran memasang `.chat-prose` dengan kelas yang diambil dari `CHAT_CONTENT_CLASSES` di kolom chat (bukan jawaban nyata dari model; backend seed tanpa penyedia AI). Dokumen artifact (`chat-artifact-document.tsx`, `prose`/`dark:prose-invert`, `--tw-prose-links`) tidak di cakupan N14b-35; kontrasnya dicatat oleh L8.2 bila ada temuan.

Uji: design-tokens + motion + chat-bubble + content-blocks-gate 133 lulus; vitest `src/components` 1026 lulus (maxWorkers=2); typecheck bersih; lint 0 galat.
