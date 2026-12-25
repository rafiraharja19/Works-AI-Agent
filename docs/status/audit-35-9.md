# Audit penutup Fase 35 (35.9), bagian A: izin dan isolasi

Basis: `origin/main` @ `c31b27701`. Hanya baca; tidak ada kode yang diperbaiki.
Status: **bagian A belum selesai**. Delapan temuan terbukti (C1 sampai C4 putaran A1, C5 sampai C8 putaran A2); sisa pekerjaan ada di "Serah terima" di bawah.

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

### C5 (TINGGI, terbukti): `/bg` dari chat Bot berjalan dengan kebijakan global, bukan kebijakan Bot
- Lokasi: `services/agent/background.py:169-175` (`_default_start` memanggil `receive_message` tanpa `team_id`/`bot_id`), `:123` (`start_bg` tidak membaca Bot dari percakapan sumber), `:114-121` (`_check_budget` membaca konteks rute, yang tidak punya Bot). UI menawarkan `/bg` juga di chat Bot (`apps/ui/src/components/chat-pane-content.tsx:863`, `:1091`, tanpa syarat).
- Akibat: tugas yang diketik pemilik di chat Bot berjalan di Team `umum` tanpa Bot: alat, folder, skill, MCP, mode, SOUL, dan memori global. Anggaran Team dan Bot tidak diperiksa. Pemakaian dan hasilnya tercatat di luar Team. Dipicu pemilik, tetapi isi web atau berkas yang dibaca giliran itu bertindak dengan hak global, bukan hak Bot.
- Cara mengulang: Team dan Bot dengan lima alat (`delegate`, `calculate`, `memory_search`, `session_search`, `memory_save`); percakapan milik Bot; `background.start_bg("cek laporan", <percakapan Bot>)` dengan generator model di-mock.
- Hasil: percakapan baru `{'team_id': 'umum', 'bot_id': None}`; `RunContext` `umum None None`; 50 alat ditawarkan (mis. `apply_patch`, `browser_manage`, `create_tool`); `budget_guard.block_reason` dipanggil dengan `team_id=None, bot_id=None`.
- Perbaikan terkecil: `start_bg` mengambil `team_id`/`bot_id` percakapan sumber, meneruskannya ke `receive_message` (parameternya sudah ada) dan ke `_check_budget`.

### C6 (SEDANG, terbukti): hasil `delegate` latar dari Bot ditulis ke Team `umum`
- Lokasi: `services/agent/background.py:275-285` (`_write_conversation` memakai `chat_data.create_conversation()`, `services/agent/store/chat_data.py:88-92`, tanpa `team_id`/`bot_id`).
- Akibat: temuan penelitian Bot Team A terbaca chat biasa lewat `session_search`, dan menurut aturan scope juga Bot Team `umum` (dibaca dari kode). Bot yang memintanya justru tidak bisa mencarinya. Melanjutkan percakapan itu memakai kebijakan global. Subagennya sendiri tetap dibatasi kebijakan Bot.
- Cara mengulang: konteks giliran Bot Team Alpha, `background.start_delegate(..., runner=<palsu>, wait=True)`, lalu `session_search.search` sebagai chat biasa dan sebagai Bot asal.
- Hasil: percakapan `{'team_id': 'umum', 'bot_id': None}`; chat biasa `1 hit`; Bot asal `0 hit`.
- Perbaikan terkecil: `_write_conversation` menyalin `team_id` dan `bot_id` dari percakapan sumber. Satu perbaikan terpisah dari C5.

