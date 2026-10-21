# Variabel environment backend

Sumber kebenaran: kode (`os.getenv`, `_env_number`). Test `test_docs_sync.py` memastikan setiap nama variabel yang dibaca kode
tercatat di sini. Menambah/mengubah variabel → perbarui tabel ini (dan [deployment.md](deployment.md) bila wajib di produksi).
**Jangan menulis nilai rahasia di repo atau dokumen.** `.env` dimuat `python-dotenv` (dimatikan oleh `PYTHON_DOTENV_DISABLED=1` di
`run_offline_tests.py`).

## Kunci API (tidak lagi wajib di .env; boleh diisi dari GUI)
| Variabel | Arti |
|---|---|
| `GEMINI_API_KEY` | Kunci Google Gemini (cadangan; kunci yang diisi di GUI/`/api/secrets` menang, lihat [secrets.md](secrets.md)) |

## Data lokal (Fase 1a)
| Variabel | Default | Arti |
|---|---|---|
| `WORKS_DATA_DIR` | `%APPDATA%\Works` | Folder data aplikasi: `works.db` dan `files/` |
| `WORKS_DB_PATH` | `<WORKS_DATA_DIR>/works.db` | Path file SQLite (mode WAL), atau `:memory:` (dipakai test) |
| `APPDATA` | (variabel sistem Windows) | Dasar `WORKS_DATA_DIR` bila tidak diset; tanpa `APPDATA`, dipakai `~/.works` |
| `WORKS_FILES_DIR` | `<WORKS_DATA_DIR>/files` | Folder lampiran chat (`chat-uploads/`) dan gambar AI (`ai-generated/`) |

## Opsional — layanan & CORS
`AI_RESPONSE_OUTLINE=false` (default): Phase 281C-BE. Nilai `1/true/yes/on` mengaktifkan metadata outline publik dan hint heading kondisional untuk plan rich eligible. Flag ini terpisah dari planner/segmen; cohort legacy, routing legacy, plan tanpa heading/ringkas/batas eksplisit/klarifikasi awal/output non-chat tetap melewati outline. Produksi belum diaktifkan; tidak wajib untuk startup. Checkpoint resume hanya dipakai bila flag hidup dan katalog valid.

