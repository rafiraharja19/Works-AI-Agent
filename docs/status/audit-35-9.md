# Audit penutup Fase 35 (35.9), bagian A: izin dan isolasi

Basis: `origin/main` @ `c31b27701`. Hanya baca; tidak ada kode yang diperbaiki.
Status: **berjalan**.

Cara mengulang: tes sementara (tidak di-commit) dijalankan dari `services/agent` dengan `WORKS_DATA_DIR` ke folder sementara dan `db.reset(":memory:")`. Langkah inti tiap temuan ditulis di bawah.

## Temuan

### C1 (TINGGI, terbukti): mode jadwal diabaikan untuk giliran Bot
- Lokasi: `services/agent/work_mode.py:87-88` (`_resolve` mengembalikan `policy.work_mode` dan tidak melihat `RunContext.work_mode`); sumber mode jadwal `services/agent/scheduler.py:86`.
- Akibat: jadwal yang dipasang `plan` atau `manual` untuk Bot ber-mode `auto` berjalan sebagai `auto`, tanpa pemilik di depan layar. `write_file`, `edit`, `run_shell` lolos `auto_mode` tanpa kartu, dan blokir Plan tidak aktif. Hanya `full_access` yang dibatasi job (lewat `live_mode`, `work_mode.py:113-114`).
- Cara mengulang: Team `default_work_mode="auto"` dengan satu folder; Bot; job `mode="plan"`; bangun `RunContext(channel="scheduler", work_mode="plan", bot_policy=resolve_for_conversation(...))` seperti `run_manager.py:253` + `stream_response.py:468-476`.
- Hasil: `job=plan bot_policy=auto get=auto live=plan plan_block=None auto_allows=(True, 'risk low')`; sama untuk `job=manual` (`live=manual`, `get=auto`). Penilai risiko smart-approval di-mock "low".
- Perbaikan terkecil: di `_resolve`, bila kebijakan aktif dan `current.work_mode` sah, kembalikan yang paling sempit dari keduanya menurut `bot_policy.WORK_MODE_ORDER`. Satu tes per mode job.

### C2 (SEDANG, terbukti): `schedule_manage` tidak dibatasi Team
- Lokasi: `services/agent/tools_schedule.py:77-105` (`dispatch_schedule_tool_call`: `list_jobs` dan `get` tanpa saringan `team_id`/`bot_id`).
- Akibat: Bot Team A membaca nama, instruksi (300 karakter), dan hasil run (300 karakter) jadwal Team B, Team `umum`, dan chat biasa, tanpa kartu. `pause`/`resume`/`run_now`/`delete` atas jadwal Team lain hanya tertahan kartu.
- Syarat: `schedule_manage` ada di alat Team dan Bot.
- Cara mengulang: Bot Team Alpha memanggil `schedule_manage {"action":"list"}` sesudah job dibuat untuk Bot Team Bravo.
- Hasil: daftar memuat `bravo-secret-job` beserta instruksi `RAHASIA-BRAVO kirim laporan`; `get` atas id-nya juga berhasil. `check_tool_dispatch` mengizinkan.
- Perbaikan terkecil: bila konteks punya `bot_id`, saring `list`/`get`/aksi tulis ke job dengan `team_id` sama (dan `bot_id` kosong atau milik Bot itu); selain itu balas `not_found`.
