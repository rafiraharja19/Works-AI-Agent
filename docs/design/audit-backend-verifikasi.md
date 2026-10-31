# Audit backend (Fase 21): hasil verifikasi silang (Fase 4)

Catatan kerja; laporan akhir menyusul di `audit-backend.md`. Status dibuktikan oleh probe di `services/agent/scripts/manual/audit_backend_verify_*.py` (hanya baca, DB di memori) atau jejak kode sumber -> efek yang dibaca ulang di `main` = `54ea008`. ID lama dari [audit-backend-data.md](audit-backend-data.md) (sapuan A `L<lapisan>-<nn>`, B/C `F<n>`, D `D<n>-<nn>`).

## Temuan Tinggi (diverifikasi langsung)

| ID lama | Temuan | Status | Bukti |
|---|---|---|---|
| B-F1 | Subagen melewati kartu persetujuan lewat izin sesi / allow rule / smart approval / Auto, karena konteksnya memakai `conversation_id` induk dan `request_approval` tidak memeriksa `subagent` | **TERKONFIRMASI** | Probe `audit_backend_verify_subagent.py`: setelah satu "Setujui sesi ini", `request_approval("write_file")` di konteks `subagent=True` mengeksekusi tindakan tanpa kartu (induk dan subagen sama-sama dieksekusi). `grep subagent` di `tools_local.py`, `approval_policy.py`, `auto_mode.py`, `smart_approval.py`: nol rujukan. Bertentangan dengan `subagents.py:8`. Catatan: profil subagen yang memilih `write_file`/`edit`/`run_shell` diperlukan, dan blocklist keras tetap berlaku |
| C-F1 | Autentikasi pengirim email bisa dilewati dengan envelope sender buatan | **TERKONFIRMASI** | Probe `audit_backend_verify_gate_email.py`: header Gmail asli (`dkim=fail`, `dmarc=fail`) -> `authenticated()` False; header sama dengan `smtp.mailfrom=dkim=pass.dmarc=pass@evil.com` -> **True**. Regex `\bdkim=pass\b`/`\bdmarc=pass\b` dijalankan atas seluruh string header (`email_gateway.py:86-105`). Prasyarat penyerang: tahu alamat pemilik yang dipasangkan dan domain tanpa penolakan DMARC (mis. `p=none`) |
| C-F3 | Cek HARD quality gate hanya mengenali kata Indonesia | **TERKONFIRMASI** (mekanisme) | Probe yang sama: jawaban Inggris yang benar ("could not verify ... may change ... check the official site") gagal `_UNVERIFIED_RE`, `_CHANGE_CAVEAT_RE`, `_UNCERTAINTY_RE`, `_FRESHNESS_RE` (semua murni Indonesia, `quality_gate.py:259,313-319`). Dampak berlaku hanya pada jalur `current_web`/risiko tinggi |
| A-L3-01 | Lampiran selalu menjadi URI Gemini Files; adapter OpenAI/Anthropic melempar `ValueError` | **TERKONFIRMASI** (jejak kode lengkap) | `chat_pipeline/files.py:131` (`client.files.upload` Gemini) -> `providers/messages.py:62-64` (`file_part(ref.uri)`) -> `providers/openai_compat.py:63-64` dan `providers/anthropic.py:51-52` `raise ValueError(... Gemini Files ...)`. Tidak ada konversi ke `inline_part` |
| A-L2-01 | Aksi berefek samping yang disetujui bisa jalan dua kali bila resume gagal | **TERKONFIRMASI** (jejak kode) | `gemini_client.py:1171` `run_approval(...)` dieksekusi di dalam generator resume sebelum model dipanggil; kegagalan sesudahnya -> `release_pending_tool_call` (`pending_tool_calls.py:227`) mengembalikan baris ke `pending` dengan dict `approval` yang sama, tanpa penanda "sudah dieksekusi" (grep: tidak ada). `test_action_idempotency` hanya mencakup keputusan proposal, bukan resume tool |
| C-F2 | Teks kanal tak tepercaya tersimpan sebagai fakta/preferensi pengguna | **TERKONFIRMASI** (jalur), dampak per jalur berbeda | Webhook/email/scheduler masuk lewat `channels.receive_message` -> `_prepare_chat_stream` -> `stream_response` yang sama dengan chat desktop; tidak ada cek kanal pada jalur belajar. Probe `audit_backend_verify_channel.py`: isi payload webhook "from now on reply in English" menghasilkan `[('response_language','en'),('response_length','brief')]` lewat `detect_preferences` (deterministik, tanpa model) -> `auto_save` mengubah preferensi akun global. Jalur review model/habit/`memory_save` terbuka secara struktur (efek bergantung kepatuhan model; pesan diberi bingkai data tak tepercaya). **Prasyarat sebelum belajar dibuat agresif** |

## Kandidat lama yang dibantah / dikoreksi

