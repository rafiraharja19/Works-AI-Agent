# Daftar endpoint backend

Dokumentasi interaktif (`/docs`, `/redoc`, `/openapi.json`) mati di produksi secara bawaan (env `ENABLE_API_DOCS`, Phase 281); inventaris rute di bawah tetap berlaku. Sumber kebenaran: kode (`routers/*`, `memory_routes.py`). Test `test_docs_sync.py` memastikan setiap rute aplikasi (kecuali dokumentasi
otomatis FastAPI `/docs`, `/redoc`, `/openapi.json`) tercatat di sini sebagai `METHOD /path`. Perubahan endpoint → perbarui tabel ini
dan [error-handling.md](error-handling.md).

Semua endpoint di bawah memakai `Authorization: Bearer <WORKS_API_TOKEN>` (token sesi lokal; lihat `local_access.py`) kecuali ditandai publik. `Host` harus loopback dan `Origin` (bila ada) harus terdaftar, jika tidak 403; tanpa token 401 (503 bila token belum dikonfigurasi). Batas body: unggahan chat
`MAX_UPLOAD_REQUEST_MB` (30 MB), endpoint lain `MAX_JSON_BODY_MB` (10 MB) → 413 `request_too_large`. Tidak ada batas panjang pesan (K3).

| Endpoint | Auth | Fungsi | Galat yang mungkin (selain 413 body besar) |
|---|---|---|---|
| `GET /` | Bearer | Penanda layanan hidup | — |
| `GET /health` | publik | Status (`healthy`, atau `blocked` + `code: db_newer` bila DB dibuat versi Works yang lebih baru, atau `code: db_corrupt` + daftar `backups` bila berkas DB rusak: mode terkunci, rute lain 503; `/api/recovery*` tetap hidup di `db_corrupt`) + commit deploy (`RENDER_GIT_COMMIT`) + `features.deep_research` boolean (flag saja, bukan readiness DB) + mode tanda tangan URI berkas `file_uri_signing` (`off`/`compat`/`enforced`, Phase 284) | — |
| `POST /api/chat/stream` | Bearer | Chat SSE (form-data: `message`, `files`, `file_url`, `file_references`, `conversation_id`, `incognito`, `history`, `repair_hint`; header `X-Response-Protocol`) | 400 (pesan/berkas/`file_references` salah atau tanda tangan referensi tidak sah, Phase 276), 401, 404 (percakapan bukan milik), 409 `conversation_busy` (percakapan tersimpan masih punya giliran hidup, mis. dilepas ke latar; incognito dan side chat tidak dijaga), 413, 422 (berkas belum terbaca), 429 (burst/kuota), 502 (unggah Gemini gagal) |
| `POST /api/chat/ask-user-response` | Bearer | Lanjutkan turn `ask_user_question` melalui RPC R02: klaim generation + attempt berpagar, finalisasi atomik atau receipt replay. Header opsional `X-Response-Protocol: 2` mengaktifkan segmen v2; tanpa header frame resume v1 tetap sama | 400 (state tidak valid), 401, 404, 409 (`resume_in_progress`/`pending_branch_changed`), 422 (`invalid_answer`: pilihan bukan `id`/label opsi kartu, jawaban lebih banyak dari pertanyaan, pilihan pada pertanyaan jawaban-bebas, `other_text` > 2.000 karakter; dicek sebelum klaim, kartu tetap utuh), 429 (kuota sebelum klaim), 503 (kapabilitas R02 tidak tersedia) |
| `POST /api/chat/action-response` | Bearer | Setujui/tolak operasi artifact `action`; idempoten per `(message_id, op_id)` lewat `action_decisions`; tiap keputusan baru dicatat di `audit_log` (tool `action:<resource>.<kind>`, tanpa isi payload); `payload_override` divalidasi | 400, 401, 404, 422 |
| `POST /api/reminders/quick-create` | Bearer | Buat pengingat cepat | 400, 401 |
| `POST /api/tts` | Bearer | Teks → audio; kuota harian `tts_calls` (Phase 284). Teks di atas 5.000 karakter dipotong pada akhir kalimat dan respons membawa header `X-TTS-Truncated: 1` (21.9-2) | 400, 401, 429, 502 |
| `POST /api/export/document` | Bearer | Markdown → PDF/DOCX (tanpa HTML mentah/gambar jarak jauh); PDF dirender di subproses | 401, 413 (konten terlalu panjang untuk PDF; DOCX masih boleh), 422 (body tidak valid), 502 (konversi gagal), 503 (+`Retry-After: 5`; slot PDF penuh), 504 (render PDF melewati batas waktu) |
| `POST /api/export/table` | Bearer | Tabel → XLSX | 401, 422 (body tidak valid), 502 |
| `GET /api/activity` | Bearer | Feed aktivitas terpadu (15.11): semua pekerjaan agent dengan enam status baku (`running`/`waiting`/`paused`/`done`/`failed`/`cancelled`) + `reason`, jendela 7 hari (yang berjalan/menunggu selalu ikut), terurut menunggu → berjalan → …; `?status=`, `?limit=` (1–200); respons `items`, `total`, `waiting_count`, `unread_count`; ringkasan disamarkan, proses latar tanpa teks perintah | 401, 422 |
| `POST /api/activity/read` | Bearer | Tandai baris selesai sebagai dibaca (`items`: `source` ∈ task/job_run/subagent_run/background_run/workflow_run/agent_run + `id`, maks 200); yang masih berjalan/menunggu tidak berubah; respons `changed` | 400 (kosong), 401, 422 |
| `GET /api/agent-runs` | Bearer | Daftar run agent coding eksternal terbaru (`?limit=` 1–200): status, judul, ringkasan, repo, cabang/worktree, hasil penggabungan; tanpa hash prompt | 401, 422 |
| `GET /api/agent-runs/{run_id}/diff` | Bearer | Diff worktree run terhadap commit dasarnya: `files`, `sensitive`, `blocked` (sensitif atau terlindungi Works), `stat`, `patch` (dipotong 1 MB), `mergeable`. Penggabungan TIDAK punya endpoint: hanya lewat kartu persetujuan tool `coding_agent` | 401, 404, 409 (worktree tidak ada) |
| `POST /api/agent-runs/{run_id}/stop` | Bearer | Hentikan run agent coding yang berjalan (pemilik): dicatat `cancelled`, proses dibunuh, worktree dibiarkan | 401, 404, 409 (tidak berjalan) |
| `GET /api/vault` | Bearer | Daftar entri brankas browser (15.7-b): `name`, `domain`, waktu; TIDAK pernah nilai | 401 |
| `PUT /api/vault/{name}` | Bearer | Simpan atau ganti entri brankas (`domain` satu situs, `value` terenkripsi dengan master key; nilai tidak dikembalikan dan tidak masuk audit). Maks 50 entri | 400, 401, 422 |
| `DELETE /api/vault/{name}` | Bearer | Hapus entri brankas | 401, 404 |
| `GET /api/browser` | Bearer | Status browser Works (15.7-a): `enabled`, `sites` (daftar putih), `running`, `installed` (Edge/Chrome ada), `plugin_connected`, `port`, `mode` (`works`/`personal`), `profile_dir_name`, `personal_available`, `extension` (`not_used`/`unknown`/`connected`/`missing`), `extension_help`, `extension_token_set`, `session_sites` (situs yang diizinkan per percakapan lewat kartu, hanya nama) | 401 |
| `PUT /api/browser` | Bearer | Nyalakan/matikan browser (`enabled`, mati bawaan) dan atur `mode` (`works` = browser Works; `personal` = browser harian lewat Playwright Extension, tanpa menjalankan browser apa pun; ganti mode saat menyala menutup/menjalankan browser Works dan menyambung ulang server), `profile_dir_name` (folder profil browser harian, opsional) dan `sites` (satu situs per entri, tanpa wildcard, maks 50). Menyalakan menjalankan Edge/Chrome dengan profil terpisah dan menyambung ulang server MCP Playwright | 400, 401, 409 (`browser_not_found`, `browser_start_failed`), 422 | Perubahan yang sama bisa diminta agent lewat tool `browser_manage` (selalu kartu).
| `POST /api/browser/show` | Bearer | Tombol globe (3.8): munculkan jendela browser Works. Sesi belum ada = browser dijalankan dulu dengan pengaturan yang berlaku. Mengembalikan `{started, mode}` (`started` true bila baru dijalankan). Tidak menyalakan browser yang mati dan tidak menambah opsi | 401, 409 (`browser_disabled`, `browser_personal_mode`, `browser_not_found`, `browser_start_failed`), 502 (`browser_show_failed`) |
| `GET /api/browser/activity` | Bearer | Banner dan kartu rail "Browser activity" (14b 10.4). Query `conversation_id` opsional. Mengembalikan `{enabled, session: {active, origin, tabs, actions}, actions: [{time, origin, action}]}`; jejak dari `audit_log`, tanpa isi form atau query URL | 401 |
| `POST /api/browser/stop` | Bearer | Tombol Stop di banner: tutup browser, putus server MCP, tandai sesi berakhir (aksi berikutnya ditolak `browser_session_stopped`). Mengembalikan `{session}` | 401 |
| `PUT /api/browser/extension-token` | Bearer | Simpan token Playwright Extension (opsional) sebagai rahasia server (`mcp_env_<hash>` untuk `PLAYWRIGHT_MCP_EXTENSION_TOKEN`); nilai tidak pernah dikembalikan; server disambung ulang bila mode `personal` menyala. 409 `plugin_missing` bila plugin Playwright belum terpasang. Tidak ada di akses jarak jauh | 400 (`bad_token`), 401, 409, 422 |
| `DELETE /api/browser/extension-token` | Bearer | Cabut token yang tersimpan | 401, 404 |
| `GET /api/mcp-serve` | Bearer | Status server MCP read-only (15.8-a): `enabled`, `token_set`, `running`, `port`, `url`, `error`; tidak pernah token | 401 |
| `PUT /api/mcp-serve` | Bearer | Nyalakan/matikan server MCP (`enabled`; mati bawaan). Menyala hanya bila token sudah dibuat | 401, 409 (`token_required`), 422 |
| `POST /api/mcp-serve/token` | Bearer | Buat token baru (yang lama langsung tidak berlaku); token polos hanya ada di respons ini, yang disimpan hanya hash | 401 |
| `DELETE /api/mcp-serve/token` | Bearer | Hapus token (server berhenti) | 401 |
| `GET /api/execute-code` | Bearer | Status tool `execute_code` (15.8-c): `enabled` (mati bawaan), `docker_ready`, citra, batas waktu/memori, tool RPC yang boleh dipanggil dari kode | 401 |
| `PUT /api/execute-code` | Bearer | Nyalakan/matikan `execute_code` (`enabled`) | 401, 422 |
| `GET /api/recovery` | Bearer | Status pemulihan database (T16-19): `damaged`, daftar backup sehat, yang terbaru. Hidup juga di mode terkunci `db_corrupt` | 401 |
| `POST /api/recovery/restore` | Bearer | Pulihkan dari backup sehat terbaru (berkas rusak dipindah menjadi `works.db.korup-<tanggal>`, rahasia yang bisa diselamatkan dipasang ulang); hanya saat `db_corrupt`; backend harus dimulai ulang sesudahnya | 401, 409 |
| `GET /api/skill-sources` | Bearer | Daftar sumber skill yang dipercaya pemilik (15.8-d): `url`, `subdir`, `label`, hasil pemindaian terakhir (`last_*`) | 401 |
| `POST /api/skill-sources` | Bearer | Tambah sumber (`url` https tanpa kredensial/query, `subdir` opsional, `label` opsional; maks 20, tanpa duplikat). Tidak memindai | 400, 401, 422 |
| `DELETE /api/skill-sources/{source_id}` | Bearer | Hapus sumber (item katalog yang sudah masuk antrean tidak ikut terhapus) | 401, 404 |
| `POST /api/skill-sources/{source_id}/refresh` | Bearer | Pindai sumber lewat gerbang impor repo (clone tanpa hook, validasi, analisis statis, kuota) dan antrekan skill baru/berubah; tidak ada yang terpasang tanpa persetujuan di Katalog | 401, 404, 409 (`scan_failed`) |
| `GET /api/agent-import` | Bearer | Antrean teks impor dari agent lain (15.8-e): About me, Persona, memori (`?status=`, `?limit=`) | 401 |
| `POST /api/agent-import/scan` | Bearer | Baca folder OpenClaw/Hermes/Claude Code (`agent`, `path` opsional) dan antrekan teks aman; skill masuk antrean katalog. Rahasia dan teks injeksi dilewati; tidak ada yang berlaku sebelum disetujui | 400, 401, 404, 422, 429 |
| `POST /api/agent-import/{item_id}/approve` | Bearer | Terapkan item (teks pribadi ditambahkan di akhir dokumen; memori ditambah) | 401, 404, 409 (`already_decided`, `too_long`) |
| `POST /api/agent-import/{item_id}/reject` | Bearer | Tolak item | 401, 404, 409 |
| `DELETE /api/agent-import/{item_id}` | Bearer | Hapus item dari antrean | 401, 404 |
| `GET /api/plugin-commands` | Bearer | Slash command dari plugin terpasang (15.8-f): `plugin`, `name`, `command` (`/plugin:perintah`), `description`, `argument_hint` | 401 |
| `POST /api/plugin-commands/expand` | Bearer | Perluas `text` (`/plugin:perintah argumen`) menjadi prompt; `{expanded: false}` bila bukan command plugin terpasang. Tidak mengeksekusi apa pun | 401, 422 |
| `GET /api/tools-catalog` | Bearer | Layar Tools (15.8-g): semua tool (bawaan, server MCP, buatan agent/form) dengan `source`, `tier`, `approval`, `status`, deskripsi Inggris, dan `counts` | 401 |
| `POST /api/tools-catalog/authored` | Bearer | Ajukan tool dari form lewat jalur `create_tool` yang sama dengan agent (kuota, deteksi tool mirip, gerbang, tes kontainer, penilai); hanya masuk antrean, persetujuan di Knowledge > Tools | 400, 401, 409 (`already_exists`, `similar_exists`, `request_open`), 422, 429 |
| `DELETE /api/agent-runs/{run_id}/worktree` | Bearer | Buang worktree dan cabang `works/agent-*` run yang tidak berjalan (catatan run tetap; idempoten; diaudit) | 401, 404, 409 (masih berjalan, atau folder/worktree tidak tersedia) |
| `GET /api/external-agents` | Bearer | Sakelar agent coding eksternal (mati bawaan), status deteksi per agent (`installed`, `version`, `token` ada/tidak; tanpa nilai token dan tanpa jalur biner), `token_secret`, dan batas (1 bersamaan, 30 menit, anggaran, 8 worktree) | 401 |
| `PUT /api/external-agents/settings` | Bearer | Nyalakan/matikan sakelar (`{"enabled": bool}`, diaudit); mengembalikan keadaan terbaru | 401, 422 |
| `GET /api/tasks` | Bearer | Daftar tugas agent terbaru (`?conversation_id=`, `?limit=`) | 401 |
| `GET /api/usage/compression` | Bearer | Query `days` (1-90, bawaan 7): mode kompresi hasil tool (`off`/`shadow`) dan angka bayangan 15.10-b per jenis tool: `calls`, `observed_tokens`, `saved_tokens` (estimasi chars / 4) dan `saved_pct`; total dengan `saved_pct_of_tool_results`, `saved_pct_of_input`, dan `verdict` (`not_enough_data`/`small`/`worth_reviewing`, anjuran gerbang keputusan, bukan keputusan) | 401, 422 |
| `PUT /api/usage/compression` | Bearer | Body `{"mode": ...}` dengan nilai `off`, `shadow`, atau `on`; `on` ditolak 400 (belum tersedia, menunggu keputusan pemilik atas data bayangan); mode `shadow` hanya mengukur potensi hemat pada salinan dan tidak mengubah apa pun yang dilihat model | 400, 401, 422 |
| `GET /api/usage` | Bearer | Query `days` (1-90, bawaan 7): pemakaian per hari (UTC), provider, dan model dari `model_usage`: `requests`, `input_tokens`, `output_tokens`, `cached_tokens`, `cache_write_tokens`, `cost_usd` (`null` + `priced:false` bila model belum punya harga), `cache_hit_ratio`; `totals` (jumlah persis baris, `cost_complete`) dan `learning` (`used`/`limit` jatah panggilan pembelajaran latar hari ini) untuk pane Settings > Usage (15.3-f) | 401, 422 |
| `GET /api/usage/tools` | Bearer | Query `days` (1-90, bawaan 7): biaya per tool dari `usage_calls` (14c-3): `tool` (`null` = jawaban tanpa tool; beberapa nama dipisah koma), `calls`, `input_tokens`, `output_tokens`, `cost_usd`, `unpriced` (panggilan works tanpa harga), urut menurut biaya | 401, 422 |
| `GET /api/usage/calls` | Bearer | Query `conversation_id` dan `turn_no` (wajib): rincian panggilan provider satu giliran dari `usage_calls` (`call_no`, `tool`, `model_id`, token, `cost_usd`, `engine`, `turns`) untuk tooltip `.usage` | 401, 422 |
| `POST /api/conversations/{conversation_id}/tool-steps/{call_id}/retry` | Bearer | Retry satu langkah tool lokal yang galat (14c-5, AS-41): menjalankan ulang tool yang sama dengan argumen tercatat dari `tool_checkpoints`, lewat kebijakan izin yang sama (`request_approval` lagi; tingkat tidak boleh berubah). Hasil menimpa item di `messages.tool_activity`; jawaban model tidak berubah. Respons `{item, already_done}`; retry ganda sesudah berhasil mengembalikan hasil tersimpan (`already_done: true`) tanpa menjalankan lagi. Tidak berlaku untuk mesin CLI, MCP, atau panggilan dengan `secrets` | 401, 404 `checkpoint_not_found`, 409 `retry_in_progress` / `tier_changed` / `not_retryable` / `approval_required`, 500 `retry_failed` |
| `GET /api/tasks/{task_id}` | Bearer | Status satu tugas (`running`/`completed`/`failed`/`cancelled`/`interrupted`/`budget_exceeded`) | 401, 404 |
| `GET /api/tasks/{task_id}/events` | Bearer | Ikuti event tugas (SSE, tiap frame membawa `id:`); sambung ulang dengan header `Last-Event-ID` atau `?after=` | 401, 404 |
| `POST /api/tasks/{task_id}/stop` | Bearer | Hentikan tugas yang berjalan | 401, 404, 409 (sudah selesai) |
| `GET /api/permissions/folders` | Bearer | Daftar folder yang diizinkan untuk tool file/shell | 401 |
| `POST /api/permissions/folders` | Bearer | Izinkan folder (`path`, `access`: `read`/`readwrite`); dicatat di audit sebagai aksi pengguna | 400, 401, 422 |
| `DELETE /api/permissions/folders` | Bearer | Cabut izin folder (`?path=`) | 401, 404 |
| `GET /api/audit` | Bearer | Log audit append-only (`?limit=`, `?tool=`) | 401 |
| `GET /api/mcp/servers` | Bearer | Daftar server MCP + status runtime + `manifest` (perintah, paket, env terisi/belum, peringatan, penilaian katalog) untuk kartu persetujuan | 401 |
| `POST /api/mcp/servers` | Bearer | Daftarkan server MCP (status `pending`, belum dijalankan; `auth: "oauth"` untuk server http yang memakai OAuth) | 400, 401, 409, 422 |
| `POST /api/mcp/import` | Bearer | Impor `claude_desktop_config.json` / `.mcp.json` (`config`, objek `mcpServers`, maks 20): tiap server didaftarkan `pending` (tidak ada yang dijalankan), `npx`/`uvx` wajib versi persis, nilai env literal dibuang dan tidak dikembalikan (hanya namanya di `dropped_env`), SSE dan tipe lain dilewati dengan alasan | 400, 401, 422 |
| `POST /api/mcp/servers/{server_id}/approve` | Bearer | Setujui pemasangan lalu sambungkan | 401, 404 |
| `POST /api/mcp/servers/{server_id}/deny` | Bearer | Tolak dan putus | 401, 404 |
| `PUT /api/mcp/servers/{server_id}/env/{variable}` | Bearer | Simpan nilai satu variabel env milik server stdio ini di brankas (`mcp_env_<hash>`, dipetakan ke `env_refs` sebagai `secret:...`); nilai tidak pernah dikembalikan, respons hanya status terisi/belum; server yang disetujui disambung ulang | 400, 401, 404, 422 |
| `DELETE /api/mcp/servers/{server_id}/env/{variable}` | Bearer | Cabut nilai per-server itu (brankas + pemetaan); 404 bila server tidak punya nilai tersimpan untuk variabel itu | 400, 401, 404 |
| `DELETE /api/mcp/servers/{server_id}` | Bearer | Hapus server MCP (token OAuth-nya ikut dihapus) | 401, 404 |
| `POST /api/mcp/servers/{server_id}/oauth/start` | Bearer | Mulai masuk OAuth server MCP jarak jauh (membuka browser sistem; hasil lewat `GET /api/mcp/servers` -> `oauth`) | 400, 401, 404, 409 |
| `DELETE /api/mcp/servers/{server_id}/oauth` | Bearer | Keluar: putus server, hapus token dan data klien OAuth | 401, 404 |
| `GET /api/mcp/oauth/callback` | publik (hanya `state` yang cocok diterima) | Tujuan pengalihan browser setelah login OAuth; halaman statis, tidak memantulkan parameter | 400, 422 |
| `GET /api/conversations` | Bearer | Daftar percakapan: `?archived=` (bawaan false), `?q=` (judul, tanpa huruf besar/kecil), `?limit=` (1-100, bawaan 30), `?offset=`, `?channel=` (`desktop`/`web-remote`/`telegram`/`whatsapp`/`email`/`scheduler`/`webhook`, menyaring `origin_channel`); urut `updated_at` lalu `id` menurun; `has_more`; setiap baris memuat `origin_channel`; percakapan tanpa pesan tidak ditampilkan | 401, 422 |
| `GET /api/conversations/latest` | Bearer | Percakapan tidak terarsip dengan pesan terbaru, atau `null` | 401 |
| `GET /api/conversations/titles` | Bearer | Cari judul di semua percakapan (termasuk arsip): `?q=`, `?limit=` | 401, 422 |
| `POST /api/conversations/archive-all` | Bearer | Arsip/pulihkan semua (`archived`); `pinned` tidak berubah; mengembalikan jumlah yang diubah | 401, 422 |
| `DELETE /api/conversations` | Bearer | Hapus SEMUA percakapan; wajib `?confirm=all` | 400 (`confirm_required`), 401 |
| `POST /api/conversations` | Bearer | Buat percakapan kosong | 401 |
| `GET /api/conversations/{conversation_id}` | Bearer | Satu percakapan (semua kolom) | 401, 404 |
| `PATCH /api/conversations/{conversation_id}` | Bearer | Ubah `title` (dipangkas 300 karakter, `null` mengosongkan), `pinned`, `unread`; kunci lain ditolak | 401, 404, 422 |
| `POST /api/conversations/{conversation_id}/archive` | Bearer | Arsip/pulihkan; `expected_updated_at` + `expected_archived` opsional = compare-and-set (undo tidak menimpa perubahan baru) | 401, 404, 409 (`archive_conflict`), 422 |
| `POST /api/conversations/{conversation_id}/compact` | Bearer | Body `{focus?}` (maks 200 karakter, disamarkan): `/compact` (15.3-c). Simpan fakta penting ke memori (bila `AGENT_MEMORY_EXTRACT=on`), ringkas semua pesan kecuali 4 terakhir (aturan retensi keputusan/unknown tetap berlaku), lalu geser `compact_upto`. Hasil `{compacted, reason?, messages_summarized, memories_saved, summary_chars}`; `reason` = `nothing_to_compact`/`busy` (ringkasan latar sedang berjalan; 21.9-2)/`summary_rejected`/`summary_disabled`; dicatat di audit tanpa fokus | 404, 422 |
| `GET /api/conversations/{conversation_id}/model` | Bearer | Model pilihan percakapan ini (`model`, `null` = otomatis) dan `available` (model terdaftar di provider aktif + model Gemini bawaan) untuk `/model` (15.3-d) | 404 |
| `PUT /api/conversations/{conversation_id}/model` | Bearer | Body `{model: string \| null}` (maks 128): pilih model untuk SATU percakapan atau kembali ke otomatis; `cache_reset` = true bila model berubah (cache prompt model lama tidak terpakai lagi); dicatat di audit | 400 `unknown_model`, 404, 422 |
| `DELETE /api/conversations/{conversation_id}` | Bearer | Hapus percakapan beserta pesannya | 401, 404 |
| `GET /api/conversations/{conversation_id}/messages` | Bearer | Semua pesan (semua cabang), tertua dulu | 401, 404 |
| `GET /api/conversations/{conversation_id}/active-path` | Bearer | Pesan jalur cabang aktif (akar -> daun) dengan `sibling_index`/`sibling_count`, plus `active_leaf_id` | 401, 404 |
| `DELETE /api/conversations/{conversation_id}/messages` | Bearer | Hapus pesan mulai `?from_created_at=` (inklusif), untuk edit/ulang pesan; mengembalikan jumlah | 401, 404, 422 |
| `GET /api/conversations/{conversation_id}/pending-tool-call` | Bearer | Pertanyaan tertunda percakapan (`id`, `tool_name`, `questions`, `status`) atau `null`; `state` tidak pernah dikembalikan | 401, 404 |
| `DELETE /api/pending-tool-calls/{pending_id}` | Bearer | Batalkan pertanyaan tertunda (mis. ditutup pengguna) | 401, 404, 409 (`pending_running`: sedang diproses) |
| `GET /api/messages/explain-notes` | Bearer | Catatan penjelasan per pesan: `?ids=a,b,c` (maks 200); pesan tanpa catatan tidak muncul | 401, 422 |
| `POST /api/messages/{message_id}/explain-notes` | Bearer | Explain dari seleksi (7.9b): body `{quote}` (3–1000 karakter, harus ada di isi jawaban). Catatan baru `origin: selection` ditulis model aktif percakapan (`model_override`, lalu model jawaban, lalu `gemini-3.5-flash-lite`); balasan `{note}`. Maks 20 catatan per jawaban. Remote diizinkan; incognito/side chat tidak punya baris pesan (404) | 401, 404 (`message_not_found`), 409 (`explain_limit_reached`), 422 (`invalid_quote`, `quote_not_in_message`), 429 (`budget_exceeded`: anggaran token per tugas dari `/api/settings/budget` lebih kecil dari perkiraan token prompt; model tidak dipanggil, catatan tidak berubah), 502 (`explain_model_failed`, `explain_invalid_output`), 504 (`explain_timeout`, 30 dtk) |
| `POST /api/messages/{message_id}/explain-notes/{note_id}/again` | Bearer | Explain again: tambah versi baru (model aktif percakapan) dan jadikan aktif; maks 5 versi, tertua digeser; balasan `{note}`. Gagal = catatan tidak berubah. Remote diizinkan | 401, 404 (`message_not_found`, `explain_note_not_found`), 429 (`budget_exceeded`), 502, 504 |
| `DELETE /api/messages/{message_id}/explain-notes/{note_id}` | Bearer | Hapus satu catatan penjelasan (baris ikut hilang bila kosong) | 401, 404 |
| `GET /api/messages/{message_id}/action-decisions` | Bearer | Keputusan akhir per `op_id` (`applied`/`rejected`/`failed`; `pending` diabaikan) | 401 |
| `GET /api/reminders` | Bearer | Pengingat pribadi: `?status=` (`all`, `pending`, `completed`), `?limit=`, `?offset=`; belum selesai dulu, urut `due_at` (tanpa tanggal di akhir) | 401, 422 |
| `POST /api/reminders` | Bearer | Buat pengingat (`title`, `detail`, `category`, `due_at` ISO 8601, `priority`, `recurrence`, `tags`); tindakan langsung pengguna | 401, 422 |
| `GET /api/reminders/{reminder_id}` | Bearer | Satu pengingat | 401, 404 |
| `PATCH /api/reminders/{reminder_id}` | Bearer | Ubah kolom yang dikirim (`null` mengosongkan detail/category/due_at) | 401, 404, 422 |
| `POST /api/reminders/{reminder_id}/complete` | Bearer | Tandai selesai/belum (`is_completed`, bawaan true); mengisi/menghapus `completed_at` | 401, 404 |
| `DELETE /api/reminders/{reminder_id}` | Bearer | Hapus pengingat | 401, 404 |
| `GET /api/providers` | Bearer | Daftar provider LLM: `kind`, `base_url`, `api_key_ref`, `has_key` (hanya ada/tidak, nilai tidak pernah dikembalikan), `enabled`, batas harian, pemakaian hari ini, `builtin` | 401 |
| `PUT /api/providers/{provider_id}` | Bearer | Buat/ubah provider (`kind` gemini/openai_compat/anthropic, `base_url` wajib untuk openai_compat, `api_key_ref` hanya `env:NAMA` atau `secret:nama`); dicatat di audit | 400, 401, 422; `extra_key_refs` (maks 7 `env:`/`secret:` tambahan, tanpa duplikat; kosong/`[]` menghapus pool, tidak dikirim = tidak berubah) membentuk pool kunci dengan rotasi dan cooldown (15.3-e); `key_strategy` (`round_robin` bawaan = bergiliran, `priority` = kunci utama dulu; tidak dikirim = tidak berubah; nilai lain 422) mengatur urutan pemakaian (15.10-d); tampilan provider memuat `extra_key_refs`, `key_strategy`, dan `keys` (`ref`, `state` active/cooldown/disabled, `reason`, `cooldown_seconds`, `has_key`; tanpa nilai kunci) |
| `DELETE /api/providers/{provider_id}` | Bearer | Hapus provider beserta model dan rute perannya; provider bawaan `gemini` ditolak | 401, 404, 409 (`builtin_provider`) |
| `POST /api/providers/{provider_id}/keys/reset` | Bearer | Aktifkan lagi kunci provider yang dinonaktifkan (401/402) atau sedang cooldown (429) setelah pemilik memperbaikinya; mengembalikan `{provider}`; dicatat di audit (15.3-e) | 404 |
| `GET /api/models` | Bearer | Daftar model terdaftar (`remote_name`, kemampuan, harga per juta token, `cost_label`: `free` kedua harga 0, `cheap` input ≤ $1,00, `paid`, `unpriced` harga input kosong (tidak dianggap gratis), `default` model provider bawaan tanpa harga; diturunkan, tanpa kolom) | 401 |
| `PUT /api/models/{model_id}` | Bearer | Buat/ubah model (id boleh memuat `/`); provider harus terdaftar | 400, 401, 422 |
| `DELETE /api/models/{model_id}` | Bearer | Hapus model dan rute perannya | 401, 404 |
| `GET /api/roles` | Bearer | Rute peran: `{peran: [model utama, fallback...]}` | 401 |
| `PUT /api/roles/{role}` | Bearer | Atur urutan model satu peran (maks 8, tanpa ganda, semua terdaftar); daftar kosong menghapus rute | 400, 401, 422 |
| `GET /api/backups` | Bearer | Daftar backup di folder `backups/` data aplikasi | 401 |
| `POST /api/backups` | Bearer | Buat backup lengkap `works-<waktu>.zip` (database via `VACUUM INTO` tanpa rahasia + folder `files/`, tanpa kompresi); tujuan tetap, klien tidak memilih path; dicatat di audit | 401 |
| `DELETE /api/backups/{name}` | Bearer | Hapus satu backup (nama harus `works-YYYYMMDD-HHMMSS[-n][-before-restore|-pre-migrate-vN].(zip|db)`) | 401, 404 |
| `POST /api/backups/{name}/restore` | Bearer | Pulihkan database dari satu backup; body `{"confirm": "restore"}` wajib. Memeriksa backup (integritas, skema Works, tidak lebih baru dari kode), menyimpan salinan pengaman `works-<waktu>-before-restore.zip` (`.db` untuk backup lama), menimpa database aktif lewat API backup SQLite, mempertahankan API key komputer ini, menaikkan skema bila backup lebih lama; backup ZIP juga mengganti isi `files/` (nama berkas dalam ZIP divalidasi; hanya `works.db` dan `files/...`; backup `.db` lama tidak menyentuh `files/`); ditolak saat ada tugas berjalan. Disarankan memulai ulang aplikasi sesudahnya | 400 (`confirm_required`, backup rusak/bukan Works/lebih baru), 401, 404, 409 (`tasks_running`), 422 |
| `GET /api/settings/budget` | Bearer | Anggaran token per tugas `max_tokens_per_task` (0 = tanpa batas) | 401 |
| `PUT /api/settings/budget` | Bearer | Ubah anggaran (0-50.000.000); loop tool berhenti dengan pemberitahuan setelah putaran yang membuat total token dilaporkan provider mencapai batas; dicatat di audit | 401, 422 |
| `GET /api/settings/retention` | Bearer | Batas retensi data: `log_days` (90), `audit_days` (365), `backups_keep` (10), `tool_versions_keep` (2) | 401 |
| `PUT /api/settings/retention` | Bearer | Ubah sebagian/semua batas (rentang divalidasi); dicatat di audit | 400 (`invalid_retention`), 401, 422 |
| `POST /api/maintenance/prune` | Bearer | Bersihkan data lama sekarang (tabel log/riwayat, backup lama, berkas sementara, versi tool tidak aktif); mengembalikan jumlah per bagian; dicatat di audit | 401 |
| `GET /api/learning` | Bearer | Belajar latar (15.4-b): `enabled` (menyala bawaan sejak 1.9.0), `quota` (`used`/`limit`/`unlimited` panggilan hari ini; `limit` -1 = tanpa batas) dan `pending` (usulan menunggu) | 401 |
| `PUT /api/learning/settings` | Bearer | Body `{enabled?, mode?, daily_limit?}`; `mode` = `off`/`standar`/`agresif` (21.5; respons `GET /api/learning` memuat `mode`); `daily_limit` -1 = tanpa batas, 0 = mati, 1-10000; dicatat di audit | 422 |
| `POST /api/learning/learn` | Bearer | `/learn <folder|URL>` (15.4-d): body `{source}`; folder harus diizinkan, URL lewat `web_extract`; teks dipindai injeksi; hasilnya SATU usulan skill `pending` (trigger `learn`), tidak aktif | 400, 403, 404, 409, 422, 502 |
| `GET /api/learning/proposals` | Bearer | Usulan hasil tinjauan (`?status=pending/approved/rejected`, bawaan pending): memori atau calon skill | 422 |
| `POST /api/learning/proposals/{proposal_id}/approve` | Bearer | Memori: disimpan (sumber `extraction`). Skill: hanya menjadi permintaan ke antrean supervisor (hasil `request_id`), tidak aktif; dicatat di audit | 404, 409, 400 |
| `POST /api/learning/proposals/{proposal_id}/reject` | Bearer | Tolak usulan; dicatat di audit | 404, 409 |
| `GET /api/curator` | Bearer | Curator memori (15.4-c): `enabled` (hidup bawaan), `last_run`, `counts` (`active`/`stale`/`archived`), `pending_merges` | 401 |
| `PUT /api/curator/settings` | Bearer | Body `{enabled}`; dicatat di audit | 422 |
| `POST /api/curator/run` | Bearer | Jalankan curator sekarang (manual); mengembalikan ringkasan run | 401 |
| `POST /api/curator/runs/{run_id}/restore` | Bearer | Batalkan satu run (kembalikan keadaan dari snapshot) | 404, 409 |
| `GET /api/curator/merges` | Bearer | Usulan gabung duplikat (`?status=pending/approved/rejected`, bawaan pending) | 422 |
| `POST /api/curator/merges/{merge_id}/approve` | Bearer | Gabung: simpan memori berpenting lebih tinggi, jumlah pakai dijumlah, salinan yang dibuang disimpan di usulan | 404, 409 |
| `POST /api/curator/merges/{merge_id}/reject` | Bearer | Tolak usulan gabung | 404, 409 |
| `GET /api/personal` | Bearer | Dokumen pribadi (15.4-e): `about_me` dan `persona`, masing-masing `{content, updated_at, updated_by, limit}` | 401 |
| `PUT /api/personal/{key}` | Bearer | Body `{content}` (`key` = `about_me`/`persona`; batas 2000/1500 karakter, rahasia disamarkan); tanpa perubahan = tanpa versi baru; dicatat di audit | 404, 422 |
| `GET /api/personal/{key}/history` | Bearer | `?limit=` (1-50): versi terbaru dulu dengan `changed_by`, `changed_at`, dan `diff` terhadap versi sebelumnya | 422 |
| `POST /api/personal/{key}/revert` | Bearer | Body `{version_id}`: isi dikembalikan ke versi itu sebagai versi baru atas nama pengguna | 404, 422 |
| `GET /api/project-instructions` | Bearer | Instruksi proyek (15.4-f): tiap folder diizinkan dengan `enabled` dan berkas `AGENTS.md`/`CLAUDE.md` di akarnya (`name`, `status` ok/injection/too_large/unreadable, `line`, tanpa isi) plus `max_folders` | 401 |
| `PUT /api/project-instructions` | Bearer | Body `{path, enabled}`: nyalakan/matikan instruksi folder itu di prompt (mati bawaan, maks 3); dicatat di audit | 404, 409, 422 |
| `GET /api/conversations/{conversation_id}/todo` | Bearer | Daftar tugas dari tool `todo` (15.5-a) untuk kartu progres: `items` (`content`, `status` pending/in_progress/completed) dan `updated_at`; kosong bila belum ada | 404 |
| `GET /api/conversations/{conversation_id}/session-state` | Bearer | Keadaan sesi dari tabel yang sudah ada (14b-L L1.2): `subagents` (run percakapan), `background` (tugas latar asal percakapan), `todos`, `goal`, `saved_preferences` (key, label, value, version, message_id; tanpa `previous_value`) | 404 |
| `GET /api/conversations/{conversation_id}/chapters` | Bearer | Semua chapter percakapan (`message_id`, `title`, `created_at`), urut menurut urutan pesan; termasuk cabang tidak aktif (3.4) | 404 |
| `PATCH /api/conversations/{conversation_id}/chapters/{message_id}` | Bearer | Ganti judul chapter `{title}` (dipangkas, 1-80 karakter) | 404, 422 |
| `GET /api/conversations/{conversation_id}/work-folder` | Bearer | Folder kerja percakapan (3.1): `work_folder` (kolom, atau folder izin readwrite pertama, atau null) dan `is_default` | 404 |
| `PUT /api/conversations/{conversation_id}/work-folder` | Bearer | Set folder kerja `{path}`; ditolak 400 `work_folder_invalid` bila kosong/relatif/UNC/drive jaringan/tidak ada/jalur terlarang (termasuk setelah symlink); dicatat di audit | 400, 404 |
| `GET /api/conversations/{conversation_id}/git` | Bearer | Info git folder kerja (3.5, baca saja): `{git: {branch, is_worktree, repo, branches, worktrees}}`, atau `{git: null}` bila bukan repo; `repo` hanya untuk remote github.com, tanpa kredensial | 404 |
| `POST /api/conversations/{conversation_id}/git/switch` | Bearer | Ganti ke cabang lokal `{branch}` (3.6): `git switch -- <branch>` hanya bila pohon kerja bersih; balasan `{from, to, git}`; nama divalidasi (regex + `check-ref-format --branch` + harus ada); dicatat di audit `git:switch` | 400 `git_switch_invalid`, 404, 409 `git_dirty` / `conversation_busy`, 422 |
| `POST /api/conversations/{conversation_id}/git/worktree` | Bearer | Pilih worktree `{path}` dari repo yang sama sebagai folder kerja (3.6; lewat `set_work_folder`): `{work_folder, is_default, git}`; path harus ada di `git worktree list` | 400 `git_worktree_invalid` / `work_folder_invalid`, 404, 409 `conversation_busy`, 422 |
| `GET /api/conversations/{conversation_id}/git/pr` | Bearer | PR terbuka untuk cabang folder kerja lewat server MCP GitHub yang dipasang manual (3.7; hanya tool baca; cache 60 dtk): `{github:"not_connected", catalog_id:null}` / `{github:"connected", pr:null \| {number,title,url,ci}}` / `{github:"error"}`; `ci` = success/failure/pending/null | 404 |
| `GET /api/conversations/{conversation_id}/goal` | Bearer | Tujuan `/goal` percakapan (15.5-b): `goal` = `{text, phase, steps, tokens, max_steps, max_tokens, reason, updated_at}` atau `null`; `phase` working/judging/continue/waiting/done/stopped/paused | - |
| `PUT /api/conversations/{conversation_id}/goal` | Bearer | Body `{text (1-1000), max_steps? (1-100, bawaan 30), max_tokens? (10.000-2.000.000, bawaan 200.000)}`: menetapkan tujuan baru (menggantikan, hitungan diulang, fase `continue`); dicatat di audit | 404, 422 |
| `DELETE /api/conversations/{conversation_id}/goal` | Bearer | Hapus tujuan (menghentikan); `{removed}` | - |
| `GET /api/proactive` | Bearer | Proactive check (15.5-d): `enabled` (mati bawaan), `interval_minutes` (60), `start_hour`/`end_hour` (8-21, waktu setempat), `last_check`, `last_result` | 401 |
| `PUT /api/proactive/settings` | Bearer | Body `{enabled?, interval_minutes? (15-480), start_hour? (0-24), end_hour? (0-24)}`, akhir harus lebih besar dari mulai; dicatat di audit | 422 |
| `POST /api/proactive/run` | Bearer | Periksa sekarang (abaikan jam aktif/idle; tetap memakai jatah model): `{result, notified}` dengan result notified / nothing_to_report / unchanged / not_worth_it / no_quota / model_unavailable | - |
| `GET /api/hooks` | Bearer | Webhook masuk (15.5-e): daftar hook (`id`, `name`, `instruction`, `enabled`, `last_status`, `trigger_count`, `path`; TANPA token) + `rate_limit_per_minute` (30) | 401 |
| `POST /api/hooks` | Bearer | Body `{name (1-80), instruction (1-4000)}` (maks 20 hook): buat hook; hasil memuat `token` acak 32 byte SEKALI ini saja; dicatat di audit | 409, 422 |
| `PATCH /api/hooks/{hook_id}` | Bearer | Body `{name?, instruction?, enabled?}` | 404, 422 |
| `POST /api/hooks/{hook_id}/rotate` | Bearer | Token baru (yang lama langsung mati); nilainya hanya muncul di hasil ini | 404 |
| `DELETE /api/hooks/{hook_id}` | Bearer | Hapus hook | 404 |
| `POST /api/hooks/{hook_id}` | Token hook (`Authorization: Bearer <token hook>`; token sesi aplikasi TIDAK dipakai) | Pemicu dari sistem luar: isi (maks 16 KB) menjadi DATA tidak tepercaya di belakang instruksi tetap hook, memulai satu giliran agent di kanal `webhook` (tool berisiko tetap minta persetujuan). 202 `{run_id}`; id tak ada/token salah/hook mati = 401 yang sama; 20 kegagalan/menit per sumber = 429; 30 permintaan/menit per hook = 429 (`Retry-After: 60`); hook masih berjalan = 409 | 401, 409, 413, 429, 502 |
| `GET /api/background` | Bearer | Tugas latar (15.5-f), terbaru dulu: `id`, `kind` (bg/delegate), `title`, `status` (running/completed/failed/needs_approval/cancelled), `conversation_id` (tempat hasilnya), `source_conversation_id`, `error`, `created_at`, `finished_at`, `seen_at`; + `max_active` (3) | 422 |
| `POST /api/background` | Bearer | `/bg`: body `{instruction (1-4000), conversation_id?}`; mulai satu sesi agent di percakapan baru (kanal desktop, 900 dtk / 10 langkah) tanpa menunggu. 202 + baris tugas. Maks 3 aktif sekaligus; dicatat di audit | 409, 422, 502 |
| `POST /api/background/adopt` | Bearer | Pindahkan giliran chat yang sedang berjalan ke latar (5.7c): body `{task_id (id Run / `X-Task-Id`), conversation_id}`. Eksekusi tidak berpindah; dibuat baris kind `bg` dengan `source_conversation_id` = `conversation_id` (dikenali sebagai giliran terpindah), judul dari pesan pengguna terakhir. 202 + baris tugas. Maks 3 aktif sekaligus (dibagi dengan `/bg` dan delegasi). 404 Run/percakapan tak cocok; 409 `not_running` (sudah selesai), `already_background`, `too_many_active`; 422 `not_adoptable` (incognito, side chat, atau bukan chat/resume) | 404, 409, 422 |
| `POST /api/background/{run_id}/cancel` | Bearer | Batalkan tugas yang masih berjalan | 404, 409 |
| `POST /api/background/{run_id}/seen` | Bearer | Tandai dibaca (hilang dari hitungan Inbox) | 404 |
| `GET /api/workflows` | Bearer | Workflow (15.5-g): definisi `{id, name, steps}` + `max_steps` (20) | 401 |
| `POST /api/workflows` | Bearer | Body `{name (1-80), steps (1-20)}`; langkah `{id, type: agent+instruction \| approval+message}`; `{{input}}` dan `{{steps.<id>.output}}` hanya ke langkah sebelumnya; maks 50 workflow | 409, 422 |
| `PUT /api/workflows/{workflow_id}` | Bearer | Body `{name?, steps?}` (run yang sudah jalan memakai salinannya sendiri) | 404, 422 |
| `DELETE /api/workflows/{workflow_id}` | Bearer | Hapus definisi | 404 |
| `POST /api/workflows/{workflow_id}/run` | Bearer | Body `{input? (maks 2000)}`: mulai run (snapshot definisi), maks 2 `running` sekaligus; 202 + run | 404, 409, 422 |
| `GET /api/workflows/runs` | Bearer | `?limit=` (1-100): run terbaru dulu dengan `status` (running/waiting/paused/completed/failed/cancelled), `current_step`, `steps`, `results`, `conversation_id`, `error` | 422 |
| `GET /api/workflows/runs/{run_id}` | Bearer | Satu run | 404 |
| `POST /api/workflows/runs/{run_id}/approve` | Bearer | Setujui langkah `approval` yang menunggu; run dilanjutkan | 404, 409 |
| `POST /api/workflows/runs/{run_id}/reject` | Bearer | Tolak langkah yang menunggu; run dibatalkan (`error: rejected`) | 404, 409 |
| `POST /api/workflows/runs/{run_id}/resume` | Bearer | Lanjutkan run `paused` (restart, jawaban kartu) dari langkah yang terputus | 404, 409 |
| `POST /api/workflows/runs/{run_id}/cancel` | Bearer | Batalkan run yang berjalan/menunggu/paused; langkah agent yang sedang jalan dihentikan | 404, 409 |
| `GET /api/tool-hooks` | Bearer (lokal saja; tidak ada di daftar putih remote) | Hooks tool (15.5-h): `enabled` (sakelar global, mati bawaan), `hooks` (`id`, `name`, `event` pre_tool/post_tool, `tools`, `argv`, `timeout`, `enabled`, `approved_at`, `script_hashes`), `max_hooks` (20) | 401 |
| `PUT /api/tool-hooks/settings` | Bearer | Body `{enabled}`; dicatat di audit | 422 |
| `POST /api/tool-hooks` | Bearer | Body `{name, event, argv (1-16 bagian, program dulu), tools? (pola, bawaan *), timeout? (1-30 dtk, bawaan 5)}`: hook BARU belum aktif dan belum disetujui | 409, 422 |
| `PATCH /api/tool-hooks/{hook_id}` | Bearer | Body `{name?, argv?, tools?, timeout?}`; mengubah `argv` mencabut persetujuan | 404, 422 |
| `POST /api/tool-hooks/{hook_id}/approve` | Bearer | Pemilik menyetujui perintah persis ini: hash berkas skrip dicatat dan hook menyala | 404 |
| `POST /api/tool-hooks/{hook_id}/disable` | Bearer | Matikan hook | 404 |
| `POST /api/tool-hooks/{hook_id}/test` | Bearer | Body `{tool?}`: jalankan hook dengan contoh masukan dan tampilkan keputusannya tanpa menjalankan tool; hanya hook yang disetujui | 404, 409 |
| `DELETE /api/tool-hooks/{hook_id}` | Bearer | Hapus hook (berkas skrip tidak disentuh) | 404 |
| `GET /api/approval-policy` | Bearer | Kebijakan persetujuan: `settings` (`timeout_minutes`, bawaan 10; `smart_approval`, bawaan false), `rules` (aturan regex izinkan/tolak), `blocklist` (blocklist keras, hanya-baca), `session_allowances` (jumlah izin sesi aktif) | 401 |
| `PUT /api/approval-policy/settings` | Bearer | Ubah `timeout_minutes` (1-1440) dan/atau `smart_approval` (bool, mati bawaan): kartu persetujuan yang dijawab lebih lambat ditolak; dicatat di audit | 422 |
| `POST /api/approval-rules` | Bearer | Body `{action: allow/deny, tool: run_shell/file/mcp_call, pattern (regex, maks 300), note?}`; regex salah -> 400; mengembalikan `{rule}` (201); dicatat di audit | 400, 422 |
| `PATCH /api/approval-rules/{rule_id}` | Bearer | Body `{enabled}`: aktifkan atau nonaktifkan aturan; dicatat di audit | 404, 422 |
| `DELETE /api/approval-rules/{rule_id}` | Bearer | Hapus aturan; dicatat di audit | 404 |
| `DELETE /api/approval-session` | Bearer | Bersihkan semua izin sesi ("Setujui sesi ini") dan izin folder luar sesi (16b); mengembalikan `{cleared}`; dicatat di audit | 401 |
| `GET /api/conversations/{conversation_id}/mode` | Bearer (desktop; tidak ada di daftar putih remote) | Mode pengerjaan percakapan (`manual`/`plan`/`auto`), mode terakhir, dan daftar mode (Fase 18.1) | 401, 404 |
| `PUT /api/conversations/{conversation_id}/mode` | Bearer (desktop) | Body `{mode}`: ganti mode percakapan dan jadikan mode terakhir (dipakai percakapan baru); dicatat di audit `conversation:mode`. Penegakan Plan (18.2) dan Auto (18.4) menyusul | 401, 404, 422 |
| `GET /api/work-mode/settings` | Bearer (desktop) | `last_mode`: mode untuk percakapan baru | 401 |
| `PUT /api/work-mode/settings` | Bearer (desktop) | Body `{mode}`: atur mode untuk percakapan baru; dicatat di audit | 401, 422 |
| `GET /api/outside-access` | Bearer | Akses di luar folder izin (16b): `enabled` (bawaan aktif) dan daftar yang tetap terlarang | 401 |
| `PUT /api/outside-access` | Bearer | Body `{enabled}`: matikan = kembali ke perilaku tertutup (path di luar folder ditolak); dicatat di audit | 401, 422 |
| `GET /api/checkpoints` | Bearer | Query `conversation_id` (wajib), `limit`. Giliran (satu tugas agent) percakapan yang mengubah berkas, terbaru dulu (bawaan 20, maks 100): `turns[{id, created_at, tools, files[{id, path, existed, tool, size, status: changed/unchanged/unavailable, reason?}]}]`; satu berkas = checkpoint paling awal di giliran itu | 422 |
| `GET /api/shell-output/{output_id}` | Bearer | Output utuh `run_shell` yang diringkas (query `offset`, `limit` maks 200000): `{id, text, offset, next_offset, total_chars}`; id harus 32 hex; berkas dibuang setelah 30 hari | 404 |
| `GET /api/checkpoints/{checkpoint_id}/diff` | Bearer | Diff dari isi sekarang ke isi yang akan dipulihkan: `{diff, binary, truncated, reason?}` (`diff` kosong untuk biner, terlalu besar, atau tanpa salinan) | 404 |
| `POST /api/checkpoints/restore` | Bearer | Body `{checkpoint_ids: [int]}` (1-500): pulihkan berkas dari checkpoint (berkas yang sama: id paling awal menang); keadaan sekarang disimpan lebih dulu sebagai checkpoint `rollback` sehingga bisa diurungkan; mengembalikan `{restored[{id, path, action: restored/deleted/unchanged}], skipped[{id, path, reason}]}`; dicatat di audit | 422 |
| `GET /api/inbox` | Bearer | Semua yang menunggu keputusan pengguna: usulan skill, kandidat tool, server MCP `pending`, usulan plugin, pertanyaan/persetujuan yang menunggu di percakapan (judul memuat nama tugas terjadwal bila berasal dari jadwal), plus permintaan agent yang ditolak 7 hari terakhir (`actionable: false`). `count` = jumlah `actionable` (badge nav). Tiap item punya `link` ke tempat memutuskan. Tidak menyetujui apa pun | 401 |
| `GET /api/setup/status` | Bearer | Kesiapan pemakaian pertama: `ready` (ada provider aktif berkunci), `providers_with_key`, `folders`, `docker`, dan `steps` | 401 |
| `GET /api/remote` | Bearer (desktop) | Status akses jarak jauh: aktif, nama host tailnet, listener (jalan/port/galat), perintah `tailscale serve`, URL, daftar perangkat | 401 |
| `PUT /api/remote` | Bearer (desktop) | Ubah `remote_enabled` / `remote_hostname` (nama host wajib sebelum diaktifkan); listener menyala/mati saat itu juga; dicatat di audit | 400, 401, 422 |
| `POST /api/remote/pairing` | Bearer (desktop) | Kode pairing perangkat sekali pakai (5 menit) dalam URL `https://<host>/#/pair?code=…`; kode polos hanya ada di respons ini | 401, 409 (remote nonaktif) |
| `DELETE /api/remote/devices/{device_id}` | Bearer (desktop) | Cabut satu perangkat; token langsung ditolak | 401, 404 |
| `POST /api/remote/revoke-all` | Bearer (desktop) | Cabut semua perangkat | 401 |
| `GET /api/telegram` | Bearer (desktop) | Status kanal Telegram: aktif, token terpasang (tanpa nilai), ID yang diizinkan, berjalan/galat | 401 |
| `PUT /api/telegram` | Bearer (desktop) | Aktif/nonaktifkan kanal (token bot diisi lewat `/api/secrets/telegram_bot_token`) | 400, 401, 422 |
| `POST /api/telegram/pairing` | Bearer (desktop) | Kode 8 karakter sekali pakai (5 menit); pemilik mengirim `/pair KODE` ke bot untuk mendaftarkan ID-nya | 401 |
| `GET /api/email` | Bearer (desktop) | Status kanal Email: aktif, pengirim yang dipasangkan, keadaan Google (`client_configured`, `connected`, `login_in_progress`, `error`; tanpa nilai rahasia), berjalan/galat/alamat Gmail. Tidak ada di akses jarak jauh | 401 |
| `PUT /api/email` | Bearer (desktop) | Nyalakan/matikan kanal (`email_enabled`) dan atur daftar pengirim (`email_allowed_senders`, paling banyak 5 alamat persis) | 400, 401, 422 |
| `PUT /api/email/oauth-client` | Bearer (desktop) | Simpan ID dan secret klien OAuth Google jenis Desktop milik pemilik (terenkripsi di `secret_store`, tidak pernah dikembalikan) | 400, 401, 422 |
| `DELETE /api/email/oauth-client` | Bearer (desktop) | Putuskan Gmail dan hapus klien OAuth yang tersimpan | 401 |
| `POST /api/email/connect` | Bearer (desktop) | Mulai masuk Google (PKCE, alamat balik loopback `127.0.0.1`, scope `gmail.modify` + `gmail.send`); mengembalikan `auth_url` untuk dibuka di browser | 401, 409 (`client_missing`) |
| `POST /api/email/disconnect` | Bearer (desktop) | Cabut token di Google (sebisanya) dan hapus refresh token lokal | 401 |
| `POST /api/email/pairing` | Bearer (desktop) | Kode 8 karakter sekali pakai (5 menit); pemilik mengirim `/pair KODE` dari alamat yang ingin dipasangkan ke alamat Gmail Works | 401 |
| `GET /api/whatsapp` | Bearer (desktop) | Status kanal WhatsApp: aktif, pengakuan risiko, nomor yang diizinkan, apakah platform didukung dan komponen terpasang, `state` (`stopped`/`starting`/`qr`/`connecting`/`connected`/`logged_out`/`error`), `qr` (hanya selama `state=qr`), galat. Tidak ada di akses jarak jauh | 401 |
| `PUT /api/whatsapp` | Bearer (desktop) | Atur `whatsapp_enabled` (butuh komponen terpasang dan pengakuan risiko), `whatsapp_acknowledged`, dan `whatsapp_allowed_numbers` (maks 5, format internasional) | 400, 401, 409 (`component_missing`), 422 |
| `POST /api/whatsapp/install` | Bearer (desktop) | Pasang komponen: wheel neonize 0.5.2 dan dependensinya dari `files.pythonhosted.org`, tiap berkas dicocokkan dengan hash di `whatsapp_sidecar/lock.json`, diekstrak ke folder paket sendiri (bukan venv agent) | 401, 409 (`unsupported`, `hash_mismatch`, `unsafe_archive`, `download_failed`, `too_large`) |
| `DELETE /api/whatsapp/install` | Bearer (desktop) | Hentikan kanal, putuskan tautan, hapus sesi dan komponen, matikan kanal | 401 |
| `POST /api/whatsapp/unlink` | Bearer (desktop) | Putuskan HP yang tertaut dan hapus sesi lokal; kanal tetap menyala dan menampilkan QR baru | 401 |
| `DELETE /api/telegram/ids/{telegram_id}` | Bearer (desktop) | Hapus satu ID dari daftar putih | 401, 404 |
| `GET /api/chat-files/{file_id}/content` | Bearer | Isi lampiran chat menurut id (Content-Type dari metadata; `nosniff` + CSP sandbox); UI mengunduh/pratinjau lewat sini | 401, 404 (id tak dikenal / path di luar folder files), 410 (`file_expired`: kedaluwarsa/dihapus/blob hilang) |
| `GET /api/search` | Bearer | Pencarian teks penuh pesan (FTS5): `?q=`, `?limit=`, `?conversation_id=`; bentuk baris seperti RPC lama + `snippet`, `role`, `archived` | 401, 422 |
| `GET /api/memories` | Bearer | Daftar memori agent (`?limit=`, `?offset=`, `?kind=`) + total | 401 |
| `GET /api/memories/search` | Bearer | Cari memori (FTS + vektor), tanpa menaikkan pemakaian | 401, 422 |
| `POST /api/memories` | Bearer | Tambah memori manual (`content`, `kind`, `importance`; sumber `user`) | 400, 401, 422 |
| `PATCH /api/memories/{memory_id}` | Bearer | Ubah isi/jenis/penting satu memori (hash, vektor, dan indeks teks dihitung ulang; isi sama dengan memori lain = 409) | 400, 401, 404, 409, 422 |
| `DELETE /api/memories/{memory_id}` | Bearer | Hapus total satu memori (baris, indeks teks, vektor) | 401, 404 |
| `GET /api/catalog` | Bearer | Item katalog (`?status=new\|queued\|approved\|rejected`, `?kind=`, `?limit=`): sumber, SHA, lisensi, risiko dari kode, runtime, env, host API, ringkasan, status tinjauan | 401, 422 |
| `POST /api/catalog/import` | Bearer | Clone dangkal repo `https://` (`url`, `subdir` opsional), nilai tiap skill (maks 50) lalu antrekan berstatus `queued`; tidak ada yang aktif; maks 10 impor per 24 jam dan 200 item antre | 400, 401, 422, 429 |
| `GET /api/catalog/recommended` | Bearer | Daftar katalog terkurasi (19.1) dari `catalog/curated.json`: repo, path, SHA yang dipin, lisensi, tier, status Windows, prasyarat, status (`available`/`queued`/`approved`/`rejected`) dan `installable`, `catalog_id` bila pernah diantre (1.9.4: item `rejected` diatur ulang dengan menghapus baris itu lewat rute hapus item katalog); hash isi tidak ikut | 401, 500 |
| `POST /api/catalog/recommended/{entry_id}/install` | Bearer | Antrekan item terkurasi (`queued`), tidak ada yang aktif. Skill: ambil tepat `commit_sha` yang dipin, cocokkan `tree_hash`. Server MCP (19.2): catat definisi yang ditinjau (`mcp.json`), risiko minimal `medium`, tanpa jaringan. Plugin (19.2): masuk antrean usulan plugin (`next` menunjuk Plugins & skills). Hash tidak cocok = `curated_hash_mismatch`; ikut kuota 10 impor/24 jam | 400, 401, 404, 409, 429 |
| `POST /api/catalog/recommended/check-updates` | Bearer | Bandingkan HEAD upstream tiap repo dengan SHA yang dipin (`ls-remote`, satu panggilan per repo): `pinned_commit`, `upstream_commit`, `update_available`, `error` (`unreachable`). Hanya informasi: tidak mengubah daftar dan tidak memasang | 401 |
| `POST /api/catalog/recommended/refresh` | Bearer (desktop) | Ambil daftar rekomendasi terbaru dari sumber pembaruan pemilik (`WORKS_UPDATE_FEED`, https, tanpa pengalihan, maks 1 MB): dipakai hanya bila bertanda tangan Ed25519 kunci pemilik, `sequence` lebih baru, dan seluruh item valid; hasil `{updated, sequence, added, removed, items}`. Tidak memasang atau mengantre apa pun. Tidak ada di akses jarak jauh | 401, 409 (`no_public_key`, `no_feed`, `rollback_refused`), 422 (`bad_signature`, `malformed`, `invalid_entries`, `too_large`), 502 (`download_failed`) |
| `GET /api/catalog/auto-approve` | Bearer | Sakelar persetujuan otomatis (1.9.0, mati bawaan), folder manifes pemilik, galat per berkas/item, dan keadaan sinkronisasi terakhir | 401 |
| `PUT /api/catalog/auto-approve` | Bearer | Body `{enabled?, folder?}`: menyalakan/mematikan persetujuan otomatis (dicatat di audit) dan mengubah folder manifes (absolut, bukan di dalam data/program Works; kosong = bawaan). Hanya UI desktop, tidak ada di akses jarak jauh | 400, 401, 422 |
| `POST /api/catalog/sync` | Bearer | Mulai sinkronisasi folder manifes di latar (202; maks 25 item per putaran; verifikasi mesin lalu antre, dan setujui otomatis bila sakelar menyala). Satu sinkronisasi pada satu waktu | 401, 409 |
| `GET /api/catalog/sync` | Bearer | Keadaan sinkronisasi (`status` idle/running/done/failed, `results` per item: approved, verified, queued, failed, invalid, skipped, deferred) | 401 |
| `POST /api/catalog/revoke-auto` | Bearer | Lepas semua item yang disetujui otomatis dan isinya belum diubah (`revoked`, `kept`); yang disetujui manual tidak disentuh | 401 |
| `GET /api/catalog/{item_id}` | Bearer | Item + isi yang akan dipasang (`SKILL.md`, berkas), temuan analisis skrip, dan revisi terpasang yang akan digantikan; `will_install_as` bila nama skill sudah dipakai sumber lain (dipasang sebagai `<pemilik-repo>-<nama>`), `install_problem` bila tidak ada nama yang bebas | 401, 404 |
| `POST /api/catalog/{item_id}/approve` | Bearer | Skill: pasang tepat salinan yang dinilai (hash dicocokkan), tandai `approved`, dan buka jaringan sandbox untuk host yang dideklarasikan. Server MCP (19.2): daftarkan dari definisi yang dinilai (`trust=ask`, versi dan perintah dipin) lalu setujui dan sambungkan seperti `/api/mcp/servers/{id}/approve` (respons memuat `connected`). Plugin: 409, disetujui di Plugins & skills | 401, 404, 409 |
| `POST /api/catalog/{item_id}/reject` | Bearer | Tolak (salinan dihapus); item yang sudah disetujui tidak bisa | 401, 404, 409 |
| `PUT /api/catalog/{item_id}/image` | Bearer | Pilih citra sandbox (`python:3.12-slim`/`node:22-slim`) atau kosongkan | 400, 401, 404, 422 |
| `DELETE /api/catalog/{item_id}` | Bearer | Hapus item dan salinannya | 401, 404 |
| `GET /api/skills` | Bearer | Daftar skill aktif (hash, revisi, penghitung pakai/sukses/gagal) beserta prasyaratnya (`requirements`: `bins`, `any_bins`, `env`, `os`, `tools`) dan `requirements_status` (`met`, `unmet` dengan alasan dan petunjuk instalasi Windows, 19.3) | 401 |
| `POST /api/skills/recheck` | Bearer | Tombol Recheck (19.3): kosongkan cache prasyarat (5 menit) lalu periksa ulang semua skill; `{skills: [{name, met, unmet}]}` | 401 |
| `GET /api/skills/{name}/env` | Bearer | Variabel yang dideklarasikan skill (prasyarat `env` dan `env_names` item katalog) dan apakah sudah diisi: `[{name, set}]` (19.4). Nilai tidak pernah dikembalikan; tidak ada di akses jarak jauh | 401, 404 |
| `PUT /api/skills/{name}/env/{variable}` | Bearer | Simpan nilai satu variabel milik skill di brankas (`skill_env_<hash>`). Hanya nama yang dideklarasikan; kunci Works (`GEMINI_API_KEY`, `WORKS_*`) dan variabel proses/proxy ditolak; nilai tanpa baris baru. Disuntik hanya ke sandbox `run_skill_script` bila ada item katalog `approved` untuk isi yang sama. Respons hanya status | 400, 401, 404, 422 |
| `DELETE /api/skills/{name}/env/{variable}` | Bearer | Cabut nilai yang tersimpan; 404 bila memang tidak ada | 400, 401, 404 |
| `GET /api/skill-proposals/{name}` | Bearer | Usulan beserta isi yang akan dipasang: `SKILL.md` (maks 20.000 karakter), daftar berkas, `diff` untuk pembaruan, peringatan; untuk ditinjau sebelum menyetujui | 401, 404 |
| `GET /api/skills/{name}` | Bearer | Detail skill + instruksi (tidak dihitung sebagai pemakaian) + riwayat versi + `requirements_status` (isi tetap bisa dibaca walau prasyarat belum terpenuhi) | 401, 404 |
| `POST /api/skills/install` | Bearer | Pasang dari `folder`/`zip`/`git(https)` ke ANTREAN persetujuan (tidak pernah langsung aktif); respons memuat laporan validasi + diff pembaruan | 400, 401, 422 |
| `GET /api/skill-proposals` | Bearer | Antrean usulan (dari pengguna atau agent) | 401 |
| `POST /api/skill-proposals/{name}/approve` | Bearer | Setujui usulan (validasi ulang + cek hash) | 401, 409 |
| `POST /api/skill-proposals/{name}/reject` | Bearer | Tolak usulan | 401, 404 |
| `POST /api/skills/{name}/rollback` | Bearer | Pulihkan isi revisi sebelumnya sebagai revisi baru | 401, 409 |
| `GET /api/plugins` | Bearer (desktop) | Plugin terpasang dan usulan yang menunggu persetujuan (komponen: skill, perintah server MCP, yang tidak diimpor, peringatan) | 401 |
| `POST /api/plugins/install` | Bearer (desktop) | Ajukan plugin dari `folder`/`zip`/`git` (https); hanya masuk antrean, belum aktif | 400, 401, 422 |
| `POST /api/plugins/{name}/approve` | Bearer (desktop) | Setujui: pasang skill, daftarkan dan sambungkan server MCP; tolak bila isi staging berubah atau ada konflik | 400, 401 |
| `POST /api/plugins/{name}/reject` | Bearer (desktop) | Tolak usulan dan hapus staging | 401, 404 |
| `DELETE /api/plugins/{name}` | Bearer (desktop) | Lepas plugin beserta skill dan server miliknya | 401, 404 |
| `GET /api/supervisor` | Bearer (desktop) | Status penilai: token terisi (tanpa nilai), batas dan pemakaian 24 jam, image/anggaran, registry beserta versi dan riwayat tes | 401 |
| `POST /api/supervisor/registry/{name}/withdraw` | Bearer (desktop) | Tarik versi aktif; versi sebelumnya aktif kembali | 401, 404 |
| `GET /api/supervisor/skill-requests` | Bearer (desktop) | Permintaan skill dari agent beserta status dan temuan | 401 |
| `POST /api/supervisor/skill-requests/process` | Bearer (desktop) | Proses satu permintaan sekarang (selain worker latar) | 401 |
| `POST /api/skills/{name}/restore` | Bearer (desktop) | Pulihkan skill yang dihapus lunak | 401, 404 |
| `GET /api/supervisor/tools` | Bearer (desktop) | Kandidat tool yang menunggu persetujuan (izin manifest, perubahan izin vs versi aktif, hasil tiap tahap, penghalang) dan daftar tool terdaftar | 401 |
| `POST /api/supervisor/tools/{name}/approve` | Bearer (desktop) | Setujui kandidat tool: semua tahap wajib lulus, isi disimpan tak berubah (hash dicek), versi diaktifkan di registry (dijalankan per panggilan di kontainer oleh `run_tool`) | 401, 404, 409 |
| `POST /api/supervisor/tools/{name}/reject` | Bearer (desktop) | Tolak kandidat tool | 401, 404 |
| `PUT /api/supervisor/tools/{name}/env/{variable}` | Bearer (desktop) | Isi variabel lingkungan yang diminta manifest tool (nilai terenkripsi di `secret_store`, hanya disuntikkan ke kontainer tool itu; tidak pernah dikembalikan) | 401, 404, 422, 503 |
| `DELETE /api/supervisor/tools/{name}/env/{variable}` | Bearer (desktop) | Hapus nilai variabel itu | 401, 404 |
| `POST /api/skills/{name}/enabled` | Bearer | Aktif/nonaktifkan | 401, 404 |
| `POST /api/skills/{name}/feedback` | Bearer | Catat hasil (`success`) | 401, 404 |
| `DELETE /api/skills/{name}` | Bearer | Hapus skill beserta versi lamanya | 401, 404 |
| `GET /api/schedule/jobs` | Bearer | Daftar tugas terjadwal (`?status=active/paused/done`) | 401, 422 |
| `POST /api/schedule/jobs` | Bearer | Buat tugas: `name`, `instruction`, `schedule_kind` + `schedule_spec`, `catch_up`, `max_seconds`, `max_steps`, `notify` | 400, 401, 422 |
| (catatan 18.5) `POST/PATCH /api/schedule/jobs` | Bearer (desktop) | Kolom `mode` job: `manual` (bawaan, berhenti di `needs_approval`), `plan` (meneliti dan menyimpan rencana di hasil run, tanpa efek samping), `auto` (aturan Auto; hanya dari desktop karena penulisan jadwal tidak ada di daftar putih remote) | 422 |
| `GET /api/schedule/jobs/{job_id}` | Bearer | Detail tugas | 401, 404 |
| `PATCH /api/schedule/jobs/{job_id}` | Bearer | Ubah sebagian kolom (mengubah jadwal menghitung ulang waktu berikutnya) | 400, 401, 404, 422 |
| `GET /api/schedule/jobs/{job_id}/envelope` | Bearer (desktop) | Amplop izin job (18.5b): `envelope`, `hash` yang harus dilihat pemilik, `summary` bahasa biasa, `approved` (hash cocok dengan isi job sekarang) | 401, 404 |
| `PUT /api/schedule/jobs/{job_id}/envelope` | Bearer (desktop) | Simpan amplop `{read_folders, write_folders, tools, shell_patterns, max_actions}` (tanpa drive utuh, jalur terlarang, atau shell bebas); BELUM berlaku, persetujuan lama dicabut | 400, 401, 404, 422 |
| `POST /api/schedule/jobs/{job_id}/envelope/approve` | Bearer (desktop) | Body `{hash}` = hash yang dilihat pemilik; job berubah sejak itu = 409; dicatat di audit | 401, 404, 409, 422 |
| `DELETE /api/schedule/jobs/{job_id}/envelope` | Bearer (desktop) | Hapus amplop dan persetujuannya | 401, 404 |
| `DELETE /api/schedule/jobs/{job_id}` | Bearer | Hapus tugas beserta riwayatnya | 401, 404 |
| `POST /api/schedule/jobs/{job_id}/pause` | Bearer | Tahan jadwal | 401, 404 |
| `POST /api/schedule/jobs/{job_id}/resume` | Bearer | Lanjutkan (dihitung dari sekarang, tanpa mengejar yang terlewat) | 400, 401, 404 |
| `POST /api/schedule/jobs/{job_id}/run-now` | Bearer | Jalankan sekarang tanpa menggeser jadwal | 401, 404, 409 (masih berjalan) |
| `GET /api/schedule/jobs/{job_id}/runs` | Bearer | Riwayat eksekusi tugas | 401, 404 |
| `POST /api/schedule/runs/{run_id}/stop` | Bearer | Hentikan eksekusi yang sedang berjalan | 401, 404, 409 |
| `POST /api/schedule/preview` | Bearer | Pratinjau waktu berikutnya untuk formulir (tanpa menyimpan) | 400, 401, 422 |
| `GET /api/subagents/settings` | Bearer | Pengaturan global subagent (aktif, `max_parallel`, `max_per_task`, `max_items_per_call`, `default_profile`, `max_tokens_per_subagent`, `max_tokens_per_task`, `skill_char_budget` = batas total karakter skill di prompt satu subagen; 0 = tanpa batas) | 401 |
| `PUT /api/subagents/settings` | Bearer | Ubah sebagian pengaturan global | 400, 401, 422 |
| `GET /api/subagents/tool-warnings` | Bearer | Peringatan kombinasi tool berisiko untuk checklist (`?tools=a,b`), tanpa menyimpan | 401 |
| `GET /api/subagents/tools` | Bearer | Katalog tool untuk checklist: dapat dipilih, butuh persetujuan, terkunci + alasan | 401 |
| `GET /api/subagents/profiles` | Bearer | Daftar profil subagent (termasuk yang dimatikan, `enabled`); tiap profil membawa `warnings` (tool berisiko) dan `availability_warnings` (skill/tool yang tidak tersedia, nonaktif, `tampered`, atau prasyarat belum terpenuhi; 19.11) | 401 |
| `POST /api/subagents/profiles` | Bearer | Buat profil (`id`, `name`, `instruction`, `tools`, `skills`, `model`, batas, `enabled` bawaan true) | 400, 401, 409 (`default_profile_in_use`), 422 |
| `GET /api/subagents/profiles/{profile_id}` | Bearer | Detail profil | 401, 404 |
| `PATCH /api/subagents/profiles/{profile_id}` | Bearer | Ubah profil (`model: null` = ikut model peran; `enabled` = sakelar per profil: profil mati tidak ditawarkan ke model dan tidak bisa dipanggil, profil default tidak bisa dimatikan) | 400, 401, 404, 409 (`default_profile_in_use`), 422 |
| `DELETE /api/subagents/profiles/{profile_id}` | Bearer | Hapus profil (termasuk bawaan) | 401, 404 |
| `POST /api/subagents/profiles/{profile_id}/duplicate` | Bearer | Duplikasi profil ke `new_id` | 400, 401, 422 |
| `POST /api/subagents/profiles-reset-defaults` | Bearer | Kembalikan Peneliti dan Peringkas ke nilai asli | 401 |
| `GET /api/subagents/proposals` | Bearer | Usulan profil subagen dari model utama yang menunggu keputusan (20.3 tahap C): `fields`, `reason`, `similar_to`, `warnings`, `availability_warnings`; `max_open` = 3 | 401 |
| `POST /api/subagents/proposals/{proposal_id}/create` | Bearer | PEMILIK membuat profil dari usulan; field yang dikirim menggantikan isi usulan (`id` baru boleh); profil SELALU mulai mati | 400, 401, 404 (`not_found`), 409 (`already_decided`), 422 |
| `POST /api/subagents/proposals/{proposal_id}/dismiss` | Bearer | Tolak usulan; id yang sama tidak diusulkan ulang sampai direset | 401, 404, 409 |
| `POST /api/subagents/proposals-reset-dismissed` | Bearer | Lupakan penolakan (id yang pernah ditolak boleh diusulkan lagi) | 401 |
| `GET /api/subagents/runs` | Bearer | Riwayat subagent (`?parent_task_id=`, `limit`) | 401, 422 |
| `GET /api/secrets` | Bearer | Status semua rahasia/API key (sumber `gui`/`env`/`none`, 4 karakter terakhir); nilai tidak pernah dikembalikan | 401 |
| `PUT /api/secrets/{name}` | Bearer | Isi/ganti rahasia dari GUI (terenkripsi; menang atas `.env`; klien provider dibangun ulang tanpa restart) | 400, 401, 422 |
| `DELETE /api/secrets/{name}` | Bearer | Hapus rahasia GUI (kembali ke `.env` bila ada) | 400, 401, 404 |
| `POST /api/secrets/{name}/test` | Bearer | Uji kunci ke penyedia (Gemini/Groq/Anthropic/Tavily); tidak mengembalikan kunci | 400, 401 |
| `GET /api/notifications/channels` | Bearer | Kanal notifikasi yang tersedia/direncanakan dan kejadian yang bisa dipilih | 401 |
| `GET /api/notifications` | Bearer | Daftar notifikasi (`?channel=`, `?unread=`, `?limit=`) | 401 |
| `POST /api/notifications/read` | Bearer | Tandai dibaca (`id` kosong = semua) | 401, 422 |
| `GET /api/notifications/stream` | Bearer | SSE notifikasi kanal `desktop` (`id:` = id notifikasi; `Last-Event-ID` / `?after=`) | 401 |
| `GET /api/favicon` | Bearer | Favicon (query `domain`) sumber web (11.2w): backend mengambil langsung dari situs sumber (SSRF dijaga: host publik, IP publik yang dipin, https, redirect ≤3, ≤100 KB, hanya PNG/ICO/GIF/JPEG/WebP), cache disk; header `nosniff` + CSP sandbox | 400 (domain tidak sah), 401, 404 (tidak ada ikon) |
| `GET /api/files/{path}` | Bearer | Sajikan blob lokal; hanya `ai-generated/` dan `chat-uploads/`, header `nosniff` + CSP sandbox | 401, 404 (tidak ada, di luar folder, atau path traversal) |
| `GET /api/memory/preferences` | Bearer | Daftar preferensi akun | 401, 403, 503 |
| `PUT /api/memory/preferences/{key}` | Bearer | Ubah preferensi | 400, 401, 403, 409, 503 |
| `DELETE /api/memory/preferences/{key}` | Bearer | Hapus keras preferensi | 401, 403, 404 |
| `POST /api/memory/preferences/{key}/undo` | Bearer | Batalkan simpan otomatis | 401, 403, 404, 409 |

