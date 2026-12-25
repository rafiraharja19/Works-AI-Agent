# Audit penutup Fase 35 (35.9), bagian A: izin dan isolasi

Basis: `origin/main` @ `c31b27701`. Hanya baca; tidak ada kode yang diperbaiki.
Status: **bagian A belum selesai**. Empat temuan terbukti; sisa pekerjaan ada di "Serah terima" di bawah.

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

## Dicoba dan tahan

Diuji dengan tes sementara:
- Override Bot yang ditulis langsung ke DB lebih luas dari Team (alat `run_shell`, folder luar, `full_access`, anggaran 999 lawan 5): `resolve()` tetap menyempitkan. Hasil desktop `auto ['schedule_manage'] [] 5.0 999.0`, webhook `manual`, Telegram `auto`. Kedua anggaran berlaku sekaligus.
- Bot yang dipindah ke Team yang lebih ketat langsung mengikuti batas Team baru (`manual [] () None 999.0`).

Dibaca dari kode, tidak dites:
- Menurunkan Full access berlaku pada aksi berikutnya (`live_mode` dibaca ulang).
- `propose_bot_config`/`propose_bot` (`services/agent/bot_kickoff.py:199-290`, `:420-450`, `:503-562`): hanya desktop, bukan subagen, tanpa envelope dan tanpa mode job; `full_access` tidak bisa diusulkan; nilai divalidasi lagi saat disetujui dan dijepit saat jalan; persetujuan hanya lewat rute desktop. `propose_bot` juga diblokir bila giliran tercemar.
- Impor `.md`, templat, dan impor Orca menurunkan `full_access` (`services/agent/routers/bot_teams.py:665-669`, `:734-766`, `:1085-1095`); ekspor juga (`:333`, `:360-361`). Buat, ubah, dan duplikat memanggil `check_remote_full_access`.
- web-remote tidak bisa mencapai rute Bot (`remote_access.ALLOWED` berupa allowlist). Ubah mode composer pada chat Bot ditolak 409 `mode_set_on_bot`.
- `process_manage` dan `read_shell_output` dibatasi per percakapan (proses tanpa pemilik terlihat semua); `open_file` hanya percakapan sendiri; item papan dicek pemilik kartunya (`services/agent/store/bot_items.py:75-89`).
- Pencarian memori dan sesi dibatasi scope yang gagal tertutup (`bot_memory.resolve_memory_scope`).

Catatan untuk bagian B (bukan temuan): `propose_bot_config` tidak memeriksa taint, berbeda dengan `propose_bot`. Isi luar pada giliran desktop bisa memicu usulan setelan; pemilik tetap harus menyetujui.

## Dugaan, belum dibuktikan

- **Delegate latar:** `services/agent/background.py:283-291` (`_write_conversation`) membuat percakapan tanpa `team_id`/`bot_id`, sehingga masuk Team `umum`. Bila delegate latar dipanggil Bot Team A, hasilnya mungkin terbaca Bot `umum` lewat `session_search`, dan Team lain lewat scope memori percakapan `umum` tanpa Bot. Uji: jalankan delegate latar dari giliran Bot, lalu cari dari Bot Team lain.
- **`/bg` dari chat Bot:** `background.py` (`_default_start`) memanggil `receive_message` tanpa `team_id`/`bot_id`, jadi mungkin berjalan dengan kebijakan global, bukan kebijakan Bot. Belum dicek apakah composer chat Bot menawarkan `/bg`, dan apakah `_check_budget` mendapat Team/Bot dari rute. Hanya `routers/background.py:80,90` yang memanggil `start_bg`/`adopt`.

## Tidak diperiksa

- Area 2: side chat; upkeep dan `memory_extract`; dedup `agent_memory` lewat `content_hash` lintas Team.
- Area 1: pewarisan subagen (hanya sekilas dari kode); dimensi skill; impor `~/.orca/bots` di luar kolom mode; langkah workflow (`_run_agent_step`).
- Area 3: baru sebagian. Belum diuji Full access pada giliran jadwal, webhook, Telegram, dan email.
- Area 4: seluruhnya (apakah Telegram/WhatsApp/email bisa masuk ke percakapan Bot, menjawab kartunya, atau memunculkan usulan; routing `/tim`; `resolve_channel_team`). *Who can ask* memang belum dibangun (ARCHITECTURE §18.10 butir 4).
- Area 5: seluruhnya (`bot_look_around.py`, `bot_upkeep.py`, `proactive.py`, `budget_guard.py`, antrean tindak lanjut: cakupan tulis, jam tenang, anggaran, putaran tanpa henti).
- Suite repo tidak dijalankan, termasuk `test_bot_memory_isolation`, `test_subagent_bot_policy`, `test_job_mode`. Tidak ada build, Vitest, atau Electron.
- Bagian B tidak dikerjakan.

## Serah terima

- Alasan berhenti: batas 2 kali compact. Branch `audit-35-9`, belum ada PR (dibuka sesudah bagian B), tidak ada kode yang diubah.
- Usul pemecahan sisa bagian A: (1) jalur latar, side chat, subagen, upkeep (area 2); (2) kanal dan Full access (area 3 dan 4); (3) otomasi mandiri (area 5).
- Skrip probe ada di scratchpad sesi (`C:\Users\user\AppData\Local\Temp\claude\b07a7da193e71474\aae894d6-3c06-4ad5-8c74-fd7bc512578a\scratchpad\probe_a.py` untuk C1 dan C2, `probe_b.py` untuk C3 dan pewarisan, `probe_c.py` untuk C4, di folder yang sama). Folder itu bisa terhapus; langkah ulang di tiap temuan cukup untuk menulisnya lagi. Ketiganya lulus saat terakhir dijalankan.
