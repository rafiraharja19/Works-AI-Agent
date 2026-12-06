# Fase 25b.22: skrip dan Esc di pratinjau HTML

- Status: selesai (sebelumnya: menunggu merge; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-03 WIB (sesi 25b.22, Sonnet)
- Branch / worktree: fase-25b-22-pratinjau di D:\Works-AI-Agent\fase-25b-22-pratinjau
- Langkah terakhir selesai: perbaikan skrip dan Esc, test, uji Electron, bukti
- Langkah berikutnya: tunggu CI dan izin merge pemilik (PR https://github.com/rafiraharja19/Works-AI-Agent/pull/848)
- Menunggu: izin merge pemilik
- Rencana disetujui: tugas irisan 25b.22 (sisa P8, PR #844)
- Bahan: docs/status/komparasi/bukti/fase-25b-22/
- Aturan khusus alur: sandbox allow-scripts tanpa allow-same-origin, tanpa jaringan, SVG tetap <img>, CSP app utama tidak dilonggarkan; jangan merge

## Hasil

- Pratinjau HTML (inline dan dialog "Open") dimuat lewat `/webapp-frame.html`; protokolnya dipindah ke `apps/ui/src/lib/webapp-frame.ts` dan dipakai bersama widget webapp. CSP app utama tidak diubah.
- Esc dari dalam iframe: frame mengirim postMessage, induk memeriksa `source`, menutup dialog, fokus kembali ke "Open".
- Perbaikan ikutan: `withPreviewCsp` menyisipkan meta CSP ke dalam `<header>` bila dokumen tidak punya `<head>`.

## Pemeriksaan

- `tsc --noEmit` bersih; vitest `src/lib` 448 lulus, `src/components` 1341 lulus (maxWorkers=2); build UI berhasil.
- Electron nyata, terang dan gelap, 720 dan 1280: 36/36 lulus (`ukur.json`): skrip jalan (inline, Reload, dialog), origin opak, fetch gagal, nol permintaan ke server lokal (script, img, fetch, navigasi), Esc dan tombol X.
- Cek piksel vs mockup: sisa selisih sama dengan 25b.21 (warna bar/caption/tombol, tinggi tombol 40 px di 720, chevron 14 px). Tidak ada keputusan visual baru.

## Belum diuji

- Dialog SVG di Electron (hanya test unit), akses jarak jauh, dan `vite dev`.
- Dokumen pratinjau bisa memalsukan pesan Esc; akibatnya hanya dialog tertutup.
