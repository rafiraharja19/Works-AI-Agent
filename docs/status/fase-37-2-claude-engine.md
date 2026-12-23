# 37.2 mesin Claude Code: serah terima sesi 1 ke sesi 2 (2026-12-23)

Cabang `fase-37-2-claude-engine`, belum ada PR (PR dibuka sesi 2). Rencana teknis: [rencana](../design/rencana-fase-37-2-claude-engine.md).

## Selesai (A sampai E)
- A `05559dbb`: migrasi `0091_cli_engine_sessions.sql` (0091 belum dipakai di `main`, `fase-35-5b-bot-items`, `fase-35-7b-access-alerts` saat dicek).
- B `06eff840`: `store/engine_sessions.py`.
- C `2532320d`: `session_manager` menyimpan id resume di SQLite; `session_not_found` menghapusnya.
- D `cbe8b582`: `GET/PUT /api/conversations/{id}/engine`.
- E `bd252a26`: `chat_pipeline/engine_turn.py` dan penyambungannya di `stream_response.py`; tes `test_engine_turn.py` (termasuk Stop di jalur chat) dengan `FakeEngine`.

Semua memakai mesin tiruan. Tidak ada paket dipasang, tidak ada panggilan model nyata. Registry tetap kosong dan mesin mati bawaan.

## Sisa (sesi 2)
- F: `cli_engine/claude.py` dan pembungkus SDK asli (Job Object untuk PID CLI). `test_claude_engine.py` masih **merah** (`ImportError`), itu yang diharapkan.
- Fixture `cli_engine/testing/fixtures/claude_stream_hello.jsonl`, dibaca `test_recorded_real_cli_stream`: rekaman CLI asli bebas data pribadi (butuh 1 panggilan nyata).
- G: ADR, ARCHITECTURE bila perlu, `docs/PROVENANCE.md`, `THIRD_PARTY_NOTICES`.
- PR.

## Keputusan
- Koordinator memilih 2A: kolom `conversations.engine_id` dan `engine_model` (sudah dicatat di ADR).
- **Pemilik memilih `claude-agent-sdk==0.2.190` (23 Des 2026), menggantikan pin 0.2.202 di ADR.** Sesi 2: pasang versi ini di venv worktree, betulkan pin di ADR, dan ulangi pengujian spike pada versi ini.

## Perilaku E yang perlu diketahui
- Id mesin adapter harus `claude-code`: `engine_turn.USAGE_ENGINES` memetakannya ke `claude_code`, karena `usage_calls.engine` punya CHECK `('works','claude_code','codex')`. Mesin di luar peta tidak dicatat.
- Giliran mesin belum punya penangan izin (`handler=None`): permintaan izin apa pun menghentikan giliran. Aman selama F memakai `tools=[]` tanpa MCP.
- Yang tidak dibawa ke mesin: riwayat Works, instruksi bot, goal, dan blok prompt lain. Mesin hanya menerima pesan pengguna.
- Sesudah jawaban tersimpan, langkah latar tetap memakai model Works (judul, ringkasan, belajar, catatan Explain, hakim goal).
- Lanjutan kartu dari giliran Works yang sudah terjeda sebelum mesin dipilih tetap berjalan di loop Works.
- Side chat dan incognito tetap loop Works. Edit dan regenerate mengirim ulang ke sesi CLI yang sama.

## Fakta yang sudah diperiksa
- CLI terpasang 2.1.357. `claude auth status` keluar 0 dan punya `loggedIn`; keluarannya berisi data pribadi, jangan dicatat.
- SDK 0.2.202 (MIT) menumpuk `env=` di atas `os.environ` (dibaca dari sumber sdist, tidak dipasang; periksa ulang di 0.2.190). `transport/agent_sdk.env_overrides` mengosongkan nama yang tidak diizinkan. Anggapan "kosong = tidak diset" untuk CLI **belum diuji**.
- Matinya tool bawaan lewat `tools=[]` **belum diuji** terhadap CLI asli.
- Panggilan model nyata terpakai: 0 dari 5.
