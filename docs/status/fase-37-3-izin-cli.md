# 37.3 izin satu pintu mesin CLI: serah terima sesi 2b-1 (2026-12-23)

- Status: sesi 2b-1 selesai (kartu izin hidup, backend dan jalur jawab desktop). Berikutnya sesi 2b-2 (Telegram, WhatsApp, email).
- Cabang: `fase-37-3-izin-cli`. PR belum dibuka.
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Panggilan model nyata: 0 dari 8
- Self-taint `cli_engine`: disetujui koordinator, dikerjakan di sesi 3, belum ada kodenya.
- Tool bawaan Claude tetap mati: perilaku untuk pemilik belum berubah. Kartu baru dibuktikan dengan mesin tiruan, belum diuji di aplikasi atau UI nyata.

## Yang sudah ada

- `tools_local.gate_request` hanya memutuskan; `request_approval` menulis audit dan mengeksekusi; `build_approval` membuat kartu. Urutan gerbang dan isi audit tool Works tidak berubah.
- `cli_engine.permissions.make_handler(cwd, ask)`: pemetaan alat CLI ke tool Works, larangan, audit, kartu lewat `ask`, kedaluwarsa, pemeriksaan ulang sesudah jawaban.
- `SessionManager._permission` memakai `handler.timeout_seconds()` bila ada (batas kartu + 60 detik).
- Tes: `services/agent/test_cli_permissions.py`.

## Kartu hidup (sesi 2b-1)

- `cli_engine/live_cards.py`: registri memori, tanpa baris `pending_tool_calls`. Mati bersama proses; replay sesudah restart tidak menampilkan kartu. `ask` dipasang di `chat_pipeline/engine_turn.py`.
- `run_manager`: aliran berhenti sesudah frame kartu, run tetap hidup. Kartu yang dijawab diganti frame `card_closed` (memori dan store).
- Jawaban: `POST /api/chat/ask-user-response` mengalirkan run yang sama dari 0; `DELETE /api/pending-tool-calls/{id}` = tolak dan hentikan. UI tidak diubah: diputar dari 0, teks sebelum kartu ikut.
- Kanal yang mendapat kartu: desktop dan Web Remote (`live_cards.CHANNELS`). Kanal lain = tolak.
- "Always allow" tidak muncul: rute aturan menjawab 404 untuk id `live-`.
- Hard Stop menghentikan run berkartu hanya bila run itu boleh bertindak tanpa kartu (K-14). Run Manual dengan kartu terbuka tetap menunggu.
- Tes: `services/agent/test_cli_cards.py`.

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

1. Sesi 2b-2: Telegram, WhatsApp, email. Lihat catatan di bawah.
2. Sesi 3: Full access, Hard Stop, self-taint.
3. Butir 4, 5, 7: `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash; ADR, `docs/security-model.md`, PR, `ci-ok`. Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.

## Catatan untuk sesi 2b-2

- Tambahkan kanal ke `live_cards.CHANNELS` hanya sesudah jalur jawabnya membaca registri hidup: `ChannelLayer.pending_approval` dan `answer_approval`.
- `_follow` di `telegram_gateway.py`, `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.

## Belum diuji atau belum ditangani

- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup; UI mengandalkan `reattachLiveTask`.
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.
- `ai_status` sidebar tidak menjadi menunggu input untuk kartu hidup.
- Opsi yang tidak ditawarkan = tolak dan hentikan (bukan 422 seperti kartu biasa).

## Catatan kerja

- Menjalankan suite dengan `unittest` langsung butuh env `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`), kalau tidak tes API gagal 403.
- `test_claude_engine.SdkClientTests` (2 tes) error di venv worktree ini: `claude_agent_sdk` tidak terpasang.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
