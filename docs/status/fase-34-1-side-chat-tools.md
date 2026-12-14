# Status Fase 34.1 🔒 — Tool Penuh di Side Chat (Backend, `KS-1` & `KS-4`)

**Status:** Siap tinjauan keamanan PR (branch `fase-34-1-side-chat-tools`, basis `origin/main` @ `8c6e016f`, item `#150`, **BELUM di-merge**).  
**Acuan arsitektur:** [docs/ARCHITECTURE.md](../ARCHITECTURE.md) §15 (`KS-1`, `KS-4`, `D-1`, `D-3` + `O-1`, `D-4`, `D-5`, `D-8`, `D-9`, `D-11`, §15.3.1, §15.4, §15.5 no. 8).  
**Konflik ownership:** Worker `33.9b` berjalan paralel pada berkas UI/desktop (`apps/ui/**`, `apps/desktop/**`, `THIRD_PARTY_NOTICES.md`, `docs/design/audit-fase-33.md`); Fase `34.1` menjaga **0 perubahan** pada daftar tersebut.

---

## 1. Ringkasan Implementasi

1. **Migrasi & Skema (`D-1`):**
   - [0083_pending_tool_calls_side_chat.sql](../../services/agent/store/migrations/0083_pending_tool_calls_side_chat.sql) membangun ulang `pending_tool_calls` (melepas constraint `UNIQUE(conversation_id)` tunggal, menambah `side_chat_id TEXT REFERENCES side_chats(id) ON DELETE CASCADE`, membuat dua partial unique index `pending_tool_calls_main_uniq` & `pending_tool_calls_side_uniq`, dan memulihkan trigger `pending_tool_calls_updated_at`) serta `pending_tool_call_receipts` (`message_id` nullable, `side_chat_id` FK cascade, `CHECK` saling eksklusif antara `message_id` dan `side_chat_id`).
   - Menambah kolom `side_chat_id TEXT` dan `label TEXT` serta indeks `checkpoints_side_idx` pada `checkpoints` (tanpa cascade delete saat tab dihapus agar rollback `D-8` tetap tersedia).
   - Catatan skema: `services/agent/store/schema.sql` merupakan baseline v1 yang dipanggil oleh `test_migration_upgrade.py:build_v1_database()`, sehingga DDL pasca-v1 berada di migrasi bernomor (`0083`) dan didokumentasikan pada [services/agent/docs/database.md](../../services/agent/docs/database.md).

2. **Tool Penuh, Identitas Side Chat, & Penulis Tunggal Server (`KS-1`, §15.3.1):**
   - [routers/chat_stream.py](../../services/agent/routers/chat_stream.py) dan [routers/chat_resume.py](../../services/agent/routers/chat_resume.py) menerima `side_chat_id`, memblokir kanal jarak jauh non-desktop (`403 not_available_remotely`, `D-11`), memverifikasi kepemilikan `side_chats.id` terhadap `conversation_id` (`404 side_chat_not_found`), dan menolak giliran ganda per `side_chat_id` (`409 side_chat_busy`).
   - [chat_pipeline/stream_response.py](../../services/agent/chat_pipeline/stream_response.py) berhenti memaksa `is_incognito = True` untuk `side_chat_mode` (incognito asli `requested_incognito` tetap dipertahankan), membuka daftar tool penuh sepadan main chat (termasuk `ask_user_question` dan `caps.tools()`), mewarisi mode kerja (`Ask`/`Plan`/`Auto`) dan `work_folder` induk, menghapus penghalang `side_redirect` / `needs_main_chat`, serta menggunakan `side_chat.append_message` (penulis tunggal server dalam anggaran JSON `524.288` karakter) tanpa menulis baris ke tabel `messages` induk.
   - [side_chat.py](../../services/agent/side_chat.py) dan [routers/side_chat.py](../../services/agent/routers/side_chat.py) memperbarui `SIDE_CHAT_INSTRUCTION` untuk pemakaian tool penuh + isolasi riwayat induk, menyederhanakan ringkasan `tool_activity` (`compact_tool_activity`) dengan tetap menjaga `name`, `kind`, `tool`, `summary`, `status`, dan `error_code`, serta menolak `PATCH .../messages` dari renderer dengan `409 side_chat_busy` saat Run atau pending card side chat aktif.