Endpoint lama `POST /api/chat-v2` dan `POST /api/chat` sudah dihapus (Phase 238).

Bentuk frame SSE dan urutannya: [architecture.md](architecture.md) dan [response-segments.md](response-segments.md).
# Phase 292 — API pohon percakapan

- `POST /api/chat/stream` menerima form opsional `regenerate_of=<assistant_message_id>` atau `edit_of=<user_message_id>` (tidak boleh keduanya). Keduanya memerlukan mode pohon non-incognito.

- `POST /api/conversations/{conversation_id}/active-branch` body `{ "message_id": "..." }` mengaktifkan subtree dan mengembalikan jalur aktif.
- `GET /api/conversations/{conversation_id}/side-chats` (14b.B3b; satu-satunya API side chat sejak 14b.10c, endpoint pin tunggal `/side-chat` dihapus) mengembalikan `{side_chats: [{id, conversation_id, anchor_message_id, title, position, messages, updated_at}]}` berurutan menurut `position`. `POST /api/conversations/{conversation_id}/side-chats` body `{anchor_message_id, messages?, title?}` membuat tab (`201`; `422 invalid_anchor` bila anchor bukan jawaban asisten percakapan ini; `409 too_many_side_chats` di atas 8 tab). `PATCH /api/conversations/{conversation_id}/side-chats/{side_chat_id}` body `{title?, position?, messages?}`; `DELETE /api/conversations/{conversation_id}/side-chats/{side_chat_id}` mengembalikan `{deleted: true}`. Endpoint pin tunggal di atas bekerja pada tab pertama sampai 14b.10c.
- `GET /api/conversations/{conversation_id}/context` (14b.B3a) mengembalikan `{used_tokens, limit_tokens, model}`: perkiraan token jalur aktif (ringkasan berjalan + pesan yang belum terangkum), batas konteks model (`null` bila model tidak dikenal), dan model percakapan.
- `PUT /api/messages/{message_id}/chapter` body `{title}` (1-120 karakter) membuat atau mengganti nama chapter; `DELETE /api/messages/{message_id}/chapter` menghapusnya (`{deleted: true}`, `404` bila tidak ada). `GET /api/conversations/{conversation_id}/active-path` kini juga memuat `chapters` (hanya pesan di jalur aktif) (14b.B3c).
- `GET /api/ui-settings` dan `PUT /api/ui-settings` (14b.B3d) membaca dan menyimpan `{developer_mode: false, auto_mode_warning_ack: false, tool_activity_view: collapsed|expanded}`; `422` untuk nilai atau kunci tak dikenal.
- Profil subagen (`POST /api/subagents/profiles`, `PATCH /api/subagents/profiles/{profile_id}`) menerima dan mengembalikan `icon` dan `tint` (14b.B3e); nilai di luar daftar = `400`. Artifact `web-app` membawa `source: {type: plugin|skill|model, name}` (14b.B3f). Pesan asisten tersimpan dengan `input_tokens`, `output_tokens`, `cost_usd`, `fallback_from`, `duration_ms`, `final_status`, `error_code` (14b.B3g).
- `GET /api/subagents/runs/{run_id}/events` (14b.B4b; query `after`, `limit`) mengembalikan `{run_id, status, events: [{seq, created_at, type: tool_activity, ...}]}` (langkah tool run subagen, bentuk sama dengan frame chat utama); `404 run_not_found`. `POST /api/subagents/runs/{run_id}/stop` menghentikan satu run (`{stopping: true}`; `409 run_not_running`) tanpa menyentuh run lain atau induknya.
- Setiap pesan di `active-path` kini juga memuat kolom pemakaian 14b.B3g: `input_tokens`, `output_tokens`, `cost_usd` (NULL bila model belum diberi harga), `fallback_from`, `duration_ms`, `final_status` (`done`/`stopped`/`failed`/`timeout`), dan `error_code` (NULL = tidak dilaporkan atau pesan lama). Sebelum audit B3 kolom ini tersimpan tetapi tidak ikut di payload.
- Artifact `web-app` membawa `source: {type, name}`: `skill` (nama skill yang dimuat lewat `use_skill` di giliran itu), `plugin` (nama plugin bila skill itu berasal dari plugin, `origin` = `plugin:<nama>@<versi>`), atau `model` (bawaan). Yang terakhir dimuat di giliran itu menang (`artifacts.note_source`, `run_context.RunContext.artifact_sources`).
- `GET /api/conversations/{conversation_id}/active-path` memuat per pesan asisten: `tool_activity` (daftar frame terakhir per panggilan, 14b.B4a), `reasoning` (14b.B4c), dan `learned: [{proposal_id, kind: memory|skill, memory_id?, summary, status}]` (14b.B4f). `GET .../pending-question` memuat `partial_text` (teks sebelum jeda, 14b.B4e). Pesan asisten yang berhenti di tengah tersimpan dengan `final_status` `stopped`/`timeout`/`failed` dan teks parsialnya. Frame SSE `learning_update {message_id, items}` (14b.B4f) dikirim di ekor stream utama dan resume, setelah jawaban final, bila thread belajar selesai dalam 6 detik dan menghasilkan sesuatu; `items` berbentuk `learned` di atas. Tanpa hasil atau bila terlambat, tidak ada frame dan klien menarik `learned` dari `active-path`.
- `POST /api/chat/stream` juga menerima form `side_chat_of=<conversation_id>`, `side_anchor=<assistant_message_id>`, `side_history` (JSON `[{role,text}]`, maks 20 giliran) untuk Side Chat /btw (Phase 303): giliran tanpa penulisan apa pun (pesan, status, memori, chip, catatan Explain), konteks = percakapan sampai anchor + riwayat side chat, tool hanya `web_search` dan kalkulator, tanpa artifact/perbaikan kapabilitas/gambar. Pertanyaan tentang file/artifact main chat dijawab tanpa memanggil model dan menambah frame `{"type":"side_chat_redirect","question"}` sebelum `done`. Tidak boleh bersama `regenerate_of`/`edit_of` (`400 side_chat_unsupported`).
- Frame SSE `explain_notes` (Phase 302): `{type, message_id, notes:[{id, block_index, anchor_quote, kind, title, body}]}` dikirim setelah `done` bila ada catatan. Sejak 7.9b-1 catatan dari `GET /api/messages/explain-notes` dan dari POST juga memuat `origin` (`auto`|`selection`), `versions` (`[{title, body, kind, created_at}]`, maks 5) dan `current` (indeks versi aktif); `kind/title/body` selalu cermin versi aktif. Catatan lama tanpa `versions` dibaca sebagai satu versi, `origin: auto`. Catatan seleksi juga memuat `quote`.
- `POST /api/conversations/{conversation_id}/fork` body sama membuat percakapan berjudul `Branch of <judul>` dari jalur akar menuju pesan target.

