# 14b 9.8 CodeView dan Show line numbers
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge oleh main chat); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p9-8-code-view, Sonnet)
- Branch / worktree: fase-14b-p9-8-code-view di .claude/worktrees/fase-14b-p9-8-code-view-d546dc
- Langkah terakhir selesai: `components/code-view.tsx`, kunci `showLineNumbers`, baris Show line numbers, `CodeBlock` memakai `CodeView`; vitest 170 berkas / 1275 tes hijau; Electron `p9-8-code-view-interaksi.mjs` 16/16.
- Langkah berikutnya: 9.9a (permukaan lain memakai `CodeView`), 9.10 (pemilih tema).
- Rencana disetujui: docs/design/rencana-14b-21.md (9.8)
- Bahan: docs/status/uji-14b/p9-8/ (8 screenshot), docs/status/penugasan/p9-8-code-view.md

## Catatan
- Tema CodeView = bawaan per mode (claude-light/claude-dark) sampai 9.10; sapuan "3 tema" belum bisa dipilih tanpa pemilih, jadi hanya Claude Light/Dark yang diuji di Electron.
- Permukaan kode chat kini mengikuti tema kode (terang di mode terang); sebelumnya selalu gelap.