| Variabel | Default | Arti |
|---|---|---|
| `WORKS_RELEASE_STAGE` | `foundation` di produksi | Pengunci tahap rilis berurutan: `foundation` menahan semua opt-in; `tree` hanya membuka pohon; `research` juga membuka riset; `canary` membuka canary, protokol v2, outline, dan artifact tools. Nilai kosong/tidak dikenal gagal aman ke `foundation`. Lokal/test tidak dikunci. |
| `AI_RESPONSE_OUTLINE` | `false` | Phase 281C-BE: metadata outline dan hint H2 kondisional dari plan rich eligible; nilai aktif `1/true/yes/on`, checkpoint divalidasi ulang, rollout produksi terpisah |
| `AI_GEMINI_PATIENT_WINDOW_SECONDS` | `60` | Jendela retry sabar untuk error transien Gemini sebelum ada keluaran; `0` = mati (`gemini_client.py`, `Docs/gemini-client.md` §2b) |
| `AI_GEMINI_PATIENT_INTERVAL_SECONDS` | `5` | Jeda antar percobaan retry sabar |
| `TAVILY_API_KEY` | kosong | Mengaktifkan web/image search; kosong = fitur mati (kunci dari GUI menang atas nilai ini) |
| `CORS_ALLOWED_ORIGINS` | bila kosong: produksi = 4 origin https bawaan, dev = + localhost | Origin diizinkan, dipisah koma. Set eksplisit di produksi (Phase 265) |
| `RENDER` | diset Render | Penanda lingkungan produksi (memengaruhi default CORS) |
| `APP_ENV` | kosong | `production` memaksa perilaku produksi di luar Render |
| `AGENT_TASK_MAX_SECONDS` | `900` | Anggaran waktu dinding satu tugas agent (Run Manager); lewat batas = status `budget_exceeded` |
| `AGENT_MAX_TOOL_STEPS` | `4` | Anggaran langkah tool per giliran (1-50); habis = jawaban akhir dipaksa tanpa tool |
| `AGENT_RUN_KEEP_SECONDS` | `600` | Berapa lama tugas selesai tetap dapat diikuti dari memori (sesudahnya dari log di SQLite) |
| `AGENT_TASK_RETENTION_DAYS` | `7` | Log tugas (`agent_tasks`/`agent_events`) yang lebih tua dibuang saat backend mulai |
| `WORKS_EXEC_BACKEND` | `host` | Backend eksekusi shell: `host` atau `docker` (`executor.get_executor`) |
| `WORKS_FIXER` | `on` | `off` mematikan putaran perbaikan otomatis kandidat tool oleh fixer Claude (supervisor, Fase 9.7); kandidat yang ditolak langsung dikembalikan ke agent |
| `WORKS_TELEGRAM_EXEC` | mati | `on` mengizinkan perintah shell (dengan konfirmasi tombol) dari kanal Telegram |
| `AGENT_MEMORY_TOOLS` | `on` | `off` mencabut tool `memory_search`/`memory_save` dari agent |
| `AGENT_MEMORY_EXTRACT` | mati | `on` mengaktifkan ekstraksi memori setelah tiap giliran (satu panggilan model tambahan) |
| `AGENT_MEMORY_EXTRACT_MODEL` | `gemini-3.1-flash-lite` | Model ekstraksi memori |
| `WORKS_EMBED_MODEL` | `gemini-embedding-001` | Model embedding memori (768 dimensi); dapat berupa model terdaftar di `provider_models` |
| `WORKS_MEMORY_AUTOINJECT` | `on` | Sisipkan memori yang relevan ke prompt tiap giliran (`off` mematikan; lihat memory.md) |
| `WORKS_MEMORY_MAX_DISTANCE` | `0.5` | Batas jarak vektor memori (dikalibrasi untuk `gemini-embedding-001`); `off`/kosong = tetangga terdekat selalu ikut. Ubah bila model embedding diganti |
| `WORKS_SKILLS_DIR` | `<WORKS_DATA_DIR>/skills` | Folder skill (sumber kebenaran); `.staging/` antrean, `.versions/` arsip rollback |
| `AGENT_SKILLS` | `on` | `off` mematikan tool skill dan daftar skill di prompt |
| `AGENT_SCHEDULER` | `on` | `off` mematikan scheduler tugas terjadwal |
| `WORKS_TIMEZONE` | zona lokal mesin | Nama zona IANA untuk jadwal (mis. `Asia/Jakarta`; butuh paket `tzdata` di Windows) |
| `PORT` | `8000` | Port `python main.py`; bind selalu `127.0.0.1` (peluncur memilih port acak) |
| `WORKS_API_TOKEN` | — | Token sesi (wajib). Klien mengirim `Authorization: Bearer <token>`; tanpa token semua rute selain `/health` ditolak dan `python main.py` menolak berjalan |
| `WORKS_PARENT_PID` | — | PID proses induk (diisi aplikasi desktop). Bila ada, backend memantaunya (`parent_watch.py`) dan keluar sendiri dalam ±2 detik setelah induk mati mendadak, supaya tidak jadi proses yatim. Kosong/bukan angka = tidak dipantau |
| `WORKS_REMOTE_PORT` | `8765` | Port tetap listener remote di `127.0.0.1` (dipublikasikan `tailscale serve`; tidak pernah bind selain loopback). Di luar 1024-65535 dianggap bawaan |
| `WORKS_UI_DIR` | — | Folder UI statis yang dilayani listener remote (aplikasi desktop mengisinya dengan `resources/ui`); kosong = build repo `apps/ui/dist` bila ada |
| `WORKS_DISABLE_LOCAL_ACCESS` | — | `1` mematikan pemeriksaan token/origin/host. Hanya untuk test offline |
| `UVICORN_RELOAD` | `0` | `1` mengaktifkan reload (pengembangan saja) |
| `LOG_LEVEL` | `INFO` | Level logging aplikasi (`DEBUG`/`INFO`/`WARNING`/`ERROR`); log tidak pernah memuat isi pesan, nama/URL berkas, argumen tool, atau kunci (Phase 261) |
| `RENDER_GIT_COMMIT`, `GIT_COMMIT`, `SOURCE_VERSION`, `RENDER_SERVICE_NAME` | — | Diisi platform; ditampilkan di `/health` |

