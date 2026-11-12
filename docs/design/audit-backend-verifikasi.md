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

## Verifikasi Sedang oleh pemeriksa independen: sapuan C dan D (subagen Explore; fungsi murni dijalankan dengan `WORKS_DATA_DIR` sementara + `:memory:`)

**Peringatan keandalan sapuan D1:** banyak `file:line` D1 melampaui panjang berkas (`tool_tests.py` 123 baris tetapi dikutip :149,:151,:210-222; `egress.py` 85 baris tetapi dikutip :409-467; juga `fixer_runner.py` 231, `registry.py` 186, `deps_build.py` 178, `limits.py` 127). Substansi tiap temuan D1 diverifikasi lewat isi kode, bukan nomor baris; **nomor baris D1 di data mentah tidak boleh dipakai**. Temuan D1 yang tidak diverifikasi (mayoritas Rendah, D1-06) tetap MUNGKIN.

| ID | Status | Bukti ringkas | Keparahan |
|---|---|---|---|
| C-F4 | TERKONFIRMASI (dijalankan) | `build_response_plan("Apa itu inflasi?")` -> explanation/detailed, artifact_hint=('quiz',), "Akhiri materi dengan artifact quiz" (`response_planner.py:1755-1760,1866-1867`) | Sedang |
| C-F5 | TERKONFIRMASI (dijalankan) | check "Length target: 600-900 words ... Below 450 words is too short" (`response_planner.py:1834-1842`); duplikasi dengan `prompt_builder.py:1726-1749` | Sedang |
| C-F6 | TERKONFIRMASI (dijalankan) | "Kenapa vaksin penting?" -> visual_aid=required; "konfigurasi router rumah" -> code_example=json "walau contoh kode tidak diminta" (`:1860-1861`) | Sedang |
| C-F7 | TERKONFIRMASI (dijalankan) | "Explain DNS in simpler terms" -> reading_level=simple + "Use everyday Indonesian" (`:1843-1844`); "Compare React and Vue" -> general/standard tanpa kontrak perbandingan | Sedang |
| C-F8 | **DITOLAK** (dijalankan) | "Saya mau kuis ..., tunggu saya minta" -> length=brief, artifact_hint=() tanpa kuis; kontradiksi tak terjadi pada kasus ini | Rendah |
| C-F9 | TERKONFIRMASI (dijalankan) | `store/bundle.py:53` hanya memeriksa ":" di `parts[0]` (selalu "files"); `Path('X:/data/files')/PurePosixPath('files/C:/Users/u/x.bat').relative_to('files')` -> `C:\Users\u\x.bat` di luar root; tulis di `bundle.py:93` | Sedang (Tinggi bila memulihkan ZIP asing di Windows) |
| C-F10 | TERKONFIRMASI | Telegram meneruskan semua label termasuk "Setujui sesi ini" (`telegram_gateway.py:675,707-713` -> `gemini_client.py:1175` -> `tools_local.py:864`); WhatsApp menyaring (`:377`); mungkin disengaja | Sedang (inkonsistensi) |
| C-F11 | TERKONFIRMASI | email/whatsapp memanggil `receive_message` sebelum `active[...]` diisi (`email_gateway.py:335-343`, `whatsapp_gateway.py:331-339`); Telegram punya `_starting` (`telegram_gateway.py:311-318`) | Sedang |
| C-F12 | TERKONFIRMASI | `email_gateway.py:226` kursor `latest` disimpan dulu, `:227` hanya `ids[:MAX_MESSAGES_PER_BATCH]` -> sisanya hilang tanpa audit | Sedang |
| C-F13 | TERKONFIRMASI | `webhooks.py:162-165` payload mentah ke `<webhook_payload>` tanpa escape; `redact_secrets` tak menyentuh tag | Sedang |
| C-F15 | TERKONFIRMASI | `channels.py:123` `start_resume` -> Run baru (uuid), penghitung per `context.task_id` (`tools_memory.py:115-175`, `tools_skills.py:257`) reset tiap resume | Rendah |
| C-F16 | TERKONFIRMASI | `run_manager.py:179` mencocokkan tipe `error`; protokol "2" (default `channels.py:89`) memakai `response_error` -> `saw_error` tak pernah True; Telegram/WhatsApp protokol "1" tidak terkena | Sedang |
| C-F17 | TERKONFIRMASI (jalur) | `scheduler.py:201-205` `_watch` tanpa try; `running_run` (`store/jobs.py:226`) tanpa batas usia; `mark_interrupted_runs` hanya saat `loop()` mulai (:114) | Rendah-Sedang |
| D3-02 | TERKONFIRMASI (dijalankan) | `parse_limits("tidak boleh kurang dari 500 kata")` -> max_words=499; "minimal 500 kata"/"at least 300 words" -> None (`explicit_limits.py:140-145`) | Sedang |
| D3-03 | TERKONFIRMASI (dijalankan) | "Catatan: maksimal 50 kata" dan "Jam 10:30 jawab maksimal 50 kata" -> None (`:106`); pemotongan disengaja untuk payload | Rendah-Sedang |
| D3-06 | TERKONFIRMASI sebagian (dijalankan) | celah Inggris + salah positif ("git status","apple pie","plot twist","create table"); efek hanya menambah/menghilangkan modul prompt (`prompt_modules.py:99-103`) | Rendah-Sedang |
| D3-14 | TERKONFIRMASI (jalur) | `quality_gate.py:1125-1128` selalu yield artifact/staged walau BLOCKED; konsumen `chat_pipeline/finalize.py:104-117` tak memfilter | Sedang (Tinggi bila artifact memuat klaim berisiko) |
| D3-15 | TERKONFIRMASI | `prompt_builder.py:1497-1502` substring "now" di "know/knowledge" -> web_search + "may be outdated" (:1574,:1585) | Sedang |
| D3-16 | TERKONFIRMASI keduanya | (a) `prompt_modules.py:153-154` tanpa cek ketersediaan `ask_user_question`; (b) `:157` ASCII vs Mermaid | (a) Sedang, (b) Rendah-Sedang |
| D3-23 | TERKONFIRMASI di resume | `resume_response.py:154-172` `gated_agentic_stream` tanpa `plan` -> `blocked_hint(None)==""` -> `_can_demote_to_partial` selalu True (`quality_gate.py:723-746`): jawaban medis berisiko tinggi hanya diberi catatan | Sedang |
| D1-01 | TERKONFIRMASI | lihat bagian sebelumnya | Sedang |
| D1-02 | TERKONFIRMASI jalur `gagal` | `skill_worker.py:97,101,112`, `registry.py:88-90` | Rendah-Sedang |
| D1-03 | TERKONFIRMASI | `secret_store.py:210` cache None per proses; `host.py:42-49` `ALLOWED_ENV` tanpa token | Sedang |
| D1-04 | MUNGKIN | tak ada `redact` di `supervisor/*`; butuh injeksi berhasil, tak diuji | Sedang (bersyarat) |
| D1-05 | TERKONFIRMASI | harness mengimpor kode kandidat dalam proses sama, ambil baris `HASIL:` terakhir, exit code tak dicek | Sedang |
| D1-07 | TERKONFIRMASI sebagian | `docker run -d` via `run(argv,120)` tanpa penangkap `TimeoutExpired` (`egress.py:77`); `judge_runner.py:233-236` hanya `EgressError` | Sedang |
| D1-08 | TERKONFIRMASI | `deps_build.py:144-145,172-173` + `pipeline.py:142-143` -> `reject` permanen | Sedang |
| D1-09 | TERKONFIRMASI | `skill_worker.py:196-201`, `pipeline.py:197-208` penilai berbayar diulang | Sedang-Rendah |
| D1-10 | TERKONFIRMASI (dijalankan) | regex berakhiran `$` dengan `re.match` cocok pada string berakhir newline (host, nama env, nama tool); dampak praktis belum terlihat | Rendah-Sedang |
| D1-11 | TERKONFIRMASI | `gates.py:332` hanya `os.<attr>` | Rendah-Sedang |
| D1-12 | TERKONFIRMASI | `fixer_runner.py:107-111` hitung regex `def test_` | Rendah |
| D1-13 | TERKONFIRMASI | `tool_store.py:57-60` copytree langsung ke target | Sedang-Rendah |
| D1-14 | MUNGKIN | `gc_versions` (tool_store.py:88-94) vs `withdraw` (registry.py:165-167); `verify` gagal tertutup | Rendah-Sedang |
| D2-01 | TERKONFIRMASI | `plugin_store.py:248-251`, `routers/plugins.py:59-62`; butuh token lokal + path tanpa normalisasi | Rendah-Sedang |
| D2-03 | TERKONFIRMASI | `plugin_store.py:325,366-368` rollback berkas hanya instalasi baru | Sedang |
| D2-13 | TERKONFIRMASI (jalur) | `plugin_store.py:224-243,289`, `auto_approve.py:146`; butuh auto-approve + nama manifes bentrok | Sedang |
| D2-16 | MUNGKIN | `auto_approve.py:239-259`, `catalog_import.py:210-215` | Sedang-Rendah |
| D2-31 | TERKONFIRMASI | `workflows.py:288-295` output langkah mentah di `<step_output>`, hanya redaksi rahasia (:353) | Sedang |
| D2-32 | TERKONFIRMASI (jendela sempit) | `workflows.py:270-276,337-340` | Rendah-Sedang |
| D2-33 | TERKONFIRMASI | `workflows.py:233-240,336-346` `resume` mengulang instruksi langkah -> efek samping ganda | Sedang |
| D2-37 | TERKONFIRMASI (mekanisme) | `store/migrate.py:32-35`; semua migrasi saat ini cocok pola, risiko hanya saat menulis migrasi baru | Rendah |

