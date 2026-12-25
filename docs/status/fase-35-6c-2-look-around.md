# 35.6c-2: Look around per Bot (backend)

Branch `fase-35-6c-2-look`. UI: irisan berikutnya.

## Keputusan koordinator

Mockup yang disetujui pemilik berlaku: saran hanya bisa di-**Dismiss**; "Start chat" dikerjakan di UI. Tidak ada "Make item" (kalimat "dijadikan Item" di tugas keliru). Tanpa migrasi (`bots.look_around_cfg` sudah ada), sumber hanya lokal, "Weekdays only" menyala sebagai bawaan.

## Kontrak untuk UI

- Setelan: `PATCH /api/bots/{id}` `{"look_around_cfg": {"enabled": bool, "frequency": "daily_8" | "twice_daily" | "every_4h" | "every_2h", "weekdays_only": bool, "look_for": str}}`. Bawaan: mati, `daily_8`, hari kerja saja, kosong. `look_for` maks 500 karakter. Kunci keadaan diabaikan, nilai tidak sah 400. Hanya desktop (403 `desktop_only`).
- Keadaan di `bot.look_around_cfg`: `suggestions` `[{id, title, detail, created_at}]`, `dismissed` (judul), `last_run_at`, `last_result` (`suggested` | `nothing` | `failed`), `last_count`, `last_error`, `consecutive_failures`, `enabled_at`.
- `POST /api/bots/{id}/look-around/run` ("Look now"/"Retry") dan `/look-around/suggestions/{sid}/dismiss` (desktop saja).
- `GET /api/bots/{id}` juga dilayani web remote, jadi saran terbaca di sana (sama seperti memori Bot).

## Pagar

- Hanya-baca di dispatcher `bot_look_around.py`: `list_dir`, `read_file`, `search_files`, sebatas `allowed_tools` dan folder Bot. Nama lain tidak dijalankan. Tidak ada jalur ke kartu izin.
- Berkas rahasia (`.env`, kunci, `*.ppk`, `*.kdbx`), berkas/folder tersembunyi, tautan/junction, dan jalur terlarang dilewati. Semua isi disamarkan.
- Per jalan: 8 langkah tool, 60.000 token, 120 detik, keluaran 2.000 token. Satu jalan per Bot. Maks 5 saran baru, 10 terbuka, 200 judul dismissed.
- 10 gagal beruntun mematikan + notifikasi. Jeda/Hard Stop dan anggaran: 409, tidak menyimpan apa pun.

## Penafsiran

- Percakapan yang dibaca: milik Bot itu, asal desktop atau web pemilik, tanpa satu pun pesan `channel_untrusted`, hanya bila Bot berhak `session_search`. Percakapan jadwal dan kanal tidak ikut.
- Jadwal memakai jam komputer, dicek tiap 15 menit (menumpang loop curator, hanya saat tidak ada tugas chat). Slot yang terlewat disusul satu kali; menyalakan saklar tidak menyusul slot yang sudah lewat. Jalan gagal menunggu slot berikutnya.
- "Look now" tetap bisa dipakai saat saklar mati, dan kegagalannya ikut dihitung.
- Saran terbuka tinggal sampai di-Dismiss; saat sudah 10, saran baru dibuang.
- Web, Gmail, Drive, kalender, MCP, dan pengingat tidak dibaca.

## Batas yang diketahui

- Batas waktu dan token diperiksa antar item stream dan sebelum tool; satu panggilan model yang menggantung hanya dipotong timeout penyedia.
- Saran ganda dikenali dari judul (huruf besar dan tanda baca diabaikan); judul yang disusun ulang lolos kecuali model mematuhi daftar "jangan ulangi".
- Saat 10 saran terbuka, jalan terjadwal tetap memanggil model.

## Verifikasi

`services/agent/test_bot_look_around.py` (18 tes, model palsu). Hasil gerbang ada di PR.

## Serah terima (batas 2 kali compact)

- PR: <https://github.com/rafiraharja19/Works-AI-Agent/pull/1138>, `mergeable` pada `bbd857c69`. Jangan di-merge oleh worker.
- Sisa pekerjaan: kawal `ci-ok` sampai hijau pada SHA terakhir (`rtk gh pr checks 1138`); bila konflik, merge `origin/main`, tanpa force push.
- Saat catatan ini ditulis CI masih berjalan (1 lulus, 4 menunggu, 2 dilewati, 0 gagal) dan `run_offline_tests.py -k test_bot` lokal belum selesai.
