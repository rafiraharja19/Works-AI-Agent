# 25.7 Statistik gaya, backend (asal 22.3-d, migrasi 0078)
- Status: selesai (sebelumnya: PR dibuka (lihat PR); gerbang lokal hijau kecuali 1 gagal lama; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-25 (sesi Orca, Sonnet)
- Branch / worktree: fase-25-7-statistik-gaya di D:\Works-AI-Agent\fase-25-7-statistik-gaya
- Langkah terakhir selesai: migrasi 0078 (DDL identik dengan docs/status/fase-22-3d0.md), `store/usage_calls.record()` menulis baris gaya di transaksi yang sama, `style_stats.py`, `GET /api/usage/style`, `test_style_stats.py`, dokumen sinkron
- Langkah berikutnya: gerbang lokal penuh, code-review medium, PR, pantau `ci-ok`
- Menunggu: -
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25.7)

## Catatan
- Nomor migrasi diperiksa ulang: terakhir di `main` 0077_tool_checkpoints, 0078 bebas.
- Level dicatat dari `chat_pipeline/stream_response.py` lewat `style_stats.note_turn` (konteks biaya `request_context.set_usage_style`). Panggilan di luar jalur itu (resume, mesin CLI, tugas latar) mendapat `level_known=0` dan tidak dihitung.
- Rasio Terse (22.3-c) masih terbuka: `catalog/style_ratio.json` berisi `terse_vs_brief: null`, jadi perkiraan hemat Terse `null` sampai pemilik menjalankan `scripts/manual/terse_measure.py` (sebelum rilis 25.11) dan mengisi nilai `saving_terse_vs_brief`. Tidak ada angka karangan.
- Perkiraan: Terse = rata-rata Terse x r/(1-r) per giliran (baseline Brief diturunkan dari rasio); Coding rules = rata-rata level `off` dikurangi rata-rata level itu pada jendela yang sama. Biaya = token hemat x harga keluaran rata-rata berbobot dari baris mesin `works` berharga; selain itu `null`.
- `docs/error-handling.md` tidak punya bagian rute usage (rute usage lain juga tidak ada di sana), jadi tidak diubah.
- Suite penuh: 5351 tes, 1 gagal `test_memory_curator.ApiTests.test_settings_and_merge_decisions`; gagal juga di `main` bersih (HEAD 24cc80fa), tidak terkait 25.7.