3. **Isolasi `Run`, Filter `pending_tool_calls`, & Inbox (`D-1`, `D-4`, `D-8`):**
   - [run_context.py](../../services/agent/run_context.py), [run_manager.py](../../services/agent/run_manager.py), [subagents.py](../../services/agent/subagents.py), dan [gemini_client.py](../../services/agent/gemini_client.py) melacak `side_chat_id` dan `is_side_chat` per `Run` serta mencegah `steer_inbox`, `active_for(conversation_id)`, dan status induk terganggu oleh side chat.
   - [store/rpc.py](../../services/agent/store/rpc.py), [pending_tool_calls.py](../../services/agent/pending_tool_calls.py), [store/chat_data.py](../../services/agent/store/chat_data.py), [store/activity.py](../../services/agent/store/activity.py), dan [pending_expiry.py](../../services/agent/pending_expiry.py) menyaring seluruh pembaca main chat dan kanal remote ke `side_chat_id IS NULL`. Kartu menunggu/kedaluwarsa side chat hanya ditulis ke `side_chats.messages` dan receipt berkolom `side_chat_id` tanpa mutasi `messages` maupun `ai_status` induk.
   - [routers/inbox.py](../../services/agent/routers/inbox.py) menampilkan kartu menunggu/selesai milik side chat dengan judul `"<judul percakapan> · side: <judul tab>"` dan menyertakan `side_chat_id` pada item, tautan, serta payload keputusan (`allow`, `deny`, `ask_user_question`).
   - Session grants (`permissions._session_grants`) di-key oleh `conversation_id` induk (`D-4`), sehingga `"Allow for this session"` berlaku lintas main chat dan semua tab side chat induk.
   - Penghapusan tab (`DELETE /api/conversations/{id}/side-chats/{sid}`, `D-8`) memanggil `run_manager.manager.stop_side_chat(side_chat_id)`, mengaudit kartu pending yang dibatalkan sebagai `tier='write', decision='denied'`, menghapus baris `pending_tool_calls` (cascade), dan menjaga `checkpoints` berlabel `"side chat"` untuk rollback di daftar induk.

4. **Penjaga Folder Sibuk `KS-4` (`D-5`) & Mode Plan Per-Run (`D-3` + `O-1`):**
   - `run_manager.main_busy_in_folder(folder)` menghitung hanya Run non-side yang masih hidup (termasuk saat `stop_requested`).
   - `tools_local.side_chat_busy_folder_guard(tool, args)` dijalankan pada pemanggilan langsung ([tools_local.py](../../services/agent/tools_local.py), [chat_pipeline/helpers.py](../../services/agent/chat_pipeline/helpers.py)) maupun saat eksekusi ulang pasca-izin (`_execute_approved`), menolak tool tulis & shell dengan `main_chat_busy_folder`, tetap mengizinkan tool baca serta `ask_user_question`, dan bersifat satu arah (`D-5`).
   - [tools_plan.py](../../services/agent/tools_plan.py) dan [chat_pipeline/resume_response.py](../../services/agent/chat_pipeline/resume_response.py) menjalankan rencana yang disetujui side chat pada `Run` tersebut saja (dan resume lanjutannya bila ada izin di tengah eksekusi rencana) tanpa mengubah kolom `mode` percakapan induk.

5. **Audit, Checkpoint, Memori Latar, & `untrusted_source` (`D-9`, `D-11`):**
   - [store/checkpoints.py](../../services/agent/store/checkpoints.py) dan [rollback.py](../../services/agent/rollback.py) menyimpan dan memaparkan label `"side chat"` pada daftar rollback induk.
   - [learning.py](../../services/agent/learning.py) dan [learning_turn.py](../../services/agent/learning_turn.py) mengizinkan belajar memori latar dan auto-extract memori untuk side chat non-incognito (`D-9`), menjaga pengecualian incognito asli, dan menegakkan gerbang `learning.untrusted_source` lintas fase awal & resume (termasuk propagasi `tainted_by` pada trace pra-jeda + pasca-resume).

