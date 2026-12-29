# Variabel environment backend

Sumber kebenaran: kode (`os.getenv`, `_env_number`). Test `test_docs_sync.py` memastikan setiap nama variabel yang dibaca kode
tercatat di sini. Menambah/mengubah variabel → perbarui tabel ini (dan [deployment.md](deployment.md) bila wajib di produksi).
**Jangan menulis nilai rahasia di repo atau dokumen.** `.env` dimuat `python-dotenv` (dimatikan oleh `PYTHON_DOTENV_DISABLED=1` di
`run_offline_tests.py`).

## Kunci API (tidak lagi wajib di .env; boleh diisi dari GUI)
| Variabel | Arti |
|---|---|
| `GEMINI_API_KEY` | Kunci Google Gemini (cadangan; kunci yang diisi di GUI/`/api/secrets` menang, lihat [secrets.md](secrets.md)) |
| `GEMINI_BASE_URL` | Alamat dasar API Gemini opsional (untuk penyedia palsu lokal/proxy; kosong = alamat resmi Google; `gemini_client.py`, `provider_router.py`, `provider_admin.py`) |

## Data lokal (Fase 1a)
| Variabel | Default | Arti |
|---|---|---|
| `WORKS_DATA_DIR` | `%APPDATA%\Works` | Folder data aplikasi: `works.db` dan `files/` |
| `WORKS_DB_PATH` | `<WORKS_DATA_DIR>/works.db` | Path file SQLite (mode WAL), atau `:memory:` (dipakai test) |
| `WORKS_UPDATE_FEED` | (diteruskan aplikasi desktop; kosong atau `off` = mati) | Alamat https sumber pembaruan pemilik. Backend memakainya HANYA untuk mengambil daftar rekomendasi bertanda tangan (`<sumber>/catalog/manifest.json`, lihat catalog_manifest.py); installer tetap diperbarui oleh aplikasi desktop |
| `WORKS_CATALOG_FEED_DIR` | `%USERPROFILE%\Works\catalog` | Folder manifes katalog milik pemilik (1.9.0); pelari tes mengarahkannya ke folder sementara. Folder yang dipilih di Catalog tersimpan di DB dan menang atas bawaan ini |
| `WORKS_REASONING` | `1` | Minta ringkasan pikiran model (frame `reasoning`) dari model Gemini 2.5/3; `0` mematikan (14b.B4c) |
| `APPDATA` | (variabel sistem Windows) | Dasar `WORKS_DATA_DIR` bila tidak diset; tanpa `APPDATA`, dipakai `~/.works` |
| `CLAUDE_CONFIG_DIR` | `%USERPROFILE%\.claude` (bawaan Claude Code) | Milik Claude Code, bukan setelan Works: bila diset, diteruskan ke CLI supaya login dan konfigurasi pemilik di folder itu ditemukan (`cli_engine/claude.py`, 37.2) |
| `CLAUDE_CODE_GIT_BASH_PATH` | otomatis | Milik Claude Code: letak `bash.exe` Git Bash. Bila diset dan berkasnya ada, dipakai; bila tidak, Works mencarinya sendiri dan meneruskannya ke CLI (`cli_engine/claude.py`, 37.3) |
| `LOCALAPPDATA` | (variabel sistem Windows) | Dasar pencarian `claude.exe` native dan Git Bash per-pengguna (`cli_engine/claude.py`, 37.3) |
| `WORKS_FILES_DIR` | `<WORKS_DATA_DIR>/files` | Folder lampiran chat (`chat-uploads/`) dan gambar AI (`ai-generated/`) |

## Opsional — layanan & CORS
`AI_RESPONSE_OUTLINE=false` (default): Phase 281C-BE. Nilai `1/true/yes/on` mengaktifkan metadata outline publik dan hint heading kondisional untuk plan rich eligible. Flag ini terpisah dari planner/segmen; cohort legacy, routing legacy, plan tanpa heading/ringkas/batas eksplisit/klarifikasi awal/output non-chat tetap melewati outline. Produksi belum diaktifkan; tidak wajib untuk startup. Checkpoint resume hanya dipakai bila flag hidup dan katalog valid.

