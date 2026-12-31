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

## Buka batasan plugin (keputusan pemilik 2026-12-31 atas #1297)

Bertahap; izin tindakan tidak boleh melonggar. Jangan merge tanpa pemilik.

- **Tahap 1 (PR #1297): side chat, selesai.** Plugin dan skill pilihan berlaku di side chat, diperiksa terhadap percakapan induk; nama dicatat pada pesan pemilik di `side_chats.messages`. Side chat tidak punya menu `/`, coba lagi, atau ulang jawaban, jadi UI belum memakai catatan itu (chip menyusul bila composer side chat mendapat pemilih).
- **Tahap 2 (branch `plugin-incognito`, PR terpisah): incognito.** Skill dari plugin dimasukkan ke giliran seperti skill pilihan. Connector: telusuri dan tulis apa yang tersimpan di disk, usulkan jalan terkecil lewat `ask` SEBELUM menulis kode connector.
  - PR pertama (skill): plugin tanpa connector aktif berlaku di incognito. Plugin dengan connector masih ditolak; kodenya menunggu jawaban atas usul penyimpan kartu di memori.
- **Tahap 3:** agen eksternal, sesudah 37.4b digabung.

### Lingkungan uji

`services/agent/.venv/Scripts/python.exe -m unittest`, dengan variabel yang sama seperti `run_offline_tests.py` (tanpa itu gagal `host_not_allowed`): `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `WORKS_DB_PATH=:memory:`, `WORKS_DISABLE_LOCAL_ACCESS=1`, `AI_CONVERSATION_TREE=off`, `AI_CANARY_MODE=off`, `PYTHONUTF8=1`, `PYTHON_DOTENV_DISABLED=1`. `test_import_cycles` menolak modul baru yang menambah siklus.