Hasil Fase 4 untuk status Tinggi: semua enam Tinggi lama TERKONFIRMASI; tidak ada Tinggi baru yang bertahan dari sapuan D (D1-01, D3-14, D3-16a, D2-13 -> Sedang; D1-04 -> MUNGKIN/Sedang). Satu Tinggi bersyarat: C-F9 (path ZIP cadangan di Windows) bila memulihkan ZIP dari sumber tak tepercaya.

## Verifikasi penelusuran awal (intensi & belajar), butir 3.4

Butir dari §2.2/§2.3 data mentah dan "Temuan awal" rencana asli. Pemeriksa bukan penemu trace awal (saya membaca ulang kode di `main` = `54ea008`; sebagian dengan probe). Tambahan hasil subagen inventaris menyusul di bagian akhir bila ada.

| Butir | Status | Bukti | Keparahan |
|---|---|---|---|
| Tool render hanya untuk jenis yang cocok regex (`stream_response.py:453-457`, `prompt_modules.py:33-50`) | TERKONFIRMASI (probe) | "bandingkan ... berdampingan", "compare side by side", "uji pemahamanku", "test me on" tidak memicu tool render; `render_tool_for(tool_artifact_kinds(...))` satu-satunya gerbang berbasis pesan (probe kemampuan 1c) | Sedang |
| Generasi gambar hanya lewat `IMAGE_GEN_KEYWORDS` (`router.py:62,159`) | TERKONFIRMASI (probe) | "gambarkan kucing", "bikin logo", "draw me a cute cat", "a picture of a red bicycle" tidak memicu `IMAGE_GEN` | Sedang |
| `define_calculation` dipaksa tiap pesan berisi angka (`calc_tool.py:865-869`) | TERKONFIRMASI sebagian | `should_force` = `needs_calculation` atau ada digit mana pun, tetapi hanya berlaku bila modul calc ikut (`calc_tool_mode`, `stream_response.py:461`): probe "berapa 15% dari 2.400.000" force=True; "saya lahir tahun 1998, jelaskan sejarah Windows 98" calc_prompt=False -> tidak dipaksa; "jelaskan rumus luas lingkaran" calc_prompt=True force=False (tanpa digit) | Rendah-Sedang |
| TTS melewati override `/model` dan routing peran (`stream_response.py:194`) | TERKONFIRMASI (jejak kode) | override hanya di cabang `if route.task_kind == "TEXT"` (`stream_response.py:194`); `router.py:164-165` mengembalikan "TTS" untuk kata kunci TTS. Dampak: model/provider khusus TTS memakai rute bawaan, bukan pilihan pengguna; mungkin disengaja karena `/model` memilih model teks. Tidak diuji | Rendah |
| Pencarian tool MCP malas hanya hitung kata (`mcp_manager.py:418-430`) | TERKONFIRMASI (jejak kode) | `search_tools`: token `\w+` panjang >1, maks 8, skor = `text.count(token)` pada nama+deskripsi, tanpa sinonim/embedding/lintas bahasa; `if tokens and score` membuang yang nol. Frasa "cek kalender saya" tidak menemukan tool bernama `list_events` tanpa kata sama. Bendera `mcp_tool` mati pada instalasi baru (probe 1c) | Sedang |
| Deskripsi skill dipotong 240 karakter, maks 40 skill di prompt (`skills_store.py:33,596`) | TERKONFIRMASI sebagian | `MAX_LISTED_SKILLS=40`, `r['description'][:240]` (:596). Mitigasi yang terlewat penemu: `skills_store.py:634-639` mencari di SEMUA skill yang boleh ditawarkan (bukan hanya 40 teratas) dan kandidat diurutkan kata+embedding bila >40; hanya deskripsi 240 karakter | Rendah |
| Deskripsi tool sempit (TTS, `about_me_update`, `propose_skill`, `propose_subagent_profile`, `ask_user_question`, `capabilities`) | MUNGKIN -> lihat inventaris 3.3 | Dinilai per tool di inventaris (`audit-backend-data.md` bagian 3.3) | Sedang |
| Mode Plan/Auto/goal/model hanya lewat slash UI; backend tidak menyimpulkan | TERKONFIRMASI (probe) | `plan_mode` hanya `is_active/filter_tools/blocked`; frasa "rencanakan dulu tanpa mengubah apa pun" / "let's plan before you touch any file" / "kerjakan otomatis" tidak memicu apa pun (probe 1c) | Rendah (pilihan desain) |
| Bias bahasa router/planner (~100 regex campuran ID/EN) | TERKONFIRMASI (probe+dijalankan) | "hi can you explain photosynthesis" -> obrolan santai (L3-05); "Explain DNS in simpler terms" -> "Use everyday Indonesian" (C-F7); "Compare React and Vue" tak dapat kontrak perbandingan; catatan gate Indonesia (AB-03-01/02) | Sedang |
| Prompt kaya ±37,7 ribu karakter, 68% katalog artefak | MUNGKIN | tidak diukur ulang; pengukuran perlu memanggil `build_prompt` dengan rencana nyata (butuh probe tersendiri). Dampak biaya/kepatuhan belum terbukti | Rendah |
| Review belajar hanya terpicu bila ada tool/koreksi (`learning.py:107-123`) | TERKONFIRMASI (probe 1b) | obrolan tanpa tool dan 1 tool sukses: 0 panggilan model | Sedang |
| Jalur resume tidak menjalankan review/ekstraksi/ringkasan (`resume_response.py:321-350`) | TERKONFIRMASI (jejak kode) | tidak ada pemanggilan `learning`, `memory_extract`, atau `conversation_summary` di jalur itu; hanya goal judge dan chip | Sedang |
| Ekstraksi per giliran dan flush pra-ringkasan MATI default, di-await sebaris (`memory_extract.py:46`, `stream_response.py:811-813`) | TERKONFIRMASI (jejak kode) | `enabled()` butuh `AGENT_MEMORY_EXTRACT=on`; pemanggilan `await` sebelum judul | Sedang |
| Prompt sistem tanpa panduan kapan menyimpan memori/skill | TERKONFIRMASI (jejak kode) | grep `memory_save`/`propose_skill` di `prompt_builder.py`/`prompt_modules.py` tidak menemukan panduan; hanya deskripsi tool pasif (`tools_memory.py:42-57`) | Sedang |
| Habit review melewati pesan >40 dan `last_at` maju walau model gagal (`learning_habits.py:67,113-118`) | TERKONFIRMASI (probe 1b) | 55 pesan: 40 terakhir dikirim, `last_at` ke pesan terakhir; `parsed=None` memajukan `last_at` | Sedang |
| Dedup hanya hash persis; recall hanya pesan sekarang; importance tak dipakai (`learning.py:262`, `agent_memory.py:272-349`) | TERKONFIRMASI (probe 1b) | parafrase tersimpan ganda; "lanjutkan pekerjaan yang tadi" -> 0 memori; stale tetap diinjeksi | Sedang |
| Kegagalan hanya `logger.warning`, kuota terpakai sebelum panggilan | TERKONFIRMASI (probe 1b) | model gagal -> kuota 1 | Rendah |
| Komentar usang `stream_response.py:806`, migrasi 0027 | TERKONFIRMASI (jejak kode) | komentar menyebut "mati bawaan; hasilnya hanya usulan" padahal `learning.enabled()` default on dan memori otomatis disimpan | Rendah |
| Model belajar tersebar (C/E hardcode vs peran `light`) | TERKONFIRMASI (jejak kode) | `memory_extract.py:22`, `conversation_summary.py:29`, `chat_file_memory.py:32-33` hardcode; `learning.py`/`learning_habits.py` memakai peran `light` | Rendah |
| Tidak ada injection scan pada `memory_save` dan ekstraksi C | TERKONFIRMASI (jejak kode) | `learning._auto_save_memory` memakai `injection_scan`; `tools_memory.py` dan `memory_extract.py` memanggil `agent_memory.add` langsung | Sedang |
| Kandidat "baca link gagal tanpa folder" | DITOLAK | probe: `main_local_tools_available=True` pada instalasi baru | - |

