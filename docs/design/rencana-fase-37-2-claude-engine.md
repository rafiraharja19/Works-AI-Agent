# Rencana 37.2: mesin Claude Code untuk chat

Status dan cara melanjutkan: [status](../status/fase-37-2-claude-engine.md). Keputusan dasar: [adr-cli-di-chat.md](adr-cli-di-chat.md). Belum ada kode produksi; yang ada baru tes (merah) dan klien tiruan.

## A. Migrasi `0090_cli_engine_sessions.sql`
Keputusan koordinator (B): nomor 0090; PR #1083 (ditahan pemilik) pindah ke 0091 saat dilanjutkan.
- `ALTER TABLE conversations ADD COLUMN engine_id TEXT` dan `engine_model TEXT`. NULL berarti loop Works (keputusan koordinator 2A; catat di ADR).
- Tabel `conversation_engine_sessions` persis seperti ADR: `conversation_id` (FK `conversations`, `ON DELETE CASCADE`), `engine`, `session_id`, `work_folder`, `engine_version`, `last_message_id`, `created_at`, `last_used_at`; PK `(conversation_id, engine)`.
- Tambah baris di `services/agent/docs/database.md`.

## B. `store/engine_sessions.py`
`load(conv, engine, work_folder)` hanya bila folder sama dan `last_used_at` ≤ 30 hari. `save` lewat `INSERT ... SELECT ... WHERE EXISTS(conversations) ON CONFLICT DO UPDATE` (`created_at` diganti bila `session_id` berubah). `forget`, `mark_seen`.

## C. `cli_engine/session_manager.py`
Ganti kamus `_resume` di memori dengan store di atas; `engine_version = getattr(session, "engine_version", None)`; galat `session_not_found` memanggil `forget`. `setUp` di `testing/contract.py` harus menyisipkan baris percakapan yang dipakainya (`c1`, `manual`, `plan`, `auto`).

## D. API
`GET/PUT /api/conversations/{id}/engine` dengan `{engine, model}`; `null` mengosongkan keduanya. Mesin harus `registry.is_enabled` (400 `engine_unavailable`); validasi model seperti `routers/engines.py`; 409 bila run aktif (`run_manager.active_for`); `audit.record` seperti rute model. Perbarui `services/agent/docs/api-endpoints.md`. `get_or_create_conversation` harus ikut memilih `engine_id, engine_model`.

## E. `chat_pipeline/engine_turn.py`
- `engine_id = None if (incognito or side_chat_mode) else conversation.get("engine_id")`; route diganti `task_kind="TEXT"`, `model=engine_model or engine_id`; cabang engine diperiksa sebelum `IMAGE_GEN`; blok `steer_unused` ikut; `allow_action_artifact=False`.
- Tolak giliran bukan dari pemilik dan tolak lampiran, dengan galat yang jelas.
- Alirkan `sessions.run_turn` dalam `aclosing`; `to_frames(event, finalizer.activity)`; frame token lewat `finalizer.iter_accept_text`; galat menjadi `HTTPException(503, {code, message})`.
- Catat `usage_calls` (engine `claude_code`, biaya `None`); `mark_seen` setelah balasan tersimpan.
- `cwd` = `chat_data.get_work_folder` atau `db.data_dir()/"engine-workspace"`; `mode` = `run_context.current().work_mode` atau `work_mode.get`.
- Pesan galat (Inggris). `not_signed_in`: "Claude Code is not signed in. Run `claude auth login` in a terminal, then send the message again." Kode lain: `quota_exhausted`, `engine_disabled`, `not_installed`, `version_too_old`, `busy`, `provider_error`.
- Batas yang diketahui (tandai `shortcut:`): edit/regenerate pohon mengirim ulang ke sesi CLI yang sama; riwayat Works tidak diserahterimakan; side chat tetap loop Works.

## F. `cli_engine/claude.py`
Antarmuka yang diharapkan sudah tertulis di `test_claude_engine.py`: `ClaudeEngine(client_factory, find=, run=)`, `build_options(spec)`, `classify_error(error, status, text)`, `Translator().feed(message)`, `from_stream_json(dict)`.
- id `claude-code`, `min_version` 2.1.355, kapabilitas `permission_callback`, `resume`, `interrupt`.
- `client_factory(spec, options, can_use_tool)` seperti di `testing/fake_claude.py`. Pembungkus SDK asli ditulis setelah versi paket diputuskan; registry tetap kosong.
- Opsi: `tools=[]`, `strict_mcp_config=True`, `setting_sources=["user","project","local"]`, preset `claude_code` + append, `include_partial_messages`, `env=env_overrides(auth_env.child_env())`, `permission_mode` tidak pernah bypass.
- Gagal tertutup: pesan `init` wajib ada, dan tool apa pun di luar `mcp__works__*` menghentikan sesi (`builtin_tools_present`).
- Galat: porting logika `claude-auth-error-classification.ts` milik Orca (commit 89eeb2ef, MIT, "Copyright (c) 2026 Lovecast Inc."); wajib catat di `docs/PROVENANCE.md` dan `THIRD_PARTY_NOTICES`.
- `detect`: `--version`, lalu `claude auth status`; hanya baca `loggedIn`, stdout tidak pernah dicatat.

## G. Dokumen
ADR (kolom 2A, status dependensi), ARCHITECTURE bila perlu, PROVENANCE, THIRD_PARTY_NOTICES.
