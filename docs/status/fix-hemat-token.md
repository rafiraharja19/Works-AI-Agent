# fix-hemat-token: batas panjang sesi worktree dan aturan screenshot

- Status: selesai (sebelumnya: menunggu merge (PR ke main); ditutup batch hygiene 2026-12-06)
- Branch: claude/fix-hemat-token-834527
- Isi: `scripts/compact-guard.sh` + uji, hook `SessionStart` matcher `compact` di `.claude/settings.json`, dua butir aturan di `CLAUDE.md`.
- Uji: `bash scripts/compact-guard.test.sh` LULUS; perintah hook dijalankan 2 kali secara manual. Belum diamati pada compact nyata.
- Catatan: dokumentasi hook tidak menyatakan `session_id` tetap sesudah compact. Transkrip lokal: 63 dari 68 berkas dengan lebih dari satu compact memakai satu `sessionId`; sisanya membuat penghitung mulai lagi dari 0.
