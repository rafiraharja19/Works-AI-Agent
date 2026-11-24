# Rencana Fase 24: Kanal grup (Works membaca dan menulis di grup dan saluran) 🔒

> **Digantikan oleh [rencana-fase-25-34.md](rencana-fase-25-34.md) (keputusan pemilik 2026-11-24).** Irisan yang belum merge dinomori ulang dan diurutkan di sana (peta nomor lama → baru di §7). Isi dokumen ini dipertahankan sebagai jejak keputusan; jangan memulai irisan dari sini.

**Status: disetujui pemilik 2026-11-21.** Disusun main chat 2026-11-21 dari keputusan pemilik di bawah. Aturan kerja mengikuti `CLAUDE.md`, `docs/PLAN.md` §0, dan `docs/design/rencana-fase-22.md` §3 (audit mini per irisan, uji bertahap ringan, Electron maks 3 bersamaan, satu irisan = satu worktree = satu PR, merge dengan izin pemilik).

## 1. Tujuan dan batas

Works punya profil sendiri di Telegram dan WhatsApp, bisa dimasukkan ke grup atau saluran, menjawab pertanyaan pemilik tentang isinya ("apa yang dibahas di grup X hari ini?"), dan mengirim pesan ke sana atas perintah pemilik. Ini terpisah dari fungsi remote (DM pemilik ke Works) yang sudah ada.

Di luar batas: Works membalas sendiri di grup tanpa perintah pemilik; anggota grup memerintah Works; mode Auto untuk pesan keluar; meneruskan isi grup ke tempat lain selain jawaban untuk pemilik.

## 2. Keadaan sekarang (diaudit 2026-11-21 pada `main`)

- Telegram remote memakai **Bot API** dan hanya menerima chat pribadi: `telegram_gateway.py:298` (`chat.get("type") != "private"` dibuang), `allowed_updates=["message", "callback_query"]` (`:244`).
- WhatsApp remote memakai sidecar `neonize==0.5.2` (pembungkus `whatsmeow`) di proses anak `services/agent/whatsapp_sidecar/` (ADR-19.6b, `ARCHITECTURE.md` §8.2) pada **nomor kedua**, dan membuang pesan grup: `whatsapp_gateway.py:280` (`is_group`, `from_me`, server bukan DM).
- Tool `send_message` (`tools_send.py`, 15.6-c) sengaja tanpa argumen tujuan: hanya ke rute percakapan yang sedang berjalan; berkas selalu lewat kartu persetujuan, tujuan dikunci saat kartu dibuat.
- Belum ada klien akun pengguna Telegram (MTProto) di repo.
- Migrasi terakhir di `main`: `0077_tool_checkpoints.sql` (0078 dipesan 22.3-d untuk `usage_call_style`; nomor fase ini diambil saat irisan mulai).

## 3. Keputusan pemilik (2026-11-21)

| ID | Keputusan |
|---|---|
| KG-1 | Profil Works memakai **akun kedua**: Telegram lewat akun pengguna (MTProto), bukan bot; WhatsApp lewat **nomor kedua** yang ditautkan sebagai perangkat |
| KG-2 | WhatsApp dan Telegram keduanya dibangun. Pemilik **menerima risiko nomor/akun diblokir** |
| KG-3 | Telegram (grup dan saluran) dan saluran WhatsApp **dibaca langsung dari server saat ditanya, tidak disimpan** (source of truth tetap di grup/saluran) |
| KG-4 | Grup WhatsApp **terpaksa disimpan lokal** (pesan terenkripsi ujung-ke-ujung, tidak bisa diambil ulang dari server), hanya untuk grup yang diizinkan, dengan **masa simpan per grup** (bawaan 30 hari, bisa diubah per grup di Settings), dihapus otomatis |
| KG-5 | Works juga **mengirim** pesan ke grup/saluran, **hanya atas perintah pemilik** (chat Works atau DM remote); anggota grup tidak bisa menyuruh Works |
| KG-6 | Tiap pesan keluar **selalu lewat kartu izin** (draf + tujuan + lampiran); tidak ada Auto |
| KG-7 | Isi kiriman: **teks dan lampiran** (lampiran hanya dari folder yang diizinkan, bukan berkas rahasia) |

## 4. Asumsi yang diusulkan main chat (dipastikan di 24-0, belum diputuskan pemilik)

