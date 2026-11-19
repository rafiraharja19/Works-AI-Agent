# Audit keamanan 22.2-b (diff: `POST /api/providers/probe` dan `check_key`)

Metode: `securitymaxxing:diff`, dibaca bersama `web_extract.py`, `remote_access.py`, `main.py` (router didaftarkan sama seperti tetangganya), `secret_store.py`. Permukaan utama: SSRF.

**Verdict: aman di-merge dengan tindak lanjut ringan. Tidak ada temuan pemblokir.**

## Yang diperiksa dan hasilnya
- **Rute baru.** Didaftarkan di `providers_router` seperti rute lama, lewat middleware bearer yang sama. Tidak masuk daftar putih remote (`remote_access.ALLOWED` hanya GET untuk `/api/providers`); `test_remote_access` memastikan `POST /api/providers/probe` → 403 `not_available_remotely`.
- **SSRF publik.** Alamat non-lokal lewat `web_extract._parse` (http/https, tanpa kredensial di URL, port 80/443) dan `_resolve_public` (semua alamat hasil DNS harus publik; IPv4-mapped IPv6 ditangani). IP yang sudah divalidasi dikunci ke koneksi (`_request`), jadi DNS rebinding tidak lolos. Tanpa proxy dari lingkungan (`trust_env=False`), tanpa pengalihan (3xx → `bad_response`). Diuji: 192.168/10/169.254/fd00::, kredensial di URL, port 8443, nama yang ter-resolve ke 10.x → ditolak sebelum ada permintaan.
- **Alamat lokal.** Hanya literal `localhost`/`127.0.0.1`/`[::1]` (`localhost` dipetakan ke 127.0.0.1 lalu ::1, tanpa DNS). `localhost.` atau nama lain tidak dianggap lokal dan jatuh ke jalur publik yang menolak loopback.
- **Kebocoran data.** Respons provider tidak dipantulkan: hanya id model yang lolos `MODEL_ID_PATTERN` (maks 500) dan teks tetap. Jadi probe bukan oracle isi untuk URL internal. Kunci tidak ada di hasil, log, atau audit (rute tidak memanggil `audit`); diuji.
- **Batas.** 15 detik total (tenggat juga di loop badan), badan maks 2 MiB, putus di tengah badan → `not_reachable`. Kunci divalidasi `[\x21-\x7e]{1,4096}` (tanpa CR/LF → tidak ada injeksi header).
- **`check_key`.** Kini lewat `provider_admin.probe` (penjaga yang sama). Tavily tetap POST httpx ke URL tetap.

## Tindak lanjut (tidak memblokir)
1. **Info/Rendah: galat validasi 422 FastAPI memantulkan input.** Bila `api_key` bertipe salah (bukan string) atau ada field ekstra, respons 422 memuat nilai itu. Panjang sengaja tidak dibatasi di Pydantic supaya kunci panjang tidak terpantul; hanya pemilik lokal yang bisa memanggil. Penanganan global `RequestValidationError` tanpa `input` adalah perbaikan terpisah.
2. **Info: pemindaian port loopback.** Pemanggil terautentikasi (pemilik, lokal) bisa membedakan port loopback yang menjawab dari yang tidak lewat `status`. Ini fungsi yang diminta (uji provider lokal di port bebas); tidak ada eksposur remote.
3. **Info: kunci terkirim ke `base_url` pilihan pemilik.** Disengaja (menguji kunci provider yang akan ditambahkan). Konfirmasi UI (22.2-c) sebaiknya menampilkan host tujuan.
4. **Perubahan perilaku `check_key`:** sebelumnya httpx menghormati proxy lingkungan; kini tidak (`trust_env=False`). Pengguna di balik proxy wajib akan melihat `not_reachable`. Tidak ada kasus itu di rencana; dicatat.
5. Memakai fungsi privat `web_extract._parse/_resolve_public/_request` (ditandai `shortcut` di kode); jadikan API publik bila irisan lain memakainya.