---

## 2. Daftar Berkas yang Diubah / Ditambah

- Migrasi & tes baru:
  - `services/agent/store/migrations/0083_pending_tool_calls_side_chat.sql`
  - `services/agent/test_fase_34_1_side_chat_tools.py`
  - `docs/status/fase-34-1-side-chat-tools.md`
- Backend & runtime:
  - `services/agent/channels.py`
  - `services/agent/chat_pipeline/helpers.py`
  - `services/agent/chat_pipeline/resume_response.py`
  - `services/agent/chat_pipeline/stream_response.py`
  - `services/agent/gemini_client.py`
  - `services/agent/learning.py`
  - `services/agent/learning_turn.py`
  - `services/agent/pending_expiry.py`
  - `services/agent/pending_tool_calls.py`
  - `services/agent/rollback.py`
  - `services/agent/routers/chat_resume.py`
  - `services/agent/routers/chat_stream.py`
  - `services/agent/routers/inbox.py`
  - `services/agent/routers/side_chat.py`
  - `services/agent/run_context.py`
  - `services/agent/run_manager.py`
  - `services/agent/side_chat.py`
  - `services/agent/store/activity.py`
  - `services/agent/store/chat_data.py`
  - `services/agent/store/checkpoints.py`
  - `services/agent/store/rpc.py`
  - `services/agent/subagents.py`
  - `services/agent/tools_local.py`
  - `services/agent/tools_plan.py`
- Tes & dokumentasi:
  - `services/agent/test_learning_pipeline_21_5.py`
  - `services/agent/test_route_inventory.py`
  - `services/agent/test_side_chat.py`
  - `services/agent/docs/api-endpoints.md`
  - `services/agent/docs/database.md`
  - `services/agent/docs/kode-galat.md`
  - `docs/PLAN.md`
  - `docs/design/rencana-fase-27-36.md`

*(Konfirmasi: `0` perubahan di `apps/ui/**`, `apps/desktop/**`, `THIRD_PARTY_NOTICES.md`, dan `docs/design/audit-fase-33.md`.)*

---

## 3. Audit Keamanan Diff Mandiri (`🔒`)

