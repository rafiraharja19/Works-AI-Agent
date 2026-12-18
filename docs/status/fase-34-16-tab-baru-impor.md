# Fase 34.16 — Halaman awal tab browser: favicon + impor pindah ke menu ⋯

**Asal:** revisi pemilik dari uji manual 1.13.1; mockup `docs/design/mockup-tab-baru-impor.html` disetujui tanpa perubahan.

## Keputusan
- Favicon Suggested, Bookmarks, dan History memakai `/api/favicon?domain=` yang sudah ada (fetch berotorisasi ke backend lokal -> blob). Tidak ada cookie, tidak ada partisi agen, tidak ada layanan pihak ketiga. Gagal -> huruf (Suggested) atau globe (daftar).
- Menu ⋯: "Import cookies…" menjadi "Import browser data…" dan membuka satu dialog (Bookmarks, History, Cookies; Import… dan Delete imported per baris). Alur profil/pratinjau lama berjalan di dalam dialog.
- Halaman awal hanya hasil: Suggested, Bookmarks, History (riwayat yang belum jadi tile Suggested, maks 8). Keadaan kosong memberi petunjuk ke menu ⋯.
- Skrip interaksi lama 34-7d s.d. 34-15 masih memakai selektor tombol di halaman (sudah dihapus); digantikan `apps/desktop/test/fase-34-16-tab-baru-impor-interaksi.mjs`.

## Bukti
Vitest `src/components/browser` hijau; `fase-34-16-tab-baru-impor-interaksi.mjs`: 41/41 (terang+gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal, 29 permintaan favicon semuanya fetch + Authorization). Screenshot: `docs/design/screenshots/tab-baru-impor/`.