### C7 (SEDANG, terbukti): curator memori mingguan mengusulkan gabungan lintas Team, dan menyetujuinya menghapus memori scope lain
- **Ditutup di `4aa0a548f`:** usulan hanya untuk scope yang sama; usulan lintas scope yang sudah menunggu dibatalkan saat dibaca atau disetujui (`test_memory_scope.py`).
- Lokasi: `services/agent/memory_curator.py:189-210` (`_propose_merges` memasangkan semua memori tanpa melihat scope), `:236-250` (`approve_merge` menghapus yang dibuang).
- Akibat: memori chat biasa yang mirip dengan memori Team A diusulkan digabung; sesudah disetujui, yang tersisa hanya terbaca Team A. Isinya tidak bocor, tetapi scope lain kehilangan memorinya. Butuh persetujuan pemilik; usulan hanya memuat teks, tidak memuat scope (`curator_merges` menyimpan `keep_text`, `drop_text`). Menurut kode, memori pemilik tanpa percakapan sumber (terlihat semua scope) juga bisa terbuang dengan cara yang sama.
- Cara mengulang: dua memori hampir sama, satu dari percakapan Team Alpha (penting 4), satu dari chat biasa (penting 3); `memory_curator.run(manual=True)`, lalu `approve_merge`.
- Hasil: satu usulan; sesudah disetujui memori chat biasa hilang dan pencarian chat biasa `0 hit`.
- Perbaikan terkecil: di `_propose_merges`, hanya pasangkan memori dengan scope sumber yang sama (`team_id`, `bot_id`; tanpa sumber = global).

### C8 (RENDAH, terbukti): dedup memori tidak per-Team, sehingga "ingat ini" bisa tidak tersimpan untuk scope pemanggil
- **Ditutup di `4aa0a548f`:** dedup per scope tanpa migrasi, termasuk `learning.py` (hash, `find_similar`, usulan menunggu); memori scope lain yang terbaca dipakai ulang tanpa diubah (`test_memory_scope.py`).
- Lokasi: `services/agent/agent_memory.py:113-117` (cocok `content_hash` di seluruh tabel; kolomnya `UNIQUE`, `store/migrations/0005_search_memory.sql:33`).
- Akibat: isi yang persis sama dengan memori Team lain dibalas berhasil (`duplicate: true`), tetap milik scope lama, dan tidak terbaca oleh pemanggil. `importance` baris scope lain juga bisa naik. Tidak ada isi yang terbaca lintas scope.
- Cara mengulang: Bot Team Alpha `memory_save "Rapat proyek setiap Jumat"`, lalu chat biasa menyimpan teks yang sama, lalu cari dari chat biasa.
- Hasil: simpan kedua `{'ok': True, ..., 'duplicate': True}` dengan id yang sama; pencarian chat biasa `0 hit`.
- Terkait, dibaca dari kode, tidak dites: pembelajaran otomatis (`learning.py:431`, `:437`) memakai cek hash dan `find_similar` global, jadi parafrase dari scope lain memperkuat memori scope pertama lalu dibuang.
- Perbaikan terkecil: hash menyertakan scope untuk penulisan dari Bot atau Team selain `umum` (tanpa migrasi), dipakai juga di `learning.py`; hash lama tetap berlaku untuk scope global.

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

Putaran A2, diuji dengan tes sementara:
- Subagen Bot (profil berisi `memory_search`, `session_search`, `memory_save`, `web_search`, `read_file`): yang ditawarkan hanya tiga alat yang dimiliki Bot; `web_search` ditolak `tool_not_in_profile`; `memory_search` hanya memuat memori Team Alpha; meminta `team_id` Team Beta ditolak `cross_team_forbidden`; `session_search` tidak memuat obrolan Team Beta (tanpa kontrol positif untuk sesi).
- Side chat (`side_chat_of`) dari chat Bot: Team, Bot, dan kebijakan Bot terpasang, SOUL ada di prompt, memori Team Beta tidak ada di prompt. Alat di luar allowlist hanya `bot_item`, `propose_bot`, `propose_bot_config`, yang memang bawaan chat Bot (`bot_policy.py:154-155`).
- Side chat, dari dalam giliran: percakapan induk ber-mode `auto` dan Team `manual` menghasilkan `manual`; folder Team diizinkan, folder global lain ditolak; `memory_search` dan `session_search` hanya memuat Team Alpha (Team Beta punya data yang cocok); `team_id` Team Beta ditolak `cross_team_forbidden`.

Putaran A2, tes repo yang sudah ada (lewat `run_offline_tests.py -k`), semua lulus: `test_side_chat` 18, `test_background` 41, `test_bot_upkeep` 12, `test_bot_look_around` 18, `test_subagent_bot_policy` 4, `test_bot_memory_isolation` 12. Termasuk "upkeep hanya membaca Bot ini", "look around hanya alat baca dan hanya data Bot ini", dan "instruksi sisipan tidak bisa bertindak".

