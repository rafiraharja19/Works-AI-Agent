# Audit Fase 25 dan Persiapan Rilis 1.12.0 (25.11)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Tanggal audit: **2026-11-26**  
Head diaudit: `74cae58d` (`main`, setelah seluruh PR 25.0–25.10 dan perbaikan terkait #753, #761, #764 di-merge; terakhir PR #767).  
Auditor: Works Auditor (baca-saja terhadap kode produksi) + Works Ops (dokumen dan berkas versi rilis 1.12.0).

## 1. Ringkasan Eksekutif & Status Gerbang Rilis

- **Verdik audit:** **LAYAK RILIS DENGAN CATATAN** — **0 Critical**, **0 High**, **4 Medium**, **6 Low**, **2 Info**.
- **Seluruh irisan Fase 25 (25.0–25.10)** telah ter-merge ke `main` dan memenuhi kriteria **"Selesai bila"** pada [rencana-fase-25-34.md](../design/rencana-fase-25-34.md) §5 (dengan satu pengecualian terarah pada 25.9: aksi `Disable` satu kunci ditunda karena kontrak backend 25.6 hanya menyediakan `POST /keys/reset`, lihat `L-25-3`).
- **Audit keamanan khusus** (kebocoran nilai kunci 25.6/25.9, IPC `local-app:open-lm-studio` 25.8, unduhan model Ollama 25.5, dan peluncuran server lokal 25.2): **SEMUA LULUS**, tidak ditemukan kebocoran rahasia, injeksi perintah, SSRF, maupun eskalasi lintas batas kepercayaan.
- **Gerbang angka ukur Terse 22.3-c (gerbang 10%):** **gerbang dilewati atas keputusan pemilik (2026-11-26)**.
  - Berkas `services/agent/catalog/style_ratio.json` tetap berisi `"terse_vs_brief": null` (tidak diubah, tanpa angka karangan).
  - Kode Terse tidak diubah; dashboard gaya tetap menampilkan `"No estimate yet"` untuk perkiraan hemat Terse (angka token keluaran per giliran tetap nyata).
  - Bila pemilik kelak menjalankan `scripts/manual/terse_measure.py` dengan kunci miliknya sendiri dan memutuskan Terse dicabut, pencabutan tersebut dikerjakan sebagai irisan terpisah.
- **Persiapan rilis 1.12.0:** versi di `apps/desktop/package.json` dan `package-lock.json` dinaikkan ke `1.12.0`, catatan rilis ditulis di [docs/releases/1.12.0.md](../releases/1.12.0.md), dan batas kepercayaan KL-1/D1 (beserta KL-5/KL-4) dicatat di [services/agent/docs/security-model.md](../../services/agent/docs/security-model.md). **Tag `v1.12.0`, build installer (`dist` / `test:packaged` / `test:update-feed`), GitHub Release, dan penerbitan R2 BELUM dijalankan** — menunggu izin eksplisit pemilik setelah PR ini di-merge.

---

## 2. Verifikasi Irisan 25.0–25.10 terhadap "Selesai bila"

| Irisan | PR | Status | Verifikasi terhadap "Selesai bila" & bukti |
|---|---|---|---|
| **25.0** Pensiun `apple-design.md` (KB-10) | #750, #751 | **Lulus** | `docs/design/apple-design.md` terhapus; `rg "apple-design"` di `apps/`, `services/`, `docs/PLAN.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` hanya menemukan catatan sejarah/pensiun. `desktop-commands.test.ts` dan `settings-panes.test.tsx` membaca `works-design.md` Lampiran A (`A5`, `A3.1`). `test_docs_sync`: 4/4 OK. |
| **25.1** Preset model gratis (KL-6) | #754 | **Lulus** | `services/agent/catalog/provider_presets.json` memuat `openrouter` (`free_tier: true`) terverifikasi ulang 2026-11-25; Nous Portal sengaja tidak dimasukkan karena tidak memenuhi kriteria API key gratis tanpa bayar dan `/api-keys` tertahan HTTP 429 (`docs/design/verifikasi-preset-provider.md:40-98`). `test_provider_presets` 14/14 OK, `test_shipped_manifest` 12/12 OK. |
| **25.2 🔒** Nyalakan server lokal sekali klik (KL-1) | #756 (+ #761) | **Lulus** | `services/agent/local_runtime.py` + `local_runtime_launch.py` + `routers/providers.py:149-170`. Temuan audit keamanan M1, M2, L1, L4 sudah diperbaiki sebelum merge (peluncur perantara `-I`, `child_env()` bebas rahasia Works, `on_spawn` audit langsung, `PresetError` → 500 `presets_invalid`). Bug luar irisan `setup_status` ditutup di PR #761. `test_local_runtime` 51/51 OK; bukti Electron + Ollama nyata & uji Quit di `docs/status/komparasi/bukti/fase-25-2/`. |
| **25.3** Katalog model: skema `price_source` | #759 | **Lulus** | Skema opsi A (`usage_calls.price_source`, backfill `manual` untuk baris `works` berbiaya, `CHECK`, tanpa indeks) dan kunci `app_settings` `catalog_price_source:<provider_id>:<model_id>` disetujui pemilik 2026-11-26 (`docs/status/fase-25-3-skema.md`). |
| **25.4** Katalog model: kode + migrasi 0079 | #762 | **Lulus** | `services/agent/store/migrations/0079_usage_call_price_source.sql`, `model_catalog.py`, snapshot `catalog/models_dev.json.gz` (~115 KB, jauh di bawah batas 5 MB), `provider_router.py:304-350` (manual menang, katalog tidak ditulis ke `provider_models`), 4 rute `/api/providers/catalog*`, UI kartu Model catalog + pemilih sumber harga. `test_model_catalog` 11/11 OK, `test_migration_upgrade` 15/15 OK; bukti Electron di `docs/status/komparasi/bukti/fase-25-4/`. Catatan flaki Windows `st_mtime`: lihat `M-25-1`. |
| **25.5 🔒** Katalog & unduh model Ollama (KL-5) | #763 | **Lulus** | `services/agent/catalog/ollama_models.json` (10 entri terverifikasi 2026-11-26), `local_models.py`, 3 rute `/api/providers/local/models` & `/local/pull` (POST SSE / DELETE) di `routers/providers.py:307-365`. Host dikunci `127.0.0.1:11434`, hanya `name:tag` katalog yang sah, cek disk sebelum unduh, satu unduhan serentak, `audit_log` 4 tahap, bukan tool agent. `test_local_models` 55/55 OK. |
| **25.6** Key pool: batas 50, impor, metrik (D1, KB-1) | #766 | **Lulus** | `services/agent/key_pool.py:28-29` (`MAX_KEYS = 50`, `MAX_EXTRA_KEYS = 49`), `provider_admin.py:147-204` (`import_keys` atomik via `secret_store.atomic()`, pola per `kind`, dedupe tersimpan + dalam kiriman, `409 key_limit`), `routers/providers.py:238-263`, metrik proses di `public_keys()` (`hint`, `calls`, `tokens`, `last_error_code`, `cooldown_until`) dan `QuotaGuardedAdapter`/`KeyPoolAdapter` (`provider_router.py:386-621`). `test_key_pool` 33/33 OK, `test_logging_privacy` 7/7 OK. |
| **25.7** Statistik gaya (backend, migrasi 0078) | #752 | **Lulus** | `services/agent/store/migrations/0078_usage_call_style.sql`, `style_stats.py`, `GET /api/usage/style`, pencatatan via `note_turn` dan `usage_calls.record()`. Baris lama `level_known=0` dan mesin CLI tidak merusak rata-rata; `terse_vs_brief: null` → perkiraan Terse `null`. `test_style_stats` 20/20 OK. Catatan lintas irisan dengan harga katalog 25.4: lihat `M-25-3`. |
| **25.8** UI katalog accordion & progress bar (KL-4, KL-5) | #765 | **Lulus** | `apps/ui/src/components/settings/local-model-catalog.tsx`, integrasi di `provider-quick-add.tsx` & `providers-section.tsx`, `ConfirmDialog` ukuran & sisa disk, progress bar SSE persisten saat buka-tutup sheet, lencana `Cloud` + panduan `ollama signin`, IPC `local-app:open-lm-studio` di `main.mjs`/`preload.cjs`/`path-ipc.mjs`. Desktop unit tests 89/89 OK; bukti Electron + Ollama nyata di `docs/status/komparasi/bukti/fase-25-8/`. |
| **25.9** UI daftar kunci pool + sheet impor (D1) | #767 | **Lulus dengan catatan (`L-25-3`)** | `apps/ui/src/components/settings/keys-section.tsx` & `key-import-dialog.tsx`: status Ready / Ready · in use / Cooling down · Ns / Disabled, hint `…abcd`, panggilan & token ringkas, 8 baris lalu `Show all N keys`, callout semua kena batas / nonaktif, `Import keys` & `Reset cooldowns`, pratinjau langsung selaras pola 25.6, pembersihan state segera. Bukti Electron 22/22 di `docs/status/komparasi/bukti/fase-25-9/`. Aksi `Disable` per kunci belum ada di backend (dicatat `L-25-3`). |
| **25.10** Dashboard gaya di atas composer (UI) | #760 | **Lulus** | `apps/ui/src/components/style-dashboard.tsx`, slot `styleBar` di `chat-dock.tsx` & `routes/chat.tsx` (bukan strip K1, muat bersama banner 22.6-d), kontrol global Answer length & Coding rules berbagi query key dengan Settings, statistik `GET /api/usage/style` dengan `"No estimate yet"` saat rasio Terse `null`, toggle `"Show style dashboard"` di `chat-section.tsx`. Bukti Electron 40/40 di `docs/status/komparasi/bukti/fase-25-10/`. |

---

## 3. Audit Keamanan Khusus Fase 25 (Verifikasi Langsung pada Kode)

### 3.1 Anti-kebocoran nilai kunci (25.6 & 25.9, D1 / KB-1) — **LULUS**
- **Batas & penyimpanan atomik:** `services/agent/key_pool.py:28-29` (`MAX_KEYS = 50`, `MAX_EXTRA_KEYS = 49`), `services/agent/provider_admin.py:164-201` membungkus seluruh impor dalam `secret_store.atomic()` (`services/agent/secret_store.py:183-191` mengambil `_lock` + `db.transaction()` dan mengosongkan `_cache` pada rollback). Bila `total > 50`, `KeyLimit` dilempar sebelum `secret_store.put` dipanggil (`provider_admin.py:185-186`).
- **Respons, galat, log, dan audit:**
  - `key_pool.py:161-186`: `key_hint()` hanya mengembalikan `…{value[-4:]}` untuk `len(value) >= 12` (selain itu `None`); `public_keys()` tidak pernah menyertakan nilai kunci.
  - `routers/providers.py:238-263`: pembacaan body streaming berbatas `525.312` byte (`413 body_too_large`), validasi JSON manual `KeysImportBody.model_validate_json(raw)` dengan `exc.errors(include_input=False, include_url=False, include_context=False)` pada 422 sehingga teks kunci tidak pernah terpantul di respons validasi. `409 key_limit` hanya memuat pesan jumlah + `{found, duplicates, invalid, total}`. Baris `audit_log` (`L262`) hanya mencatat hitungan `{provider, found, duplicates, invalid, total}`.
  - `provider_admin.py:161-162`: batas teks `MAX_IMPORT_CHARS = 131_072` (128 KiB); regex pola `KEY_VALUE_PATTERNS` (`L147-151`) bersifat linear tanpa backtracking.
- **Sisi UI (`25.9`):** `apps/ui/src/components/settings/key-import-dialog.tsx:98-124` langsung mengosongkan `text` (`setText("")`) saat selesai impor, target provider berganti, atau dialog ditutup; `L144-149` hanya menampilkan `limitMessage(error.counts)` atau `describeError(error).title` (teks klien tetap dari `apps/ui/src/lib/describe-error.ts:80`). `keys-section.tsx:330-358` hanya merender `key.hint` (atau `Key N` / `key.ref` di Developer mode).
- **Akses jarak jauh:** `services/agent/remote_access.py:37-59` tidak memasukkan `/api/providers/{id}/keys/import` maupun `/keys/reset` ke daftar putih `ALLOWED`.
- **Bukti uji:** `test_key_pool` 33/33 OK, `test_logging_privacy` 7/7 OK, `test_remote_access` 29/29 OK.

### 3.2 IPC `local-app:open-lm-studio` (25.8, KL-4) — **LULUS**
- `apps/desktop/src/main.mjs:790`: handler `ipcMain.handle("local-app:open-lm-studio", (event) => (assertTrusted(event), openLmStudio({ shell, platform: process.platform, env: process.env })))` dilindungi `assertTrusted(event)` dan tidak menerima parameter apa pun dari renderer.
- `apps/desktop/src/preload.cjs:33`: `openLmStudio: () => ipcRenderer.invoke("local-app:open-lm-studio")` tidak meneruskan argumen.
- `apps/desktop/src/path-ipc.mjs:113-138`: `findLmStudioExe` memvalidasi `LOCALAPPDATA` (string tidak kosong, tanpa NUL, bukan UNC `\\`/`//`, absolut via `isAbsolute`) dan hanya memeriksa dua jalur pasang tetap (`Programs\LM Studio\LM Studio.exe` dan `LM-Studio\LM Studio.exe`) dengan `statSync().isFile()`; `openLmStudio` menolak platform non-`win32` dan hanya memanggil `deps.shell.openPath(exe)`.
- `apps/ui/src/components/settings/provider-quick-add.tsx:60` dan `providers-section.tsx:168,220-221`: tombol disembunyikan di halaman remote (`isRemoteBrowser()`) atau saat LM Studio tidak terdeteksi terpasang. Tidak ada tool agent yang mengakses IPC ini.
- **Bukti uji:** `npm test -w @works/desktop` 89/89 OK (termasuk `apps/desktop/test/open-path.test.mjs:49-78`).

### 3.3 Unduhan model Ollama (25.5, KL-5) — **LULUS**
- `services/agent/local_models.py:27-28,179-190,460-466`: host/port dipin konstan ke `127.0.0.1:11434`; tidak ada nilai dari permintaan yang masuk ke host, port, skema, atau path URL.
- `services/agent/local_models.py:168-173,439`: `find()` mencocokkan `model == ref_of(entry)` persis terhadap `catalog/ollama_models.json` sebelum membuka koneksi; nama bebas di luar katalog ditolak `404 not_in_catalog`.
- `services/agent/local_models.py:212-222,442-457`: model cloud memeriksa `account_signed_in()` (`POST /api/me`, fail-closed); model lokal memeriksa `disk_free_bytes()` tanpa pernah mengembalikan path ke klien; `_lock` menjamin hanya satu unduhan berjalan pada satu waktu (`409 pull_in_progress`).
- `services/agent/local_models.py:55,412-415`: pesan galat dari Ollama disanitasi dengan regex `_PATHISH` (`<path>`) dan dipotong 200 karakter sebelum masuk `audit_log`; batas baca `MAX_LINE = 64 KiB`, `MAX_TAGS_BYTES = 2 MiB`, `MAX_LAYERS = 256`, `START_TIMEOUT = 20 s`, `READ_TIMEOUT = 300 s`.
- Bukan tool agent (`rg "import local_models" services/agent --glob '!test_*'` hanya menemukan `routers/providers.py:11`), dan tidak ada di daftar putih `remote_access.py`.
- **Bukti uji:** `test_local_models` 55/55 OK.

### 3.4 Menyalakan server lokal sekali klik (25.2, KL-1) — **LULUS**
- Verifikasi perbaikan audit keamanan PR #756 (M1, M2, L1, L4):
  - **M1:** `local_runtime.py:136-152` memanggil `[sys.executable, "-I", str(LAUNCHER), *argv]` (`shell=False`), lalu `local_runtime_launch.py:15-46` memvalidasi ulang `exe.is_absolute()`, `exe.name in LAUNCHABLE`, argumen persis sama, dan menjalankan `Popen` dengan `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW` (+ `CREATE_BREAKAWAY_FROM_JOB` dengan fallback), lalu langsung keluar sehingga server bertahan setelah `taskkill /PID <backend> /T /F`.
  - **M2:** `local_runtime.py:128-133` (`child_env()`) membuang seluruh nama di `secret_patterns.works_secret_names() | EXTRA_DENIED_ENV` dan awalan `WORKS_*`.
  - **L1:** `routers/providers.py:167-170` mencatat `audit_log` lewat `on_spawn` segera setelah percobaan spawn (baik `approved` maupun `failed`), sebelum tunggu port 20 detik.
  - **L4:** `routers/providers.py:160-162` menangkap `PresetError` dan mengembalikan `500 presets_invalid`.
- Bukan tool agent (`rg "import local_runtime" services/agent --glob '!test_*'` hanya menemukan `routers/providers.py:12` dan skrip manual), dan tidak ada di daftar putih `remote_access.py`.
- **Bukti uji:** `test_local_runtime` 51/51 OK.

---

## 4. Daftar Temuan Terbuka Berperingkat

Tidak ada temuan **Critical** maupun **High**.

| ID | Tingkat | Sumber / Lokasi | Deskripsi | Rute tindak lanjut |
|---|---|---|---|---|
| **M-25-1** | **Medium** | `services/agent/model_catalog.py:146-164`, `services/agent/test_model_catalog.py:206-229` | **Tes flaki `test_model_catalog` pada resolusi `st_mtime` Windows.** `_read_cached_json` memakai kunci cache `(stat.st_mtime_ns, stat.st_size)`. Di `test_openrouter_401_or_429_does_not_retry_and_models_dev_still_updates`, dua penulisan `state.json` berurutan menulis `"key_rejected"` lalu `"rate_limited"` yang panjangnya sama-sama 12 karakter; bila terjadi dalam jendela resolusi jam berkas Windows (~15,6 ms), `(st_mtime_ns, st_size)` identik dan cache mengembalikan isi lama (`'key_rejected' != 'rate_limited'`), seperti teramati pada suite penuh PR #766 (5494/5495). | `Works Debugger` (`fix-*`): invalidasi `_file_cache` saat `_write_atomic` (atau tidak men-cache `state.json` kecil). |
| **M-25-2** | **Medium** | `apps/ui/src/components/settings/diagnostics-section.tsx:120`, `apps/ui/src/components/settings/providers-section.tsx:166` | **Ketidakselarasan definisi provider siap pasca-PR #761 (di luar lingkup #761).** (1) `diagnostics-section.tsx:120` memakai `p.enabled && (p.has_key || p.base_url)`, sehingga provider cloud `openai_compat` tanpa kunci (yang wajib punya `base_url`) dihitung siap. (2) `providers-section.tsx:166` menghitung `"N connected"` dari `provider.enabled && provider.has_key && !providerRejected(provider)` sehingga provider lokal tanpa kunci tidak ikut terhitung (padahal status & titik baris di `L224-238` sudah mengenali `isLocal` sejak 25.8). | `Works UI`: selaraskan keduanya dengan definisi `ready_providers` / loopback host dari PR #761. |
| **M-25-3** | **Medium** | `services/agent/style_stats.py:29` | **Perkiraan biaya hemat gaya belum memakai harga katalog 25.4.** `_PRICE` membaca `provider_models.output_usd_per_mtok` langsung. Karena 25.4 (D-4) sengaja tidak menulis harga katalog ke `provider_models`, model yang hanya memiliki harga dari `models.dev`/`openrouter` menghasilkan `estimated_saved_usd: null` di `GET /api/usage/style` dan tampil `"No price for this model"` di `StyleDashboard` (`style-dashboard.tsx:147,204`), walaupun `usage_calls.cost_usd` sudah terhitung. | `Works Backend`: selesaikan harga keluaran efektif lewat `provider_router._resolve_model_price` / `model_catalog` atau turunkan tarif keluaran dari `usage_calls`. |
| **M-25-4** | **Medium** | `services/agent/test_secret_store.py:140` | **Tabrakan paralel tes Credential Manager (di luar lingkup PR #761).** `RealCredentialManagerTests` memakai target tetap `Works/test-unit-delete-me`, yang dapat bertabrakan saat 2+ worker atau runner CI Windows menjalankan suite penuh secara paralel (pernah teramati di PR #761). | `Works Debugger` (`fix-*`): pakai nama target unik per proses (`pid`/token acak) dengan `addCleanup`. |
| **L-25-1** | **Low** | `services/agent/local_runtime.py:114,178,199-204` | **Audit 25.2 L2.** Waktu tunggu `local_runtime.start` bisa sedikit melampaui 20 detik (~22 detik) karena `port_alive` memakai timeout 2 detik per panggilan di akhir deadline; klik bertumpuk menunggu serial di thread pool FastAPI bersama (dibatasi `_locks[preset_id]`). | Opsional (`Works Backend`): pangkas timeout `port_alive` sesuai sisa `deadline`. |
| **L-25-2** | **Low** | Audit 25.2 (`audit-keamanan-pr756.md` & PR #756 — catatan luar irisan / rujukan N1–N3) | **Catatan luar irisan audit 25.2:** laporan `audit-keamanan-pr756.md` mencatat M1–M2, L1–L4, dan 3 butir `Di luar irisan` (tanpa label literal N1–N3), sementara PR #756 mencatat 4 butir `Temuan lain`. Status terkini: (1) bug `setup_status` pengguna hanya-provider-lokal **sudah ditutup di PR #761**; (2) `apps/desktop/src/backend.mjs:186` (`taskkill /T /F`) tetap membunuh pohon anak backend selain yang memakai peluncur perantara (catatan arsitektural untuk fitur anak terlepas mendatang); (3) `provider_admin.probe` ke `localhost` terukur ±2 detik di Windows (`provider_admin.py:389` urutan `127.0.0.1` vs `::1`); (4) jalur tool fetch agent ke loopback tidak termasuk cakupan audit 25.2. | Pantau; optimasi probe `localhost` opsional di irisan perbaikan kecil. |
| **L-25-3** | **Low** | `apps/ui/src/components/settings/keys-section.tsx:354-358`, `docs/status/fase-25-9.md:11` | **Pertanyaan terbuka 25.9: aksi `Disable` satu kunci belum tersedia.** Rencana 25.9 dan mockup tab D1 memuat `Disable` dan `Remove…` di menu `⋯` per kunci, tetapi kontrak backend 25.6 tidak memiliki endpoint nonaktif satu kunci (hanya `POST /api/providers/{id}/keys/reset`). Atas arahan koordinator 2026-11-26, 25.9 hanya menampilkan `Remove…` di menu per kunci. | Menunggu keputusan pemilik: apakah menambah endpoint nonaktif satu kunci di irisan backend kecil terpisah. |
| **L-25-4** | **Low** | `apps/ui/src/components/settings/providers-section.tsx:108`, `docs/status/fase-25-9.md:12` | **Teks basi `(up to 7)` pada formulir edit provider.** Deskripsi `Extra keys (rotation)` masih menyebut `(up to 7)`, sedangkan backend 25.6 sudah menaikkan batas menjadi 49 kunci tambahan (total 50). | `Works UI`: perbarui 1 baris teks menjadi `(up to 49)`. |
| **L-25-5** | **Low** | `apps/ui/src/components/style-dashboard.tsx:15-35`, `docs/status/fase-25-10.md:24` | **Pertanyaan terbuka 25.10: penyimpanan `"Show style dashboard"` di `localStorage`.** Disimpan di `works.styleDashboard` agar 25.10 murni UI tanpa mengubah `/api/ui-settings` (`extra="forbid"`), sehingga tidak sinkron lintas perangkat web-remote. | Opsional: pindahkan ke `/api/ui-settings` bila sinkronisasi lintas perangkat diinginkan. |
| **L-25-6** | **Low** | `docs/status/fase-25-0.md:15`, `docs/status/fase-25-1.md:14-15` | **Catatan operasional 25.0 & 25.1.** (1) Salinan live `~/.orca/bots/{works-planner,works-auditor,works-ui,works-debugger}/{SOUL,MEMORY}.md` di luar git perlu disinkronkan dari `docs/design/orca-bot-profiles.md` §3 bila masih memuat rujukan lama. (2) Nous Portal tidak masuk preset karena tidak memenuhi `free_tier=true` untuk API key statis; tetap tersedia sebagai opsi preset berbayar (`free_tier: false`) atas keputusan pemilik. | Works Ops / keputusan pemilik. |
| **I-25-1** | **Info** | `services/agent/local_runtime.py:89-104`, `apps/desktop/src/path-ipc.mjs:113-129` | **Audit 25.2 L3 (risiko diterima pemilik).** Pin path membatasi lokasi instalasi (`%LOCALAPPDATA%`, `%USERPROFILE%`, HKCU Uninstall), bukan tanda tangan Authenticode berkas biner. Tidak menimbulkan eskalasi hak karena berjalan pada hak pengguna yang sama. | Diterima pemilik; opsi pengerasan masa depan: cek tanda tangan Authenticode. |
| **I-25-2** | **Info** | `services/agent/catalog/style_ratio.json`, `docs/status/fase-22-3c.md` | **Gerbang Terse 22.3-c (10%) dilewati atas keputusan pemilik (2026-11-26).** `terse_vs_brief` tetap `null`; statistik dashboard gaya menampilkan `"No estimate yet"`. | Bila pemilik kemudian mengukur lewat `scripts/manual/terse_measure.py` dan memutuskan Terse dicabut, dikerjakan sebagai irisan terpisah. |

---

## 5. Bukti Pemeriksaan & Pengujian pada Sesi Audit (2026-11-26)

Seluruh pengujian backend dijalankan dengan isolasi `WORKS_DATA_DIR=D:\Works-AI-Agent\fase-25-11-audit-rilis\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost`:

| Pemeriksaan / Suite | Hasil | Catatan |
|---|---|---|
| `run_offline_tests.py -k test_docs_sync` | **4/4 OK** | 0 koneksi non-loopback diblokir |
| `run_offline_tests.py -k test_route_inventory` | **3/3 OK** | Kontrak OpenAPI sinkron |
| `run_offline_tests.py -k test_shipped_manifest` | **12/12 OK** | Preset & katalog Ollama valid |
| `run_offline_tests.py -k test_provider_presets` | **14/14 OK** | Verifikasi 25.1 |
| `run_offline_tests.py -k test_local_runtime` | **51/51 OK** | Verifikasi 25.2 (termasuk perbaikan M1, M2, L1, L4) |
| `run_offline_tests.py -k test_local_models` | **55/55 OK** | Verifikasi 25.5 (katalog, pull SSE, disk, batal, cloud) |
| `run_offline_tests.py -k test_key_pool` | **33/33 OK** | Verifikasi 25.6 (batas 50, impor atomik, metrik, anti-bocor) |
| `run_offline_tests.py -k test_logging_privacy` | **7/7 OK** | Verifikasi 0 kebocoran kunci pada 200/409/422, log, audit, DB |
| `run_offline_tests.py -k test_style_stats` | **20/20 OK** | Verifikasi 25.7 (`usage_call_style`, `GET /api/usage/style`) |
| `run_offline_tests.py -k test_model_catalog` | **11/11 OK** | Verifikasi 25.4 (`models.dev`, OpenRouter, `price_source`) |
| `run_offline_tests.py -k test_migration_upgrade` | **15/15 OK** | Verifikasi migrasi 0078 dan 0079 |
| `run_offline_tests.py -k test_remote_access` | **29/29 OK** | Verifikasi daftar putih remote tidak membuka rute sensitif Fase 25 |
| `npm test -w @works/desktop` | **89/89 OK** | Termasuk `open-path.test.mjs` IPC `local-app:open-lm-studio` (KL-4) |
| Cek akhir baris Python (LF) | **Lulus** | Seluruh modul Python Fase 25 ber-LF (tanpa CRLF) |
| Kebersihan `rg -i "supabase\|tasku"` | **Lulus** | Tidak ada rujukan baru di modul Fase 25 (hanya tema historis `tasku-light` & dokumen berbanner sejarah) |
