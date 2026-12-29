# Status: 31e.11c1 peringatan Long Soul di editor Soul

- **Tahap:** kode selesai; screenshot Electron dan persetujuan pemilik belum.
- **Perubahan:** `apps/ui/src/components/settings/bot-docs.tsx` (perkiraan token sama dengan `estimate_tokens` backend, peringatan mulai 1.000 token, simpan tidak diblokir, pengumuman live region sekali saat batas terlewati) dan tesnya di `bot-docs.test.tsx`.
- **Verifikasi:** Vitest `bot-docs.test.tsx` 13/13 lulus (`--maxWorkers=2`); lint 0 error (bot-docs tanpa peringatan); typecheck lulus; build lulus.
- **Belum:** urutan merah tes sebelum perbaikan tidak dicatat; Electron dengan data sementara dan screenshot terang/gelap 1280 dan 720 px belum dibuat.
- **Langkah berikut:** screenshot Electron, persetujuan pemilik, lalu CI `ci-ok`.