| Variabel | Default | Arti |
|---|---|---|
| `AI_RESPONSE_OUTLINE` | `false` | Phase 281C-BE: metadata outline dan hint H2 kondisional dari plan rich eligible; nilai aktif `1/true/yes/on`, checkpoint divalidasi ulang, rollout produksi terpisah |
| `AI_GEMINI_PATIENT_WINDOW_SECONDS` | `60` | Jendela retry sabar untuk error transien Gemini sebelum ada keluaran; `0` = mati (`gemini_client.py`, `Docs/gemini-client.md` §2b) |
| `AI_GEMINI_PATIENT_INTERVAL_SECONDS` | `5` | Jeda antar percobaan retry sabar |
| `TAVILY_API_KEY` | kosong | Mengaktifkan web/image search; kosong = fitur mati (kunci dari GUI menang atas nilai ini) |
| `BRAVE_API_KEY` | kosong | Cadangan web search bila Tavily gagal (kuota, kunci, batas waktu); kosong = tanpa cadangan (kunci dari GUI menang atas nilai ini) |
| `CORS_ALLOWED_ORIGINS` | bila kosong: produksi = 4 origin https bawaan, dev = + localhost | Origin diizinkan, dipisah koma. Set eksplisit di produksi (Phase 265) |
| `RENDER` | diset Render | Penanda lingkungan produksi (memengaruhi default CORS) |
| `APP_ENV` | kosong | `production` memaksa perilaku produksi di luar Render |
| `AGENT_TASK_MAX_SECONDS` | `900` | Anggaran waktu dinding satu tugas agent (Run Manager); lewat batas = status `budget_exceeded` |
| `AGENT_MAX_TOOL_STEPS` | `8` | Anggaran langkah tool per giliran (1-50); habis = jawaban akhir dipaksa tanpa tool |
| `WORKS_BROWSER_PORT` | (acak tiap browser dijalankan) | Port CDP tetap (hanya 127.0.0.1) untuk browser Works; tanpa ini port acak dipilih saat start supaya proses lokal lain tidak bisa menebaknya (15.7-a) |
| `WORKS_BROWSER_PATH` | (otomatis) | Jalur `msedge.exe`/`chrome.exe` bila bukan lokasi standar (15.7-a) |
| `WORKS_MCP_SERVE_PORT` | `8766` | Port listener server MCP read-only Works (hanya 127.0.0.1; menyala bila diaktifkan di Settings > Developer) (15.8-a) |
| `WORKS_LAZY_TOOLS_THRESHOLD` | `40` | Bila tool MCP yang tersedia melebihi angka ini, model hanya melihat `tool_search`/`tool_describe`/`dispatch_action` (15.8-b) |
| `WORKS_RPC_NONCE` | (internal) | Dibuat Works per eksekusi `execute_code` dan hanya diteruskan ke dalam kontainer lewat `--env-file`; bukan pengaturan pengguna (15.8-c) |
| `HERMES_HOME` | `~/.hermes` | Folder rumah Hermes yang dipindai impor dari agent lain bila pemilik tidak menyebut folder (15.8-e); tidak pernah dibaca selain atas permintaan pemilik |
| `AGENT_RUN_KEEP_SECONDS` | `600` | Berapa lama tugas selesai tetap dapat diikuti dari memori (sesudahnya dari log di SQLite) |
| `AGENT_TASK_RETENTION_DAYS` | `7` | Log tugas (`agent_tasks`/`agent_events`) yang lebih tua dibuang saat backend mulai |
| `WORKS_EXEC_BACKEND` | `host` | Backend eksekusi shell: `host` atau `docker` (`executor.get_executor`) |
| `WORKS_SUPERVISOR_MODE` | `process` | `process`: worker supervisor (gerbang, penilai, fixer) berjalan sebagai proses anak terpisah tanpa kunci penyedia dan tanpa token sesi backend (`supervisor/host.py`); `inline`: di proses backend seperti sebelum Fase 12. Database `:memory:` (test) selalu inline |
| `WORKS_FIXER` | `on` | `off` mematikan putaran perbaikan otomatis kandidat tool oleh fixer Claude (supervisor, Fase 9.7); kandidat yang ditolak langsung dikembalikan ke agent |
| `WORKS_TELEGRAM_EXEC` | mati | `on` mengizinkan perintah shell (dengan konfirmasi tombol) dari kanal Telegram |
| `AGENT_MEMORY_TOOLS` | `on` | `off` mencabut tool `memory_search`/`memory_save` dari agent |
| `AGENT_MEMORY_EXTRACT` | mati | `on` mengaktifkan ekstraksi memori setelah tiap giliran (satu panggilan model tambahan) |
| `AGENT_MEMORY_EXTRACT_MODEL` | `gemini-3.1-flash-lite` | Model ekstraksi memori |
| `AGENT_LEARNING_REVIEW` | menyala | `off` mematikan tinjauan belajar latar (15.4-b, menyala bawaan sejak 1.9.0) bila sakelar di Settings > Approvals & safety belum pernah diubah; sakelar itu menang atas variabel ini |
| `WORKS_EMBED_MODEL` | `gemini-embedding-001` | Model embedding memori (768 dimensi); dapat berupa model terdaftar di `provider_models` |
| `WORKS_MEMORY_AUTOINJECT` | `on` | Sisipkan memori yang relevan ke prompt tiap giliran (`off` mematikan; lihat memory.md) |
| `WORKS_MEMORY_MAX_DISTANCE` | `0.5` | Batas jarak vektor memori (dikalibrasi untuk `gemini-embedding-001`); `off`/kosong = tetangga terdekat selalu ikut. Ubah bila model embedding diganti |
| `WORKS_SKILLS_DIR` | `<WORKS_DATA_DIR>/skills` | Folder skill (sumber kebenaran); `.staging/` antrean, `.versions/` arsip rollback |
| `AGENT_SKILLS` | `on` | `off` mematikan tool skill dan daftar skill di prompt |
| `AGENT_SCHEDULER` | `on` | `off` mematikan scheduler tugas terjadwal |
| `WORKS_TIMEZONE` | zona lokal mesin | Nama zona IANA untuk jadwal dan baris tanggal/jam di prompt (mis. `Asia/Jakarta`; butuh paket `tzdata` di Windows); nilai tak dikenal ditolak jadwal, di prompt jatuh ke zona OS |
| `PORT` | `8000` | Port `python main.py`; bind selalu `127.0.0.1` (peluncur memilih port acak) |
| `WORKS_FOLDER_CONFIRM_SECRET` | — | Diisi proses utama Electron saja: kunci HMAC bukti konfirmasi folder. Dibaca lalu dihapus dari environment saat start. Tanpa nilai ini, hanya `WORKS_DISABLE_LOCAL_ACCESS` (tes/pengembangan) yang melewati konfirmasi |
| `WORKS_API_TOKEN` | — | Token sesi (wajib). Klien mengirim `Authorization: Bearer <token>`; tanpa token semua rute selain `/health` ditolak dan `python main.py` menolak berjalan |
| `WORKS_PARENT_PID` | — | PID proses induk (diisi aplikasi desktop). Bila ada, backend memantaunya (`parent_watch.py`) dan keluar sendiri dalam ±2 detik setelah induk mati mendadak, supaya tidak jadi proses yatim. Kosong/bukan angka = tidak dipantau |
| `WORKS_REMOTE_PORT` | `8765` | Port tetap listener remote di `127.0.0.1` (dipublikasikan `tailscale serve`; tidak pernah bind selain loopback). Di luar 1024-65535 dianggap bawaan |
| `WORKS_UI_DIR` | — | Folder UI statis yang dilayani listener remote (aplikasi desktop mengisinya dengan `resources/ui`); kosong = build repo `apps/ui/dist` bila ada |
| `WORKS_PICKER_PORT` | acak | Port tetap (1024–65535) untuk halaman Picker Google Drive di 127.0.0.1; kosong/bukan angka = port acak. Dipakai bila Google menolak port acak |
| `WORKS_DISABLE_LOCAL_ACCESS` | — | `1` mematikan pemeriksaan token/origin/host. Hanya untuk test offline |
| `OLLAMA_MODELS` | `%USERPROFILE%\.ollama\models` | Variabel milik Ollama. Works hanya membacanya (path absolut) untuk menghitung ruang disk sebelum mengunduh model katalog (25.5); nilai relatif diabaikan. Tidak pernah dikembalikan oleh API |
| `UVICORN_RELOAD` | `0` | `1` mengaktifkan reload (pengembangan saja) |
| `LOG_LEVEL` | `INFO` | Level logging aplikasi (`DEBUG`/`INFO`/`WARNING`/`ERROR`); log tidak pernah memuat isi pesan, nama/URL berkas, argumen tool, atau kunci (Phase 261) |
| `GIT_COMMIT`, `SOURCE_VERSION` | — | Opsional; commit build ditampilkan di `/health` |