## Verifikasi sapuan E (Tinggi diajukan; saya jalankan sendiri, `audit_backend_verify_secrets_extraction.py`, dua kali identik)

| ID | Status | Bukti | Keparahan akhir |
|---|---|---|---|
| E-01 | **TERKONFIRMASI** (dijalankan) | `normalize_status`: "tidak jelas", "unconfirmed", "tidak valid", "sulit terbaca", "belum terkonfirmasi", "kurang pasti" -> `confirmed` (`file_extraction.py:98-101`, substring alias); hanya "uncertain" yang benar. Sel kabur yang ditandai model lolos gerbang `uncertain_used` | **Tinggi** (angka diragukan masuk perhitungan) |
| E-06 | **TERKONFIRMASI** (dijalankan) | `redact_secrets` tidak menyamarkan `{"password": ..., "api_key": ...}` dan `Authorization: Basic ...`; menyamarkan `password: x`, Bearer, `sk-` | Sedang (pertahanan berlapis: rahasia yang ditempel pengguna ke model/log/memori) |
| E-07 | **TERKONFIRMASI** (dijalankan) | `gsk_` (Groq) dan `github_pat_` tidak disamarkan | Sedang |
| E-09 | **TERKONFIRMASI** (dijalankan) | gerbang `SECRET_PATTERNS` kosong untuk `{"password": "Sup3rSecret!xyz123"}`, mendeteksi `password: "..."` | Sedang |
E-02..E-05, E-08, E-10..E-26: belum diverifikasi ulang (E-02, E-03, E-04, E-08, E-10, E-21 dijalankan oleh penemu; lainnya jejak kode); status MUNGKIN.

