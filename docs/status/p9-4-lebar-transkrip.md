# 14b 9.4 Transcript width
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi lebar-transkrip, Sonnet 5.5)
- Branch / worktree: fase-14b-p9-4-lebar-transkrip di .claude/worktrees/ecstatic-yalow-2d11f4
- Langkah terakhir selesai: kartu "Transcript width" di Appearance, skenario sapuan `chat-width`, foto di docs/status/uji-14b/p9-4/.
- Langkah berikutnya: 9.5a/9.5 (berkas sama).
- Menunggu: CI dan merge oleh main chat.
- Rencana disetujui: docs/design/rencana-14b-21.md (§11, 9.4)

## Catatan
Token `--chat-column-width` (48/42/56rem), `data-chat-width`, dan pemakaiannya di kolom pesan, dock, goal bar, todo bar, notice, dan composer sudah ada sejak 9.1/N14b-43. Sub-fase ini menambah UI pengaturan, sapuan, dan foto. `chat-landing-state.tsx` dan composer landing sengaja tidak diubah (landing terpisah menurut N14b-43); `question-card/*` tidak punya lebar sendiri (mengikuti kolom).
