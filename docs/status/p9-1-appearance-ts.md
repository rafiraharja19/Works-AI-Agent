# 14b 9.1 fondasi appearance.ts
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p9-1-appearance-ts, Sonnet 5.5)
- Branch / worktree: fase-14b-p9-1-appearance-ts di .claude/worktrees/fase-14b-p9-1-appearance-ts-91d17e
- Langkah terakhir selesai: `lib/appearance.ts`, `theme-init.js`, token di `styles.css`, `text-size.ts` dihapus, tes.
- Langkah berikutnya: 9.2 (ukuran teks meluas ke leading, bubble, composer).
- Menunggu: CI dan merge oleh main chat.
- Rencana disetujui: docs/design/rencana-14b-21.md (§11, 9.1)

## Catatan
Skema `works.appearance`: textSize (md/xs/sm/lg), chatWidth, uiFont, responseFont, motion. Bawaan = tanpa atribut. Token `--font-response`, `MotionConfig`, dan CSS motion belum ada (9.5).
