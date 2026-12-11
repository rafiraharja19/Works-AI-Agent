# D1b: data contoh demo hidup
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-06 (sesi D1b, Sonnet)
- Branch / worktree: d1b-demo-data di .claude/worktrees/upbeat-chandrasekhar-517888
- Langkah terakhir selesai: seed `--demo` di `seed_ui_audit.py` + `apps/desktop/test/demo-data.mjs` (`seedDemo`, `runSeedScript`) + uji; PR dibuka.
- Langkah berikutnya: D1a memanggil `runSeedScript(dataDir)` sebelum backend menyala, lalu `seedDemo(baseUrl, { token })`.
- Menunggu: izin merge pemilik (CI hijau).
- Aturan khusus alur: tanpa panggilan model; folder data nyata dan isi repo ditolak.

## Catatan
- Tidak ada API tanpa LLM yang membuat pesan, jadi pesan, riwayat tool, side chat, chapters, checkpoints, memori, dan kanal asal ditulis skrip Python ke folder data sementara; bintang, arsip, goal lewat HTTP.
- Belum diisi: jawaban izin (menunggu PR 287), tasks, inbox, skills (lihat `UNSUPPORTED` di `demo-data.mjs`).