* "`web_extract`/`text_to_speech` hilang tanpa folder diizinkan" (checkpoint §3, Sedang): **DITOLAK untuk instalasi baru**; probe `audit_backend_probe.py` mencatat `main_local_tools_available=True` dengan ketiga tool hadir. Sisa pertanyaan (keterkaitan dengan folder) diperiksa di verifikasi Sedang.
* "TERBUKTI image_edit": yang terbukti hanya deteksi (`wants_edit` True). Pengalihan ke generasi gambar saat ada lampiran masih jejak kode (`stream_response.py:191`), diverifikasi di bawah.

## Tinggi baru dari sapuan D dan koreksi (diverifikasi langsung, main = 54ea008)

| ID lama | Temuan | Status | Bukti / keparahan akhir |
|---|---|---|---|
| D1-01 | Request skill macet di `diproses` selamanya | **TERKONFIRMASI** (kode) | `skill_worker.py:225` menulis `diproses`; `store/skill_requests.py:71-74` `next_pending` hanya `baru`/`menunggu_penilai`; grep `diproses` tak menemukan pemulihan saat start. `diproses` ada di `ACTIVE_STATUSES` (:16) sehingga nama tak bisa diajukan ulang. Keparahan akhir: **Sedang** (kehilangan fungsi, bukan keamanan) |
| D1-04 | Penilai membocorkan token OAuth lewat `/proc/self/environ` | **MUNGKIN**, diturunkan ke **Sedang** | Tidak diuji (butuh Docker + model); bergantung perilaku model. Tetap rekomendasi: saring keluaran penilai/fixer dengan `secret_patterns` |
| D3-14 | Artifact/staged dari draf yang diblokir tetap dikirim | **TERKONFIRMASI** (kode), **Sedang** | `quality_gate.py:1122-1128`: setelah `finalize(...)` (apa pun hasilnya, termasuk BLOCKED) loop `artifact_sets[-1]` dan `staged_item` di-yield tanpa syarat. Konsumen akhir artifact tidak dibaca -> dampak UI belum dipastikan |
| D3-16a | `turn_plan_block` memerintahkan `ask_user_question` tanpa cek ketersediaan | **TERKONFIRMASI** (kode), **Sedang** | `prompt_modules.py:126,153` tidak menerima `ask_user_available`, sementara `prompt_builder.py:1751` mengakui tool bisa tidak tersedia. Berlaku di jalur tanpa `ask_user_question` (subagen, kanal) |
| D2-13 | Plugin terkurasi bernama sama menimpa plugin pemilik | **TERKONFIRMASI** sebagai desain (`plugin_store.py:262-300`, `auto_approve.py:127`: `conflicts()` hanya membandingkan skill/server dengan `owned_*` plugin bernama sama, bukan sumber), diturunkan ke **Sedang** | Pemicu butuh entri manifes pemilik sendiri bernama sama; bukan serangan eksternal |
| Image-edit | "ubah jadi tabel" + lampiran gambar dialihkan ke IMAGE_GEN | **TERKONFIRMASI** (jejak kode) | `chat_pipeline/stream_response.py:188-193`: `resolve_sources` (`image_edit.py:83-94`) mengembalikan gambar unggahan bila `wants_edit(message)`; lalu `route = replace(route, task_kind="IMAGE_GEN")`. Deteksi terbukti probe, pengalihan terbukti jejak kode lengkap |

## Verifikasi Sedang oleh pemeriksa independen: sapuan A dan B (subagen Explore, baca kode; tidak ada tes dijalankan)
Ringkasan pemeriksa: dari 36 temuan, 26 TERKONFIRMASI, 9 MUNGKIN, 1 sebagian DITOLAK. Keluaran model; ID lama; keparahan = penilaian pemeriksa.

