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
* **Lampiran masuk (15.6-a):** selain teks, bot menerima pesan suara, audio, foto (ukuran terbesar), dan dokumen dari ID terdaftar di chat pribadi. Berkas diperiksa ukurannya sebelum dan selama unduhan (`getFile` lalu `TelegramClient.download`; media 25 MB, lainnya 10 MB, sama seperti unggahan di aplikasi), nama berkas disanitasi, dan masuk pipeline chat sebagai lampiran biasa. Pesan suara diberi instruksi untuk menulis transkrip satu baris berawalan 🎤 sebelum menjawab; keterangan foto/dokumen menjadi pesannya (keterangan berawalan `/` diteruskan sebagai teks, bukan perintah bot). Video, stiker, dan jenis lain dijawab dengan petunjuk jenis yang didukung. ID yang belum dipasangkan tidak pernah memicu unduhan atau balasan; satu lampiran diproses sekali dan lampiran kedua saat tugas masih berjalan ditolak. Audit: `telegram_attachment` (tanpa isi).
* **Balasan suara (15.6-b, mati bawaan):** pengaturan `telegram_voice_replies` (Settings > Remote > Telegram): `off`, `voice_notes` (hanya bila kamu mengirim pesan suara), atau `always`. Setelah jawaban TEKS terkirim, jawaban yang layak dibacakan (5-1200 karakter setelah blok kode, tautan, dan tanda markdown dibuang; jawaban yang hanya kode tidak dibacakan) disintesis lewat Gemini TTS lalu dikirim sebagai pesan suara OGG/Opus bila `ffmpeg` ada di PATH (dikonversi tanpa shell, batas 20 dtk), atau sebagai berkas `reply.wav` berketerangan 🔊 bila tidak. Suara hanya tambahan: kegagalan TTS atau pengiriman tidak menghilangkan teks dan dicatat di audit `telegram_voice_reply` (tanpa isi). Tidak ada suara untuk pertanyaan persetujuan, tugas gagal/dibatalkan, atau ID tak dikenal. Memakai kuota TTS; ffmpeg tidak dibundel.
* Perintah: `/new`, `/stop`, `/status`, `/tasks`. Persetujuan (tulis file, dll.) lewat tombol inline, tercatat di `audit_log` dengan kanal `telegram`. Shell nonaktif untuk Telegram kecuali `WORKS_TELEGRAM_EXEC=1`. Pertanyaan yang tidak dapat diungkapkan tombol (pilihan ganda, isian) diarahkan ke desktop.
* Hanya teks jawaban yang dikirim (maks 3 pesan); lampiran dan isi file tidak dikirim.
* **Notifikasi jadwal (Fase 12.5):** pilih `Telegram` sebagai tujuan notifikasi tugas terjadwal; gateway mengirim ringkasannya ke semua ID yang diizinkan (dicek tiap 15 detik, notifikasi lebih tua dari 24 jam dilewati).
* **Aksi staged (Fase 12.5):** bila agent mengusulkan perubahan (mis. buat/ubah/hapus pengingat), bot menampilkan ringkasannya dengan tombol Approve all / Reject all; keputusan dijalankan idempoten dan dicatat di `audit_log` dengan kanal `telegram`. Pesan yang tidak tersimpan (incognito) diarahkan ke aplikasi desktop.

## Keep-awake
Selama akses jarak jauh atau Telegram aktif, aplikasi desktop mencegah laptop tidur (`powerSaveBlocker`), sehingga HP tetap terjangkau. Dimatikan bersama saklarnya.

## Webhook masuk (15.5-e, `webhooks.py`, `routers/hooks.py`)
Sistem luar dapat memicu agent lewat `POST /api/hooks/{id}` dengan `Authorization: Bearer <token hook>`. Ini satu-satunya rute `/api/*` yang lolos tanpa token sesi aplikasi (`local_access.is_fire_request`) dan tanpa token perangkat di gerbang Tailscale (`remote_access`, `hook_source`): gerbang meneruskan header Authorization milik klien (token hook) dan TIDAK menambahkan token sesi; sumber permintaan diteruskan lewat scope agar pembatas kegagalan memakai alamat klien yang asli. Pemeriksaan Host/Origin/Funnel/`remote_enabled` tetap berlaku. Rute pengelolaan (`GET/POST /api/hooks`, `PATCH/DELETE/rotate`) tetap butuh token sesi lokal dan TIDAK ada di daftar putih remote, jadi dari jauh tidak bisa membuat, mengubah, atau memutar hook.

* **Token:** 32 byte acak per hook, disimpan sebagai hash, ditampilkan sekali (buat/putar); dibandingkan dengan `hmac.compare_digest`; id tak ada, token salah, hook mati, dan token sesi aplikasi semuanya 401 dengan badan yang sama.
* **Laju:** 30 permintaan sah per menit per hook (429 `Retry-After: 60`); 20 permintaan gagal per menit per sumber (429, termasuk untuk token benar sampai jendela lewat); badan maks 16 KB (413); satu hook tidak berjalan dua kali bersamaan (409).
* **Isi permintaan adalah data:** ditempelkan setelah instruksi tetap yang ditulis pemilik, dibungkus `<webhook_payload>` dan ditandai tidak tepercaya, rahasia disamarkan. Run memakai kanal `webhook` dengan izin yang sama seperti jadwal: tool tulis/shell/MCP berisiko meminta persetujuan dan tanpa orang berhenti di `needs_approval`; hasil dan penolakan menjadi notifikasi (riwayat + desktop).
