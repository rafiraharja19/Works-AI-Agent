# 25.3 Katalog model: skema price_source
- Status: selesai (sebelumnya: skema disetujui; 25.3 selesai setelah PR ini merge; kode = 25.4 (belum dimulai, tunggu perintah pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (sesi worker, Haiku 5.5)
- Branch / worktree: fase-25-3-katalog-model di D:\Works-AI-Agent\fase-25-3-katalog-model
- Langkah terakhir selesai: keputusan skema disetujui pemilik 2026-11-26 (item 10); dokumen skema ditandai DISETUJUI di [fase-25-3-skema.md](fase-25-3-skema.md). Tidak ada berkas migrasi, tidak ada kode, tidak ada perubahan di `services/agent/`.
- Langkah berikutnya: 25.4 (migrasi `0079_usage_call_price_source.sql` + uji migrasi pada salinan, lalu kode) hanya setelah pemilik memerintahkan.
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.3 dan 25.4; ADR docs/ARCHITECTURE.md §9.4 (D-3, D-4, D-5)
- Bahan: [fase-25-3-skema.md](fase-25-3-skema.md)
- Aturan khusus alur: jangan membuat migrasi sebelum pemilik memerintahkan 25.4.

## Catatan
- Langkah (1) terpenuhi: `docs/design/mockup-fase-22.html` sudah memuat kartu "Model catalog" (Refresh, catatan harga OpenRouter) dan "Price source" di detail baris model. Disetujui pemilik 2026-11-19; baris 25.3 di rencana menyatakan langkah (1) dianggap terpenuhi. Rencana induk 2026-11-24 mendefinisikan ulang 25.3 sebagai skema dan 25.4 sebagai kode. Koordinator mengonfirmasi (2026-11-26): tidak ada mockup baru.
- Nomor migrasi: dicek ulang terhadap `origin/main` (2026-11-26): `0078` terakhir (`0078_usage_call_style.sql`), nomor kosong berikutnya **0079**. Tidak berubah dari usulan; tidak ada PR terbuka yang memegangnya. Periksa ulang saat 25.4 dimulai.