## Cek ulang semua temuan D1 (butir 3.6; pemeriksa independen; 39 temuan: 34 TERKONFIRMASI, 5 MUNGKIN, 0 DITOLAK)
Panjang berkas nyata: skill_worker 291, registry 186, tool_store 99, pipeline 214, egress 85, deps_build 178, tool_tests 123, manifest 55, limits 127, gates 483, judge_runner 324, fixer_runner 231, host 174, secret_store 270, store/skill_requests 91. **Nomor baris D1 di data mentah salah untuk hampir semua temuan selain `skill_worker.py` dan `store/skill_requests.py`; pakai kolom "lokasi nyata" ini.** (Kode yang dimaksud ada di semua temuan.)

| ID | Status | Lokasi nyata | Catatan |
|---|---|---|---|
| D1-01 | TERKONFIRMASI | skill_worker.py:225; store/skill_requests.py:16,37,74; tools_skills.py:290; tool_authoring.py:169 | `diproses` tak diambil kembali; `open_for` memblokir ajuan ulang |
| D1-02 | TERKONFIRMASI | registry.py:88-90; skill_worker.py:79,81-82,100-101 | kandidat yatim menolak isi sama |
| D1-03 | TERKONFIRMASI | secret_store.py:175,184,201-218; judge_runner.py:110-111; host.py:42-49 | cache None per proses; `ALLOWED_ENV` tanpa token |
| D1-04 | MUNGKIN | judge_runner.py:137,264-265; fixer_runner.py:94,197-198; skill_worker.py:92,201 | perilaku `/proc/self/environ` tak dapat dipastikan dari kode |
| D1-05 | TERKONFIRMASI | tool_tests.py:33,50,111-113,118-123; gates.py:44 | `os._exit` tak ada di `FORBIDDEN_OS_CALLS`; exit code tak dicek |
| D1-06 | TERKONFIRMASI | skill_worker.py:138,140; fixer_runner.py:45,197-198 | `description` agent di slot Tugas fixer |
| D1-07 | TERKONFIRMASI | egress.py:74-77; skill_worker.py:235-238 | `TimeoutExpired` tak ditangkap |
| D1-08 | TERKONFIRMASI | deps_build.py:144-145,172-173; pipeline.py:137-143; skill_worker.py:187-188 | galat jaringan pip = penolakan permanen; docstring pipeline.py:126 berlawanan |
| D1-09 | TERKONFIRMASI | pipeline.py:189,198-199,207-208; skill_worker.py:197-198 | penilai berbayar diulang |
| D1-10 | TERKONFIRMASI | registry.py:23,71; gates.py:30-36,217; secret_store.py:24,148,203 | `$` + `.match` menerima newline akhir; `name` int lolos |
| D1-11 | TERKONFIRMASI | gates.py:42-45,312-338 | `from os import system`, `import os as o`, posix, asyncio, builtins lolos |
| D1-12 | TERKONFIRMASI | fixer_runner.py:107-111,140-141 | regex `def test_` menghitung docstring |
| D1-13 | TERKONFIRMASI | tool_store.py:41-45,56-60,68-71 | `copytree` tak atomik |
| D1-14 | TERKONFIRMASI | registry.py:165-168; tool_store.py:93-98 | `withdraw` tanpa cek folder; gc menghitung ditolak/ditarik |
| D1-15 | MUNGKIN | egress.py:67-71,45-46 | format Source Docker Desktop Windows tak dapat dipastikan tanpa menjalankan |
| D1-16 | TERKONFIRMASI | egress.py:62-64; judge_runner.py:119-121 | `--internal` tak diverifikasi |
| D1-17 | TERKONFIRMASI | egress.py:17 | tag mengambang |
| D1-18 | TERKONFIRMASI | deps_build.py:38,82,113,161-164 | bukan PEP 503/440 |
| D1-19 | TERKONFIRMASI | deps_build.py:109-117 | METADATA tanpa batas; header berlipat ke `deps.lock` |
| D1-20 | TERKONFIRMASI | gates.py:154-161,223 | `C:foo`, ADS, nama reserved |
| D1-21 | TERKONFIRMASI | gates.py:223,456-460,474 | `entry` di-format ke `python -c` berkutip (tanpa eskalasi) |
| D1-22 | TERKONFIRMASI | gates.py:46 | entri Windows mati |
| D1-23 | TERKONFIRMASI | gates.py:41,322-323,347-348 | SDK pihak ketiga dicap izin berlebih |
| D1-24 | TERKONFIRMASI | manifest.py:19-21,43; fixer_runner.py:134,217; limits.py:121-122; skill_worker.py:141-143 | `TypeError` sebelum `record_fix` |
| D1-25 | TERKONFIRMASI | limits.py:53-54 | `retry_after` waktu lampau |
| D1-26 | TERKONFIRMASI | judge_runner.py:217,247; limits.py:81-122; pipeline.py:189; skill_worker.py:291 | lock per instance, TOCTOU |
| D1-27 | TERKONFIRMASI | judge_runner.py:101-103,187-195; pipeline.py:198 | `bugs_found` tak diperiksa |
| D1-28 | TERKONFIRMASI | fixer_runner.py:87 | `2>/dev/null` menelan galat |
| D1-29 | TERKONFIRMASI | skill_worker.py:148-152 | `rmtree` sebelum `copytree` |
| D1-30 | TERKONFIRMASI | registry.py:27,107-111; skill_worker.py:177-183; pipeline.py:55-56,69 | ~45 dari batas 50 |
| D1-31 | MUNGKIN | host.py:5-7,41,50,65; secret_patterns.py:16 | `WORKS_RPC_NONCE`/`WORKS_LIVE_*` hanya di skrip/uji; `WORKS_SECRET_ENV` konstanta Python |
| D1-32 | TERKONFIRMASI | host.py:123-128,158 | spawn dibatalkan -> anak yatim |
| D1-33 | TERKONFIRMASI | tool_tests.py:52,118-123 | `==` abaikan tipe; skipped tak gagal |
| D1-34 | TERKONFIRMASI | gates.py:9,352-371,393; deps_build.py:33; pipeline.py:83 | `parse_lock` hanya di tes; `STAGE` duplikat (deps_build.py:247 salah) |
| D1-35 | TERKONFIRMASI | tool_store.py:96-98 | hitungan tanpa cek hasil |
| D1-36 | MUNGKIN | judge_runner.py:283; tool_tests.py:101 | butuh symlink pasca-gerbang |
| D1-37 | TERKONFIRMASI | secret_store.py:93,118-123 | race kunci master antar-proses |
| D1-38 | TERKONFIRMASI | judge_runner.py:116-118 | pengerasan substring |
| D1-39 | MUNGKIN | deps_build.py:39,156-157 | penilaian; dampak dibatasi kontainer |

