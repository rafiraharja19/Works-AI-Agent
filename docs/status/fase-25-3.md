# 25.3 Katalog model: usulan skema price_source
- Status: menunggu pemilik
- Diperbarui: 2026-11-26 (sesi worker Sonnet 5.5)
- Branch / worktree: fase-25-3-katalog-model di D:\Works-AI-Agent\fase-25-3-katalog-model
- Langkah terakhir selesai: langkah (1) mockup dinyatakan sudah terpenuhi (tidak ada mockup baru); USULAN skema ditulis di [fase-25-3-skema.md](fase-25-3-skema.md). Tidak ada berkas migrasi, tidak ada kode, tidak ada perubahan di `services/agent/`.
- Langkah berikutnya: pemilik memutuskan skema (pertanyaan terbuka di berkas skema). Setelah disetujui: migrasi `0079_usage_call_price_source.sql` + uji migrasi pada salinan, lalu 25.4 (kode).
- Menunggu: persetujuan skema `price_source` oleh pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.3 dan 25.4; ADR docs/ARCHITECTURE.md §9.4 (D-3, D-4, D-5)
- Bahan: [fase-25-3-skema.md](fase-25-3-skema.md)
- Aturan khusus alur: jangan membuat migrasi sebelum pemilik menyetujui skema.

## Catatan
- Langkah (1) terpenuhi: `docs/design/mockup-fase-22.html` sudah memuat kartu "Model catalog" (Refresh, catatan harga OpenRouter) dan "Price source" di detail baris model. Disetujui pemilik 2026-11-19; baris 25.3 di rencana menyatakan langkah (1) dianggap terpenuhi. Rencana induk 2026-11-24 mendefinisikan ulang 25.3 sebagai skema dan 25.4 sebagai kode. Koordinator mengonfirmasi (2026-11-26): tidak ada mockup baru; kerjakan usulan skema saja.
- Nomor migrasi: `0078` sudah dipakai (`0078_usage_call_style.sql`). Nomor kosong berikutnya di `origin/main` (2026-11-26): **0079**; tidak ada PR terbuka yang merebutnya. Periksa ulang saat 25.4 dimulai.
