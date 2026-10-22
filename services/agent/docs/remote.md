# Akses jarak jauh dan Telegram (Fase 10)

Dua jalan masuk dari luar laptop, keduanya **mati sebagai bawaan** dan diatur dari Settings > Remote di aplikasi desktop.

## Web jarak jauh (Tailscale)
```
HP ─► tailscale serve (HTTPS, tailnet saja) ─► 127.0.0.1:WORKS_REMOTE_PORT (RemoteGateway) ─► aplikasi utama
```
* `remote_access.RemoteGateway` adalah satu-satunya pintu. Urutan pemeriksaan: tolak header `Tailscale-Funnel-Request` (Funnel tidak diizinkan) → `Host` harus nama tailnet yang dikonfigurasi → `Origin` (bila ada) harus origin sendiri → `/api/*` wajib token perangkat → hanya rute di daftar putih `ALLOWED` yang diteruskan.
* Yang **tidak** tersedia dari jauh: rahasia, penyedia/model, folder izin, MCP, backup, anggaran, tulis jadwal, instal skill, audit, pairing, dan pengaturan remote itu sendiri. Penolakan dicatat di `audit_log` (kanal `web-remote`).
* Permintaan yang diteruskan memakai `Host` loopback dan token sesi internal; kanalnya `web-remote` (diisi gerbang lewat scope ASGI, bukan header, jadi tidak dapat dipalsukan klien). Izin tool sama dengan desktop: tulis/shell tetap meminta persetujuan.
* **Pairing:** desktop membuat kode sekali pakai (5 menit, disimpan sebagai hash) dalam URL/QR. Perangkat menukarnya di `POST /api/remote/pair` dengan token perangkat acak 256 bit (hanya hash yang disimpan; berlaku 30 hari; dapat dicabut; maks 20). Lima tebakan salah dalam semenit mengunci pairing.
* **Menyalakan:** isi nama host tailnet (mis. `laptop.tailnet-abc.ts.net`), aktifkan, lalu jalankan sekali di terminal: `tailscale serve --bg --https=443 http://127.0.0.1:8765`. Jangan pernah memakai `tailscale funnel`.
* **Pembatas laju (Fase 12.3), per sumber** (entri TERAKHIR `X-Forwarded-For` yang ditambahkan `tailscale serve`, selain itu alamat soket): tebakan kode pairing salah 5/menit per sumber (plus cadangan global 30/menit), token perangkat salah 10/menit per sumber, dan 300 permintaan/menit per perangkat; lewat batas = 429. Satu sumber yang terkunci tidak mengunci sumber lain.
* UI statis dilayani gerbang dengan CSP ketat yang sama dengan aplikasi desktop; perangkat memakai alamat dan token dari localStorage.

## Telegram
* Long polling ke `api.telegram.org` (tanpa webhook, tanpa port terbuka). Token bot disimpan lewat Settings > API keys (`telegram_bot_token`, terenkripsi).
* Hanya ID pada daftar putih dan hanya di chat pribadi yang dilayani; ID lain tidak dibalas. Mendaftarkan ID: desktop membuat kode 8 karakter, pemilik mengirim `/pair KODE` ke bot.
* Perintah: `/new`, `/stop`, `/status`, `/tasks`. Persetujuan (tulis file, dll.) lewat tombol inline, tercatat di `audit_log` dengan kanal `telegram`. Shell nonaktif untuk Telegram kecuali `WORKS_TELEGRAM_EXEC=1`. Pertanyaan yang tidak dapat diungkapkan tombol (pilihan ganda, isian) diarahkan ke desktop.
* Hanya teks jawaban yang dikirim (maks 3 pesan); lampiran dan isi file tidak dikirim.
* **Notifikasi jadwal (Fase 12.5):** pilih `Telegram` sebagai tujuan notifikasi tugas terjadwal; gateway mengirim ringkasannya ke semua ID yang diizinkan (dicek tiap 15 detik, notifikasi lebih tua dari 24 jam dilewati).
* **Aksi staged (Fase 12.5):** bila agent mengusulkan perubahan (mis. buat/ubah/hapus pengingat), bot menampilkan ringkasannya dengan tombol Approve all / Reject all; keputusan dijalankan idempoten dan dicatat di `audit_log` dengan kanal `telegram`. Pesan yang tidak tersimpan (incognito) diarahkan ke aplikasi desktop.

## Keep-awake
Selama akses jarak jauh atau Telegram aktif, aplikasi desktop mencegah laptop tidur (`powerSaveBlocker`), sehingga HP tetap terjangkau. Dimatikan bersama saklarnya.
