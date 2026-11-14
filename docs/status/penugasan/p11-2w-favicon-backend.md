# p11-2w-favicon-backend

- **Judul:** 14b 11.2w Favicon Sources lewat backend lokal
- **Branch:** `fase-14b-p11-2w-favicon-backend`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo akun baru

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Masalah (pemilik, foto: `docs/design/foto-11-2-pemilik-c/foto-2.png`): kartu Sources di Session Rail hanya menampilkan lencana huruf, bukan favicon situs.

Keadaan sekarang (dicek main chat):
- `apps/ui/src/lib/favicon-cache.ts`: `faviconsAvailable()` sengaja `false` sejak 12.6 (privasi: tidak meminta favicon ke layanan luar).
- `services/agent/web_search.py:150` mengisi `favicon` dengan URL Google s2; tidak tampil (CSP/onerror).
- `apps/ui/src/components/inspector/sources-card.tsx:39` memakai `item.favicon` bila ada, gagal → lencana huruf.

Keputusan pemilik P18 (`docs/design/rencana-p11-2-perbaikan.md`, bagian "Masukan demo akun baru"):
- backend lokal mengambil favicon **langsung dari situs sumber** (`https://<domain>/favicon.ico`, atau ikon dari `<link rel=icon>` halaman akar bila `.ico` tidak ada) dan menyimpannya di cache disk di bawah `WORKS_DATA_DIR`;
- tanpa layanan pihak ketiga: hapus URL Google s2 dari `web_search.py`;
- gagal → lencana huruf seperti sekarang.

Kerjakan:
- Endpoint backend baru (mis. `GET /api/favicon?domain=`), dipakai sebagai `favicon` di hasil web search dan oleh `sources-card.tsx`. Ikuti pola router, auth lokal, dan CSP yang ada (gambar dari origin backend sendiri).
- **Keamanan (wajib, ini permukaan SSRF):**
  - `domain` divalidasi sebagai nama host publik (tanpa skema, port, path, userinfo, IP literal);
  - resolusi DNS lalu tolak alamat privat/loopback/link-local/multicast/reserved (IPv4 + IPv6), dan sambungan memakai alamat yang sudah diperiksa (cegah DNS rebinding); pakai helper validasi URL/SSRF yang sudah ada di backend bila ada (cari dengan `graphify query "ssrf private ip url validation web fetch"`);
  - hanya `https` (boleh `http` hanya bila sudah ada kebijakan serupa di web fetch), redirect dibatasi (≤3) dan tiap lompatan divalidasi ulang;
  - batas waktu pendek (≤5 dtk), batas ukuran (≤100 KB), hanya tipe gambar (`image/*`, deteksi isi; SVG ditolak atau disajikan dengan `Content-Type` aman tanpa skrip);
  - cache negatif (gagal) dengan masa berlaku, supaya tidak meminta ulang terus;
  - tidak meneruskan cookie/header pengguna.
- `faviconsAvailable()` dan pemakai lain (`composer-editor.tsx`, `chat-image-lightbox.tsx`) boleh ikut memakai endpoint lokal hanya bila perubahan kecil; bila tidak, catat sebagai sisa di laporan.
- Seed demo (`scripts/manual/seed_ui_audit.py`) tetap `favicon: ""` atau memakai endpoint lokal; jangan butuh jaringan di tes.

Selesai bila:
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (dengan angka); tes baru: validasi domain, penolakan IP privat/rebinding/redirect ke privat, batas ukuran/tipe, cache positif/negatif, tanpa jaringan nyata (mock);
- `EXPECTED_CONTRACT_SHA256` di `test_route_inventory.py` diperbarui bila rute baru;
- vitest UI hijau; uji Electron/demo dengan jaringan nyata: kartu Sources menampilkan favicon untuk domain umum (youtube.com, kontan.co.id), lencana huruf untuk domain tanpa favicon; terang + gelap. PNG di `docs/status/uji-14b/p11-2w/`;
- laporan `docs/status/uji-14b/p11-2w/laporan.md` dengan bagian tinjauan keamanan singkat dan "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: router favicon baru + registrasinya, `web_search.py`, `sources-card.tsx`, `lib/favicon-cache.ts`, tesnya, `test_route_inventory.py`, `docs/api-endpoints.md` bila wajib. Jangan sentuh `styles.css`, `routes/settings.tsx` (11.2v paralel).

Baca: `CLAUDE.md`, rencana di atas, `docs/browser-security.md` (model ancaman).

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi; butuh melonggarkan CSP selain origin backend sendiri; tidak ada cara aman mencegah DNS rebinding dengan pustaka yang ada (keputusan keamanan = pemilik); lebih dari 10 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Pemilik demo ulang di akun Claude baru (main `d14e33c7`) dan memberi 2 masukan; keputusan P17 (Settings Big, sesi 11.2v paralel) dan P18 (favicon lewat backend lokal, bukan Google). Sejak 12.6 Works tidak memanggil layanan favicon luar karena privasi; P18 hanya menghubungi situs sumber itu sendiri. Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