**Format galat (Fase 12.4):** semua galat HTTP berbentuk `{"detail": {"code": "...", "message": "..."}}`. `code` adalah pengenal stabil (huruf kecil/garis bawah; `http_<status>` untuk galat umum tanpa kode khusus), `message` kalimat bahasa Inggris untuk pengguna. Galat validasi request (422) memakai `code: validation_error` dengan daftar `errors`. Lihat `api_errors.py`.

## Phase 282-FE2 — pemulihan pertanyaan pada jalur pohon

`GET /api/conversations/{conversation_id}/pending-question` memakai Bearer get_current_user, lalu memverifikasi tree_mode (flag dan kapabilitas DB), kepemilikan conversation, pending dengan filter user_id AND conversation_id, dan jalur aktif. Respons 200: {conversation_id, pending_question:null|{id,conversation_id,tool_name,questions,parent_message_id,expected_leaf_id}}. tool_name selalu ask_user_question. Endpoint read-only: tidak mengklaim, menyentuh status, mengurangi kuota, atau memanggil provider.

Parent harus pesan user di conversation dan path aktif; expected leaf harus sama dengan active_leaf_id serta akhir snapshot path. Parent boleh berada lebih awal pada path (regenerate jawaban lama). Pending legacy tanpa metadata pohon, invalid, off-path, atau running dengan lease aktif/tidak terbaca tidak ditawarkan. Running dengan lease kedaluwarsa dapat ditawarkan. State/model/system_instruction/contents/signature/attempt/lease hanya dibaca server, tidak dikirim. Pertanyaan plain text di-whitelist: <=4 questions, question4000/header12, <=4 options (opsi asumsi dipertahankan), label500/description2000/preview4000, boolean multiSelect/rank dan input_type text|number|date. Shape yang tidak layak menghasilkan null.

