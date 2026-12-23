# 37.3 izin satu pintu mesin CLI: serah terima sesi 2a (2026-12-23)

- Status: sesi 2a selesai (fungsi keputusan). Berikutnya sesi 2b (kartu hidup).
- Cabang: `fase-37-3-izin-cli`, dasar `c0e1dc2e`. PR belum dibuka.
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Panggilan model nyata: 0 dari 8
- Self-taint `cli_engine`: disetujui koordinator, dikerjakan di sesi 3, belum ada kodenya.
- `engine_turn.py` belum memakai penangan (masih `None`).

## Yang sudah ada

- `tools_local.gate_request` hanya memutuskan; `request_approval` menulis audit dan mengeksekusi; `build_approval` membuat kartu. Urutan gerbang dan isi audit tool Works tidak berubah.
- `cli_engine.permissions.make_handler(cwd, ask)`: pemetaan alat CLI ke tool Works, larangan, audit, kartu lewat `ask`, kedaluwarsa, pemeriksaan ulang sesudah jawaban.
- `SessionManager._permission` memakai `handler.timeout_seconds()` bila ada (batas kartu + 60 detik).
- Tes: `services/agent/test_cli_permissions.py`.

## Cara memasang di sesi 2b

- `cwd` = `SessionSpec.cwd`; penangan diberikan ke `sessions.run_turn` di `chat_pipeline/engine_turn.py`, di dalam `run_context` giliran (butuh `task_id` dan `conversation_id`).
- `ask(approval)` menerima approval berbentuk sama dengan Works (`approval["question"]`) dan mengembalikan `[{"selected": [id atau label]}]`. Kedaluwarsa dan pembatalan sudah ditangani penangan; `ask` cukup menunggu.
- Penangan melempar `StopTurn` untuk "tolak dan hentikan"; `permissions.decide` mengubahnya menjadi `permission_handler_error`.

## Keputusan sesi ini yang perlu diketahui pemilik

- Auto tidak pernah menulis berkas tanpa kartu lewat mesin CLI: CLI menulis sendiri, jadi tidak ada salinan Roll back.
- Sebelum self-taint (sesi 3): sesudah teks pertama mesin, giliran tercemar, sehingga aturan izinkan, "Allow for this chat", dan Auto tidak berlaku. Setiap aksi berkartu.
- Perintah, jalur, atau pola yang sudah diredaksi atau dipotong `session_manager._clean` ditolak, karena yang dinilai bukan yang dijalankan.
- Alat tak dikenal memakai kartu `tool_gate` tanpa opsi sesi. Untuk bot, `tool_gate` ditolak allowlist.
- Full access menolak semua alat, termasuk baca.
- Tulis di luar folder memakai satu kartu `outside_access`, sama seperti Works.

## Batas yang belum ditutup

- `Grep`/`Glob` di dalam folder izin tidak disaring per berkas: `.env` di folder itu bisa terbaca, dan folder kerja yang terlalu lebar (mis. home) ikut mencakup `.ssh`. Junction di bawah segmen wildcard `Glob` tidak diperiksa.
- Hook `PreToolUse` milik Works (`tool_hooks`) tidak dijalankan untuk alat CLI.
- Giliran hanya-baca: `session_manager` menolak sebelum penangan, tanpa baris audit.
- Jalur diperiksa sebelum CLI mengeksekusi; CLI bisa menemui target yang sudah berubah.

## Sisa

1. Sesi 2b: kartu hidup (desktop, Telegram, kedaluwarsa, Stop, restart, jawaban ganda, percakapan lain, `DELETE`); pastikan tidak ada "Always allow". Lihat catatan di bawah.
2. Sesi 3: Full access, Hard Stop, self-taint.
3. Butir 4, 5, 7: `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash; ADR, `docs/security-model.md`, PR, `ci-ok`. Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.

## Catatan untuk kartu hidup (dari membaca, belum diuji)

- CLI tiruan tidak mengirim `name`/`input` di permintaan izin (`cli_engine/testing/fake_engine.py`, `fake_claude.py`). Input hilang = tolak dan hentikan.
- `task_id == run.id` gagal pada run lanjutan (mewarisi `task_id`). Cari run lewat `run.context is run_context.current()`.
- Tanpa baris DB: `ChannelLayer.pending_approval` (Telegram, WhatsApp), `validate_answers`, `_prepare_ask_user_response`, dan `DELETE` harus membaca registri hidup dulu. `bot_policy.assert_can_decide_approval` tetap dipanggil di jalur hidup.
- `_follow` di `telegram_gateway.py`, `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- Desktop: `runResumeStream` (`apps/ui/src/lib/chat-store.ts`) mulai dari akumulator kosong. Lanjut dari `card_seq` diduga menghilangkan teks sebelum kartu sampai `done`. Kandidat: desktop memutar ulang dari 0 (frame kartu sudah diganti status). Cek `applySegmentEvent` di `lib/chat-segments.ts` dulu.
- UI menganggap `ask_user_question` frame terminal (`lib/chat-sse.ts`), jadi aliran boleh berhenti sesudah kartu tanpa reconnect.
- Run persisten menulis `run.events` ke store tiap 0,5 detik; penggantian frame kartu di memori tidak mengubah baris yang sudah tertulis.

## Catatan kerja

- Menjalankan suite dengan `unittest` langsung butuh env `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`), kalau tidak tes API gagal 403.
- `origin/main` sudah maju (`1ae76d6c`, #1094); belum di-merge.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