- (a) **WhatsApp memakai nomor yang sama dengan remote** (nomor kedua yang sudah ditautkan, satu sidecar, satu sesi). Alternatif: nomor ketiga khusus grup (sidecar kedua). Usulan: sama, karena satu nomor lebih sedikit risiko dan perawatan; DM pemilik tetap jalur remote, grup jalur baru.
- (b) **Telegram akun pengguna di sidecar sendiri** (proses anak seperti WhatsApp, invarian 4), bukan di proses agent. Kandidat pustaka diperiksa di 24-0 (mis. Telethon, MIT); pemilihan berdasarkan lisensi, perawatan, dan ukuran.
- (c) **Login Telegram dilakukan pemilik sendiri** di UI Works (nomor HP, kode, kata sandi 2FA); Works tidak menyimpan kata sandi 2FA, hanya berkas sesi terenkripsi di folder data / `secret_store`. `api_id`/`api_hash` dari my.telegram.org diisi pemilik sebagai rahasia.
- (d) Isi grup/saluran adalah **masukan tidak tepercaya**: ditandai `untrusted` (gerbang asal 22.1-a), dipindai pola anti-injeksi (22.1-b), tidak pernah memulai giliran, tidak pernah memicu tool, dan tidak dipelajari memori latar.
- (e) Isi grup dikirim ke penyedia model **hanya saat pemilik bertanya**; UI memberi tahu hal ini sekali saat grup pertama diizinkan.
- (f) Subagent tidak mendapat tool kanal grup.
- (g) Bawaan semuanya **mati**; tiap grup/saluran diizinkan satu per satu dengan saklar terpisah Read dan Send.

