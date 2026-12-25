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

### C3 (SEDANG, terbukti): menurunkan mode Team/Bot tidak berlaku pada giliran Bot yang berjalan
- Lokasi: `services/agent/work_mode.py:86-88` (memakai potret `RunContext.bot_policy`); `get` baru membaca ulang bila potretnya `full_access` (`work_mode.py:31-34`).
- Akibat: pemilik mengubah Team dari `auto` ke `manual` atau `plan` di tengah giliran, tetapi `write_file` dan alat Auto lain tetap jalan tanpa kartu sampai giliran selesai. Bertentangan dengan `docs/security-model.md:226` ("menurunkan berlaku pada aksi berikutnya"; kalimat itu ada di bagian Full access, dan untuk Full access memang berlaku).
- Cara mengulang: bangun konteks giliran desktop Bot (Team `auto`), lalu `bot_teams.update_team(team, default_work_mode="manual")`, lalu panggil `work_mode.get` dan `auto_mode.allows("write_file", ...)`.
- Hasil: `C3 team now manual turn get= auto live= manual auto_allows= (True, 'risk low')`; dengan `plan`: `get= auto plan_block= None`.
- Perbaikan terkecil: satu perubahan bersama C1, yaitu `_resolve` mengembalikan yang paling sempit dari potret dan `live_mode(current)` untuk giliran Bot (menaikkan tetap baru berlaku giliran berikutnya).
- Terkait, dibaca dari kode, tidak dites: daftar alat, skill, dan MCP juga potret per giliran, jadi alat yang dicabut masih bisa dipakai sampai giliran selesai. Rancangan tidak menyebutnya.

### C4 (SEDANG, terbukti): `coding_agent` status/diff/stop tidak dibatasi Team, percakapan, maupun folder
- Lokasi: `services/agent/tools_coding_agent.py:291-316` (`_run`, `_status`, `_diff`) dan `:318-327` (`_stop`).
- Akibat: Bot Team A melihat 10 run terbaru dari semua percakapan, membaca patch (isi berkas) repo yang berada di luar folder Team A, dan dapat menghentikan run Team lain. Semuanya tanpa kartu.
- Syarat: agen koding eksternal aktif dan `coding_agent` ada di alat Team dan Bot.
- Cara mengulang: buat baris `agent_runs` atas percakapan Team Bravo, lalu dari giliran Bot Team Alpha panggil `dispatch_coding_agent_tool_call` dengan `{"action":"status"}` dan `{"action":"diff","run_id":...}` (`tools_coding_agent.available`, `external_agents.enabled`, dan `worktrees.diff` di-mock).
- Hasil: `check_tool_dispatch` mengizinkan; status memuat `RAHASIA-BRAVO refactor`; diff memuat patch run itu. `stop` dibaca dari kode, tidak dites.
- Perbaikan terkecil: pada giliran Bot, `_run` dan daftar hanya mengembalikan run yang `conversation_id`-nya milik Team (dan Bot) itu; selain itu `run_not_found`.

### C2 (SEDANG, terbukti): `schedule_manage` tidak dibatasi Team
- Lokasi: `services/agent/tools_schedule.py:77-105` (`dispatch_schedule_tool_call`: `list_jobs` dan `get` tanpa saringan `team_id`/`bot_id`).
- Akibat: Bot Team A membaca nama, instruksi (300 karakter), dan hasil run (300 karakter) jadwal Team B, Team `umum`, dan chat biasa, tanpa kartu. `pause`/`resume`/`run_now`/`delete` atas jadwal Team lain hanya tertahan kartu.
- Syarat: `schedule_manage` ada di alat Team dan Bot.
- Cara mengulang: Bot Team Alpha memanggil `schedule_manage {"action":"list"}` sesudah job dibuat untuk Bot Team Bravo.
- Hasil: daftar memuat `bravo-secret-job` beserta instruksi `RAHASIA-BRAVO kirim laporan`; `get` atas id-nya juga berhasil. `check_tool_dispatch` mengizinkan.
- Perbaikan terkecil: bila konteks punya `bot_id`, saring `list`/`get`/aksi tulis ke job dengan `team_id` sama (dan `bot_id` kosong atau milik Bot itu); selain itu balas `not_found`.