## Kuota & batas
| Variabel | Default | Arti |
|---|---|---|
| `PENDING_RESUME_LEASE_SECONDS` | `300` | Phase 284: lama klaim checkpoint ask_user (`pending_tool_calls.status=running`) sebelum boleh diklaim ulang; minimum 30 |
| `MAX_UPLOAD_FILE_MB` | `10` | Ukuran maksimum satu berkas unggahan (bukan audio/video) |
| `MAX_MEDIA_FILE_MB` | `25` | Ukuran maksimum satu berkas audio/video (15.2-d); nilai yang sama harus ada di `upload-limits.ts` |
| `MAX_FILES_PER_MESSAGE` | `20` | Jumlah berkas/`file_references` per pesan |
| `MAX_UPLOAD_REQUEST_MB` | `60` | Ukuran total request unggahan chat |
| `MAX_JSON_BODY_MB` | `10` | Jaring pengaman memori body endpoint non-chat (bukan batas panjang teks) |
| `AI_HISTORY_TOKEN_BUDGET` | bawaan modul | Menimpa anggaran token riwayat (1000-48000); bawaan mengikuti jendela model |
| `AI_PROMPT_CACHE` | `on` | `off` mematikan penanda cache prompt (`cache_control` Anthropic/OpenRouter-Claude); awalan stabil tetap dipakai cache otomatis provider lain (15.3-b) |
| `AI_WEB_SNIPPET_MAX_CHARS` | `1500` | Potongan snippet hasil web search |
| `FILE_URI_SIGNING_SECRET` | kosong (mati) | Rahasia HMAC untuk menandatangani `file_uris` di frame `done` dan memverifikasi `file_references` (Phase 276). Diisi = token `<uri>~sig=<hmac>` ; URI polos lama tetap diterima sampai `FILE_URI_SIGNING_ENFORCE=true` |
| `FILE_URI_SIGNING_ENFORCE` | `false` | `true` menolak URI polos (400) bila secret terisi; aktifkan setelah klien lama hilang |
| `ASYNC_THREAD_POOL_SIZE` | `64` | Thread maksimum executor `asyncio.to_thread` per worker (dijepit 4–256); lihat [capacity.md](capacity.md) (Phase 275) |
| `GEMINI_IMAGE_MODELS` | `gemini-2.5-flash-image,gemini-3.1-flash-lite-image,gemini-3.1-flash-image-preview` | Urutan model gambar yang dicoba (dipisah koma; nama tak sah diabaikan) — Phase 278 |
| `GEMINI_TTS_MODELS` | `gemini-2.5-flash-preview-tts,gemini-3.8-flash-tts` | Urutan model TTS yang dicoba; model preview lama mati 2026-11-17 — Phase 282 |
| `ENABLE_API_DOCS` | tanpa env: mati di produksi (`RENDER`/`APP_ENV=production`), hidup di lokal | `true`/`false` menyalakan atau mematikan `/docs`, `/redoc`, `/openapi.json` — Phase 281 |
| `ACCOUNT_MEMORY_CACHE_TTL_SECONDS` | `60` | TTL cache blok preferensi akun per pengguna; `0` mematikan; penulisan preferensi membuang cache seketika (Phase 268) |
| `PDF_RENDER_TIMEOUT_SECONDS` | `20` | Batas waktu render PDF di subproses (dijepit 1–120 detik); lewat batas → HTTP 504 (Phase 269) |
| `PDF_RENDER_MAX_CONCURRENCY` | `2` | Jumlah render PDF bersamaan (1–8); penuh > 2 detik → HTTP 503 (Phase 269) |
| `PDF_MAX_CONTENT_CHARS` | `100000` | Panjang maksimum konten untuk ekspor PDF (1.000–200.000); lebih → HTTP 413; DOCX tidak memakai variabel ini tetapi ikut `PDF_RENDER_TIMEOUT_SECONDS` dan `PDF_RENDER_MAX_CONCURRENCY` (Phase 269, 21.7-4b) |

