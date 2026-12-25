# Audit 35.9 A3: kanal, Full access, otomasi mandiri (hanya baca)

Basis: `origin/audit-35-9`. Tidak ada kode yang diperbaiki. Temuan C1 sampai C4 di [audit-35-9.md](audit-35-9.md) tidak diulang.

Cara mengulang: tes sementara (tidak di-commit) dari `services/agent`, `WORKS_DATA_DIR` ke folder sementara, `db.reset(":memory:")`. Kanal tiruan, tanpa model.

## Temuan

### D1 (TINGGI, terbukti): satu job milik Bot yang diarsipkan, dipindah, atau dihapus menghentikan seluruh scheduler
- Lokasi: `services/agent/scheduler.py:265-270` (`tick` memanggil `block_reason` per job tanpa menangkap galat); `services/agent/budget_guard.py` (`block_reason`: `except bot_policy.BotPolicyError: raise`); `services/agent/bot_policy.py:741-747`. Arsip, pindah, dan hapus Bot tidak menyentuh `scheduled_jobs` (`services/agent/store/bots.py:547-600`, `services/agent/routers/bots.py:326-348`).
- Akibat: `tick` melempar pada job itu. Job tidak pernah dimajukan, jadi tetap paling tua di antrean (`due_jobs` urut `next_run_at`). Semua job sesudahnya (termasuk jadwal biasa pemilik) dan `_tick_auto_continue` tidak pernah jalan, pada setiap tick, juga sesudah aplikasi dibuka ulang. Tidak ada notifikasi; hanya `tick scheduler gagal: BotPolicyError` di log.
- Cara mengulang: Team, Bot, job Bot yang jatuh tempo, lalu job Team `umum` yang jatuh tempo lebih baru. `bots.archive_bot` (atau `move_bot`, `delete_bot`), lalu `Scheduler(start_run=tiruan).tick()`.
- Hasil: arsip `tick RAISED BotPolicyError bot_archived started []`; pindah `bot_team_mismatch`; hapus `bot_not_found`. Kedua job tetap `active` dengan `next_run_at` lama; tick kedua sama.
- Perbaikan terkecil: di `tick`, tangkap `bot_policy.BotPolicyError` per job: catat run `skipped` dengan kodenya, `advance` job, lanjut ke job berikut. Satu tes per kasus. Menjeda job saat Bot diarsipkan boleh menyusul.

### D2 (RENDAH, terbukti): job tanpa Bot milik Team yang diarsipkan tetap berjalan
- Lokasi: `services/agent/scheduler.py:265-273`; `services/agent/budget_guard.py` (cabang `team_id` tanpa Bot hanya membaca belanja, tidak `archived`); `services/agent/store/bot_teams.py:594-604` (arsip Team tidak menjeda jadwal).
- Cara mengulang: job dengan `team_id` Team Alpha dan `bot_id` kosong, `archive_team`, `tick`.
- Hasil: `archived team, job without bot tick ok, started ['bot job', 'plain job']`.
- Perbaikan terkecil: di `tick`, lewati job yang Team-nya `archived` (bersama perbaikan D1).

- Tambahan bukti (probe `p3.py`): `scheduler.default_start_run` yang asli, dengan `layer.runs.start` diganti pencatat, mencapai `runs.start("chat", ...)` untuk Team terarsip. Tidak ada model yang dipanggil. Jalur webhook dan workflow tanpa Bot memakai cabang anggaran Team yang sama; keduanya hanya dibaca, tidak di-probe.

## D3 (SEDANG, terbukti): auto-continue melewati anggaran Bot dan Team

- Lokasi: `services/agent/scheduler.py:259` memanggil `budget_guard.block_reason("auto_continue")` tanpa `team_id`/`bot_id`. Tanpa keduanya dan tanpa kebijakan aktif, hanya batas global yang diperiksa (`budget_guard.py`, `block_reason`). `default_start_auto_continue` (`scheduler.py:99-181`) juga tidak memeriksa anggaran, dan `chat_pipeline`/`run_manager` tidak memanggil `block_reason`.
- Cara mengulang: Bot dengan `max_usd_per_month_override = 1`, catat biaya Bot 5 USD di `usage_calls`, buat percakapan Bot dengan tugas `auto_continue` mode `retry_turn` yang jatuh tempo, panggil `Scheduler._tick_auto_continue` dengan starter tiruan.
- Bukti (probe `p2.py`, DB di memori): `block_reason("auto_continue", team_id, bot_id)` = `budget_exceeded`; panggilan seperti di scheduler = `None`; tick memulai tugas itu (`started: ['c1']`).
- Dampak: giliran otomatis tetap berbiaya sesudah batas Bot atau Team tercapai. Jumlahnya dibatasi `MAX_AUTO_CONTINUE_ATTEMPTS` per pesan.
- Usul terkecil: di dalam loop tugas, baca `team_id`, `bot_id` percakapan (tambahkan ke `SELECT` di baris 271), panggil `block_reason("auto_continue", team_id=..., bot_id=...)`, lalu `release_to_pending` bila diblokir.

