# 37.2 mesin Claude Code: serah terima (2026-12-23)

Sesi berhenti karena batas 2 kali compact. Cabang `fase-37-2-claude-engine`, belum ada PR. Rencana teknis: [rencana](../design/rencana-fase-37-2-claude-engine.md).

## Sudah ada
- `services/agent/test_claude_engine.py`, `services/agent/test_engine_sessions.py`: tes ditulis lebih dulu.
- `services/agent/cli_engine/testing/fake_claude.py`: klien tiruan di atas `fake_cli.py`.

Keduanya **merah**: `ImportError` (`cli_engine.claude` dan `store.engine_sessions` belum ada). Belum ada kode produksi.

## Belum ada
- Seluruh butir A sampai G di rencana.
- Tes untuk API dan penyambungan `chat_pipeline`, juga untuk Stop pada jalur chat.
- Fixture `cli_engine/testing/fixtures/claude_stream_hello.jsonl`, yang dibaca `test_recorded_real_cli_stream`. Isinya harus rekaman CLI asli, bebas data pribadi (butuh 1 panggilan nyata).

## Keputusan
- Koordinator memilih 2A: kolom `conversations.engine_id` dan `engine_model` disetujui.
- **Menunggu pemilik:** versi `claude-agent-sdk`. Versi pin ADR 0.2.202 diunggah 2026-12-22 (umur 1 hari saat dicek). **Jangan pasang versi apa pun** sebelum ada jawaban.

## Fakta yang sudah diperiksa
- CLI terpasang 2.1.357. `claude auth status` keluar 0 dan punya `loggedIn`; keluarannya berisi data pribadi, jangan dicatat.
- SDK 0.2.202 (MIT) menumpuk `env=` di atas `os.environ` (dibaca dari sumber sdist, tidak dipasang). `transport/agent_sdk.env_overrides` mengosongkan nama yang tidak diizinkan. Anggapan "kosong = tidak diset" untuk CLI **belum diuji**.
- Matinya tool bawaan lewat `tools=[]` **belum diuji** terhadap CLI asli.
- Panggilan model nyata terpakai: 0 dari 5. Tidak ada paket dipasang.

## Usul pemecahan
1. Migrasi, store, session_manager (A sampai C): `test_engine_sessions.py` hijau.
2. Adapter (F): `test_claude_engine.py` hijau, kecuali tes rekaman.
3. API dan `chat_pipeline` (D, E) beserta tesnya, lalu dokumen (G) dan PR.
4. Setelah versi paket diputuskan: pasang di venv worktree, pembungkus SDK asli (Job Object untuk PID CLI), uji env dan tool mati terhadap CLI asli, rekam fixture.