| Area Audit | Hasil Pemeriksaan | Lokasi Kunci |
|---|---|---|
| **IDOR lintas percakapan** | `side_chat_id` selalu divalidasi berpasangan dengan `conversation_id` melalui `side_chats` lookup (`get_tab(conversation_id, side_chat_id)`) pada `chat_stream`, `chat_resume`, `pending_tool_call_claim/replace/finalize`, dan `routers/side_chat.py`; mismatch mengembalikan `404 side_chat_not_found`. | [routers/chat_stream.py](../../services/agent/routers/chat_stream.py), [routers/chat_resume.py](../../services/agent/routers/chat_resume.py), [store/rpc.py](../../services/agent/store/rpc.py) |
| **Bypass kanal jarak jauh (`D-11`)** | Rute `/api/conversations/{id}/side-chats*` tidak ada di `remote_access.py` `ALLOWED`; parameter `side_chat_id` pada `chat/stream` dan `chat/ask-user-question` ditolak dengan `403 not_available_remotely` untuk semua kanal selain `desktop`/`web-remote`. | [remote_access.py](../../services/agent/remote_access.py), [routers/chat_stream.py](../../services/agent/routers/chat_stream.py), [routers/chat_resume.py](../../services/agent/routers/chat_resume.py) |
| **Isolasi kartu & kebocoran data (`D-1`)** | Seluruh query main chat dan kanal remote memfilter `side_chat_id IS NULL`. `pending_tool_call_receipts` memakai `message_id = NULL` + `side_chat_id = <sid>` sehingga `0` baris pernah disisipkan ke tabel `messages` induk dan `pending_expiry` tidak mengirim kartu side chat ke Telegram/WhatsApp. | [store/rpc.py](../../services/agent/store/rpc.py), [pending_tool_calls.py](../../services/agent/pending_tool_calls.py), [store/chat_data.py](../../services/agent/store/chat_data.py), [store/activity.py](../../services/agent/store/activity.py), [pending_expiry.py](../../services/agent/pending_expiry.py) |
| **Path traversal & `KS-4` (`D-5`)** | Penjagaan folder `main_busy_in_folder` memakai `audit.normalize` + `permissions._is_within` yang menyelesaikan path relatif terhadap `work_folder` percakapan dan turut membongkar pembungkus `outside_access` / `tool_gate` pada panggilan langsung maupun pasca-izin (`_execute_approved`). | [run_manager.py](../../services/agent/run_manager.py), [tools_local.py](../../services/agent/tools_local.py) |
| **SQL parameterization** | Semua query baru dan modifikasi (`pending_tool_calls`, `pending_tool_call_receipts`, `checkpoints`, `side_chats`, `routers/inbox.py`) memakai placeholder parameter `?` SQLite; tidak ada interpolasi input pengguna ke SQL. | [store/rpc.py](../../services/agent/store/rpc.py), [routers/inbox.py](../../services/agent/routers/inbox.py), [side_chat.py](../../services/agent/side_chat.py) |
| **Belajar memori & `untrusted_source` (`D-9`)** | `learning_turn.schedule` meneruskan gabungan trace tool (pra-jeda + pasca-resume) serta `tainted_by` ke `learning.untrusted_source` untuk gating usulan belajar & auto-extract memori; incognito asli (`incognito=True`) tetap dikecualikan. | [learning.py](../../services/agent/learning.py), [learning_turn.py](../../services/agent/learning_turn.py), [chat_pipeline/resume_response.py](../../services/agent/chat_pipeline/resume_response.py) |
| **Privasi log & integritas anggaran** | `test_logging_privacy.py` lulus (`7/7`). Penulis tunggal server menegakkan batas `524.288` karakter JSON di `side_chats.messages` sebelum menyimpan. | [side_chat.py](../../services/agent/side_chat.py), [test_logging_privacy.py](../../services/agent/test_logging_privacy.py) |

---

## 4. Hasil Verifikasi & Tes

Seluruh suite dijalankan lokal dengan `NO_PROXY=127.0.0.1,localhost`:

- **Suite Fase 34.1 baru (`run_offline_tests.py -k test_fase_34_1_side_chat_tools`):** `Ran 14 tests -> OK` (`failure=0, error=0, skip=0`).
- **Migrasi DB (`run_offline_tests.py -k test_migration_upgrade`):** `Ran 18 tests -> OK` (`failure=0, error=0, skip=0`).
- **Privasi Log (`run_offline_tests.py -k test_logging_privacy`):** `Ran 7 tests -> OK` (`failure=0, error=0, skip=0`).
- **Sinkronisasi Dokumen, Inventaris Rute, & Hygiene Repo:**
  - `test_docs_sync`: `4 tests -> OK`
  - `test_route_inventory`: `3 tests -> OK`
  - `test_repo_hygiene`: `9 tests -> OK`
- **Full Backend Offline Suite (4 shard, total 399 modul, 5.922 test):**
  - Shard `1/4`: `modul=100, test=1389, failure=0, error=0, skip=2 -> OK`
  - Shard `2/4`: `modul=100, test=1562, failure=0, error=0, skip=6 -> OK`
  - Shard `3/4`: `modul=100, test=1637, failure=0, error=0, skip=2 -> OK`
  - Shard `4/4`: `modul=99, test=1334, failure=0, error=0, skip=2 -> OK`
- **Cek tautan ICM (`links.py docs`):** 0 tautan rusak terkait dokumen Fase `34.1` setelah penulisan status ini (21 tautan rusak lama pra-ada berada di berkas arsip/desain lama).
