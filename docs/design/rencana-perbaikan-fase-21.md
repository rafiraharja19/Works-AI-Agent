# Rencana perbaikan Fase 21 (turunan audit backend)

Status: **disetujui pemilik 2026-10-31 (butir 4 dan 5 di §6 masih menunggu keputusan); eksekusi dimulai dari 21.1.** Dasar: [audit-backend.md](audit-backend.md) (laporan), [audit-backend-verifikasi.md](audit-backend-verifikasi.md) (bukti dan lokasi nyata), [audit-backend-data.md](audit-backend-data.md) (data mentah). Titik dasar kode: `main` sesudah PR #155. Aturan kerja mengikuti `CLAUDE.md` dan `docs/PLAN.md`: satu sub-fase satu cabang `fase-21-N-slug` dari `main`, commit `git -c user.name="RAFI RAHARJA" commit`, PR, CI hijau, merge commit, tanpa push langsung ke `main`, penerbitan rilis hanya oleh pemilik. Implementasi oleh Sonnet, tinjauan/audit oleh Opus.

## 0. Status verifikasi yang menjadi dasar rencana
* Seluruh temuan sekarang punya status. 7 Tinggi TERKONFIRMASI. Sapuan H (44) terverifikasi silang: 43 TERKONFIRMASI, H-27 DITOLAK (desain `tailscale serve`), H-35 dan H-36 tinggal MUNGKIN Rendah. Butir MUNGKIN sapuan A-G (28) diputuskan: 22 TERKONFIRMASI, 5 DITOLAK (A-L1-02, D1-31, D1-36, D1-39, D2-14), **hanya D1-15 tetap MUNGKIN** (butuh Docker Desktop Windows nyata). Dua tambahan: EGRESS-IP TERKONFIRMASI (Rendah), `routers/tasks.py` `last_event_id` DITOLAK.
* Lokasi nyata ada di tabel verifikasi. **Nomor baris D1 dan sebagian H di data mentah salah; pakai kolom "lokasi nyata".** Setiap sub-fase wajib memverifikasi ulang baris dengan `grep` sebelum mengedit (kode bisa bergeser sejak audit).
* Temuan Rendah yang hanya "jejak kode" tidak boleh diperbaiki tanpa tes yang membuktikan perilaku sebelum/sesudah.