## Kuota & batas
| Variabel | Default | Arti |
|---|---|---|
| `PENDING_RESUME_LEASE_SECONDS` | `300` | Phase 284: lama klaim checkpoint ask_user (`pending_tool_calls.status=running`) sebelum boleh diklaim ulang; minimum 30 |
| `MAX_UPLOAD_FILE_MB` | `10` | Ukuran maksimum satu berkas unggahan |
| `MAX_FILES_PER_MESSAGE` | `5` | Jumlah berkas/`file_references` per pesan |
| `MAX_UPLOAD_REQUEST_MB` | `30` | Ukuran total request unggahan chat |
| `MAX_JSON_BODY_MB` | `10` | Jaring pengaman memori body endpoint non-chat (bukan batas panjang teks) |
| `AI_HISTORY_TOKEN_BUDGET` | bawaan modul | Anggaran token riwayat konteks |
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
| `PDF_MAX_CONTENT_CHARS` | `100000` | Panjang maksimum konten untuk ekspor PDF (1.000–200.000); lebih → HTTP 413, DOCX tidak terpengaruh (Phase 269) |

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
| `AI_CONVERSATION_TREE` | `off` (default). Mengaktifkan pohon percakapan hanya bila probe kapabilitas DB menemukan kolom/RPC Phase 292; gagal probe kembali ke jalur linear. **Wajib tetap `off` di produksi sampai 282-FE dirilis**, karena frontend lama masih memuat semua `messages` langsung menurut waktu dan akan mencampurkan cabang. |
| `AI_ASCII_REPAIR` | `on` (default) atau `off`. Phase 290: blok ```text ditahan sampai pagar penutup (maks 60 baris / 8000 karakter / 8 detik, lewat batas = dikeluarkan apa adanya) lalu dirapikan secara deterministik tanpa panggilan model; hasil yang tampil = yang tersimpan. Laporan di telemetry `ascii_repair`. `off` = kill switch. |
| `AI_CAPABILITY_REPAIR` | `on` (default sejak Phase 291/B8) atau `off` (kill switch). Phase 288: bila jawaban `rich` kehilangan kapabilitas wajib rencana, satu perbaikan terarah sebelum finalisasi. Celah selalu dicatat di telemetry `capability_repair` walau flag off. Probe nyata 2026-10-09: 1/16 jawaban bercelah (quiz hilang) dan tertambal; 15/16 tanpa panggilan tambahan. |
| `CAPABILITY_REPAIR_TIMEOUT_SECONDS` | `20` | Batas waktu perbaikan terarah (minimum 3); lewat batas -> jawaban utama apa adanya |
| `AI_ARTIFACT_TOOLS` | `off` (default) atau `on`. Phase 287: artifact utama juga bisa dipanggil sebagai tool `render_*` berskema; jalur tag tetap diterima. Default off karena probe nyata (2026-10-09) menunjukkan artifact proaktif turun 12/16 -> 7/16 saat lewat tool; dipakai paksa oleh perbaikan terarah Phase 288. |
| `AI_PROMPT_ASSEMBLY` | `dynamic` (default) atau `static`. Phase 286: pada kebijakan `rich`, kirim hanya modul instruksi dinamis yang relevan (`prompt_modules.py`); `static` mengirim teks utuh seperti sebelumnya. Tidak berpengaruh pada `legacy`. |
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
# Phase 292 — pohon percakapan

`AI_CONVERSATION_TREE=off` adalah default dan **wajib tetap off di produksi sampai 282-FE dirilis**. Frontend saat ini masih memuat `messages` langsung menurut waktu; bila flag dinyalakan lebih awal, semua cabang akan bercampur pada UI lama. Nilai `on` hanya aktif bila probe sekali-per-proses juga menemukan kolom `parent_id`/`active_leaf_id` serta RPC pohon; kegagalan kapabilitas kembali ke perilaku linear lama.

# Phase 294 — Riset Mendalam B

| Variabel | Default | Arti |
|---|---:|---|
| `AI_DEEP_RESEARCH` | `off` | Satu kill switch. `off` berarti tidak ada worker dan seluruh `/api/research*` menjawab 404. |
| `RESEARCH_MAX_SUBQUESTIONS` | `6` | Batas sub-pertanyaan tersimpan pada budget job. |
| `RESEARCH_MAX_SEARCHES` | `24` | Batas total pencarian per job. |
| `RESEARCH_MAX_FETCHES` | `30` | Batas pembacaan halaman per job. |
| `RESEARCH_MAX_PROVIDER_CALLS` | `9` | Batas total panggilan provider: 1 rencana + maksimal 6 catatan + 1 sintesis + maksimal 1 perbaikan; label telemetry harus `research_*`. |
| `RESEARCH_TIME_CAP_SECONDS` | `420` | Batas waktu monotonic per job. |
| `RESEARCH_GLOBAL_CONCURRENCY` | `2` | Batas job aktif lintas proses yang harus ditegakkan pada claim DB; jangan menggantinya dengan semaphore proses. |

## Status rilis R11 (2026-10-12)

Instruksi user R10/R11 mengizinkan produksi pohon dan riset. Konfigurasi Render aktual: WORKS_RELEASE_STAGE=research, AI_CONVERSATION_TREE=on, AI_DEEP_RESEARCH=on, AI_CANARY_MODE=off, protocol max1. Catatan default/larangan sebelum rilis di atas historis; gate cohort tetap mengikuti stage. R11 dapat menahan AI_DEEP_RESEARCH=off tanpa mematikan reader pohon atau menghapus jobs/results. Budget default9modelcalls/24search/30fetch/420detik tetap, tanpa upgrade provider/tier.
