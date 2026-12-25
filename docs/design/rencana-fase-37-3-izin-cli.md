# Rencana 37.3 sesi 1: izin satu pintu untuk mesin CLI (lapisan izin dan Claude Code)

Status dan pembagian sisa: [status](../status/fase-37-3-izin-cli.md). Sumber: baris 37.3 di [rencana fase 25-34](rencana-fase-25-34.md), [ADR CLI di Chat](adr-cli-di-chat.md), [ADR 31d](adr-31d-full-access.md).

Rancangan ini hasil membaca kode. Belum ada yang diuji atau dibuktikan.

## Butir tugas

1. `cli_engine/permissions.py`: satu penangan untuk permintaan izin tiga protokol, memakai `approval_policy` dan kartu izin Works. Claude dengan adapter nyata; Codex dan ACP cukup CLI tiruan yang ada.
2. Matriks mode: Manual, Plan, Auto, Full access; allow once, allow for this chat, deny, kedaluwarsa, Stop saat kartu terbuka. Galat, balasan rusak, metode tak dikenal, atau opsi yang tidak ditawarkan = tolak dan hentikan.
3. Full access: Works menjawab sendiri sesudah memeriksa batas non-kartu (folder kerja, berkas terproteksi, blocklist, kebijakan Bot, isi luar). Flag lewati izin dan `bypassPermissions` tidak pernah dirakit. Hard Stop menghentikan run CLI Full access.
4. `PreToolUse` untuk perintah baca Claude (ADR keputusan 2): buktikan dengan CLI asli bahwa perintah yang diizinkan otomatis (contoh `echo hi`) sampai ke Works lebih dulu. Bila tidak bisa, berhenti dan tanya.
5. Tool bawaan Claude dinyalakan seperlunya saja, dan hanya bila penangan izin terpasang. Tanpa penangan tetap gagal tertutup.
6. Semua aksi, izin, dan penolakan tercatat di `audit_log`. Pekerjaan yang dipicu orang lain selalu hanya baca.
7. `_find_cli` menemukan `claude.exe` di `~/.local/bin` selain PATH, dan Git Bash ditemukan bila terpasang, tanpa mewariskan kunci Works.

Batas: mesin tetap mati bawaan dan tidak didaftarkan; tanpa UI baru; tool Works lewat MCP adalah 37.4.

## Kartu izin untuk run yang masih hidup

Jeda Works biasa menyimpan pemanggilan tool di DB lalu mengakhiri giliran. Run CLI tidak bisa begitu: prosesnya harus tetap hidup selama menunggu. Rancangan memakai frame `ask_user_question` dan endpoint `/api/chat/ask-user-response` yang sudah ada, tanpa UI, IPC, atau endpoint baru.

- Penangan berjalan di dalam task run, sesudah frame `permission_request` keluar. Ia mencari Run-nya (`run_context.current().task_id == run.id`). Tanpa run = tolak.
- Penangan mengirim frame kartu lewat `run_manager` dan menandai `Run.hold_seq`. `subscribe()` berhenti sesudah frame itu, sehingga aliran klien selesai dan UI menampilkan kartu.
- Kartu hanya di memori (pending id ke future, run, seq). Tanpa baris `pending_tool_calls`: kartu mati bersama prosesnya dan gagal tertutup sesudah restart. Akibatnya kartu tidak muncul di Inbox.
- Jawaban: rute `chat_resume` dan jalur jawab `ChannelLayer` (Telegram) memeriksa registri hidup sebelum `_prepare_ask_user_response`. Future diselesaikan, frame kartu di `run.events` diganti frame status (replay tidak menampilkan kartu terjawab), lalu `subscribe(run.id, last_event_id=card_seq)` dengan header `X-Task-Id`.
- `DELETE /api/pending-tool-calls/{id}` untuk kartu hidup = tolak dan hentikan run. Stop dan Hard Stop membatalkan task; registri dibersihkan di `finally`.
- Kedaluwarsa: penangan membawa `timeout_seconds = approval_policy.timeout_seconds()`; `SessionManager._permission` memakai `getattr(handler, "timeout_seconds", self.limits.permission_seconds)` (batas mesin 300 s, kebijakan 600 s). Anggaran `max_seconds` run ikut menghitung waktu tunggu.
- Kartu dibangun dengan `tools_local.approval_question`, pemetaan jenis CLI: shell ke `run_shell {command, cwd}`, edit ke `write_file {path}`, baca di luar folder ke `outside_access`. "Allow for this chat" lewat `approval_policy.remember_session`. Jawaban di luar opsi yang ditawarkan = tolak dan hentikan.
- Belum diperiksa: metadata kartu tidak boleh memunculkan tombol "Always allow" (`approval_rule_card.py` membaca baris pending di DB).