## Cek ringan temuan Rendah/Rendah-Sedang (butir 3.5; pemeriksa independen, baca kode saja, tidak ada yang dijalankan)
"TERKONFIRMASI" = kode memang seperti klaim dan perilaku masuk akal dari pembacaan. Semua ID dalam daftar tercakup; tidak ada yang dilewati. Lokasi nyata dari pemeriksa.

**Sapuan B:** F8 T (`approval_policy.py:41-42`), F11 T (`smart_approval.py:21-29`), F12 T (`browser_control.py:63,214-222`), F17 T (`tools_local.py:1280-1286`, `tools_send.py:147-149`), F18 T (`subagents.py:248-253`, `store/subagents.py:297-318`), F19 T (`url_fetch.py:68-79,118`), F20 **MUNGKIN** (`helpers.py:51,105-106`, `tools_reminders.py:148-166`), F21 T (`mcp_manager.py:418-430,152-159`), F22 T (`subagents.py:36`, `helpers.py:200`, `external_agents.py:45`, `browser_control.py:63`), F23 T (`permissions.py:144,246`, `tools_local.py:429-444`), F24 T (`tools_local.py:667`, `mcp_manager.py:390`, `browser_control.py:633-639`, `rollback.py:163-166`).
**Sapuan C:** F14 T (`learning.py:283-290,348` vs `tools_skills.py:261`), F18 T (`scheduler.py:37,100`, semaphore tak dipakai), F19 T (`proactive.py:146-148`, `tools_reminders.py:132-139`), F20 T (`tools_memory.py:168`, `memory_curator.py:104-111`, `agent_memory.py:114-117,340-343`), F21 T (`auto_approve.py:245-251`), F22 T (`auto_approve.py:82`), F23 T (`store/recovery.py:63-89`), F24 T (`personal.py:61`), F25 T (`learning.py:38`, `memory_extract.py:22`, `chat_file_memory.py:32-33`, `schedule.py:43`; ada jalur ZoneInfo via `WORKS_TIMEZONE`).
**D2:** T: 02, 05, 06, 07, 08, 09, 10, 11, 12, 15, 17, 18, 19, 22, 23, 24, 25, 26, 27, 28, 29, 34, 35, 36, 40. **MUNGKIN:** 04 (jendela sempit), 14 (approve mengikat ke `content_hash` proposal, bukan `tree_hash` baris), 20, 21 (kasus `None in (hash, None)` tak realistis; sisanya sah), 30 (batas harian 0 per desain; cabang `targets is None` mati), 38, 39 (tabel dibuat baseline sehingga jarang gagal). Lokasi: `plugin_store.py:81,107-132,229-240,264,306-327,352-358,376-391`, `plugin_extras.py:58-149`, `auto_approve.py:82-90,123-153,217-267`, `catalog_import.py:113-119,178-200,210-215,241-271`, `curated_catalog.py:53,76-87,116-119,150,287-289,329-330,363-364`, `workflows.py:82-123,243-257,305-307,345-377`, `store/migrate.py:53-63,91-95`.
**D3:** T: 01, 05 (koreksi: `$...$` sebenarnya dibuang `strip_math_and_code`, klaim itu sebagian keliru), 07, 08, 09, 10, 11, 13, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32. **MUNGKIN:** 12 (`_FRESHNESS_RE` dominan Indonesia tetapi ada "as of"; klaim "hanya Indonesia" berlebih, templat gate Indonesia benar), 33 (klaim `__all__` tanpa `tool_artifact_kinds` tidak ditemukan: tidak ada `__all__`; sisanya benar). Catatan: AB-03-02 (Sedang) bertumpu pada templat gate Indonesia (benar) bukan klaim freshness.
**E:** T: 02, 03, 04, 05, 10, 11, 13, 14, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26. **MUNGKIN:** 08 (kuadratik tak diuji; tanpa END jelas), 12 (traversal `ai-generated/../shell-output` tak diuji; `get_file` tak cek `status/expires_at`), 15, 22.
**G:** T: 02, 03, 04, 05, 06, 08, 09, 10, 11, 12, 13, 14, 15, 17, 19, 20, 21, 22, 23, 25. **MUNGKIN:** 07 (perilaku default `insert_message` tak dibaca), 16, 18 (klaim `null` menimpa judul tak diperiksa), 24 (klaim impor ganda `main.py:526-541` tidak ditemukan; sisanya benar).

Koreksi pemeriksa: G-02 file `pending_tool_calls.py` ada di root agent, bukan `store/`. D3-05 sebagian keliru ($...$). D3-33 `__all__` tidak ada. G-24 impor ganda tidak ditemukan.

