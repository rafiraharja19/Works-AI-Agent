# Status: composer New chat (38.2m–38.2p)

- Status: 38.2m dan 38.2n merge (PR #1244, #1239); 38.2o, 38.2p belum

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-composer-new-chat.md](../design/rencana-composer-new-chat.md)
- **Mockup:** [mockup-composer-new-chat.html](../design/mockup-composer-new-chat.html)
- **Langkah berikut:** 38.2n 🔒 oleh worker, lalu 38.2m. 38.2o dan 38.2p menunggu 38.2.

## 38.2m (UI)

- **Branch:** `composer-new-chat`. 38.2n (#1239) sudah digabung; diuji dengan backend sungguhan.
- **Isi:** bentuk composer (radius 28, kontrol 36 px), New chat selalu terbuka, `composer-project-picker.tsx`, `pendingWorkFolder` per pane, `work_folder` pada giliran pertama.
- **Bukti:** Vitest terfokus, lint, typecheck, build lulus. Skrip `apps/desktop/test/38-2m-composer-interaksi.mjs`.
- **Folder Recent di luar Settings › Access:** saat dipilih, UI bertanya ke `folders/prepare`; bila perlu konfirmasi, folder ditambahkan lewat dialog Windows yang sama.
- **Langkah berikut:** persetujuan gambar oleh pemilik, lalu merge PR.

## 38.2n 🔒 (branch `folder-chat-baru`)

- Selesai: field `work_folder` pada `POST /api/chat/stream` (hanya percakapan baru, hanya desktop; diabaikan untuk incognito dan Bot) dan `GET /api/work-folders/recent`. PR menunggu persetujuan pemilik; jangan merge tanpa itu.
- Untuk 38.2m: folder di daftar terakhir yang hanya pernah dikonfirmasi lewat kartu Environment (tidak masuk Settings › Access) ditolak 403 `folder_confirmation_required`; UI menambahkannya lewat jalur Settings › Access yang ada lalu mengirim ulang.
- Uji: `services/agent/test_work_folder_new_chat.py`.

## 38.2o 🔒 (branch `plugin-pilihan`)

- Selesai (backend): field `plugins` (maks 3) pada `POST /api/chat/stream`, `PUT .../goal`, dan `POST /api/background`; rinciannya di `services/agent/docs/plugins.md`. PR menunggu persetujuan pemilik; jangan merge tanpa itu.
- Uji: `services/agent/test_plugin_choice.py`. Tanpa migrasi.
- Token (§7 rencana): perkiraan 4 karakter per token dari bingkai dan data contoh (2 skill, 5 nama tool per plugin): sekitar 220 token untuk 1 plugin, 460 untuk 3. Belum termasuk skema tool connector, yang hanya bertambah bila katalog MCP malas.
- Untuk 38.2p: backend menerima pilihan dari web remote pemilik; tabel keadaan di rencana §3 meredupkan pemilih Plugins di web remote.

## Serah terima 2026-12-31: buka batasan plugin (task_7ac108387c1d, dispatch ctx_d8634ac4965a)

Berhenti karena batas 3 compact. Belum ada kode yang diubah untuk tugas ini. PR #1297 `ci-ok` hijau pada `7d1c83f78`, MERGEABLE, origin/main 9 commit di depan.

### Tugas (keputusan pemilik 2026-12-31 atas #1297)

Buka batasan plugin di side chat, chat incognito, dan chat dengan agen eksternal. Bertahap; izin tindakan tidak boleh melonggar. Jangan merge.

- **Tahap 1, di PR #1297: side chat.** Buka plugin pilihan dan skill pilihan (`skills_unavailable_here`) di side chat non-incognito. Pilihan tercatat pada pesan side chat (`side_chats.messages`) supaya chip dan coba lagi bekerja. Lanjutan kartu di side chat tetap membawa connector. Pagar `main_chat_busy_folder` dan kebijakan Bot tetap berlaku. Side chat dari chat incognito mengikuti aturan incognito. Perbarui `services/agent/docs/plugins.md`, `skills.md`, `api-endpoints.md`, dan tabel keadaan rencana §3 (side chat dan incognito "ya"); ganti tes negatif lama dengan tes perilaku baru. Sesudah hijau: `worker_done` dengan SHA penuh.
- **Tahap 2, PR terpisah (branch `plugin-incognito`), sesudah tahap 1 dan menunggu pesan koordinator: incognito.** Skill dari plugin dimasukkan ke giliran dengan cara skill pilihan yang sudah boleh di incognito. Connector: telusuri dulu apa saja yang tersimpan di disk, lalu usulkan jalan terkecil lewat `ask` SEBELUM menulis kode connector: hanya connector pilihan, selalu berkartu, argumen dan hasil tidak ditulis ke disk (atau dihapus saat giliran selesai dan saat mulai ulang), audit hanya nama tool. Bila perlu migrasi, sebutkan.
- **Tahap 3 bukan tugas ini:** agen eksternal, sesudah 37.4b digabung.

### Temuan untuk tahap 1

- `chat_pipeline/stream_response.py` (~715-808): penolakan `side_chat_mode` untuk plugin dan skill ada di sini; penolakan incognito tetap (tahap 2).
- **Jebakan:** `target = conversation if conversation_id or is_incognito else {...bot_id...}`. Side chat yang hanya mengirim `side_chat_of` tanpa `conversation_id` akan diperiksa sebagai chat baru, sehingga kebijakan Bot induk dan `opened_by_others` terlewati. Side chat harus selalu memakai `conversation` induk. Tulis tes negatif untuk ini.
- `tools_skills.prepare_plugins` menolak bila `conversation.get("engine_id")`; side chat memakai loop Works (`turn/prepare.py:119`), jadi penolakan itu harus dilewati untuk side chat.
- `turn/save.py:28-32` menyimpan pesan pengguna side chat tanpa `context_log`, dan `side_chat.py:_build_server_entry` hanya menyalin kunci tertentu: keduanya perlu diubah. `recorded_chosen` membaca `message["context_log"]`.
- Coba lagi: `regenerate_of`/`edit_of` ditolak untuk side chat, jadi periksa dulu cara UI (`apps/ui`) mengulang pesan side chat.
- Lanjutan kartu: `turn/resume_common.py:93-96` sudah mendeklarasikan ulang tool plugin dari state, termasuk untuk side chat; cukup dibuktikan dengan tes.
- Goal tetap tidak dipakai side chat (`not side_chat_mode`).
- Tes negatif lama: `test_plugin_choice.py` (`test_side_chat_incognito_and_external_engine_have_no_plugin_choice`), dan padanannya di `test_skill_choice.py`.

### Lingkungan uji

Python `services/agent/.venv/Scripts/python.exe -m unittest`, dengan variabel yang sama seperti `run_offline_tests.py` (tanpa itu gagal `host_not_allowed`): `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `WORKS_DB_PATH=:memory:`, `WORKS_DISABLE_LOCAL_ACCESS=1`, `AI_CONVERSATION_TREE=off`, `AI_CANARY_MODE=off`, `PYTHONUTF8=1`, `PYTHON_DOTENV_DISABLED=1`. `test_import_cycles` menolak modul baru yang menambah siklus.

