# 37.3 izin satu pintu mesin CLI: serah terima sesi 3 (2026-12-23)

- Status: sesi 4a BERHENTI di pembuktian `PreToolUse`, menunggu keputusan (lihat "Sesi 4a"). Sisa: sesi 2b-2 (Telegram, WhatsApp, email), sesi 4a langkah 3 sampai 6, dan sesi 4b.
- Cabang: `fase-37-3-izin-cli`, sudah berisi `origin/main` sampai merge `14245c2e`. PR belum dibuka.
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Panggilan model nyata: 4 dari 8
- Tool bawaan Claude tetap mati: perilaku untuk pemilik belum berubah. Kode sesi 1 sampai 3 dibuktikan dengan mesin tiruan, belum diuji di aplikasi atau UI nyata.

## Sesi 4a: pembuktian `PreToolUse` (2026-12-24)

Merge `origin/main` (`14245c2e`): konflik impor di `routers/conversations.py` selesai; 10 suite terkait lulus (cli_permissions 38, cli_cards 22, cli_engine 32, claude_engine 39, engine_turn 11, full_access 74, approval_policy 26, bot_policy 14, run_manager 21, remote_access 37).

Percobaan memakai CLI asli 2.1.357, SDK 0.2.190, model haiku, folder sementara. Satu panggilan = satu sesi CLI (beberapa giliran model). Panggilan pertama gagal karena susunan percobaan. Tiap baris di bawah teramati sekali.

Terbukti:

- `echo hi` dan Read di luar folder kerja sampai ke hook `PreToolUse` SDK.
- Tolak dari hook menghentikan Bash dan Write, walau hook pemilik menjawab izinkan.
- Hook yang gagal atau melewati batas waktu memblokir alat (`on_failure="block"`).
- Bila hook memutuskan `allow` atau `deny`, `can_use_tool` dan hook `PermissionRequest` tidak dipanggil.
- `PostToolUse` memperlihatkan input yang benar-benar dijalankan.

Tidak terbukti atau terbantah:

- "Sebelum hook milik pemilik": salah. Semua hook `PreToolUse` berjalan paralel; hook pemilik atau proyek mengeksekusi perintahnya sebelum kartu dijawab.
- Kartu di `can_use_tool` tidak aman: hook `PermissionRequest` (pemilik atau proyek) yang menjawab izinkan mengalahkan tolak yang lambat. `.env` terbaca dan berkas tertulis walau ditolak. Kartu harus berada di dalam `PreToolUse`.
- Hook lain bisa mengganti perintah yang sudah disetujui lewat `updatedInput`. Mengirim input asli sebagai `updatedInput` hanya menang bila hook Works selesai paling akhir.

Belum diuji: `permissions.allow` proyek (diabaikan CLI karena folder belum dipercaya), tolak untuk PowerShell, hook pemilik yang menjawab `ask`.

Catatan butir 6: CLI mencari Git Bash dari letak `git` di PATH. `<Git>\ucrt64\bin\git.exe` di depan PATH membuat Bash hilang (PowerShell yang muncul) dan perintah hook berjalan di PowerShell. Bila Bash ditemukan, `init.tools` tidak memuat PowerShell.

## Yang sudah ada

- `tools_local.gate_request` hanya memutuskan; `request_approval` menulis audit dan mengeksekusi; `build_approval` membuat kartu. Perilaku tool Works tidak berubah.
- `cli_engine.permissions.make_handler(cwd, ask)`: pemetaan alat CLI ke tool Works, larangan, audit, kartu lewat `ask`, kedaluwarsa, pemeriksaan ulang sesudah jawaban.
- Kartu hidup (`cli_engine/live_cards.py`, 2b-1): registri memori, hanya desktop dan Web Remote (`live_cards.CHANNELS`), mati bersama proses, tanpa "Always allow" (rute aturan 404 untuk id `live-`).
- Tes: `test_cli_permissions.py`, `test_cli_cards.py`, `test_claude_engine.py`.

## Sesi 3

