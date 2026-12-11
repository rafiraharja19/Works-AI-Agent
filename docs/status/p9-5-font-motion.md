# 14b 9.5 Interface font, Response font, Motion
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p9-5-font-motion, Sonnet 5.5)
- Branch / worktree: fase-14b-p9-5-font-motion di .claude/worktrees/youthful-keller-fb746a
- Langkah terakhir selesai: tiga kartu di Appearance (Interface font, Response font, Motion), `--font-response`, CSS `data-motion`, `MotionConfig` di akar, sapuan `reduced-motion`, foto di docs/status/uji-14b/p9-5/.
- Langkah berikutnya: 9.6 (Code font dan Code font size; berkas sama).
- Menunggu: CI dan merge oleh main chat.
- Rencana disetujui: docs/design/rencana-14b-21.md (§11, 9.5)

## Catatan
- `chat-markdown.tsx` tidak diubah: font jawaban datang dari `.chat-prose` di `styles.css` (sekarang `--font-response`); side chat ikut lewat token yang sama.
- Reduced menimpa OS Full dan Full menimpa OS Reduced: blok `@media (prefers-reduced-motion)` di `styles.css` diberi pasangan `:root[data-motion]`. `chat-landing-state.tsx` dan `chat-response-toc.tsx` memakai `prefersReducedMotion()` (pilihan menang atas OS).
- Pane Appearance masih berbentuk Card (bukan baris label–kontrol mockup); perombakan baris ada di 14b.21g.
