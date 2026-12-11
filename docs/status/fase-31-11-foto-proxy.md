# Fase 31.11 B: proxy foto web

Cabang `fase-31-11-foto-proxy`. Lanjutan PR A (#952). Foto hasil `web_search` kini dimuat lewat backend lokal, jadi tampil tanpa menyalakan "Show images from the web in answers".

## Yang berubah
- `GET /api/web-images?u=<url>` (token sesi, bukan di allowlist remote_access; ada tes yang memastikan ditolak dari remote). Modul `services/agent/web_images.py` dan `routers/web_images.py`.
- Hanya URL yang pernah muncul di `images` hasil tool: registri memori (diisi `ResponseFinalizer`), cadangan berupa pesan tersimpan di DB. URL lain dijawab 404.
- Pengaman SSRF memakai ulang `favicon._request`: https saja, DNS di-resolve lalu semua alamat harus publik dan koneksi dipin ke IP yang dicek, redirect maksimal 3 dan tiap lompatan dicek ulang, tanpa cookie atau Referer.
- JPEG/PNG/WebP/GIF dari isi berkas (SVG dan ICO ditolak), maksimal 5 MB, batas waktu 8 detik, maksimal 3 paralel, cache disk 50 berkas (inkognito tanpa cache dan `no-store`).
- UI: `apps/ui/src/lib/web-images.ts` memuat foto lewat `apiFetch` menjadi blob URL; galeri dan lightbox memakainya. CSP tidak berubah. Petunjuk bila semua gagal: "Images couldn’t be loaded."
- Tidak ada perubahan skema DB, tidak ada dependensi baru.

## Verifikasi
- `test_web_images` (15 tes: SSRF IP privat, redirect ke IP privat, DNS rebinding, ukuran, tipe, paralel, cache, inkognito, remote ditolak), `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene`.
- Vitest galeri, typecheck, lint.
- Electron `apps/desktop/test/31-11-foto-proxy-interaksi.mjs`: 30/30, terang dan gelap, 720/1280/1920, tangkapan layar di `docs/design/screenshots/fase-31-11-foto-proxy/`.
