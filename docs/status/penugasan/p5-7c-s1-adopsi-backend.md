# 14b 5.7c S1 Backend adopsi giliran ke latar

- Nama sesi: `p5-7c-s1-adopsi`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7c-s1-adopsi`
- Batch: 4B lajur S (irisan S1 dari 5.7b; paralel dengan S2)
- PR: (belum)

## Brief

Kerjakan irisan **S1** dari `docs/design/rencana-5-7b-bg-giliran.md` (PR 346). Bila PR itu belum merge, baca berkasnya dari branch `origin/fase-14b-p5-7b-desain-bg-giliran`. Baca bagian "Keputusan pemilik", §2 (peta alur), §3 Opsi A, §3A (uji), dan baris S1 di tabel irisan.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`.

**Isi:**
- Tambah `background.adopt(task_id, conversation_id)` dan rute `POST /api/background/adopt`. Pakai ulang `_create`/`_watch`/`_finish` yang sudah ada.
- Validasi, masing-masing dengan respons berikut:

  | Kondisi | Respons |
  |---|---|
  | Run tidak ada | 404 |
  | Run sudah diadopsi | 409 `already_background` |
  | Run sudah selesai | 409 `not_running` |
  | Slot penuh (`MAX_ACTIVE` = 3, dibagi dengan `/bg` dan delegasi) | 409 `too_many_active` |
  | Incognito atau side chat | ditolak |

- Syarat sah: Run hidup ber-kind `chat`/`resume`, persisten, dan percakapannya cocok.
- Baris tugas memakai kind `bg` (tanpa migrasi), `source_conversation_id` = `conversation_id`, dan `task_id` = id Run. Judulnya diambil dari pesan pengguna terakhir (disamarkan).
- Sambung otomatis (`findLiveChatTask`/`reattachLiveTask`) tidak diubah.

**Berkas:** `services/agent/background.py`, `services/agent/routers/background.py`, `services/agent/docs/api-endpoints.md` (atau `docs/api-endpoints.md`, mana yang ada), `test_route_inventory.py`, `test_background.py`. S2 berjalan paralel di `chat_pipeline/stream_response.py`/`routers/chat_stream.py`; jangan sentuh berkas itu.

**Uji:**
- Semua kasus §3A hijau: adopsi, 404/409, incognito/side chat ditolak, `MAX_ACTIVE`, cancel menyimpan parsial, `needs_approval`, restart → `failed`.
- `test_docs_sync` OK.
- `run_offline_tests.py` 0 gagal. Venv: `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`. Tes memakai `WORKS_DATA_DIR` sementara.

**Titik berhenti:** butuh migrasi; harus menyentuh berkas S2; keputusan perilaku yang tidak diatur dokumen; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh DB nyata.
- Stage path eksplisit. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B. Pemilik memilih varian B "Run in background" (mockup PR 345): memindah giliran yang sedang berjalan ke latar. Desainnya ada di 5.7b (PR 346). Keputusan pemilik: Opsi A; slot 3 dibagi; kind `bg` tanpa migrasi; buka ulang menyambung otomatis; pesan baru ditolak 409 `conversation_busy` (itu bagian S2). Urutan irisan: S1 dan S2 paralel, lalu S3 (UI store), S4 (menu, PR 344), S5 (dokumen). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
PR 348 merge (ccae64b1), CI hijau.