## Gerbang yang harus dilewati penangan

`request_approval` tidak bisa dipanggil apa adanya (ia mengeksekusi tool Works), jadi penangan harus menjalankan pemeriksaan yang sama tanpa eksekusi: `bot_policy.check_tool_dispatch` dan `allows_path`, `plan_mode.blocked`, `approval_policy.evaluate` (blocklist, aturan deny, Full access), `permissions.is_protected` dan batas folder, penurunan ke kartu untuk taint kuat dan WhatsApp, lalu `tools_local.audit_event`. Gagal menulis audit = tolak. Mode dibaca lewat `work_mode.get` supaya Full access dibaca hidup.

## Benturan: self-taint mesin dan Full access

- `cli_engine/events.py` memanggil `mark_tainted("cli_engine")` (taint kuat) pada teks atau keluaran tool pertama dari mesin.
- `tools_local._full_access_refusal` menolak `run_shell` dan kawan-kawan bila `turn_taint()` terisi. Dipakai apa adanya, CLI Full access menolak semua shell sesudah satu teks.
- ADR 31d: "Berkas lokal biasa dan keluaran shell sendiri tidak menandai giliran". Isi luar = web, browser, lampiran, unduhan, hasil tool eksternal.
- `run_context` hanya menyimpan satu sumber taint. Sesudah `cli_engine` terpasang, tanda `ext:` berikutnya tidak tersimpan, jadi penangan tidak bisa membacanya dari sana.

Keputusan koordinator (2026-12-23): usulan self-taint **disetujui** karena sesuai ADR 31d. Dikerjakan di sesi 3, belum ada kodenya. Syarat:

- Hanya sumber `cli_engine` yang diabaikan, dan hanya di pemeriksaan isi luar jalur CLI. Taint sebelum giliran tetap berlaku.
- Memakai daftar alat **lokal** yang dikenal aman. Setiap alat lain, termasuk yang tidak dikenal, dianggap isi luar.
- Tanda dipasang saat alat itu **diminta**, bukan sesudah hasilnya datang, dan tidak bisa dihapus sampai giliran selesai.
- Subagen CLI yang memakai alat luar menandai giliran induk.

Cara: penangan mengambil salinan taint sebelum giliran mesin, menyimpan bendera sendiri, dan juga menandai berkas unduhan yang dibaca (`untrusted.mark_if_downloaded`). Taint `cli_engine` tetap ada untuk konsumen lain di Works.

## Perubahan lain yang sudah diketahui

- `cli_engine/claude.py`: `build_options` memasang `"tools": []` dan penerjemah melempar `builtin_tools_present`. Keduanya harus mengizinkan hanya daftar tool terpilih, dan hanya bila penangan terpasang.
- Belum ada `hooks` di `ClaudeAgentOptions`; `PreToolUse` dipasang di sana. Belum dicoba pada CLI asli.
- `chat_pipeline/engine_turn.py` memanggil `sessions.run_turn(..., None)` dengan komentar `shortcut:`; penangan dipasang di titik itu.
- `_find_cli` hanya `shutil.which`. `cli_engine/auth_env.py` menolak nama env berawalan `CLAUDE_CODE`, jadi Git Bash diteruskan lewat PATH, bukan `CLAUDE_CODE_GIT_BASH_PATH` (atau tambah satu pengecualian eksplisit).
