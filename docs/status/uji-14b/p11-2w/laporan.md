# 14b 11.2w: Favicon Sources lewat backend lokal (P18)

Branch `fase-14b-p11-2w-favicon-backend`. Sumber brief: `docs/status/penugasan/p11-2w-favicon-backend.md`.

## Yang berubah
- `services/agent/favicon.py` (baru): validasi domain, resolve + cek IP publik, GET https ke IP yang sudah diperiksa, redirect manual, deteksi gambar dari isi, cache disk `<WORKS_DATA_DIR>/favicons` (positif 7 hari, negatif 1 hari).
- `services/agent/routers/favicon.py` (baru) + registrasi di `main.py`: `GET /api/favicon?domain=` (400 domain tidak sah, 404 tidak ada ikon).
- `web_search.py`: URL Google s2 dihapus; `favicon` kini `/api/favicon?domain=<domain>`.
- UI: `lib/favicon-cache.ts` (`loadLocalFavicon`: ambil lewat `apiFetch` bertoken, jadikan blob URL; `faviconUrl` kini jalur lokal, Google s2 hilang), `sources-card.tsx` memakainya; gagal / bukan jalur lokal (termasuk URL Google di data lama) → lencana huruf.
- Tanpa pelonggaran CSP: `img-src` tetap `'self' data: blob:`. `<img>` tidak bisa membawa token sesi, jadi gambar diambil dengan `fetch` (`connect-src` sudah mengizinkan origin backend) lalu `blob:`.
- `faviconsAvailable()` tetap `false` (pemakai lain: `inline-link`, `composer-editor`, `chat-image-lightbox`): untuk menyalakannya perlu jalur blob juga di sana, bukan perubahan kecil → sisa.

## Hasil uji
- `test_favicon.py` (15 tes, tanpa jaringan nyata): validasi domain, IP privat/loopback/link-local/multicast/reserved/IPv4-mapped/CGNAT, resolve ditolak bila SATU alamat privat (rebinding), redirect ke host privat / http / IP literal / port / userinfo ditolak, batas 3 redirect, ukuran, SVG/HTML ditolak, fallback `<link rel=icon>`, cache positif/negatif + kedaluwarsa, 400 tanpa jaringan, web_search tanpa Google.
- `test_route_inventory`: rute + `EXPECTED_CONTRACT_SHA256` diperbarui.
- Offline penuh: 5077 tes, 2 gagal (test_docs_sync: Docs/code-map.md dan Docs/api-endpoints.md belum memuat modul/rute baru) -> diperbaiki di commit yang sama; test_docs_sync + test_favicon + test_route_inventory kemudian hijau (22 tes). Rerun penuh belum diulang setelah perbaikan dokumen.
- vitest: `sources-card.test.tsx` 11 lulus (tes baru: blob dari backend, gagal/URL luar → huruf). 29 tes lain di `src/lib` gagal karena paket `shiki` tidak terpasang di lingkungan ini (tema/kontras/highlighter), tidak terkait perubahan ini.
- Uji jaringan nyata (di luar harness offline, `fetch_remote`): youtube.com → ICO 1150 B (0,7 dtk); kontan.co.id → JPEG 723 B (1,3 dtk); example.com → tidak ada ikon; `localtest.me` (resolve ke 127.0.0.1) → ditolak; domain tak ada → ditolak.

## Uji Electron nyata, jaringan nyata (12/12 lolos)
`apps/desktop/test/p11-2w-favicon-interaksi.mjs` (data seed sementara, build UI dari branch ini, terang + gelap 1280): [terang](light-1-sources-favicon.png), [gelap](dark-1-sources-favicon.png).
- youtube.com dan kontan.co.id: `<img src="blob:app://works/…">` terdecode (lebar 16 dan 19 px); example.com (tanpa favicon): lencana huruf "E".
- Cache disk terisi: 2 berkas `.img` + 1 `.miss`.
- Catatan lingkungan: `shiki` tidak terpasang di mesin ini, jadi build UI untuk uji memakai `shiki@4.6.0` yang dipasang sementara di `apps/ui/node_modules` (tidak ikut commit).

### Bagaimana token dibawa
`<img>` memang tidak mengirim header `Authorization`, dan CSP `img-src` hanya `'self' data: blob:` (origin backend tidak diizinkan). Karena itu UI TIDAK memakai backend sebagai `src` gambar: `loadLocalFavicon` memanggil `apiFetch("/api/favicon?domain=…")` (fetch ke backend lokal, `connect-src` sudah mengizinkan, header `Authorization: Bearer <token sesi>`), mengubah respons menjadi `blob:` URL, dan `<img>` hanya memuat `blob:` itu. Terbukti lewat CDP:
- semua 6 permintaan GET `/api/favicon` bertipe `Fetch`, ke origin backend lokal, membawa header `Authorization` (preflight CORS OPTIONS otomatis tidak membawanya, wajar);
- tidak ada satu pun permintaan renderer ke host selain backend lokal (tidak ke situs sumber, tidak ke pihak ketiga; situs sumber hanya dihubungi proses backend);
- token tidak ada di URL permintaan, dan tidak ditemukan di berkas apa pun di folder data (log, cache favicon; DB dikecualikan dari pemindaian).

## Tinjauan keamanan
| Ancaman | Pengaman |
|---|---|
| Domain berisi IP/port/path/userinfo/skema | `valid_domain`: hanya `[a-z0-9-.]`, ≥2 label, TLD huruf, tolak `.local`/`.internal` |
| SSRF ke jaringan dalam | semua hasil resolve harus publik (`is_global`, IPv4-mapped IPv6 dibuka dulu) |
| DNS rebinding | sambungan memakai IP yang sudah diperiksa (`HTTPSConnectionPool(ip, server_hostname=host)`), tidak resolve ulang; sertifikat TLS diverifikasi terhadap nama host |
| Redirect ke host dalam / http | manual, ≤3, tiap lompatan lewat validasi yang sama; hanya https:443 |
| DoS (lambat/besar) | 5 dtk per permintaan, 12 dtk total, ikon ≤100 KB, HTML ≤200 KB, tanpa dekompresi (`identity`) |
| Konten aktif | hanya PNG/ICO/GIF/JPEG/WebP dari magic bytes; SVG ditolak; respons `nosniff` + CSP `default-src 'none'; sandbox` |
| Kebocoran data pengguna | tanpa cookie/Authorization/header pengguna; UA tetap `Works-favicon/1`; tidak ada pihak ketiga |
| Spam permintaan | cache negatif 1 hari; endpoint di balik token sesi lokal |

Yang masih bocor (disengaja, keputusan pemilik): situs sumber melihat bahwa pengguna Works membaca domainnya (IP pengguna, UA tetap). Itu domain yang sama yang sudah dibuka agent.

## Belum / Tidak dicek
- Cache disk tidak dibatasi jumlah berkasnya (tiap berkas ≤100 KB; satu per domain); belum ada pembersihan berkala.
- `faviconsAvailable()` dan tiga pemakainya tetap lencana/ikon link (sisa).
- Data lama yang tersimpan dengan `favicon` Google tidak ditulis ulang; ditampilkan sebagai lencana huruf sampai pencarian baru.
