# fase-31-11-foto — foto web tidak tampil di jawaban (irisan A)

Status: PR A siap ditinjau. B (proxy gambar, 🔒) PR terpisah di `fase-31-11-foto-proxy` setelah persetujuan pemilik.

## Akar masalah
1. `include_images` hanya diset model; pada tindak lanjut "Coba kamu cari fotonya" model memanggil `web_search` tanpa flag, jadi `images=[]` dan tak ada `[IMAGES]`.
2. CSP `img-src` memblokir `https:` kecuali Settings > Desktop "Show images from the web in answers" (default mati). Galeri diam-diam kosong (`onError`).
3. Cadangan Brave selalu `images=[]` (`web_search.py`). Tavily tidak memberi thumbnail/dimensi; tidak dikarang (dicatat, tak diubah).

## Perubahan A
- `tools_web_search.py`: `WebSearchSession.dispatch` memaksa `include_images=True` pada SATU panggilan bila pesan pengguna atau kueri memuat foto/gambar/photo/picture/image/pic. Tes di `test_web_search_session.py`.
- `chat-image-gallery.tsx`: bila semua gambar gagal dimuat, tampil petunjuk "Images blocked: enable … in Settings > Desktop" (pane sebenarnya bernama Desktop). Vitest `chat-image-gallery.test.tsx`.
- CSP dan `allowRemoteImages` TIDAK berubah. Allowlist remote tidak berubah.
- Skrip Electron `apps/desktop/test/31-11-foto-interaksi.mjs` (24/24, terang+gelap, 720/1280/1920); screenshot di `docs/design/screenshots/fase-31-11-foto/`.

## Rancangan B (usulan, belum dikerjakan)
- Endpoint `GET /api/web-images?u=<url>` (token sesi, bukan allowlist remote); CSP tetap tanpa `https:`; galeri memuat lewat fetch+blob.
- Hanya URL yang pernah muncul di `images` hasil tool pada percakapan itu (daftar tervalidasi di backend), bukan URL bebas dari teks model → menutup eksfiltrasi via URL.
- Validasi SSRF: hanya `https`, resolusi DNS lalu tolak IP privat/loopback/link-local/metadata, tanpa redirect ke IP privat (cek tiap hop, maks 3), tanpa cookie/Referer/header kredensial.
- Batas: tipe `image/jpeg|png|webp|gif` (bukan SVG), maks 5 MB, timeout 8 s, maks 3 permintaan paralel, cache disk kecil.
- Skema: tanpa perubahan DB. Privasi: IP pemilik tetap terlihat oleh situs gambar; mode incognito tidak menyimpan cache.