## Dicoba dan tahan

Sebagian besar butir di bawah dibuktikan dengan membaca kode; yang di-probe atau dites disebut.

Full access:
- Menyalakannya hanya dari desktop: `set_mode` menolak `full_access` dari kanal lain, `set_last_mode` menolaknya, `/mode full_access` di Telegram dan `/tim` yang berisi `full_access` ditolak.
- Email dan webhook diturunkan ke `manual` (`work_mode.OTHERS_CHANNELS`, `bot_policy._narrow_work_mode`), termasuk percakapan yang asalnya email atau webhook. Perangkat view-only juga diturunkan, dan catatannya bertahan pada lanjutan otomatis (`channels.py`, `note_sender` dilewati untuk kanal scheduler).
- Berlaku pada Telegram, WhatsApp, jadwal, dan web-remote memang rancangan (`docs/security-model.md` §20), hanya untuk percakapan Bot. Gateway Telegram dan WhatsApp tidak pernah meneruskan `bot_id`.
- Web-remote tidak bisa membuat atau mengubah jadwal: `remote_access.ALLOWED` hanya memberi GET.
- `schedule_manage` tidak bisa membuat job atau mengubah instruksi dan mode; hanya pause, resume, delete, run_now, dan selalu lewat kartu. Jadwal dari templat dibuat dalam keadaan `paused`.

Who can ask:
- Telegram: pengirim dicocokkan dengan id angka, hanya chat pribadi, id tak dikenal didiamkan kecuali `/pair` dengan kode sekali pakai. Callback tombol memeriksa daftar yang sama dan `chat_id == sender` (`telegram_gateway.py:794-802`). Nama tampilan tidak dipakai.
- WhatsApp: grup, pesan sendiri, dan non-DM diabaikan; nomor diambil dari JID terverifikasi. Kartu `desktop_only` hanya bisa ditolak.
- Email: satu header `From`, `dkim=pass` dan `dmarc=pass` dari `mx.google.com` teratas, domain harus sama, alamat persis ada di daftar. Nama tampilan dibuang oleh `parseaddr`. Kartu persetujuan tidak bisa dijawab lewat email; run dihentikan.
- `propose_bot` dan `propose_bot_config` hanya desktop (sudah dicek bagian A).
- Pengirim terdaftar boleh pindah ke Team aktif mana pun lewat `/tim`. Ini rancangan selama "Who can ask" (35.7c) belum dibangun; kolom `bots.who_can_ask` tersimpan tetapi tidak ditegakkan.

Otomasi:
- Look around dan upkeep menolak Bot atau Team terarsip, memeriksa anggaran Team dan Bot, memakai kunci `_running`, dan menyimpan `last_run_at` juga saat gagal, jadi tidak berputar rapat dan paling banyak mengejar satu slot sesudah aplikasi dibuka ulang.
- Antrean tindak lanjut: hanya pemilik yang mengisi, `claim` berada dalam satu transaksi, `recover_queue` membuang yang sudah terkirim dan menahan sisanya sesudah restart sehingga tidak terkirim ulang sendiri. Pesan antrean lewat jalur chat biasa, jadi Bot terarsip ditolak di sana. Jalur chat pemilik memang tidak dibatasi anggaran.
- Jadwal: tumpang tindih dicatat `skipped`, run lama ditandai `interrupted` saat backend mulai. Ada celah sempit antara `_launch` dan `advance` di `_fire` (crash di situ menjalankan job sekali lagi); tidak diulang, tidak dihitung temuan.
- Jam tenang dan mute dirancang hanya untuk notifikasi (`docs/ARCHITECTURE.md`), jadi otomasi yang jalan pada jam tenang bukan temuan.

## Tidak diperiksa

- UI antrean dan Electron: tidak dijalankan. Belum diperiksa apakah entri antrean bisa terhapus tanpa terkirim bila Bot diarsipkan (pesan optimistis di `chat-store`), dan balapan `release` saat entri masih `sending` di jendela kedua.
- Delegasi Boss ke Bot dari percakapan kanal (Telegram, WhatsApp, email tanpa `bot_id`).
- Proaktif (`proactive.py`) hanya dibaca sekilas: anggaran global diperiksa; tidak di-probe.
- Anggaran di tengah run yang panjang: hanya diperiksa saat mulai.
- Driver workflow antar langkah (`workflows._drive`) terhadap Bot atau Team yang diarsipkan di tengah jalan.
- Gateway sungguhan, pesan sungguhan, dan model: tidak dipakai.

## Verifikasi

- `python run_offline_tests.py -k full_access`: 74 tes lulus, 0 gagal, 0 upaya koneksi keluar.
- `python test_full_access.py` yang dijalankan langsung (tanpa runner): 3 failure dan 4 error dengan `host_not_allowed`, karena lingkungan runner (`WORKS_DISABLE_LOCAL_ACCESS`) tidak disetel. Bukan temuan.
- Tidak ada build, Vitest, Electron, atau CI (tanpa PR).