## 1. Aturan umum semua sub-fase
1. **Tes dulu (merah → hijau).** Untuk setiap ID Tinggi/Sedang tulis tes yang gagal di `main` (atau ubah probe `scripts/manual/audit_backend_*.py` menjadi tes `test_*.py` offline), baru perbaiki. Probe yang sudah ada (`audit_backend_verify_subagent/gate_email/channel/secrets_extraction`, `audit_backend_probe_learning/capabilities`) menjadi tes regresi.
2. Dokumentasi di commit yang sama (PLAN §0.4): modul baru → `services/agent/docs/code-map.md`, rute → `api-endpoints.md`, env → `environment.md`, migrasi → `database.md`, tool → `tools-and-permissions.md`. `test_docs_sync` hijau. Migrasi berikutnya = 0061.
3. Suite `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (baseline 4200 lulus, 7 dilewati; jumlah tes akan naik). Probe dua kali identik.
4. Teks UI baru bahasa Inggris; dokumen proyek bahasa Indonesia; file Python newline LF; teks UI mengikuti `docs/design/apple-design.md`.
5. Audit/tinjauan per sub-fase (PLAN §0.7): `code-review` medium, ditambah tinjauan keamanan untuk 21.1, 21.2, 21.6.
6. Jangan sentuh DB nyata dan `D:\VSCode\TaskuBuddyWebDevelopment`; probe hanya dengan `WORKS_DATA_DIR` sementara.
7. Tiap sub-fase mengakhiri dengan memperbarui entri Fase 21 di `docs/PLAN.md` dan kolom status ID di `audit-backend.md` (TERKONFIRMASI → DIPERBAIKI + commit).

## 2. Urutan dan dependensi
`21.1` (keamanan) → `21.2` (integritas data/giliran) → rilis patch yang disarankan **1.9.8** (21.1 + 21.2) → `21.3` (bahasa dan gate) → `21.4` (intensi natural) → `21.5` (belajar agresif; **wajib sesudah 21.1**: AB-07-01 dan AB-06-01) → `21.6` (supervisor, plugin, workflow, tool) → `21.7` (sisa). Fase 14b (rilis 1.10.0) tetap sesudah keputusan pemilik; 21.3-21.5 sebaiknya sebelum 14b karena mengubah perilaku jawaban yang akan dipoles UI.

## 3. Sub-fase

### 21.1 Keamanan kanal, subagen, eksekusi ganda, regex `$` (cabang `fase-21-1-keamanan`; rilis 1.9.8)
Tujuan: menutup semua jalur di mana pihak ketiga atau subagen dapat bertindak sebagai pemilik.

| # | ID | Perubahan | Berkas utama | Tes |
|---|---|---|---|---|
| 1 | AB-06-01 (B-F1) | `request_approval`: bila `context.subagent`, izin sesi, allow rule, smart approval, Auto, dan envelope **tidak berlaku**; tindakan dikembalikan sebagai `needs_approval`/`proposed_action` ke induk. Sesuai kontrak `subagents.py:8`. Konteks subagen membawa penanda, bukan hanya `conversation_id` induk | `tools_local.py` (`request_approval`, ~668-702), `approval_policy.py`, `auto_mode.py`, `smart_approval.py`, `subagents.py` | ubah `audit_backend_verify_subagent.py` menjadi tes: setelah "Setujui sesi ini", subagen tetap tidak mengeksekusi; induk tetap jalan |
| 2 | AB-09-01 (C-F1) | `authenticated()`: parse `Authentication-Results` per properti (`dkim=`, `dmarc=` sebagai pasangan kunci-nilai di luar `smtp.mailfrom=`/komentar), `header.from` wajib cocok, tolak bila ada beberapa authserv | `email_gateway.py:86-105` | tes header asli lolos; header dengan `smtp.mailfrom=dkim=pass.dmarc=pass@evil.com` ditolak; header ganda |
| 3 | AB-07-01 (C-F2) | **Provenance pesan.** Tambah penanda `origin` (`owner` / `channel_untrusted` / `tool`) pada pesan; migrasi 0061 `messages.origin` (default `owner`). `_prepare_chat_stream` menerima `origin` dari `channels.receive_message` (webhook/email/scheduler = `channel_untrusted`; Telegram/WhatsApp pemilik terpasang = `owner`). `learning`, `learning_habits`, `account_memory.auto_save`, `memory_save`, `about_me_update`, `create_skill` menolak/menyaring sumber `channel_untrusted` | `channels.py`, `chat_pipeline/stream_response.py`, `learning.py`, `learning_habits.py`, `account_memory.py`, `tools_memory.py`, `store/migrations/0061_*.sql` | `audit_backend_verify_channel.py` → tes (payload "from now on reply in English" tidak mengubah preferensi); habit review mengabaikan baris `channel_untrusted`; migrasi naik/turun aman |
| 4 | AB-09-05, AB-10-01, D2-31, H-10, B-F20 (AB-05 bagian) | Escape/enkode penutup tag untuk `<webhook_payload>`, `<step_output>`, `<workflow_input>`; `untrusted.mark` pada semua keluaran `tool_runtime.run()`/`list_tools`, cabang `web_search` di `_dispatch_any_tool_call`, dan list/get reminder | `webhooks.py:162-165`, `workflows.py:283-295`, `tool_runtime.py:280,287,155,292,297-299`, `chat_pipeline/helpers.py:93-107`, `tools_reminders.py:142-166` | payload berisi `</webhook_payload>` tidak keluar blok; galat tool tidak tampil tanpa tanda |
| 5 | AB-02-01 (A-L2-01), AB-11-07 (G-02) | **Idempotensi aksi disetujui.** Simpan hasil eksekusi (atau penanda "dieksekusi" + id) di checkpoint `pending_tool_calls` sebelum memanggil model; resume memakai hasil tersimpan, tidak mengeksekusi ulang; heartbeat/perpanjang lease agar lanjutan panjang tidak `stale` | `gemini_client.py` (~1155-1190), `pending_tool_calls.py`, `store/rpc.py:126,151,196-201`, `chat_pipeline/resume_response.py:282-318`, migrasi 0061/0062 bila perlu kolom | tes: aksi sukses → model gagal → resume ulang tidak mengeksekusi kedua kali; lease habis di tengah lanjutan |
| 6 | AB-11-01 (C-F9) | `restore_bundle`: tolak entri ZIP dengan huruf drive, `..`, path absolut, ADS; validasi sebelum ekstrak; ekstrak ke folder sementara | `store/bundle.py:53,76-96` | ZIP dengan `files/C:/...` ditolak (probe sudah ada) |
| 7 | Keluarga regex `$` (D1-10, H-14, H-26, G-23, AB-05 mcp) | Ganti `re.match(...$)` dengan `fullmatch`/`\Z` dan tolak karakter di luar himpunan pada `HOST_RE`, `NAME_RE`, `ENV_RE`, `FUNCTION_NAME_RE`, daftar putih remote, `request_context` ID; `valid_hosts` tidak boleh meloloskan `"x.internal\n"` | `tool_net.py:23,43`, `supervisor/gates.py:30-36,217,233`, `supervisor/registry.py:23,71`, `secret_store.py:24,148,203`, `remote_access.py:38,66`, `request_context.py:22,70` | tes tiap regex dengan akhiran `\n`; `valid_hosts(["metadata.google.internal\n"])` ditolak |
| 8 | AB-12-03 (E-10, E-11) | Denylist referensi env berbasis allowlist (bukan daftar tolak tetap); `resolve_env` hanya menyuntik variabel yang dideklarasikan; ikat HMAC `file_uri_tokens` ke pengguna/percakapan/kedaluwarsa dan jadikan mode enforce bawaan setelah migrasi klien | `secret_patterns.py:16,75-87`, `secret_store.py:230-236`, `file_uri_tokens.py:64-88` | `denied_ref_reason('env:FILE_URI_SIGNING_SECRET')` mengembalikan alasan |
| 9 | AB-08-08 (D1-04), H-14 efek, EGRESS-IP | Saring keluaran penilai/fixer dengan `secret_patterns`; tolak IP privat/loopback/link-local/metadata setelah resolve di proxy egress | `supervisor/judge_runner.py`, `fixer_runner.py`, `skill_worker.py:92,201`, `supervisor/egress/egress_proxy.py:35-36,73` | tes redaksi; tes resolve ke 169.254.169.254 ditolak |

Risiko: sedang. Tes jalur resume (item 5) dan skema pesan (item 3) adalah bagian paling berisiko; jalankan `test_resume_parity`, `test_action_idempotency`, `test_migration_upgrade`. **Keputusan pemilik (2026-10-31):** (a) nilai bawaan `origin` untuk pesan lama = `owner`, (b) Telegram "Setujui sesi ini" (C-F10) dipertahankan (lihat §6).

**Status eksekusi 21.1 (cabang `fase-21-1-keamanan`, suite penuh 4234 tes, 0 gagal):**
* SELESAI: item 1 (AB-06-01), 2 (AB-09-01), 3 (AB-07-01, migrasi 0061), 4 (AB-09-05, AB-10-01, H-10, B-F20), 5 sebagian (AB-02-01 idempotensi aksi disetujui, migrasi 0062), 6 (AB-11-01), 7 (keluarga regex `$` → `\Z`), 8 sebagian (AB-12-03: `FILE_URI_SIGNING_SECRET` dan `API_TOKEN` ditolak), 9 sebagian (EGRESS-IP).
* DIPINDAH ke 21.2 (dengan catatan, bukan dibuang): G-02 (lease/heartbeat lanjutan panjang), AB-12-03 sisa (`resolve_env` hanya variabel yang dideklarasikan; ikat HMAC `file_uri_tokens` ke pengguna/percakapan dan mode enforce bawaan), AB-08-08 (saring keluaran penilai/fixer dengan `secret_patterns`).
* Catatan perilaku: `scheduler` dihitung `channel_untrusted`, sehingga job terjadwal tidak lagi memakai `memory_save`/`about_me_update`/usulan skill (sesuai rencana awal).

### 21.2 Integritas giliran, provider, data, rahasia (cabang `fase-21-2-integritas`; rilis 1.9.8 bersama 21.1)
| # | ID | Perubahan | Berkas utama | Tes |
|---|---|---|---|---|
| 1 | AB-04-01 (L3-01) | Konversi `file` → `inline` (gambar/PDF/teks) untuk adapter non-Gemini; unggah Gemini Files hanya bila model Gemini | `chat_pipeline/files.py:121-151`, `providers/messages.py:62-64`, `providers/openai_compat.py:63-64`, `providers/anthropic.py:51-52` | adapter palsu non-Gemini menerima lampiran gambar |
| 2 | AB-14-01 (E-01) | `normalize_status`: token utuh/awalan, tolak negasi (tidak/belum/kurang/sulit/un-/not) di ID/EN | `file_extraction.py:98-101` | `audit_backend_verify_secrets_extraction.py` → tes |
| 3 | AB-12-01, 12-02 (E-06, E-07, E-09), E-08 | Regex redaksi untuk JSON berkutip dan `Authorization: Basic`; satu daftar pola (`gsk_`, `github_pat_`) dipakai redaksi dan gerbang; kunci privat tanpa END disensor sampai akhir, tanpa regex kuadratik | `secret_redaction.py:22-39`, `secret_patterns.py:22-25` | probe jadi tes |
| 4 | AB-11-03 (G-01) | Pemulihan juga membaca ZIP (ekstrak `.db`) dan pemangkasan per jenis, tidak satu antrean | `store/recovery.py:59`, `store/retention.py:26-31,123-135`, `routers/backups.py:43-47` | 10 ZIP baru + DB rusak → pemulihan ditemukan |
| 5 | AB-11-04, 11-05, 11-06, 11-08 (G-04, G-05, G-06, G-03, D2-19) | `restore_database`: jalankan `migrate` pada salinan dulu, pulihkan rahasia dalam satu transaksi; tangkap galat lain dan audit; `restore_bundle`: ekstrak ke sementara lalu tukar, batas ukuran; `COMMIT` gagal → `ROLLBACK`; `_strip_secrets` tangkap `OperationalError` spesifik dan hapus salinan bila gagal | `store/maintenance.py:31-46,147-153`, `store/bundle.py:76-96`, `store/db.py:181-184,230-240`, `auto_approve.py:82-90` | tes migrasi gagal tidak menghapus rahasia; `COMMIT` gagal tidak menjebak koneksi |
| 6 | AB-04-02, 04-03 (L3-02, L3-03) | Tambal call yatim di `pair_tool_ids`; provider `kind=gemini` tambahan memakai `api_key_ref` sendiri | `providers/common.py:137-154`, `provider_router.py:487-492` | tes pasangan tool call |
| 7 | AB-03-09, AB-03-12 (D3-14, D3-23) | Buang artifact/staged bila outcome BLOCKED/diganti; teruskan `plan` ke `gated_agentic_stream` di resume | `quality_gate.py:1122-1128`, `chat_pipeline/resume_response.py:154-172` | tes gate di resume memblokir dosis tak terdukung |
| 8 | E-12, AB-14-03 (E-13) | `get_file`: pastikan target di bawah `files_dir()/ai-generated` atau `chat-uploads`, cek `status/expires_at`; bebaskan kuota, bersihkan incognito berkala | `routers/files.py:23-47`, `chat_files.py:59-65`, `main.py:278`, `storage_utils.py:75` | `blob_path('ai-generated/../shell-output/x.txt')` ditolak |
| 9 | AB-02-02 (L2-02), AB-02-04 | Satukan pembangun daftar tool dan `grounding_prefix` stream/resume; pindahkan blok pra-`try` ke dalam | `resume_response.py:71-141`, `stream_response.py:386,449-452` | tes paritas (`test_resume_parity`) |
| 10 | AB-11-09, G-07, G-08, G-09, G-12 | Pesan ringkasan action memakai `parent_id` daun aktif + `advance_active_leaf`; `delete_messages_from` per cabang dan cek run `generating`; tolak upload tanpa nama; isolasi per langkah startup/shutdown | `routers/chat_actions.py:161-167`, `store/chat_data.py:118-121`, `upload_limits.py:124`, `main.py:277-371` | tes pohon tidak membuat akar yatim |

Risiko: sedang (resume, restore). Rilis: gabungkan dengan 21.1 sebagai **1.9.8**.

**Status eksekusi 21.2 (cabang `fase-21-2-integritas`, suite penuh 4264 tes, 0 gagal):**
* SELESAI: item 1 sebagian (AB-04-01: adapter non-Gemini mengganti rujukan file dengan catatan teks, tidak lagi `ValueError`; konversi lampiran ke inline penuh BELUM), 2 (AB-14-01), 3 (AB-12-01, AB-12-02, E-08, E-09), 4 (AB-11-03), 5 sebagian (AB-11-04 migrasi pada salinan dulu + rahasia selalu kembali, AB-11-06 COMMIT gagal di-rollback, D2-19 `_strip_secrets`), 6 (AB-04-02, AB-04-03), 7 (AB-03-09, AB-03-12; ringkasan rencana resume kini memuat `explicit_limits` dan `completion_checks`), 8 sebagian (E-12), 10 sebagian (G-07), serta AB-08-08 (pindahan 21.1).
* BELUM, dipindah ke 21.7 dengan catatan (bukan dibuang): item 1 konversi lampiran ke inline; item 5 AB-11-05 (`restore_bundle` ekstrak ke sementara lalu tukar + batas ukuran); item 8 E-13/AB-14-03 (kuota, pembersihan incognito, cek `status/expires_at`); item 9 (AB-02-02, AB-02-04: satukan pembangun tool/`grounding_prefix` stream-resume); item 10 sisa (G-08, G-09, G-12, G-18, AB-11-09); pindahan 21.1: G-02 (lease/heartbeat) dan sisa AB-12-03 (`resolve_env` terdeklarasi saja; ikat HMAC `file_uri_tokens` + enforce bawaan).
* Catatan perilaku: retensi backup kini per jenis (`backups_keep` berlaku terpisah untuk `.db` dan `.zip`), sehingga total berkas bisa sampai 2 x `backups_keep`.

### 21.3 Bahasa dan gate (cabang `fase-21-3-bahasa-gate`)
Tujuan: pengguna Inggris tidak diperlakukan sebagai Indonesia; batas jawaban eksplisit dibaca benar.
* AB-03-01, AB-03-02 (C-F3, D3-12): padanan Inggris di `_UNVERIFIED_RE`, `_CHANGE_CAVEAT_RE`, `_UNCERTAINTY_RE`, `_FRESHNESS_RE`; bahasa catatan/templat gate (`disclosure_notes`, `BLOCKED_TEMPLATE`, `PARTIAL_*`) mengikuti bahasa pesan. `quality_gate.py:127-131,259,313-319,597-612,708-750`.
* AB-03-06 (C-F7, D3-01): hapus "Use everyday Indonesian" (`response_planner.py:1843-1844`) → "everyday language in the user's language".
* AB-03-07 (D3-02..04): `explicit_limits.py`: "tidak boleh kurang dari N" = minimum; tambah pola `min_words` ("minimal N kata", "at least N words"); titik dua tidak membuang batas; "N kalimat/alternatif" butuh jangkar maksud; hitung versi mengenali bullet; kalimat tidak dipecah desimal.
* AB-03-10 (D3-15): `_has_temporal_signal` pakai batas kata (`prompt_builder.py:1489-1502`).
* AB-03-11 (D3-16): `turn_plan_block` mengecek ketersediaan `ask_user_question` dan hint diagram (`prompt_modules.py:126,153-158`).
* AB-04-04 (L3-05): router/side chat: sapaan Inggris bukan obrolan santai jika ada kata tanya akademik; `_MAIN_CHAT_RE` dwibahasa (`router.py:134-143,215`, `side_chat.py:37-45`).
* D3-24, D3-26, D3-33: tanggal kutipan tidak memakai tanggal masa depan di jawaban sebagai HARD; `strip_unsourced_references` tidak menyentuh blok kode; `_file_data` untuk mime; `min` bukan `max(...,8)`; WIB konfigurabel.
* D3-13: digest berkas dalam bahasa dokumen.
Tes: matriks probe ID/EN → keputusan; tes tiap regex dwibahasa; `parse_limits` tabel kasus. Risiko: rendah-sedang.

**Status eksekusi 21.3 (cabang `fase-21-3-bahasa-gate`, tanpa rilis sendiri: rilis tunggal di akhir):**
* SELESAI semua butir: AB-03-01/02 (`test_gate_bilingual.py`), AB-03-06, AB-03-07 (`test_explicit_limits_gaps.py`), AB-03-10/11 (`test_prompt_gaps_213.py`), AB-04-04 (`test_router_english_213.py`), D3-13/24/26/33 (`test_gate_details_213.py`).
* Catatan perilaku: `quote_future_date` mengabaikan kalimat berpenanda maksud masa depan (jatuh tempo, jadwal, `will`, `expires`, dst.); batas nomor sitasi tanpa daftar sumber kini `web_results` (tanpa lantai 8); zona waktu prompt dapat diubah lewat `WORKS_UTC_OFFSET_HOURS` (bawaan 7 = WIB); `ask_first` tanpa tool `ask_user_question` memakai pertanyaan teks.

### 21.4 Intensi natural (cabang `fase-21-4-intensi`)
Desain di [audit-backend.md](audit-backend.md) §3.3-3.4. Perubahan:
1. **Tool render selalu ditawarkan** (non-destruktif) dengan deskripsi berbasis maksud; hapus gerbang regex `tool_artifact_kinds` untuk penawaran tool (AB-03-08), pertahankan hanya sebagai petunjuk prompt. `prompt_modules.py:32-48,99-103`, `stream_response.py:453-457`.
2. **Satu baris katalog tipe artifact di modul inti** (AB-03-20); hapus teks legacy "HANYA bila ... eksplisit" untuk DIAGRAM/FEATURED-CARD/CHART/QUIZ/document (`prompt_builder.py:390-393,566-571,648-649,719-736,808,863,896`) dan jadikan teks rich satu-satunya sumber, **atau** pertahankan jalur rollback `depth_policy` dengan teks yang sudah dilonggarkan (keputusan pemilik).
3. Pengalihan gambar berbasis maksud+target: `image_edit.wants_edit` tidak menangkap "ubah jadi tabel/teks", "tambahkan totalnya"; atau jadikan `edit_image` sebuah tool, bukan penggantian `task_kind` (AB-03-13). `image_edit.py`, `stream_response.py:188-193`.
4. `IMAGE_GEN_KEYWORDS` dan TTS: frasa natural ("gambarkan", "bikin logo", "draw me", "a picture of", "ubah jadi audio", "read aloud") (AB-03-14, AB-03-17); override `/model` untuk TTS (`stream_response.py:194`).
5. Klarifikasi (AB-03-19): longgarkan `tools_ask_user_question.py:9-14` ("tanyakan bila ada tafsir berbeda nyata atau data wajib hilang dan menebak berisiko"); `response_planner.py:1798-1806,1873-1875,1988-1993`: `never`/`answer_then_offer` menjadi "utamakan jawaban penuh; boleh bertanya bila ambiguitas material"; larang hanya bila `ask_round>0`/skip/cancel.
6. AB-03-03..05 (C-F4, C-F5, C-F6): kuis tidak otomatis pada penjelasan; target panjang dan prompt dasar disatukan; blok kode/visual tidak dipaksa dari kata topik.
7. `prompt_builder.py:1549-1550` ("unless the user explicitly asks") → "bila relevan"; `:266` dan blok 33 (tawaran/penutup) dilonggarkan; `tools_capabilities.py:22-26` boleh dipakai mandiri.
8. AB-03-16, AB-03-18: `define_calculation` paksa hanya bila ada ekspresi hitung; pencarian tool MCP malas dengan sinonim/embedding (`mcp_manager.py:418-430`).
Tes: matriks `audit_backend_probe*.py` sebelum/sesudah (diff keluaran); tes tidak menambah kuis/visual tak diminta; ukur ukuran prompt. Risiko: **sedang-tinggi** (perilaku jawaban berubah); jalankan evaluasi kualitas respons (FINAL_EVALUATION) sebelum/sesudah.

### 21.5 Belajar agresif (cabang `fase-21-5-belajar`; prasyarat 21.1)
Implementasi A0-A11 dari [audit-backend.md](audit-backend.md) §4.3 dengan invarian I1-I11. Urutan internal: A0 (provenance, sudah di 21.1 #3) → A9, A10 → A2, A3, A4 → A1, A5, A6 → A7, A8, A11. ID terkait: AB-07-02..14 (injection scan di `memory_save`/ekstraksi; review di resume; dedup semantik; habit tanpa lompat; recall dengan riwayat+importance; panduan prompt; model dari peran `light`; kuota setelah sukses; ekstraksi toleran butir tak valid; digest dengan bingkai data dan `redact_secrets`; `open_file` dibatasi percakapan (D3-17); dedup ekstraksi Unicode (D3-21), flush tidak memotong ujung terbaru (D3-22)). Sakelar `learning_mode` = `off`/`standar`/`agresif`, bawaan `standar`. Tes: ubah `audit_backend_probe_learning.py` menjadi tes (pada `standar` perilaku tidak berubah; pada `agresif` hasil sesuai target). Risiko: sedang; **keputusan pemilik:** nilai bawaan mode, batas memori per giliran.

### 21.6 Supervisor, plugin, workflow, tool, izin, kanal (cabang `fase-21-6-ekosistem`; boleh dipecah per tema)
Kelompok dan ID (lokasi nyata di tabel verifikasi):
* **Izin/mode (AB-06-02..07, AB-05-01..05):** izin sesi memperhatikan `access` (B-F6); `move_files` luar folder selalu kartu (B-F2); Plan mode memblokir `about_me_update`, `process_manage stop`, `todo` (B-F3); `job_envelope` mengenali `$HOME`/`$env:` (B-F7); hook "ask" tidak mematikan tool yang punya kartu (B-F9); hash hook absolut (B-F10); huruf asli nama berkas (B-F4); scoping proses per percakapan (B-F5); `vault` label tunggal (B-F14); `mcp_pin` token `--package=` (B-F15); `mcp_serve` filter `is_private` (B-F16); B-F8, F11, F12, F17..F19, F21..F24.
* **Supervisor (AB-08-01..07):** pulihkan `diproses`→`baru` saat start (D1-01); jangan cache `None`, teruskan token (D1-03); verifikasi exit code dan hash harness, larang `os._exit` (D1-05); `TimeoutExpired`/jaringan = retryable, penilai tidak diulang (D1-07..09); salin atomik (D1-13, D1-29, H-40, D2-03); `activate` dulu lalu `approve` (A-L1-03, H-37); `store/skill_requests.py:53` `symlinks=True` (D1-36 celah sebenarnya); query kartu persetujuan tanpa batas 50 (H-39); env tool yatim bisa dihapus + audit (H-38); D1-02, D1-06, D1-11, D1-12, D1-14, D1-16..D1-35, D1-37, D1-38, D1-24, D1-25.
* **Plugin/katalog (AB-08-06, D2-*):** bandingkan origin sebelum menimpa plugin bernama sama (D2-13); `revoke_all` jangan hapus baris "changed" dan matikan `auto_enabled` (D2-16); D2-01 validasi nama `reject`; D2-02 junction; D2-05 hook gagal dibuat dilaporkan; D2-06 sinkron katalog saat `remove`; D2-07..D2-12, D2-15, D2-17..D2-30 (hapus kode mati), D2-34..D2-40.
* **Workflow/scheduler (AB-10-02..04):** `resume` workflow melanjutkan giliran yang menunggu kartu, tidak mengulang instruksi (D2-33); satu lock driver (D2-32); `_watch` scheduler dibungkus try dan run lama `interrupted` (C-F17); C-F18 `MAX_PARALLEL_JOBS`, C-F19 waktu pengingat.
* **Kanal (AB-09-02..04, 09-06):** Telegram "Setujui sesi ini" (C-F10) DIPERTAHANKAN sesuai keputusan pemilik 2026-10-31, hanya didokumentasikan sebagai desain; kunci per pengirim sebelum `receive_message` (C-F11); kursor email maju sampai yang diproses (C-F12); `response_error` pada protokol 2 (C-F16); H-28 limiter pairing.
* **Runtime tool/proses (H-01..H-25, H-29..H-44):** `executor` start_new_session + killpg, pembaca keluaran berbatas, `_cap` kepala+ekor (H-03), `clamp_timeout` NaN (H-08), `docker kill` dijaga (H-05); `tool_runtime.run()` tidak melempar (H-12); `tool_net` flag sebelum create + reaper `works-tool-*` (H-15), `close()` tidak melempar (H-16); `run_manager` batch dikembalikan saat flush gagal (H-18), replay paginasi (H-19), `asyncio.timeout` (H-20); `rollback` `grant_once` hanya path yang pernah disetujui, verifikasi SHA-256 blob (H-21, H-24), audit dijaga (H-22); Google OAuth `except Exception`, `timeout`, epoch (H-29..H-32); admin urutan hapus rahasia (H-34), audit (H-33), thread OAuth (H-35); `process_manager` wait thread (H-42), `argtypes` (H-43), `reap_orphans` (H-44).
Tes: satu tes per ID Sedang; Rendah lewat tes berkelompok. Risiko: rendah-sedang per tema; pecah menjadi 21.6a izin/kanal, 21.6b supervisor/plugin, 21.6c runtime/workflow agar PR kecil.

### 21.7 Sisa Sedang/Rendah dan bersih-bersih (cabang `fase-21-7-sisa`)
* AB-02-03/05 (contextvars, side chat), AB-04-05 (model hardcode → registry, httpx, `key_pool` lock, kuota), A-L3-04 (usage telemetri satu kali), A-L1-01 (retensi loop), A-L2-05 (lock ringkasan), G-10 (`rmtree` wadah), G-11 (URI `file:`), G-13 (folder backup), G-14, G-15, G-16, G-17, G-18, G-19..G-25, E-02..E-05, E-14..E-26, B-F13/F20, D3-05, D3-07..D3-11, D3-17..D3-32, D2-20..D2-30, D2-38..D2-40, H-35, H-36, H-27 (komentar saja).
* AB-13-01 kompresi (E-21..E-23); AB-14-02..04 (E-02..E-04, E-17..E-20).
* Drift dokumen: komentar usang (`stream_response.py:806`, migrasi 0027, `supervisor.py:140`, `gates.py:9`), `upload_limits.py:30`, `uvicorn.run(app)`, `__all__`.
* Koreksi nomor baris D1 pada data mentah (tidak perlu; lokasi nyata sudah di verifikasi).
Tes: tes berkelompok per modul. Risiko: rendah.

## 4. Tidak diperbaiki (DITOLAK atau desain)
C-F8; "baca link gagal tanpa folder"; TASKS-LAST-EVENT-ID; A-L1-02 (dokumentasi saja); D1-31; D1-36 (celah sebenarnya di `store/skill_requests.py:53`, masuk 21.6); D1-39; D2-14; H-27. **Tetap MUNGKIN:** D1-15 (butuh Docker Desktop Windows; uji manual saat 21.6b), H-35, H-36 (Rendah).

## 5. Pemetaan cakupan: tidak ada ID yang terlewat
Setiap ID dengan status TERKONFIRMASI di `audit-backend-verifikasi.md` dimiliki sub-fase di atas (daftar eksplisit di 21.1-21.7). Prosedur penutup per sub-fase: (a) cocokkan daftar ID sub-fase dengan tabel verifikasi, (b) centang ID di PR, (c) jalankan ulang probe, (d) perbarui status di laporan. ID yang tidak sempat dikerjakan wajib dipindah ke sub-fase berikutnya dengan catatan, bukan dibuang.

## 6. Keputusan pemilik (2026-10-31)
1. DISETUJUI: urutan 21.1 → 21.7; rilis 1.9.8 = 21.1 + 21.2.
2. DISETUJUI: migrasi 0061 `messages.origin`, nilai bawaan pesan lama `owner`.
3. DIPUTUSKAN: Telegram "Setujui sesi ini" DIPERTAHANKAN (tidak disamakan dengan WhatsApp); dicatat sebagai desain, bukan cacat.
4. BELUM: teks prompt legacy (rollback `depth_policy`): hapus atau longgarkan (usulan: longgarkan). Putuskan sebelum 21.3/21.4.
5. BELUM: nilai bawaan mode belajar (`standar`) dan batas memori per giliran. Putuskan sebelum 21.5.
6. DISETUJUI: audit ulang oleh Opus setelah 21.1 dan 21.2 (Sonnet mengimplementasi).
7. DISETUJUI: Fase 14b (1.10.0) dimulai setelah 21.5.