409 tree_disabled; 404 conversation tidak dimiliki/tidak ada; 503 pending_question_unavailable untuk kegagalan storage/probe/path (fail closed). Tidak ada fallback legacy saat GET gagal. POST /api/chat/ask-user-response mengecek ulang parent/path/leaf pada tree checkpoint sebelum kuota/klaim; cabang berubah/kapabilitas tree mati ->409 pending_branch_changed, storage error->503 pending_question_unavailable. Legacy state tanpa metadata pohon tetap memakai alur lama.

## R02 — resume generation-safe

Body endpoint resume tetap memakai `pending_id`; ID itu kini adalah generation capability yang berotasi setiap checkpoint diganti. Respons SSE dan bentuk kartu tidak menambahkan state, signature, lease, atau `attempt_id`. Setelah finalisasi telah commit tetapi koneksi HTTP terputus, request ulang `pending_id` yang sama menghasilkan terminal receipt kanonik dan tidak menjalankan model kedua kali. Database/RPC lama atau error RPC berhenti dengan `503 pending_resume_generation_unavailable`; server tidak menjalankan fallback mutasi lama.


## 14b.B2: kontrak kartu keputusan (`kind`, `id`, `detail`)

Setiap item di `questions` (frame SSE `ask_user_question` dan `GET .../pending-question`) kini membawa, selain `question`/`header`/`options` lama:

