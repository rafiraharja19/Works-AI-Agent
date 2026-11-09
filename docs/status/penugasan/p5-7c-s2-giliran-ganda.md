# 14b 5.7c S2 Penjaga giliran ganda (409 conversation_busy)

- Nama sesi: `p5-7c-s2-busy`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium (dokumen desain menyarankan high; effort sesi tidak boleh melebihi main chat)
- Konteks: fresh
- Branch: `fase-14b-p5-7c-s2-busy`
- Batch: 4B lajur S (irisan S2 dari 5.7b; paralel dengan S1)
- PR: (belum)

## Brief

Kerjakan irisan **S2** dari `docs/design/rencana-5-7b-bg-giliran.md` (PR 346). Bila PR itu belum merge, baca berkasnya dari branch `origin/fase-14b-p5-7b-desain-bg-giliran`. Baca bagian "Keputusan pemilik" (butir 4), §2 butir 4 (belum ada penjaga backend; rujukan `routers/conversations.py:189`, `:354` memakai `active_for`), dan baris S2 di tabel irisan.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`. Petakan dulu semua pemanggil jalur chat (UI, Telegram, WhatsApp, jadwal, resume) dengan `graphify query` / `zvec_grep_search`.

**Isi:**
- `POST /api/chat/stream` (dan jalur resume bila relevan) menolak dengan 409 `conversation_busy` bila `manager.active_for(conversation_id)` menemukan Run hidup untuk percakapan tersimpan.
- Incognito dan side chat tidak dijaga.
- Pesan galat harus jelas untuk UI.
- Kanal Telegram, WhatsApp, dan tugas terjadwal tidak boleh rusak. Bila sebuah kanal memang sengaja mengirim giliran kedua di percakapan yang sama (mis. antrean), **berhenti dan lapor**; jangan ubah perilaku kanal.

**Berkas:** `services/agent/chat_pipeline/stream_response.py` (`_prepare_chat_stream`) atau `services/agent/routers/chat_stream.py`, dokumen endpoint API, dan tes baru. S1 berjalan paralel di `background.py`/`routers/background.py`; jangan sentuh berkas itu.

**Uji:**
- Giliran kedua ditolak saat Run hidup, dan diterima sesudah Run selesai.
- Tes kanal (Telegram/WhatsApp/jadwal) hijau.
- `test_docs_sync` OK.
- `run_offline_tests.py` 0 gagal. Venv: `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`. Tes memakai `WORKS_DATA_DIR` sementara.

**Titik berhenti:** kanal yang bergantung pada giliran ganda; butuh migrasi; harus menyentuh berkas S1; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh DB nyata.
- Stage path eksplisit. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (peta pemanggil, uji + angka, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, peta pemanggil, angka uji.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B. Pemilik memilih varian B "Run in background" (mockup PR 345, desain 5.7b PR 346). Setelah giliran dilepas ke latar, composer terbuka lagi, padahal backend belum menolak giliran kedua di percakapan yang sama. Keputusan pemilik: pesan baru selagi giliran berjalan di latar ditolak dengan 409 `conversation_busy`. Paralel: S1 (adopsi backend). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
PR 347 merge (a9aad2ac), CI hijau. Risiko untuk S3: pesan yang dikirim tepat setelah Stop bisa kena 409 bila Run lama belum selesai.