- Penanda isi luar khusus jalur CLI (`35958f66`): taint sebelum giliran ditambah bendera penangan. Hanya sumber `cli_engine` yang diabaikan, hanya di jalur ini. `LOCAL_TOOLS` = alat lokal; alat lain atau tak dikenal = isi luar, dipasang saat diminta, juga saat CLI mengizinkannya sendiri (`handler.observe` dari `tool_started`). Berkas bertanda unduhan memasang bendera kuat.
- Dengan itu aturan izinkan, "Allow for this chat", dan Auto berlaku lagi untuk aksi yang tidak tercemar isi luar.
- Full access (`beeee1e2`): izinkan tanpa kartu sesudah folder kerja, berkas terproteksi, blocklist, aturan tolak, kebijakan Bot, dan isi luar lolos. `_full_access_refusal` dipakai bersama; pesan tolaknya sampai ke model. Audit `source=full_access`; gagal menulis = tolak. `mcp__works__*`, MCP lain, subagen, dan alat tak dikenal tetap berkartu. Mode dibaca hidup.
- Hard Stop (`a5aaca6a`): run CLI Full access mati beserta proses anaknya, juga saat kartu terbuka dan saat CLI masih dimulai. Tidak butuh perubahan produksi.
- Tanpa jalan pintas izin (`c26aa395`): tes memastikan bendera bypass tidak pernah dirakit.

## Keputusan yang perlu diketahui pemilik

- Auto tidak pernah menulis berkas tanpa kartu lewat mesin CLI: CLI menulis sendiri, jadi tidak ada salinan Roll back.
- Kanal tanpa kartu (Telegram, WhatsApp, email): hanya baca di folder yang lolos. Auto, aturan izinkan, dan Full access juga ditolak di sana sampai 2b-2.
- `.env` di dalam folder izin bisa ditulis dalam Full access, sama seperti tool Works (yang dijaga hanya `permissions.is_protected`).
- Unduhan dianggap isi luar kuat di jalur CLI, lebih ketat daripada tanda `ext:` milik tool Works.
- Perintah, jalur, atau pola yang sudah diredaksi atau dipotong `session_manager._clean` ditolak.
- Kartu CLI masih bisa membawa penanda `tainted_by: cli_engine` (UI tidak diubah).

## Batas yang belum ditutup

- `Grep`/`Glob` di dalam folder izin tidak disaring per berkas: `.env` bisa terbaca, folder kerja yang terlalu lebar ikut mencakup `.ssh`, dan junction di bawah segmen wildcard `Glob` tidak diperiksa.
- Berkas unduhan yang dibaca lewat `Grep` folder atau `cat` di shell tidak memasang bendera (`shortcut:` di `_reads_download`). Perketat bila `PreToolUse` memberi daftar berkas.
- Hook `PreToolUse` milik Works (`tool_hooks`) tidak dijalankan untuk alat CLI; `tool_hooks` tidak diubah. Hook paksa dalam Full access menolak.
- Giliran hanya-baca: `session_manager` menolak sebelum penangan, tanpa baris audit.
- Jalur diperiksa sebelum CLI mengeksekusi; CLI bisa menemui target yang sudah berubah.
- Hanya Claude yang punya adapter nyata; Codex dan ACP baru tiruan.

## Sisa

1. Sesi 2b-2: Telegram, WhatsApp, email. Lihat catatan di bawah.
2. Sesi 4 (butir 4, 5, 7): `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash; ADR, `docs/security-model.md`, PR, `ci-ok`. Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.
3. UI 31d.2 sudah menawarkan Full access di chat; `docs/security-model.md` belum menjelaskan perilakunya untuk mesin CLI.

## Catatan untuk sesi 2b-2

- Tambahkan kanal ke `live_cards.CHANNELS` hanya sesudah jalur jawabnya membaca registri hidup: `ChannelLayer.pending_approval` dan `answer_approval`.
- `_follow` di `telegram_gateway.py`, `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- 31d.2 menambah awalan `[Full access]` di Telegram dan WhatsApp (`channel_progress.full_access_prefix`).

## Belum diuji atau belum ditangani

- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup; UI mengandalkan `reattachLiveTask`.
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.
- `ai_status` sidebar tidak menjadi menunggu input untuk kartu hidup.
- Opsi yang tidak ditawarkan = tolak dan hentikan (bukan 422 seperti kartu biasa).

## Catatan kerja

- Menjalankan suite dengan `unittest` langsung butuh env `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`), kalau tidak tes API gagal 403.
- `claude_agent_sdk` tidak ada di venv worktree ini (junction ke main; jangan dipasang di sana). Pasang `claude-agent-sdk==0.2.190` ke folder sementara (`uv pip install --target`) lalu jalankan dengan `PYTHONPATH`.
- Bocoran urutan tes yang sudah ada sebelumnya: `test_auto_mode` dijalankan sebelum `test_approval_policy` membuat `test_policy_rules_settings_and_session_endpoints` gagal (`cleared` 2, bukan 1). Urutan alfabet lulus.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
