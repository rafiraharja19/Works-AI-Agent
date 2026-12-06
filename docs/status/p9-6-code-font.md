# 14b 9.6 Code font dan Code font size
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, CI runner offline; merge oleh main chat); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p9-6-code-font, Sonnet 5.5)
- Branch / worktree: claude/fase-14b-p9-6-code-font-ca4664 di .claude/worktrees/fase-14b-p9-6-code-font-ca4664
- Langkah terakhir selesai: `--code-font-size` dan `--font-code`/`--font-code-user` menggantikan `CODE_TEXT_SIZE`/`BODY_TEXT_SIZE`/`CODE_FONT`; kartu Code font dan Code font size di Appearance; sapuan `code-size`; foto di docs/status/uji-14b/p9-6/.
- Langkah berikutnya: 9.7 (Shiki, data tema kode).
- Menunggu: merge oleh main chat.
- Rencana disetujui: docs/design/rencana-14b-21.md (§11, 9.6)

## Catatan
- Branch ini memuat merge `origin/fase-14b-p9-5-font-motion` (9.5, PR 412) karena belum di main; berkas sama (`styles.css`, `appearance-section.tsx`).
- `codeFont` disimpan di `works.appearance` sebagai string (bukan enum); hanya lolos `CODE_FONT_PATTERN` yang disimpan, tak valid = bawaan JetBrains Mono. `public/theme-init.js` mengulang logikanya (dijaga appearance.test.ts).
- Kartu Shell (14b.9b) belum ada: ikut `--code-font-size` nanti.
- Ukuran bawaan jadi 13 px (dulu 14 px blok kode, 12 px diff/preview) sesuai mockup.
- Diagram ASCII (`compactFontSize`) tetap ukuran menyusut sendiri; sapuan tidak mengukurnya.
- Beda tersisa vs mockup: kartu Code font masih berbentuk Card terpisah (baris label-kontrol di 14b.21g); input galat belum memerah (border/latar) hanya teks galat; baris Code theme/Show line numbers menyusul 9.7+.