| ID | Status | Bukti ringkas | Keparahan |
|---|---|---|---|
| A-L3-02 | TERKONFIRMASI | `gemini_client.py:857-942` hanya menjawab pause/unavailable call; resume menambah satu tool_result; `pair_tool_ids` (`providers/common.py:137-154`) tak menambal call yatim; `openai_compat.py:43-54` | Sedang (jarang di Gemini) |
| A-L3-03 | TERKONFIRMASI | `provider_router.py:487-492` provider kind gemini selalu memakai kunci global (`gemini_client.py:99`) | Sedang |
| A-L3-04 | MUNGKIN | kode menjumlahkan usage per delta (`provider_router.py:352-354`, `303-332`); belum terbukti API mengirim usage kumulatif per chunk | Sedang bila premis benar |
| A-L3-05 | TERKONFIRMASI | "hi can you explain photosynthesis" -> `is_casual_chat` True (`router.py:134-143,215`), intent LOW; `IMAGE_GEN_KEYWORDS` hanya "generate image"; `_MAIN_CHAT_RE` hanya kata kerja Indonesia (`side_chat.py:37-45`) | Sedang |
| A-L2-02 | TERKONFIRMASI | `resume_response.py:132-141` tanpa `OPEN_FILE_TOOL`/`CALC_TOOL` (stream memuat, `stream_response.py:449-452`); finalizer resume tanpa `grounding_prefix` | Rendah-Sedang |
| A-L2-03 | TERKONFIRMASI | `run_in_executor`/`Thread` tak menyalin contextvars; panggilan sinkron di event loop (`stream_response.py:268,278,494,538`, `routers/files.py:43`, `routers/admin.py:93-94,206`) | Rendah |
| A-L2-04 | TERKONFIRMASI | `resume_response.py:71-110` sebelum `try` (111); `finally` pelepas checkpoint tak jalan bila melempar | Rendah |
| A-L2-05 | MUNGKIN | tak ada kunci di `conversation_summary.py:287-303`; duplikat memori sebagian sudah ditangani dedup | Rendah |
| A-L2-06 | TERKONFIRMASI | `side_chat.py:84` mengembalikan `rows` utuh bila anchor tak ketemu (jalur non-tree) | Rendah |
| A-L3-06 | TERKONFIRMASI | `gemini_client.py:145-148` model yang tak ada di `model_registry`; judul tetap `helpers.py:200` | Rendah |
| A-L3-07 | TERKONFIRMASI | `httpx.Client` baru tiap panggilan, adapter dibangun ulang (`providers/common.py:128-129`, `provider_router.py:504-514,384`) | Rendah |
| A-L3-08 | TERKONFIRMASI | `key_pool.py` tanpa lock (iterasi dict :85,:96 vs `cooldown` :102; `_rotation` :152-153) | Rendah |
| A-L3-09 | TERKONFIRMASI | `_reserve_request` per `stream()` (`provider_router.py:345`); retry sabar (`gemini_client.py:617-641`) ~12 hitungan per giliran, hanya bila `daily_request_limit` diisi | Rendah |
| A-L1-01 | MUNGKIN | `main.py:219-222` tanpa try, tetapi `retention.run_all` mengisolasi per langkah (`store/retention.py:173-178`); hanya `get_settings()` di luar | Rendah |
| A-L1-02 | MUNGKIN | kunci 127.0.0.1 bersama hanya untuk tunnel loopback non-resmi (`routers/hooks.py:86`, `remote_access.py:177-178`) | Rendah |
| A-L1-03 | MUNGKIN | `activation_blockers` sudah dicek sebelum (`routers/supervisor.py:94,178`); tinggal kondisi balapan | Rendah |
| A-L1-04 | TERKONFIRMASI | `routers/admin.py:115-116` semua galat non-ValueError -> 409 `mcp_server_exists` tanpa log | Rendah |
| B-F2 | TERKONFIRMASI | `move_files` luar folder tanpa kartu bila allow rule/smart approval cocok (`approval_policy.py:178,403-405`, `smart_approval.py:17,77-93`); keduanya perlu diaktifkan | Sedang (Rendah-Sedang praktik) |
| B-F3 | TERKONFIRMASI | `plan_mode.py:21-26` tanpa `about_me_update`; guard hanya di `helpers.py:96`; `personal.agent_update` menulis tanpa cek plan; `process_manage stop`, `todo` juga | Sedang (Rendah-Sedang) |
| B-F4 | TERKONFIRMASI | `permissions.py:222,230,239` mengembalikan path ter-`normcase` (`store/audit.py:48`) -> nama baru huruf kecil di Windows | Sedang |
| B-F5 | TERKONFIRMASI | `process_manager.py:90-91,325-330` dan `tools_coding_agent.py:283-321` global tanpa scoping percakapan | Rendah (Sedang bila subagen/injeksi) |
| B-F6 | TERKONFIRMASI | `permissions.py:186-196` `_granted` abaikan `access`; grant berkunci `conversation_id or ""` | Sedang (Rendah-Sedang) |
| B-F7 | TERKONFIRMASI | `job_envelope.py:46,261,278,281`, `approval_policy.py:42` pemeriksaan shell envelope tak mengenali `$HOME`/`$env:`; eksploitasi butuh pola longgar yang disetujui pemilik | Sedang |
| B-F9 | TERKONFIRMASI | `helpers.py:79-90` tak memuat execute_code/send_message/coding_agent/vault_fill/outside_access; hook "ask" membuatnya tak bisa dipakai (gagal aman, permanen) | Sedang |
| B-F10 | TERKONFIRMASI | `tool_hooks.py:167,250,40,270` hash `abspath` relatif cwd backend, cwd eksekusi temp, `MAX_MATCHED=3` memotong diam | Rendah |
| B-F13 | MUNGKIN | TOCTOU vault_fill sempit; kartu persetujuan ada (`tools_vault.py:111-113`) | Rendah |
| B-F14 | TERKONFIRMASI | `vault.py:18,46-47` `DOMAIN_RE` menerima label tunggal; allow_site tetap lewat kartu | Rendah |
| B-F15 | TERKONFIRMASI | `mcp_pin.py:51-53,80-82` token berawalan `-` dilewati (`--package=evil@latest`); pemilik melihat argumen penuh | Rendah |
| B-F16 | TERKONFIRMASI | `mcp_serve.py:135-150` semua percakapan tanpa `browser_control.is_private`; opt-in, loopback | Rendah (Rendah-Sedang) |

Dampak ke status Tinggi: tidak ada temuan Sedang A/B yang naik atau ditolak sepenuhnya. Koreksi terbesar: A-L1-01, A-L2-05, A-L1-02, A-L1-03 diturunkan ke MUNGKIN/Rendah.
