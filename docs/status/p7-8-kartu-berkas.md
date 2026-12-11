# 14b 7.8 Kartu berkas inline
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-10 (sesi p7-8-kartu-berkas, Sonnet 5.5)
- Branch / worktree: fase-14b-p7-8-kartu-berkas di .claude/worktrees/fase-14b-p7-8-kartu-berkas-51ca34
- Langkah terakhir selesai: backend artefak `file` + kartu UI + uji Electron 36/36 (terang/gelap, 1280/1712)
- Langkah berikutnya: tinjau dan merge PR (izin pemilik, CI hijau)
- Menunggu: pemilik (merge)
- Rencana disetujui: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §7.8; keputusan pemilik 2026-11-10 opsi (a) artefak berkas backend
- Bahan: `docs/status/uji-14b/p7-8/` (screenshot Works + mockup)

## Catatan
- Awalnya berhenti: event tool tidak membawa data berkas. Pemilik memilih (a): `write_file` mengeluarkan artefak `{type:"file", name, size, mime_type, storage_path}` mengikuti pola `audio`.
- Berkas hasil `write_file` disalin ke `ai-generated/<percakapan>/<uuid>.<ext>` (`storage_utils.upload_ai_generated_file`) supaya preview yang ada (`/api/files`) bisa membukanya. Tanpa migrasi. Ekstensi harus alfanumerik 1-16; selain itu atau bila salinan gagal, tidak ada kartu (tulis tetap berhasil).
- Jalur lanjut-setelah-persetujuan (`resume_agentic_stream`) kini ikut mengeluarkan artefak (sebelumnya hanya jalur langsung/Auto).
- `ChatFileResult` lama (tak terpakai, N14b-60) diganti oleh kartu gaya mockup; tombol "Show in folder" dan kunci `bot.fileShowInFolder` dihapus.