- `kind`: `question` (dari model), `approval` (kartu izin tool), `plan` (kartu Rencana). Field sistem (`kind`, `tool`, `target`, `reason`, `expires_at`, `detail`, `diff`) yang diisi model dibuang; model tidak bisa menyamar sebagai kartu izin.
- `options[].id` (stabil; `opt-<n>` bila model tidak memberi) dan `options[].tone` (`primary`/`danger`/`neutral`). Kartu izin memakai `approve`, `approve_session`, `deny`; kartu Rencana `run_manual`, `run_auto`, `revise`, `cancel`. Jawaban (`selected`) boleh `id` atau label Inggris kartu itu; label Indonesia lama tidak lagi diterima, dan kartu tanpa `kind` dianggap pertanyaan biasa.
- Kartu izin: `summary` (judul satu baris), `tool`, `target` (perintah/jalur/URL), `reason` (satu kalimat), `expires_at` (ISO UTC = waktu tanya + batas waktu kebijakan), `detail` `{type: code|diff|command|path|text, language?, text}`. `detail.text` dan `diff` dikembalikan utuh (batas 100.000 karakter) saat kartu dimuat ulang; `question` lama tetap dipotong 4.000.
- `GET /api/activity` menambah `kind` pada item `pending` dan ringkasannya satu baris Inggris dari `kind` + `tool` + `target`.
- R4a (14b): `GET .../active-path` per pesan asisten memuat `tool_activity[].text_offset` (posisi sisip di teks jawaban; tidak ada pada pesan lama), `reasoning_duration_ms` dan `reasoning_text_offset` (hanya bila tersimpan; `reasoning` tetap string), dan `duration_ms` giliran. Frame SSE `done`/`response_done` membawa `duration_ms`; frame `reasoning` membawa `duration_ms` dan `text_offset`. Lihat [gemini-client.md](gemini-client.md).