**Belum diverifikasi sama sekali (daftar eksplisit):** A-L3-04 (usage kumulatif per chunk; tergantung API), A-L1-01/02/03 dan A-L2-05 (MUNGKIN setelah cek), B-F13, D1-04/15/31/36/39, D2-14/16/20/21/30/38/39, D3-12/33, E-08/12/15/22, G-07/16/18/24 (alasan: butuh eksekusi dinamis, Docker/model nyata, atau berkas yang tidak dibuka). Semua temuan lain sudah punya status di dokumen ini.

## Probe verifikasi dijalankan dua kali (butir reviewer 2026-10-31)
`audit_backend_verify_subagent.py`, `audit_backend_verify_gate_email.py`, `audit_backend_verify_channel.py`, `audit_backend_verify_secrets_extraction.py`: dua kali jalan, `diff` keluaran **identik** untuk keempatnya. Anchor AB-03-19/20 dibaca ulang langsung: `tools_ask_user_question.py:9-14`, `response_planner.py:1798-1806,1873-1875`, `prompt_builder.py:719-731,896,1549-1550` (QUIZ di :896, bukan ~:900).

## Verifikasi sapuan H (saya)
H-01 diturunkan ke Sedang: `executor.py:93-127` memakai `taskkill /T /F` di Windows; `communicate()` tanpa timeout (:126) menggantung hanya bila taskkill gagal atau di POSIX. Panjang berkas: rollback 180, tool_net 113, google_oauth 246 lebih pendek daripada baris yang dikutip penemu -> H-14..17, H-21..25, H-29..32 berstatus MUNGKIN (lokasi tak cocok). Selebihnya belum diverifikasi ulang oleh pemeriksa lain (MUNGKIN; Sedang yang paling menjanjikan: H-03, H-10, H-12, H-18, H-19, H-37, H-39, H-42).

## Verifikasi silang sapuan H, bagian 2 (H-26..H-44 + dua tambahan; pemeriksa independen, baca kode; 2026-10-31 sesudah merge PR #155)
Panjang berkas nyata: remote_access 293, google_oauth 246, admin 245, supervisor 234, process_manager 387, egress_proxy 94, tasks 69. Hasil: 16 TERKONFIRMASI, 2 MUNGKIN, 1 DITOLAK, plus 2 tambahan (1 TERKONFIRMASI, 1 DITOLAK).

| ID | Status | Lokasi nyata | Keparahan | Rekomendasi |
|---|---|---|---|---|
| H-26 | TERKONFIRMASI | remote_access.py:38,66 | Rendah | `re.fullmatch`/`\Z` |
| H-27 | **DITOLAK** | remote_access.py:95-101 | - | memakai entri TERAKHIR XFF disengaja (ditambahkan `tailscale serve`); cukup komentar |
| H-28 | TERKONFIRMASI | remote_access.py:214; store/remote.py:71,216 | Rendah | limiter global mengunci pairing sah; butuh >=6 sumber; longgarkan/hitung sumber unik |
| H-29 | TERKONFIRMASI | google_oauth.py:125-143,159-188 | Rendah-Sedang | `except Exception` -> catat `_last_error`, jawab 400 |
| H-30 | TERKONFIRMASI | google_oauth.py:97-98,148-153 | Rendah-Sedang | `Handler.timeout = 5` |
| H-31 | TERKONFIRMASI | google_oauth.py:203-219,231-244 | Rendah | nomor generasi agar `_remember_access` lewati setelah disconnect |
| H-32 | TERKONFIRMASI | google_oauth.py:75-80,219 | Rendah | validasi dict dan `access_token` di `_post_token` |
| H-33 | TERKONFIRMASI | routers/admin.py:131-134,68-71,217-218 | Rendah-Sedang | audit lebih dulu atau bungkus try/log |
| H-34 | TERKONFIRMASI | routers/admin.py:186-190 | Sedang | hapus rahasia dulu / toleran per item, baru hapus baris |
| H-35 | MUNGKIN | routers/admin.py:211-219 | Rendah | `connect` sudah menangkap galat; opsional catat hasil |
| H-36 | MUNGKIN | routers/admin.py:209,40,43,115,154-155,171-172 | Rendah | batasi `env_refs`, persempit `except` |
| H-37 | TERKONFIRMASI | routers/supervisor.py:111-117; supervisor/registry.py:118-119 | Sedang | urutkan `registry.reject` dulu / tangkap `RegistryError` |
| H-38 | TERKONFIRMASI | routers/supervisor.py:211-214,217-233 | Sedang | izinkan DELETE rahasia yatim, tambah audit |
| H-39 | TERKONFIRMASI | routers/supervisor.py:149; supervisor/skill_worker.py:211 | Sedang | query status `menunggu_persetujuan` tanpa batas 50 |
| H-40 | TERKONFIRMASI | routers/supervisor.py:180-183; supervisor/tool_store.py:42-43,57-58 | Sedang | `store_version/store_deps` idempoten bila hash cocok, atau bersihkan saat activate gagal |
| H-41 | TERKONFIRMASI | routers/supervisor.py:65-66,105,188,140 | Rendah | bedakan 404/409; perbarui komentar |
| H-42 | TERKONFIRMASI | process_manager.py:140-152,216 | Sedang | `wait()` di thread terpisah/poll; POSIX `start_new_session` + `killpg` |
| H-43 | TERKONFIRMASI | process_manager.py:157,358-360,84-89 | Rendah | tukar `info.job` di bawah `guard`; `argtypes` HANDLE |
| H-44 | TERKONFIRMASI | process_manager.py:316-321 | Rendah-Sedang | cek `returncode`, simpan PID yang gagal |
| EGRESS-IP | TERKONFIRMASI (ketiadaan filter) | supervisor/egress/egress_proxy.py:35-36,73 | Rendah | `getaddrinfo`, tolak IP privat/loopback/link-local/metadata lalu sambung ke IP hasil resolve |
| TASKS-LAST-EVENT-ID | **DITOLAK** | routers/tasks.py:56-60 | - | sudah ada `try/except ValueError` |

