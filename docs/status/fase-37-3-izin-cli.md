# 37.3 izin satu pintu mesin CLI: serah terima sesi 2 (2026-12-23)

- Status: berjalan, sesi 2 berhenti karena batas 2 kali compact
- Cabang: `fase-37-3-izin-cli`, dasar `c0e1dc2e`
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Kode: **belum ada yang diubah**. Tes belum ditulis atau dijalankan. PR belum dibuka. Sesi 2 hanya membaca kode.
- Panggilan model nyata: 0 dari 8
- Self-taint `cli_engine`: disetujui koordinator, sudah dicatat di rencana dan ADR 31d, dikerjakan di sesi 3

## Sisa

1. Butir 1, 2, 6 (jatah sesi 2, utuh): penangan izin, kartu hidup, audit. Usul dipecah dua sesi: (a) penangan, gerbang, matriks, audit; (b) kartu hidup (desktop, Telegram, kedaluwarsa, Stop, restart, jawaban ganda, percakapan lain, `DELETE`) dan pastikan tidak ada "Always allow".
2. Butir 3: Full access dan Hard Stop. Di (a) dan (b) penangan menolak di Full access.
3. Butir 4, 5, 7: `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash; ADR, `docs/security-model.md`, PR, `ci-ok`.

Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.

## Beda kode terhadap rancangan (dari membaca, belum diuji)

Untuk penangan:

- CLI tiruan tidak mengirim `name`/`input` di permintaan izin (`cli_engine/testing/fake_engine.py`, `fake_claude.py`). Input hilang = tolak. Tes butuh event buatan atau tiruan yang lebih lengkap.
- Claude memakai `file_path`, bukan `path`, untuk Read/Edit/Write. Penangan harus memetakannya.
- Folder kerja bawaan `engine-workspace` berada di dalam `db.data_dir()`, yaitu awalan terlarang `permissions.forbidden_prefixes()`. Batas folder harus memperlakukan `cwd` sesi secara sengaja.
- `audit_event` memakai `TIERS[tool]`: nama tool harus kunci `TIERS`; gagal tulis mengembalikan `False`.
- `approval_choice` memetakan jawaban asing ke "deny". Penangan harus membedakannya: opsi tak ditawarkan = tolak **dan hentikan**.
- `SessionManager._permission` masih memakai `limits.permission_seconds`; perlu `getattr(handler, "timeout_seconds", ...)`.

Untuk kartu hidup:

- `task_id == run.id` gagal pada run lanjutan (mewarisi `task_id`). Cari run lewat `run.context is run_context.current()`.
- Tanpa baris DB: `ChannelLayer.pending_approval` (Telegram, WhatsApp), `validate_answers`, `_prepare_ask_user_response`, dan `DELETE` harus membaca registri hidup dulu. `bot_policy.assert_can_decide_approval` tetap dipanggil di jalur hidup.
- `_follow` di `telegram_gateway.py`, `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- Desktop: `runResumeStream` (`apps/ui/src/lib/chat-store.ts`) mulai dari akumulator kosong. Lanjut dari `card_seq` diduga menghilangkan teks sebelum kartu sampai `done`. Kandidat: desktop memutar ulang dari 0 (frame kartu sudah diganti status). Cek `applySegmentEvent` di `lib/chat-segments.ts` dulu.
- UI menganggap `ask_user_question` frame terminal (`lib/chat-sse.ts`), jadi aliran boleh berhenti sesudah kartu tanpa reconnect.
- Run persisten menulis `run.events` ke store tiap 0,5 detik; penggantian frame kartu di memori tidak mengubah baris yang sudah tertulis.

## Catatan kerja

- Tes ditulis lebih dulu; suite: contract, permissions, approval_policy, work_mode, full_access, engine, bot_policy, run_manager, telegram.
- `origin/main` sudah maju (`1ae76d6c`, dokumen kontrak squash, #1094); belum di-merge.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