## Berkas & penyimpanan
| Variabel | Default | Arti |
|---|---|---|
| `CHAT_FILE_RETENTION_DAYS` | `7` | Retensi lampiran chat; `<= 0` mematikan kedaluwarsa |
| `CHAT_FILE_OPEN_MODEL` | `gemini-3.1-flash-lite` | Model untuk membuka berkas lama |
| `FILE_URL_ALLOWED_HOSTS` | kosong | Host yang boleh untuk `file_url` (kosong = semua ditolak) |
| `ALLOW_INSECURE_FILE_URL` | kosong | `1` mengizinkan URL tidak aman (hanya dev) |
| `AI_IMAGE_INCOGNITO_RETENTION_HOURS` | `24` | Masa berlaku gambar AI incognito |

## Status percakapan
| Variabel | Default | Arti |
|---|---|---|
| `AI_STATUS_STALE_MINUTES` | `15` | Umur status `generating` sebelum dianggap basi |
| `AI_STATUS_SWEEP_ENABLED` | `true` | Penyapu status basi |
| `AI_STATUS_SWEEP_INTERVAL_MINUTES` | `5` | Interval penyapu status |

## Sakelar fitur AI (default aktif; nilai `0/false/no/off` mematikan)
| Variabel | Arti |
|---|---|
| `AI_RESPONSE_PLANNER_ENABLED` | Response planner |
| `AI_CONVERSATION_TREE` | `on` (default sejak Fase 12). Percakapan bercabang: edit dan regenerate membuat cabang baru; `off` mematikannya (UI: `VITE_CONVERSATION_TREE=false`). |
| `AI_CANARY_MODE` | `all` (default) atau `off`. `off`: SEMUA permintaan chat memakai perilaku legacy, termasuk konteks hanya 6 pesan terakhir (routing registry, quality gate, ringkasan percakapan, jendela konteks adaptif, ekstraksi berkas, memori akun, planner/outline, protokol v2 dimatikan per permintaan); `all` (default sejak Fase 12, uji B9): perilaku baru aktif, masing-masing masih bisa dimatikan oleh flag di bawah (`rollout.py`) |
| `AI_RESPONSE_PROTOCOL_MAX` | `2`. `1` memaksa protokol respons v1 untuk semua klien (kill switch) |
| `AI_ROUTING_MODE` | `registry` (default). Mode routing model (`model_registry.py`) |
| `AI_QUALITY_GATE` | `on` (default); `off`/`0`/`false`/`disabled` mematikan gate kualitas jawaban |
| `AI_QUALITY_GATE_OFF_CLASSES` | kosong. Daftar kelas tugas (dipisah koma) yang gate-nya dimatikan |
| `AI_CONTEXT_BUDGET` | `adaptive` (default); `legacy`/`off` kembali ke enam pesan terakhir |
| `AI_CONVERSATION_SUMMARY` | `on` (default); `off` mematikan ringkasan berjalan |
| `AI_FILE_EXTRACTION` | `on` (default); `off` mematikan ekstraksi isi berkas lampiran |
| `AI_ACCOUNT_MEMORY` | `on` (default); `off` mematikan memori preferensi akun |
| `AI_GEMINI_HTTP_TIMEOUT_MS` | `120000`. Batas waktu HTTP klien Gemini per panggilan |
| `CHAT_FILE_STORE_MAX_MB` | `2`. Berkas lampiran lebih besar tidak disimpan (tetap diproses AI) |
| `CHAT_FILES_QUOTA_MB` | `50`. Kuota total berkas lampiran tersimpan |
| `CLAUDE_CODE_OAUTH_TOKEN` | kosong. Token langganan Claude Code untuk penilai/fixer supervisor (dari `claude setup-token`); hanya diteruskan sebagai env ke kontainer penilai, tidak pernah ditulis ke berkas |
| `AI_ASCII_REPAIR` | `on` (default) atau `off`. Phase 290: blok ```text ditahan sampai pagar penutup (maks 60 baris / 8000 karakter / 8 detik, lewat batas = dikeluarkan apa adanya) lalu dirapikan secara deterministik tanpa panggilan model; hasil yang tampil = yang tersimpan. Laporan di telemetry `ascii_repair`. `off` = kill switch. |
| `AI_CAPABILITY_REPAIR` | `on` (default sejak Phase 291/B8) atau `off` (kill switch). Phase 288: bila jawaban `rich` kehilangan kapabilitas wajib rencana, satu perbaikan terarah sebelum finalisasi. Celah selalu dicatat di telemetry `capability_repair` walau flag off. Probe nyata 2026-10-09: 1/16 jawaban bercelah (quiz hilang) dan tertambal; 15/16 tanpa panggilan tambahan. |
| `CAPABILITY_REPAIR_TIMEOUT_SECONDS` | `20` | Batas waktu perbaikan terarah (minimum 3); lewat batas -> jawaban utama apa adanya |
| `AI_ARTIFACT_TOOLS` | `off` (default) atau `on`. Phase 287: artifact utama juga bisa dipanggil sebagai tool `render_*` berskema; jalur tag tetap diterima. Default off karena probe nyata (2026-10-09) menunjukkan artifact proaktif turun 12/16 -> 7/16 saat lewat tool; dipakai paksa oleh perbaikan terarah Phase 288. |
| `AI_PROMPT_ASSEMBLY` | `dynamic` (default) atau `static`. Phase 286: pada kebijakan `rich`, kirim hanya modul instruksi dinamis yang relevan (`prompt_modules.py`); `static` mengirim teks utuh seperti sebelumnya. Tidak berpengaruh pada `legacy`. |
| `AI_CONTEXT_PROFILE` | `classic` (default) atau `lean`; nilai lain = `classic`. Fase 31e.6: `lean` memakai aturan ringkas berbahasa Inggris (`agent_context/rules/core`, `styles`, `modes`, `lean`), bagian tetap sebelum batas cache, dan bahasa jawaban dari preferensi `response_language`. Tool dan izin sama dengan `classic`. Belum ada tampilan; untuk pengembangan dan uji. |
| `AI_CALC_TOOL` | `on` (default) atau `off`. Calc v2: model mendefinisikan rumus interaktif lewat function call `define_calculation` (server menempelkan blok ```calc yang sudah valid; satu pemulihan LLM kecil bila token dipakai tanpa model). `off` kembali ke blok ```calc yang ditulis model sendiri. Ikut mati bila `AI_CALC_MODEL=off`. |
| `AI_CALC_MODEL` | `on` (default) atau `off`. Phase 304: menambahkan modul prompt `calc.interactive` (blok ```calc + token `[[calc:id]]`/`[[val:id]]`) hanya untuk soal hitungan; `off` mematikannya. Validasi model dan fallback statis dilakukan klien. |
| `AI_EXPLAIN_NOTES` | `on` (default) atau `off`. Phase 302: pass kedua catatan Explain (kartu samping) setelah jawaban final; `off` mematikannya. |
| `AI_DEPTH_POLICY` | `rich` (default) atau `legacy`; bukan sakelar boolean. Rich memakai planner 4.1.0 (target panjang Phase 291), dua sumbu panjang/bahasa, kapabilitas berdasarkan bentuk isi dan telemetry kedalaman. `legacy` mengembalikan plan/instruksi/hash snapshot Phase 280A. Kohort rollout legacy juga memakai kebijakan legacy; nilai tidak dikenal diperlakukan legacy. |
| `AI_BRIEF_HABIT` | Default `on`; `off/0/false/no/disabled` mematikan pembelajaran kebiasaan ringkas. Rich: minimal 12 pesan, 7 permintaan ringkas, 4 percakapan, rasio 60%, minimal 4 permintaan ringkas dari 10 pesan terbaru. Bahasa sederhana tidak dihitung sebagai ringkas; menurunkan paling banyak satu tingkat, tidak pernah brief, tidak mematikan diagram. Cache dibedakan menurut kebijakan. Legacy mempertahankan ambang Phase 145. |
| `AI_PLANNER_CALC_DETECT_V2`, `AI_PLANNER_INTENT_FIXES`, `AI_PLANNER_WRITING_INTENT`, `AI_PLANNER_DERIVATION_STEPS`, `AI_PLANNER_LENGTH_CALIBRATION`, `AI_PLANNER_HEADING_GRANULARITY`, `AI_PLANNER_DIAGNOSIS_CHECKS`, `AI_PLANNER_TEMPO_CHECKS`, `AI_PLANNER_CLOSING_V2`, `AI_PLANNER_REPRESENTATION_CHECKS`, `AI_PLANNER_SIMPLE_FACT_V2` | Sub-fitur planner (rincian: [response-guidance.md](response-guidance.md)) |
| `AI_CURRENTNESS_V2` | Classifier currentness v2 |
| `AI_EXPLICIT_LIMITS` | Penegakan batas keluaran eksplisit |
| `AI_RESPONSE_TELEMETRY_ENABLED` | Telemetri respons (tanpa isi pengguna) |
| `AI_SECRET_REDACTION_ENABLED` | Redaksi kunci di input |
| `AI_SOURCE_ACCESS_CHECKS` | Pemeriksaan akses sumber web |

Interaksi Phase 280A: `AI_PLANNER_LENGTH_CALIBRATION` hanya menambah instruksi pemadatan pada casual/fakta tunggal di rich;
tidak memangkas detailed/exhaustive. Batas eksplisit selalu dibaca oleh planner rich, termasuk saat `AI_EXPLICIT_LIMITS=0`;
flag lama itu tetap mengendalikan pemeriksaan batas di gate. `AI_RESPONSE_PLANNER_ENABLED=false` memakai fallback prompt
lama tanpa ResponsePlan; kebijakan rich tidak disisipkan. Flag dibaca per pemanggilan, tanpa mengubah file `.env`.