## Verifikasi silang sapuan H, bagian 1 (H-01..H-25; pemeriksa independen, sebagian dijalankan sebagai Python murni; juga memeriksa ulang H-26..H-44)
Nomor baris di bawah NYATA (kode ada; hanya kutipan penemu untuk rollback.py, tool_net.py, google_oauth.py yang salah nomor). **Dibuktikan dengan Python murni:** `clamp_timeout(nan)` mengembalikan nan dan `HostExecutor.run(timeout=nan)` melempar `ValueError` setelah proses jalan; `_cap` membuang ekor sehingga baris `HASIL:` hilang; `valid_hosts(["metadata.google.internal\n"])` dan `["printer.local\n"]` LOLOS (`["x.internal"]` ditolak); regex `^/api/conversations$` cocok `/api/conversations\n`; `hardening_problems` memberi positif palsu pada teks perintah.

| ID | Status | Lokasi nyata | Keparahan | Rekomendasi |
|---|---|---|---|---|
| H-01 | TERKONFIRMASI (hanya POSIX) | executor.py:94-101,125-126 | Rendah-Sedang | `start_new_session=True` + `killpg` di POSIX; timeout pada `communicate()` kedua |
| H-02 | TERKONFIRMASI | executor.py:110-117,122,126-128 | Rendah-Sedang | pembaca berbatas ala `process_manager._pump` |
| H-03 | TERKONFIRMASI (dibuktikan) | executor.py:69-72; tool_runtime.py:277-280 | Rendah-Sedang | `_cap` kepala+ekor, atau harness menulis `HASIL:` ke berkas keluaran |
| H-04 | TERKONFIRMASI | executor.py:271 | Rendah | exit 125 hanya bila stderr cocok pola daemon |
| H-05 | TERKONFIRMASI | executor.py:259-261 | Rendah-Sedang | bungkus `docker kill` dengan try/except |
| H-06 | TERKONFIRMASI | executor.py:195-197 | Rendah | periksa token argv sebelum image |
| H-07 | TERKONFIRMASI | executor.py:107,89 | Rendah | dokumentasikan `writable`; reset `$global:LASTEXITCODE=0` |
| H-08 | TERKONFIRMASI (dibuktikan) | executor.py:54-59 | Rendah | `math.isfinite` -> default |
| H-09 | TERKONFIRMASI (kosmetik) | executor.py:138; tool_net.py:22 | Rendah | impor satu konstanta |
| H-10 | TERKONFIRMASI | tool_runtime.py:280,287,155,292,297-299 | Sedang | `untrusted.mark` di semua keluaran `run()`/`list_tools` |
| H-11 | TERKONFIRMASI | tool_runtime.py:241,260 | Rendah | hash ulang salinan setelah `copytree` |
| H-12 | TERKONFIRMASI | tool_runtime.py:136,170,260-263,285 | Rendah-Sedang | `try/except` menjadi `_error("internal")`; `isinstance(outcome, dict)` |
| H-13 | TERKONFIRMASI | tool_runtime.py:298 | Rendah | `invalid_arguments` bila `args` bukan dict |
| H-14 | TERKONFIRMASI (dibuktikan) | tool_net.py:23,43; supervisor/gates.py:31,233 | Sedang | `fullmatch` + karakter terbatas di dua tempat; proxy `strip()` ALLOW_HOSTS (`egress_proxy.py:21`) sehingga host internal diizinkan |
| H-15 | TERKONFIRMASI | tool_net.py:73-83,105-110 | Sedang | set flag sebelum create/run; reaper `works-tool-*` saat start |
| H-16 | TERKONFIRMASI | tool_net.py:105-113; tool_runtime.py:271 | Rendah-Sedang | try/except per langkah `close()`; `__exit__` tidak melempar |
| H-17 | TERKONFIRMASI | tool_net.py:73-74 | Rendah | abaikan "already exists" atau lock |
| H-18 | TERKONFIRMASI | run_manager.py:153-157 | Rendah-Sedang | kembalikan batch ke `unflushed` saat gagal (INSERT OR IGNORE `tasks.py:25`) |
| H-19 | TERKONFIRMASI | run_manager.py:289; store/tasks.py:55 | Rendah-Sedang | paginasi `events_after` atau penanda `replay_truncated` |
| H-20 | TERKONFIRMASI | run_manager.py:177-186 | Rendah | `asyncio.timeout(...) as cm` dan `cm.expired()` |
| H-21 | TERKONFIRMASI | rollback.py:34-60,94-122,145-150 | Sedang | `grant_once` hanya untuk path yang pernah disetujui kartu; panggil `_resolve` di `diff_for` |
| H-22 | TERKONFIRMASI | rollback.py:179 | Rendah-Sedang | bungkus `audit.record` |
| H-23 | TERKONFIRMASI | rollback.py:169-172 | Rendah | `tempfile.mkstemp(dir=target.parent)` |
| H-24 | TERKONFIRMASI | rollback.py:158; store/checkpoints.py:42-43,65 | Rendah-Sedang | verifikasi SHA-256 di `read_blob` |
| H-25 | TERKONFIRMASI | rollback.py:141,154-155,63-84 | Rendah | beri `unchanged` daftar terpisah; `LIMIT` pada `list_turns` |

Pemeriksa pertama ini juga memeriksa H-26..H-44: 43 dari H-01..H-44 TERKONFIRMASI, 1 MUNGKIN (H-27). Pemeriksa kedua (di atas) menolak H-27 dan menandai H-35/H-36 MUNGKIN; **perselisihan diputuskan: H-27 DITOLAK sebagai cacat (desain `tailscale serve`, dokumentasikan; listener loopback), H-35 Rendah MUNGKIN, H-36 Rendah MUNGKIN.** Catatan: pada H-21 path terlarang tetap ditolak (`OutsideFolder` subclass `PermissionDenied`); yang lolos hanya folder yang izinnya dicabut.