Putaran A2, dibaca dari kode:
- Upkeep: satu panggilan model tanpa tool dengan skema jawaban; hanya `memory` Bot itu yang dibaca dan ditulis; baris tulisan pemilik terkunci; tautan dan angka baru ditolak (`bot_upkeep.py`). Perintah di dalam memori paling jauh mengubah kata pada baris buatan Bot sendiri, tidak menjadi tindakan.
- Look around: hanya `list_dir`, `read_file`, `search_files` pada folder Bot; nama lain ditolak di dispatcher; runner tidak menambah alat sisi server; percakapan disaring `bot_id` dan `team_id`; hasilnya hanya teks saran (`bot_look_around.py`).
- Kelanjutan sesudah kartu atau jawaban (`chat_pipeline/resume_response.py`) membaca ulang kebijakan dari percakapan. Kartu side chat hanya menjalankan operasi pengingat pribadi (`side_actions.py`).

Catatan untuk bagian B (bukan temuan): `propose_bot_config` tidak memeriksa taint, berbeda dengan `propose_bot`. Isi luar pada giliran desktop bisa memicu usulan setelan; pemilik tetap harus menyetujui.

## Dugaan, belum dibuktikan

Dua dugaan putaran A1 (delegate latar, `/bg` dari chat Bot) sudah terbukti: C6 dan C5.

## Tidak diperiksa

- Area 2: `memory_extract` hanya dibaca sekilas (scope mengikuti percakapan sumber; mati secara bawaan) dan tidak dites; side chat tidak diuji sampai melanjutkan kartu; `side_proposals.py` (antrean kirim ke chat utama) tidak dibaca penuh; subagen: anggaran dan batas biaya tidak diperiksa. Side chat dengan `incognito=true` menurut kode kehilangan kebijakan Bot, tetapi UI selalu mengirim `false`; tidak dites.
- Area 1: dimensi skill (termasuk pada subagen); impor `~/.orca/bots` di luar kolom mode; langkah workflow (`_run_agent_step`).
- Area 3: baru sebagian. Belum diuji Full access pada giliran jadwal, webhook, Telegram, dan email.
- Area 4: seluruhnya (apakah Telegram/WhatsApp/email bisa masuk ke percakapan Bot, menjawab kartunya, atau memunculkan usulan; routing `/tim`; `resolve_channel_team`). *Who can ask* memang belum dibangun (ARCHITECTURE §18.10 butir 4).
- Area 5: `proactive.py`, `budget_guard.py`, antrean tindak lanjut seluruhnya; `bot_look_around.py` dan `bot_upkeep.py` baru diperiksa cakupan baca dan tulisnya (A2), bukan jam tenang, anggaran, atau putaran tanpa henti.
- Suite penuh tidak dijalankan (`test_job_mode` juga belum); hanya enam modul di atas. Tidak ada build, Vitest, atau Electron. Probe A2 memakai model palsu dan memanggil fungsi backend, bukan UI.
- Bagian B tidak dikerjakan.

## Serah terima

- Alasan berhenti putaran A1: batas 2 kali compact. Branch `audit-35-9`, belum ada PR (dibuka sesudah bagian B), tidak ada kode yang diubah.
- Area 2 dikerjakan di putaran A2. Sisa bagian A: (2) kanal dan Full access (area 3 dan 4); (3) otomasi mandiri (area 5).
- Skrip probe ada di scratchpad sesi (`C:\Users\user\AppData\Local\Temp\claude\b07a7da193e71474\aae894d6-3c06-4ad5-8c74-fd7bc512578a\scratchpad\probe_a.py` untuk C1 dan C2, `probe_b.py` untuk C3 dan pewarisan, `probe_c.py` untuk C4, di folder yang sama). Folder itu bisa terhapus; langkah ulang di tiap temuan cukup untuk menulisnya lagi. Ketiganya lulus saat terakhir dijalankan.
- Skrip probe A2: `C:\Users\user\AppData\Local\Temp\claude\b07a7da193e71474\8b83ac2c-7e8e-4ffe-b79f-981ae65d6f99\scratchpad\audit-35-9\probe.py` (C5 sampai C8, subagen) dan `probe_side.py` di folder yang sama (side chat), keduanya lulus saat terakhir dijalankan.
