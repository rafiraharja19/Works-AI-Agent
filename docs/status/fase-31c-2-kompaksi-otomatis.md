# Status: 31c.2 kompaksi otomatis

- Selesai: backend (`services/agent/chat_pipeline/auto_compact.py`, dipanggil dari `stream_response.py`), catatan satu baris di jawaban (`ContextNote`), dokumen.
- Tes: `services/agent/test_auto_compaction.py`, `apps/ui/src/lib/chat-store-context-note.test.tsx`, Electron `apps/desktop/test/31c-2-kompaksi-interaksi.mjs` (model palsu, data sementara).
- Screenshot: `docs/design/screenshots/31c-2/` (terang/gelap 1280 px, berhasil/gagal). Menunggu persetujuan pemilik sebelum merge.
- Belum diperiksa: model nyata; dua galat `test_claude_engine` di mesin lokal karena `claude-agent-sdk` belum terpasang di venv (diserahkan ke CI).
- Berikutnya: 31c.3 (lapisan prompt).