## Butir MUNGKIN sapuan A-G diputuskan (pemeriksa independen; 28 butir: 22 TERKONFIRMASI, 5 DITOLAK, 1 tetap MUNGKIN; potongan Python murni dijalankan)
| ID | Status | Lokasi nyata | Keparahan | Rekomendasi |
|---|---|---|---|---|
| A-L3-04 | TERKONFIRMASI (sisi kode; premis API usage kumulatif tak diuji) | provider_router.py:303-332,352-354; providers/gemini.py:145; response_telemetry.py:446-451 | Sedang | catat usage sekali per giliran (nilai terakhir/selisih), jangan dijumlah per chunk |
| A-L1-01 | TERKONFIRMASI | main.py:219-222; store/retention.py:162-164 | Rendah | try/except di `_retention_loop` |
| A-L1-02 | **DITOLAK** | routers/hooks.py:84-87; remote_access.py:177-178,258 | Info | dokumentasikan batas tunnel loopback |
| A-L1-03 | TERKONFIRMASI | routers/supervisor.py:94-98,180-183; supervisor/registry.py:135-147 | Rendah | `activate` dulu lalu `approve`/`store_version`; samakan `activation_blockers` |
| A-L2-05 | TERKONFIRMASI | conversation_summary.py:287-303 | Rendah | lock per conversation_id; baca ulang `summary_upto` dalam kunci |
| B-F13 | TERKONFIRMASI | tools_vault.py:111-113 | Rendah | baca ulang URL / validasi frame utama; origin di kartu |
| B-F20 | TERKONFIRMASI | chat_pipeline/helpers.py:93-107,51; tools_local.py:846; tools_reminders.py:142-165 | Rendah | `untrusted.mark` pada cabang web_search `_dispatch_any_tool_call` dan list/get reminder |
| D1-15 | MUNGKIN (butuh Docker Desktop Windows nyata) | supervisor/egress.py:67-75 | Rendah | label versi pada wadah proxy sebagai pengganti perbandingan mount |
| D1-31 | **DITOLAK** | supervisor/host.py:50,65 | Info | anak tidak membaca `WORKS_LIVE_*`/`WORKS_RPC_NONCE`; opsional daftar-izin `WORKS_*` |
| D1-36 | **DITOLAK** (celah sebenarnya di `store/skill_requests.py:53`) | judge_runner.py:283 | Info | `copytree(..., symlinks=True)` di `skill_requests.py:53` agar gerbang menolak tautan |
| D1-39 | **DITOLAK** | supervisor/deps_build.py:39,83,156 | Info | kontrol sebenarnya kontainer tanpa jaringan + `--require-hashes` |
| D2-14 | **DITOLAK** | auto_approve.py:98-146; plugin_store.py:303-309 | Info | `plugin_store.approve` memeriksa ulang hash dan nama |
| D2-16 | TERKONFIRMASI | auto_approve.py `revoke_all` (~240-262); catalog_import.py:210-215,235-246 | Sedang | jangan hapus baris untuk item "changed"; matikan `auto_enabled` saat revoke |
| D2-20 | TERKONFIRMASI (bising) | auto_approve.py:104-109 | Rendah | lewati `review_status` bukan new/queued |
| D2-21 | TERKONFIRMASI (bagian subdir) | catalog_import.py:210-215 | Rendah | bandingkan subdir asal; tolak hash None |
| D2-30 | TERKONFIRMASI (kode mati) | catalog_import.py:24,58-66,131; plugin_store.py:279 | Rendah | hapus cabang mati; bersih-bersih |
| D2-38 | TERKONFIRMASI | store/migrate.py:91-95,53-63 | Rendah | `BEGIN IMMEDIATE` dulu, baca `applied` dalam transaksi |
| D2-39 | TERKONFIRMASI (diuji) | store/migrate.py:91 | Rendah | try/except `sqlite3.Error` -> `applied=set()` |
| D3-12 | TERKONFIRMASI | quality_gate.py:127-131,252-253,597-612,708-716 | Sedang | padanan Inggris di regex; bahasa catatan/templat sesuai pesan |
| D3-33 | TERKONFIRMASI | prompt_builder.py:1326,1341,1441-1444; quality_gate.py:289,508; prompt_modules.py:207-217 | Rendah | `_file_data(...)` untuk mime; `min`/tanpa lantai 8; bersih-bersih |
| E-08 | TERKONFIRMASI (dijalankan: 4000 BEGIN = 1,82 dtk; tanpa END tidak disensor) | secret_redaction.py:22-24 | Sedang-Rendah | `str.find` BEGIN/END; sensor sampai akhir bila END hilang |
| E-12 | TERKONFIRMASI (diuji: `blob_path('ai-generated/../shell-output/x.txt')` lolos; `../secrets/k` lolos) | routers/files.py:23-29; chat_files.py:59-65 | Sedang-Rendah | pastikan `target` di bawah `files_dir()/ai-generated` atau `chat-uploads`; cek status/expires_at |
| E-15 | TERKONFIRMASI | chat_files.py:76-80,123-145; storage_utils.py:57-58,71-72 | Rendah | tulis ke file sementara lalu `os.replace`; hitung kuota dalam kunci |
| E-22 | TERKONFIRMASI | tool_compression.py:31-37,63-65 | Rendah | cache mode (TTL/invalidasi) |
| G-07 | TERKONFIRMASI | routers/chat_actions.py:162-166; conversations.py:144-189; tree_mode.py:12-16 | Sedang | `parent_id` daun aktif + `advance_active_leaf` bila tree aktif |
| G-16 | TERKONFIRMASI (jendela sempit) | store/checkpoints.py:65-69,117-123,166-178 | Rendah | satu kunci proses untuk snapshot-insert dan prune-unlink, atau `touch` blob |
| G-18 | TERKONFIRMASI | routers/chat_actions.py:66-69,90-91,112-117,161-166 | Rendah-Sedang | `.get("id")`; buang `None` pada override; pulihkan keputusan pending basi |
| G-24 | TERKONFIRMASI | main.py:526-541; apps/desktop/src/backend.mjs:141; upload_limits.py:29-30 vs 63; routers/backups.py:59; main.py:320-322 | Rendah | `uvicorn.run(app)`; perbaiki docstring; audit "deleted"; simpan future |

Dampak: DITOLAK baru A-L1-02, D1-31, D1-36 (celah sebenarnya `skill_requests.py:53`), D1-39, D2-14. Satu-satunya yang tetap MUNGKIN: D1-15.