## 5. Irisan

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 24-0 | **ADR + spike, BERHENTI.** Bagian baru `ARCHITECTURE.md` §10: (1) pustaka Telegram akun pengguna (lisensi, perawatan, wheel Windows, ukuran) dan bentuk sidecar JSON-lines; (2) alur login pemilik, penyimpanan sesi, `api_id`/`api_hash`; (3) kemampuan `neonize` 0.5.2: event grup, baca saluran (newsletter) sesuai kebutuhan, permintaan riwayat dari HP (on-demand history sync), kirim ke grup/saluran dengan lampiran; bila 0.5.2 tidak cukup, usulan naik versi; (4) asumsi (a)–(g); (5) skema: sumber yang diizinkan (`group_sources`: kanal, id chat, nama, read, send, retensi) dan pesan grup WhatsApp (`group_messages`, FTS5) dengan retensi per grup; (6) bentuk tool `group_read` dan `group_send`; (7) batas laju dan risiko blokir. Spike: login akun Telegram uji dan baca satu grup; baca satu saluran WhatsApp dan terima satu pesan grup di sidecar (akun/nomor milik pemilik, dijalankan pemilik bila butuh kode/QR). | `docs/ARCHITECTURE.md`, `docs/status/fase-24-0.md`, skrip spike di `scripts/manual/` | Pemilik menyetujui ADR dan skema | Spike tercatat di status | S-h |
| 24-m | **Mockup, BERHENTI.** `mockup-fase-24.html` *(baru)*: pane Settings "Groups & channels" (akun Telegram: login/keluar/status; WhatsApp: nomor tertaut; daftar grup dan saluran dari akun dengan saklar Read, Send, dan masa simpan untuk grup WhatsApp; hapus data grup; keadaan kosong, belum login, akun diblokir/terputus), kartu izin `group_send` (tujuan, draf bisa disunting, lampiran, Send/Don't send), jawaban chat yang mengutip pesan grup (nama grup, pengirim, waktu), pemberitahuan sekali soal isi dikirim ke model. Tiap pilihan visual ditanyakan ke pemilik. | `docs/design/mockup-fase-24.html` | Pemilik memilih mockup | — | S-m |
| 24-a 🔒 | **Sidecar Telegram akun pengguna.** Proses anak sesuai ADR: login (kode dan 2FA diketik pemilik di UI), sesi terenkripsi, daftar dialog, baca pesan grup/saluran sesuai permintaan (rentang waktu, cari, batas jumlah), kirim teks dan lampiran. Mati bawaan. Rute backend untuk status, login, keluar, daftar dialog (tidak masuk daftar putih remote). Lisensi di `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`, pin hash. | `telegram_user_sidecar/` *(baru)*, `telegram_user.py` *(baru)*, `routers/` (rute kanal grup), migrasi sesuai ADR | Login, daftar dialog, baca 50 pesan terakhir grup uji, kirim teks + berkas ke grup uji | Test dengan sidecar palsu: login sukses/kode salah/2FA, sesi kedaluwarsa, akun diblokir, batas laju, respons raksasa; `test_route_inventory.py`; `test_shipped_manifest.py` | S-h |
| 24-b 🔒 | **WhatsApp grup dan saluran.** Gateway menerima `is_group` hanya dari grup yang Read-nya nyala, menyimpan ke `group_messages` (tidak ke agent, tidak memulai giliran); tugas pembersih menghapus sesuai retensi per grup dan saat grup dimatikan; baca saluran WhatsApp sesuai permintaan; kirim teks dan lampiran ke grup/saluran lewat sidecar. Jalur DM remote tidak berubah. | `whatsapp_gateway.py`, `whatsapp_sidecar/sidecar.py`, `store/group_messages.py` *(baru)*, migrasi sesuai ADR | Pesan grup uji tersimpan dan terhapus sesuai retensi; saluran terbaca; DM remote tetap lulus semua tes lama | `test_whatsapp.py` diperluas: grup tidak diizinkan dibuang, grup diizinkan tersimpan, retensi, hapus per grup, saluran, kirim; `test_migration_upgrade.py` | S-h |
| 24-c 🔒 | **Tool `group_read` dan `group_send`.** `group_read(source, chat, since?, query?, limit?)`: Telegram dan saluran WhatsApp lewat sidecar, grup WhatsApp dari `group_messages`; hasil ditandai `untrusted`, dipindai pola 22.1-b, dibatasi panjang. `group_send(chat, text, files?)`: hanya ke sumber yang Send-nya nyala, selalu kartu izin (tujuan dikunci saat kartu dibuat, seperti `tools_send.py`), tanpa Auto, batas laju per chat, `audit_log`; hanya di giliran yang dimulai pemilik (chat Works atau DM remote), tidak untuk subagent. | `tools_groups.py` *(baru)*, `permissions.py` / daftar tool, `chat_pipeline/` (pendaftaran tool) | Dari chat Works: tanya isi grup Telegram, grup WhatsApp, saluran WhatsApp; kirim teks + lampiran lewat kartu izin | Test: sumber tidak diizinkan ditolak, Send mati ditolak, argumen tujuan di luar daftar ditolak, berkas rahasia/luar folder ditolak, injeksi di isi grup tidak memicu tool, subagent tidak punya tool, batas laju | S-h |
| 24-d | **UI Settings "Groups & channels".** Sesuai mockup terpilih. | `components/settings/groups-section.tsx` *(baru)*, `routes/settings.tsx`, `lib/settings-api.ts`, `lib/settings-index.ts`, `apple-design.md` §11 | Semua keadaan mockup | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 24-e | **UI chat: kartu izin `group_send` dan kutipan pesan grup.** Sesuai mockup terpilih; juga di kartu izin remote (Telegram/WhatsApp DM) bila pemilik memerintah dari sana. | komponen kartu izin, daftar pesan chat, gateway remote (teks kartu), `apple-design.md` §11 | Semua keadaan mockup | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 24-f | **Audit + dokumen + uji live.** Audit `securitymaxxing:llm` (injeksi dari isi grup, otoritas tool kirim) dan `securitymaxxing:secrets` (sesi dan `api_hash`); `security-model.md`, `tools-and-permissions.md`, kasus `uji-kapabilitas.md`. Uji live pemilik: login Telegram akun kedua, izinkan satu grup dan satu saluran di tiap kanal, tanya isi, kirim teks + lampiran, retensi grup WhatsApp, cabut izin. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

## 6. Urutan

24-0 → 24-m → (24-a ∥ 24-b) → 24-c → (24-d ∥ 24-e) → 24-f. 24-a dan 24-b tidak menyentuh berkas yang sama; migrasi keduanya digabung di satu irisan yang pertama mulai (nomor diambil saat itu). Tempat fase ini di antrean terhadap Fase 22 (R1 1.12.0), 22S, dan Fase 23 diputuskan pemilik. Rilis: menyusul setelah 24-f.

## 7. Yang menunggu pemilik

| Kapan | Apa |
|---|---|
| — | Antrean: mulai setelah R1 rilis 1.12.0 (keputusan pemilik 2026-11-21) |
| 24-0 | ADR, skema, asumsi (a)–(g), terutama (a) nomor WhatsApp sama dengan remote |
| 24-0 | Menjalankan spike yang butuh kode login Telegram / QR WhatsApp |
| 24-m | Pilihan mockup |
| 24-a, 24-b, 24-c | Tinjauan keamanan sebelum merge |
| 24-f | Uji live |

## 8. Risiko yang diterima

- Akun Telegram kedua dan nomor WhatsApp bisa diblokir (KG-2). Batas laju dan tanpa balasan otomatis mengurangi, tidak menghilangkan, risiko itu.
- Pesan orang lain di grup WhatsApp tersimpan lokal selama masa simpan grup itu (KG-4), dan isi grup apa pun dikirim ke penyedia model saat pemilik bertanya.
- Klien WhatsApp Web dan klien akun pengguna Telegram bergantung pada pustaka pihak ketiga; bila salah satu berhenti dirawat, kanal itu bisa mati sampai ADR baru.
