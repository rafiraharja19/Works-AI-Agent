# 14b 9.9a Permukaan kode chat (kartu izin dan diff)
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge oleh main chat); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p9-9a-permukaan-chat, Sonnet)
- Branch / worktree: claude/fase-14b-p9-9a-permukaan-chat-213226 di .claude/worktrees/fase-14b-p9-9a-permukaan-chat-213226
- Langkah terakhir selesai: `CodeView` diperluas (`unifiedDiff`, varian `card`, `onScroll`); `DiffBlock`, `CommandBlock`, dan `ChatDiffView` memakainya; tema kode punya `diffAddMark`/`diffRemoveMark`; vitest 170 berkas / 1279 tes hijau; Electron `p9-9a-permukaan-chat-interaksi.mjs` 68/68.
- Langkah berikutnya: 9.9b (pratinjau, output, artifact, skill, katalog, log), 9.9c, lalu hapus Prism.
- Rencana disetujui: docs/design/rencana-14b-21.md (9.9a) + keputusan pemilik 2026-11-11 (B+C), mockup 9.9a-m (PR 424)
- Bahan: docs/status/uji-14b/p9-9a/ (screenshot + sandingan dengan mockup), docs/status/penugasan/p9-9a-permukaan-chat.md

## Catatan
- Beda tersisa dari mockup: sorotan intra-baris (`ADDTOK`) tidak ada (tidak ada sumber datanya); bingkai kode dalam kartu aktivitas bertumpuk dengan bingkai kartu.
- `parseDiff` membuang baris isi `---`/`+++` (hapus/tambah "--"/"++"); perilaku lama `DiffBlock`, kini berlaku juga di `ChatDiffView`.
- Tema: hanya Claude Light/Dark diuji (pemilih tema di 9.10).
- Seed uji: `services/agent/scripts/manual/seed_p9_9a.py` (di luar daftar berkas brief).
