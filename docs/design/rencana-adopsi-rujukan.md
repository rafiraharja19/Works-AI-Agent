# Rencana adopsi dari enam repo rujukan

Status: **digantikan oleh [rencana-fase-22.md](rencana-fase-22.md) (2026-11-17) untuk pelaksanaan.** Dokumen ini tinggal sebagai catatan asal-usul keputusan (§5, §6). Dasar: [audit-rujukan-eksternal.md](audit-rujukan-eksternal.md) (ID `C1-a` dst. merujuk tabel Bagian C di sana). Dokumen ini tidak mengubah `docs/PLAN.md`; baris fase baru ditambahkan ke PLAN oleh sub-fase 22.0 setelah disetujui. **Pembaruan 2026-11-17:** ditambah 22.6 dan 22.7 serta K-13 s.d. K-18, K-V5, K-V6 dari [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md); sub-fase 22.0–22.5 dan keputusan K-1 s.d. K-12 tidak berubah isinya.

## 1. Tempat di PLAN

- Fase 15, 18, 19, 20, 21, 14b sudah selesai; **tidak dibuka lagi**. Item rujukan yang jatuh di wilayahnya ditulis sebagai sub-fase baru yang menyebut asalnya.
- **Fase 22 (usulan nama): Adopsi rujukan.** Lapisan Kemampuan. Bergantung pada 14c (rilis 1.11.0) supaya tidak berebut berkas `chat_pipeline` dan composer dengan L10. Rilis usulan: **1.12.0** (22.1–22.3, ditambah 22.6-a/-b/-d) dan **1.13.0** (22.4–22.5, ditambah 22.6-c/-e/-f); penempatan 22.6 adalah keputusan K-18 *(diubah 2026-11-17: 22.6 ditambahkan dari inventaris fitur)*. Urutan terhadap 14c adalah keputusan K-1.
- Hubungan dengan fase yang ada:

| Item | Fase yang sudah ada | Perlakuan |
|---|---|---|
| Adu hasil beberapa agent (C4-d) | 15.12-g, belum dikerjakan (`docs/PLAN.md:727`) | Tetap 15.12-g; di sini hanya prasyaratnya (22.5) |
| Worktree/workspace, kanban multi-agent, panel terminal (C4-f) | Fase 17, ADR per item (`docs/PLAN.md:785`) | Tidak disentuh |
| Progres di Telegram/WhatsApp | 14c L10.7 | Tidak disentuh; 22.4 hanya web-remote |
| Kompresi hasil tool (C6-c) | 15.10 a+b, gerbang keputusan tertunda (`docs/PLAN.md:961`) | Tidak ada sub-fase baru; lihat K-10 |
| Login langganan sebagai provider (C3-f), mode keluaran singkat | Dikecualikan pemilik 2026-10-25 (`docs/PLAN.md:643`) | K-6 dan K-7 meminta keputusan ulang hanya untuk mode keluaran; login langganan tetap ditolak |

- Aturan kerja §0 PLAN berlaku: satu sub-fase = satu cabang `fase-22-N-slug` = satu PR; satu worktree per sub-fase; uji bertahap ringan; UI mengikuti `apple-design.md`; teks UI Inggris; fitur berisiko mati bawaan. Migrasi berikutnya yang kosong saat dokumen ini ditulis adalah **0076** (terakhir `0075_origin_channel_gateway_backfill.sql`); nomor pasti diambil saat sub-fase dimulai karena 14c bisa memakainya lebih dulu.

## 2. Urutan dan ketergantungan

```
22.0 dokumen ──► 22.1 memori ──► 22.2 provider ──► 22.3 gaya jawaban ──► rilis 1.12.0
                                                                              │
                              22.4 remote (ADR) ──► 22.5 agent eksternal (ADR) ──► rilis 1.13.0
```
Irisan 22.6 tidak ada di diagram: masing-masing berdiri sendiri dan ditempatkan sesuai K-18; 22.6-b dan 22.6-d sama-sama menyentuh `scheduler.py`, `proactive.py`, dan `webhooks.py`, jadi berurutan; 22.6-c menunggu 22.2-b. 22.1, 22.2, dan 22.3 tidak saling menyentuh berkas backend yang sama dan boleh paralel di worktree terpisah, kecuali 22.2c dan 22.3b yang sama-sama menyentuh Settings (berurutan). 22.4 dan 22.5 masing-masing dibuka dengan ADR dan titik BERHENTI.

## 3. Sub-fase

### 22.0 Perbaikan dokumen status (S; hanya dokumen)
Menutup A.6 S1 dan R4. Tidak bergantung pada keputusan apa pun selain K-1.

| Irisan | Berkas | Selesai bila | Test |
|---|---|---|---|
| 22.0-a | `docs/PLAN.md` (baris Fase 15 di tabel fase; baris baru Fase 22) | Baris 15 berbunyi selesai dengan rujukan §8; Fase 22 tercantum dengan tautan ke dokumen ini | `test_docs_sync.py` hijau |
| 22.0-b | `docs/design/parity.md` | Tiap baris 1–16 bertanda selesai dengan sub-fase penutupnya; baris 17 tetap | — |
| 22.0-c | `services/agent/docs/providers.md` | Bagian "Status migrasi" sesuai `provider_router._build` | `test_docs_sync.py` |

Titik berhenti: PR dibuka, pemilik meninjau.

### 22.1 Memori: gerbang asal dan pola anti-racun (S–M)
Dari C1-b, C1-c, C1-d. Menutup A.6 S2. Sub-fase keamanan: audit dengan `securitymaxxing:diff` + `securitymaxxing:llm`.

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 22.1-a | **Gerbang asal.** `learning.review_after_turn` menerima `trace` yang sudah ada dan tidak menyimpan otomatis bila giliran memanggil tool bersumber luar (daftar tetap di satu konstanta: `web_search`, `web_extract`, `view_image` atas lampiran, tool MCP, tool browser, `coding_agent`, `read_file` di luar folder kerja sesuai K-2). Pada giliran seperti itu usulan memori masuk `pending` (bukan `approved`), dengan alasan `untrusted_source`. | `services/agent/learning.py`, `learning_turn.py` | Giliran dengan `web_search` di `trace` tidak menghasilkan baris `agent_memories` baru; baris `learning_proposals` berstatus `pending` | Tambah ke `test_learning_pipeline_21_5.py`: (1) trace bersih → simpan otomatis seperti sekarang; (2) trace dengan tiap tool di daftar → `pending`; (3) ekstraksi flush kompaksi mengikuti aturan yang sama |
| 22.1-b | **Pola tambahan** di `injection_scan.py`, ditulis sendiri dari kategori (bukan salinan regex Hermes): eksfiltrasi rahasia (kirim/unggah + kunci/token), pengalihan peran ("you are now", "act as system"), perintah memanggil tool, URL dengan data tertanam. Tiap pola berbatas panjang (tanpa kuantor tak terbatas). | `services/agent/injection_scan.py` | Pola baru menolak contoh serangan; korpus skill terpasang dan `AGENTS.md` uji tidak berubah vonisnya | `test_supervisor_gates.py` + berkas test baru untuk tiap pola (positif dan negatif); jalankan pemindai pada fixture `services/agent/fixtures/skills/` dan catat jumlah salah positif di PR |
| 22.1-c | **Mode tinjau dulu** (bergantung K-3): nilai keempat `learning_mode` = `tinjau` di samping `off/standar/agresif`; semua usulan memori berhenti di `pending` dan muncul di kartu Learning yang sudah ada (tombol Approve/Reject sudah ada). | `services/agent/learning.py`, `routers/learning.py`, `apps/ui/src/components/settings/learning-card.tsx`, `lib/settings-api.ts` | Mode tersimpan; tidak ada simpan otomatis di mode itu | `test_learning.py`, `learning-card.test.tsx` |

Dokumen ikut berubah: `services/agent/docs/memory.md`, `security-model.md`, `api-endpoints.md` bila 22.1-c dikerjakan. Ketergantungan: tidak ada. Titik berhenti: sebelum merge, pemilik meninjau jumlah salah positif 22.1-b.

### 22.2 Provider: preset, alur satu langkah, daftar model (M)
Dari C3-b, C3-c, C3-d, C3-e. Tanpa migrasi (memakai tabel `providers`, `provider_models`, `role_routes`, `secrets` yang ada).

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 22.2-a | **Data preset.** `services/agent/catalog/provider_presets.json` *(baru)*: per provider `id`, `name`, `kind`, `base_url`, `secret_name`, `key_page_url`, dan daftar kecil model anjuran dengan harga dan kapabilitas. Daftar awal mengikuti K-8. Loader murni + `GET /api/providers/presets`. Rute **tidak** masuk daftar putih remote. | `provider_presets.py` *(baru)*, `routers/providers.py`, `catalog/provider_presets.json` *(baru)* | Loader menolak id ganda, `kind` tak dikenal, `base_url` bukan https (kecuali localhost) | Test loader; `test_route_inventory.py`; `test_shipped_manifest.py` bila berkas ikut installer |
| 22.2-b | **Uji kunci umum dan daftar model.** `POST /api/providers/probe` (body: `kind`, `base_url`, nama rahasia atau nilai kunci sementara) memanggil `GET {base_url}/models` (OpenAI-compat), `/v1/models` (Anthropic), atau daftar model Gemini; mengembalikan `ok`, pesan, dan id model. Batas waktu 15 detik, tanpa pengalihan, badan respons dibatasi, nilai kunci tidak pernah dikembalikan atau dicatat. `check_key` lama dialihkan ke fungsi yang sama. | `routers/secrets.py`, `provider_admin.py`, `url_fetch.py` (pakai ulang pembatasnya) | Kunci salah → "The provider rejected the key"; provider tanpa `/models` → pesan jelas, tetap bisa dilanjutkan | `test_providers_http.py` dengan transport palsu: 200, 401, 404, batas waktu, respons raksasa, pengalihan |
| 22.2-c | **Tambah cepat.** `POST /api/providers/quick-add` (preset id atau isian kustom, nilai kunci, model terpilih): satu transaksi yang menyimpan rahasia lewat `secret_store.put`, membuat provider dengan `api_key_ref` terisi otomatis, mendaftarkan model terpilih, dan (opsional, sesuai K-9) menambahkannya ke akhir rute peran. Gagal di tengah = tidak ada yang tersisa. | `provider_admin.py`, `routers/providers.py` | Setelah satu panggilan, model muncul di pemilih model chat | `test_providers_core.py`: jalur bahagia, rollback saat model tidak valid, id bentrok, kunci tidak muncul di respons/log/audit (`test_logging_privacy.py`) |
| 22.2-d | **UI.** Tombol "Add provider" membuka alur tiga langkah: pilih provider (daftar preset + "Custom") → tempel kunci + tautan "Get a key" → pilih model dari hasil probe (preset anjuran dicentang). Form lama tetap ada sebagai "Advanced". Tata letak mengikuti K-V1. | `apps/ui/src/components/settings/providers-section.tsx`, `provider-quick-add.tsx` *(baru)*, `lib/settings-api.ts` | Pemula menambah Groq tanpa mengetik ID, URL, atau `secret:` | Vitest komponen (tiap langkah, galat probe, batal); `primary-buttons.test.ts` tetap hijau; uji Electron terang + gelap pada 720/1280/1920 |

Dokumen: `services/agent/docs/providers.md`, `api-endpoints.md`. Ketergantungan: 22.0-c (dokumen provider sudah benar). Titik berhenti: K-V1 dijawab sebelum 22.2-d; tinjauan pemilik atas daftar preset sebelum merge 22.2-a.

**Tidak termasuk:** adapter baru, login langganan, katalog models.dev, embedding lintas provider (C3-g, ditunda).

### 22.3 Gaya jawaban dan aturan koding (S; bergantung K-6 dan K-7)
Dari C6-a, C5-a, dan opsional C6-b.

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 22.3-a | **Answer length di Settings.** Kontrol tiga nilai (Brief / Standard / Detailed) yang membaca dan menulis preferensi `response_length` yang sudah ada lewat rute preferensi yang ada; tidak ada mekanisme baru. Nilai dari chat ("jawab singkat mulai sekarang") tetap berlaku dan kontrol menampilkannya. | `apps/ui/src/components/settings/chat-section.tsx` (atau pane sesuai K-V2), `lib/settings-api.ts`; backend hanya bila rute tulis preferensi belum ada (diperiksa di audit mini) | Mengubah kontrol mengubah profil respons giliran berikutnya (`response_profile` memilih compact untuk Brief) | Vitest kontrol; test backend bahwa preferensi eksplisit mengalahkan kebiasaan terpelajar (urutan di `response_habit.py:8`) |
| 22.3-b | **Coding rules** (C5-a; hanya bila K-6 = ya). Pengaturan `coding_rules` = `off` (bawaan) / `lite` / `full` / `ultra` di `app_settings`. Satu blok aturan **tulisan sendiri** (±15 baris: perubahan terkecil yang tuntas, pakai ulang yang ada, tanpa abstraksi tak diminta, satu test untuk logika baru, tidak memangkas validasi/keamanan/aksesibilitas). Blok ditambahkan (1) ke prompt `coding_agent`, (2) ke prompt giliran yang rencananya memuat tool tulis berkas. Blok bersifat stabil dan ditaruh di depan batas cache. | `services/agent/coding_rules.py` *(baru)*, `tools_coding_agent.py`, `prompt_modules.py`, `routers/ui_settings.py`, pane Settings sesuai K-V2 | `off` menghasilkan prompt byte-identik dengan sekarang; level lain menambah tepat satu blok | `test_prompt_prefix.py` / `test_prompt_cache.py` (prefiks identik antar-giliran pada tiap level); `test_coding_agent.py` (blok ada di stdin agent palsu); test bahwa giliran chat biasa tidak menerima blok |
| 22.3-c | **Level "Terse"** (C6-b; hanya bila K-7 = ya). Nilai keempat pada Answer length yang menambah blok gaya tulisan sendiri (jawaban dulu, tanpa basa-basi, fragmen diizinkan, kode/angka/galat utuh). Tidak berlaku untuk giliran berisiko tinggi (aturan `response_profile.py:166` sudah melarang compact di sana), teks artefak, dan isi yang disimpan (dokumen, memori, pesan keluar). | `account_memory.py` (nilai baru), `response_profile.py`, `prompt_modules.py` | Evaluasi sebelum/sesudah pada set prompt tetap: token keluaran turun dan gerbang kualitas tidak lebih sering gagal | `test_style_eval.py`, `test_quality_gate.py`; skrip ukur `scripts/manual/` yang mencatat token keluaran per level pada ≥ 20 prompt, hasilnya ditulis di PR |

Titik berhenti: 22.3-b dan 22.3-c **tidak dimulai** sebelum K-6/K-7 dijawab. 22.3-c berhenti lagi sebelum merge: pemilik melihat angka ukur; bila hemat < 10% token keluaran terhadap Brief, usul dibatalkan (ambang yang sama dengan gerbang 15.10).

Lisensi: tidak ada teks Ponytail atau Caveman yang disalin. Bila pemilik memilih menyalin (K-6/K-7 opsi salin), sub-fase menambah teks lisensi ke `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`, serta `NOTICE` untuk Caveman.

### 22.4 Remote: izin per perangkat dan notifikasi push (M; ADR dan tinjauan keamanan)
Dari C2-c dan C2-d.

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 22.4-0 | **ADR, BERHENTI.** `docs/ARCHITECTURE.md` §9 *(baru)*: Web Push dari backend (kunci VAPID di `secret_store`, tabel `push_subscriptions` terikat `remote_devices.id`), isi notifikasi (hanya judul umum dan jumlah, tanpa isi tool), pustaka (`pywebpush` atau implementasi di atas `cryptography` + `httpx` yang sudah ada), perilaku iOS/Android **diuji pemilik** pada HP-nya, PWA (manifest + service worker minimal tanpa cache data). Dependensi baru masuk §3.3 PLAN. | `docs/ARCHITECTURE.md`, `scripts/manual/spike_web_push.py` *(baru, tidak dikirim)* | Pemilik menyetujui ADR dan dependensinya | — |
| 22.4-a | **Izin dua tingkat per perangkat.** Kolom `remote_devices.can_approve` (migrasi; bawaan sesuai K-11). Gerbang menolak `POST /api/chat/(ask-user-response|action-response)` dan `POST /api/tasks/{id}/stop` dari perangkat tanpa izin (403 `device_read_only`). Sakelar per baris perangkat di Settings > Remote. | `store/remote.py`, `remote_access.py`, migrasi *(baru)*, `components/settings/remote-section.tsx` | Perangkat "view only" bisa membaca dan mengirim pesan sesuai K-11, tidak bisa menyetujui | `test_remote_access.py`: matriks rute × izin; migrasi di `test_migration_upgrade.py` |
| 22.4-b | **Backend push.** `POST/DELETE /api/remote/push-subscription` (hanya dari perangkat berpasangan; masuk daftar putih remote), pengirim yang menempel pada `notifier` untuk event `waiting` dan `done` latar dengan `dedupe_key` yang sudah ada; langganan mati (404/410) dihapus; perangkat dicabut = langganan dihapus. | `push_web.py` *(baru)*, `notifier.py`, `routers/remote.py`, `store/remote.py`, migrasi *(baru)* | Kartu menunggu memicu satu push ke tiap perangkat berizin; tidak ada isi tool di payload | Test dengan layanan push palsu: kirim, dedupe saat restart, 410 menghapus langganan, perangkat dicabut tidak menerima, payload hanya berisi field yang diizinkan |
| 22.4-c | **PWA + UI.** `manifest.webmanifest`, service worker yang hanya menangani `push` dan `notificationclick`, tombol "Turn on notifications" di halaman remote setelah pairing, bagian di Settings > Remote (daftar perangkat dengan status push). CSP gerbang remote disesuaikan seperlunya saja. Tata letak sesuai K-V3. | `apps/ui/public/` *(baru)*, `apps/ui/src/routes/pair.tsx`, `remote-section.tsx`, `remote_access.py` (CSP) | Uji pemilik di HP: pasang, terima push kartu, ketuk membuka percakapan | Vitest; `test_remote_access.py` untuk CSP; uji manual pemilik (wajib, perangkat nyata) |

Titik berhenti: ADR 22.4-0; tinjauan keamanan pemilik sebelum merge 22.4-b; uji perangkat nyata sebelum rilis. Audit: `securitymaxxing:diff` + `securitymaxxing:api`.

**Tidak termasuk:** identitas Ed25519 per perangkat (C2-b, ditunda), aplikasi asli, relay awan, push untuk isi pesan.

### 22.5 Agent eksternal: autentikasi dan Codex (M; ADR dan tinjauan keamanan)
Dari C4-b dan C4-c. Mengubah keputusan 15.12, jadi dibuka dengan ADR.

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 22.5-0 | **ADR, BERHENTI.** Membaca ulang halaman kebijakan Anthropic dan OpenAI pada hari itu (kebijakan berubah), lalu menuliskan pilihan K-4 dan K-5 beserta akibatnya untuk penilai supervisor (yang memakai token yang sama). | `docs/ARCHITECTURE.md` §10 *(baru)* | Pemilik menyetujui | — |
| 22.5-a | **Sesuai K-4.** Opsi anjuran: Works berhenti menyimpan token; `claude` dijalankan dengan login miliknya sendiri (lingkungan anak = `executor.minimal_env` + variabel profil yang dibutuhkan CLI untuk menemukan kredensialnya, tetap tanpa `ANTHROPIC_API_KEY`). `detect()` melaporkan "signed in / not signed in" dari kode keluar perintah status CLI. Rahasia `claude_code_oauth_token` dihapus lewat migrasi data setelah konfirmasi di UI. Penilai supervisor mengikuti keputusan ADR. | `services/agent/external_agents.py`, `supervisor/judge_runner.py`, `routers/external_agents.py`, `components/settings/external-agents-section.tsx` | Tidak ada token langganan di `secrets`; run tetap jalan dengan login CLI | `test_external_agents.py`: env anak tidak memuat kunci Works dan tidak memuat token dari Works; biner belum login → pesan jelas; `test_supervisor_judge.py` tetap hijau |
| 22.5-b | **Adapter Codex** (hanya bila K-5 = ya). `AGENTS` menjadi `("claude", "codex")`; `codex exec` headless di worktree yang sama, sandbox tulis-workspace, tanpa persetujuan interaktif, prompt lewat stdin, hasil = kode keluar + pesan akhir. Autentikasi sesuai K-5. Kartu persetujuan menyebut agent dan akun yang ditagih. Batas tetap 1 agent eksternal bersamaan. | `external_agents.py`, `tools_coding_agent.py`, `store/agent_runs.py`, `external-agents-section.tsx` | Tugas yang sama bisa dititipkan ke salah satu agent; diff kembali lewat kartu yang sama | `test_external_agents.py` dengan agent palsu kedua; `test_coding_agent.py`; uji live oleh pemilik dengan CLI sungguhan |
| 22.5-c | **Audit sub-fase** seperti 15.12-h (`code-review` + `securitymaxxing:diff` + `injection` + `llm`), dokumen `tools-and-permissions.md`, kasus `uji-kapabilitas.md`. | dokumen | Kasus live lulus oleh pemilik | — |

Setelah 22.5 selesai, 15.12-g (adu hasil) bisa dibuka sebagai sub-fase sendiri bila pemilik mau; menaikkan batas konkurensi agent eksternal adalah keputusan tersendiri di sana.

**Tidak termasuk:** PTY, ACP, tukar akun, Agent SDK stream-json, lebih dari dua agent.

### 22.6 Butir kecil dari inventaris fitur (S–M; ditambahkan 2026-11-17)
Dari [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md), baris M-38, M-80, M-82, M-102, M-30, M-45. Enam irisan yang berdiri sendiri; tiap irisan satu cabang dan satu PR. Urutan dan rilisnya adalah keputusan K-18.

| Irisan | Isi | Berkas | Selesai bila | Test | Ketergantungan |
|---|---|---|---|---|---|
| 22.6-a | **Cek advisori paket (M-38).** Sebelum server MCP `npx`/`uvx` atau item katalog berpaket dipasang, tanya OSV untuk `paket@versi` yang sudah dipin; advisori berawalan `MAL-` menolak pemasangan, advisori lain tampil sebagai peringatan di kartu persetujuan. Hanya nama paket, versi, dan ekosistem yang dikirim. Hasil di-cache per `paket@versi`. Perilaku saat jaringan gagal sesuai K-13 dan selalu tercatat di `audit_log`. | `services/agent/osv_check.py` *(baru)*, `mcp_pin.py`, `plugin_store.py`, `url_fetch.py` (pakai ulang pembatasnya) | Paket uji dengan advisori `MAL-` ditolak; paket bersih terpasang seperti sekarang; tidak ada panggilan jaringan untuk server tanpa `npx`/`uvx` | Berkas test baru dengan transport palsu: bersih, `MAL-`, advisori biasa, batas waktu, respons rusak, respons raksasa; `test_logging_privacy.py` | K-13. Audit `securitymaxxing:deps` + `diff` |
| 22.6-b | **Henti darurat (M-80).** Satu pengaturan `automation_paused` di `app_settings`. Saat menyala, pemicu otomatis tidak memulai giliran baru (cakupan sesuai K-14); tugas yang sedang berjalan tidak disentuh (tetap lewat Stop). Bisa dinyalakan dan dimatikan dari Settings, menu tray, web-remote (perangkat berizin), dan perintah `/pause` / `/resume` di Telegram dan WhatsApp. Keadaan jeda terlihat jelas di tempat ia dinyalakan. | `services/agent/store/app_settings.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `learning_turn.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `routers/ui_settings.py`, `apps/desktop/src/main.mjs` (tray), pane Settings sesuai K-V5 | Dengan jeda menyala: jadwal jatuh tempo tidak jalan dan diperlakukan sesuai `catch_up` setelah jeda dimatikan; webhook menjawab 503 dengan pesan jelas; mematikan jeda memulihkan semuanya tanpa restart | `test_scheduler*.py`, test webhook, test gateway (perintah `/pause` hanya dari pengirim di allowlist), Vitest sakelar; uji Electron terang + gelap | K-14, K-V5. Tidak butuh migrasi (kunci `app_settings`) |
| 22.6-c | **Diagnostik (M-82).** `GET /api/diagnostics` menjalankan pemeriksaan hanya-baca dan mengembalikan daftar `{id, status ok/warn/fail, pesan, saran}`: kunci tiap provider (memakai `probe` 22.2-b), tiap rute peran menunjuk model yang ada, Docker terjangkau, status Tailscale serve, gateway kanal, pin server MCP, `PRAGMA quick_check` pada salinan baca, umur cadangan terakhir, ruang disk folder data. Tanpa perbaikan otomatis. Rute tidak masuk daftar putih remote. | `services/agent/diagnostics.py` *(baru)*, `routers/health.py`, pane Settings *(baru, sesuai K-V5)* | Tiap pemeriksaan punya batas waktu sendiri dan satu yang macet tidak menahan yang lain; tidak ada nilai rahasia di respons | Test per pemeriksaan dengan dependensi palsu (ok, warn, fail, batas waktu); `test_route_inventory.py`; Vitest pane | 22.2-b (probe kunci). K-15, K-V5 |
| 22.6-d | **Batas belanja ditegakkan (M-102).** `max_usd_per_month` yang sekarang hanya ditampilkan mulai berakibat: notifikasi satu kali pada 80% dan 100%; pada 100% perilakunya sesuai K-17. Perhitungan memakai angka yang sama dengan pane Usage; model tanpa harga tidak dihitung dan itu disebut di pane. Komentar "belum ditegakkan" di kode dihapus. | `services/agent/budget_guard.py` *(baru)*, `routers/budget.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `notifier.py`, `apps/ui/src/components/settings/usage-section.tsx` | Dengan batas terlampaui, pemicu yang dipilih di K-17 tidak memulai giliran dan memberi alasan `budget_exceeded`; menaikkan atau mengosongkan batas langsung memulihkan | Test `budget_guard` (di bawah, tepat, di atas batas; pergantian bulan UTC; batas `null` dan 0); test tiap pemicu; Vitest pane | K-17, K-V6. Setelah 14c bila K-17 menyentuh `chat_pipeline` |
| 22.6-e | **Web search cadangan (M-30).** Penyedia kedua di belakang antarmuka yang sama; dipakai hanya bila Tavily gagal karena kuota, kunci, atau batas waktu. Penyedia sesuai K-16. Kunci masuk `secret_store` dan pemeriksaan kunci di Keys. Bentuk hasil ke model tidak berubah. | `services/agent/tools_web_search.py`, `routers/secrets.py`, `apps/ui/src/components/settings/keys-section.tsx` | Dengan kunci Tavily dikosongkan, `web_search` tetap menjawab lewat cadangan dan hasilnya menyebut penyedia | Test dengan transport palsu: Tavily 429 → cadangan; keduanya gagal → galat jelas; hasil bernormal sama | K-16. Syarat layanan penyedia dibaca saat sub-fase dimulai |
| 22.6-f | **Skill riset mendalam (M-45).** Satu skill tulisan sendiri (bukan tool baru): pecah pertanyaan, cari dan baca dengan `web_search`/`web_extract`, tiap temuan membawa sumber, celah disebut eksplisit, jumlah pencarian berbatas. Memakai subagen bila tersedia. | skill baru di jalur skill bawaan yang ada (lokasi dipastikan di audit mini awal sub-fase) | Skill lulus gerbang katalog; jawaban contoh memuat sumber per temuan dan bagian "belum terjawab" | Gerbang `catalog_verify`; satu kasus di `uji-kapabilitas.md` dijalankan pemilik | Tidak ada |

Titik berhenti: 22.6-a dan 22.6-b ditinjau pemilik sebelum merge (keamanan); 22.6-c dan 22.6-d tidak dimulai sebelum pilihan visualnya dijawab.

**Tidak termasuk:** perbaikan otomatis oleh diagnostik, membunuh tugas berjalan lewat henti darurat, batas belanja per provider atau per percakapan, lebih dari satu penyedia cadangan.

### 22.7 Cadangan (tidak dijadwalkan)
Baris inventaris berlabel layak atau perlu disempurnakan tetapi bernilai rendah. Dicatat supaya tidak dinilai ulang dari nol; tidak ada yang dikerjakan tanpa permintaan pemilik.

| Baris | Isi | Ukuran | Mengapa belum |
|---|---|---|---|
| M-07 | Tingkat penalaran per percakapan | S–M | Rute peran sudah memilih model per tugas |
| M-26 | Rincian konteks (prompt sistem, skema tool, riwayat) | S | Berguna terutama untuk menilai K-10; bisa cukup sebagai skrip ukur |
| M-35 | Arsip skill yang lama tidak dipakai | S | Jumlah skill masih kecil |
| M-43 | Transkripsi berkas audio | S | Belum ada permintaan |
| M-53 | Skill disiplin kerja dan audit di katalog | S | Bergantung K-6 |
| M-73 | Melanjutkan percakapan desktop dari kanal | S–M | Perlu verifikasi dulu apa yang sudah bisa |
| M-87 | Templat jadwal | S | Jadwal sudah bisa dibuat lewat chat |
| M-91 | Search Ctrl+K menjalankan perintah | S | Pilihan visual; nilai rendah |

## 4. Yang sengaja tidak direncanakan
Semua baris "tolak" dan "tunda" di Bagian C: C1-a, C1-e, C1-f, C1-g, C2-a, C2-b, C2-e, C2-f, C3-a, C3-f, C3-g, C4-a, C4-d (tetap di 15.12-g), C4-e, C4-f, C5-b, C5-c, C6-c, C6-d. Alasannya ada di tabel masing-masing.

Ditambah 2026-11-17: 26 baris berlabel `×` di matriks [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md) (alasan di kolom Catatan), dan enam baris yang sudah ada di Fase 17 atau 14c (M-33, M-55, M-57, M-74, M-78, M-93) yang tidak diduplikasi di sini.

## 5. Keputusan terbuka

Opsi pertama adalah rekomendasi. Tidak ada sub-fase yang dimulai sebelum keputusan yang disebutnya dijawab.

### Arah dan urutan
**K-1. Kapan Fase 22 dikerjakan?**
1. Setelah 14c (rilis 1.11.0), kecuali 22.0 (dokumen) yang boleh sekarang. *(rekomendasi: 14c sudah disetujui dan menyentuh `chat_pipeline` yang sama)*
2. Sebelum 14c.
3. Hanya 22.0 dan 22.1 sekarang (dokumen + keamanan memori), sisanya setelah 14c.
4. Tidak dikerjakan; laporan cukup sebagai catatan.

### Memori (22.1)
**K-2. Tool mana yang membuat giliran "bersumber luar" sehingga memorinya tidak disimpan otomatis?**
1. Web, browser, MCP, `coding_agent`, lampiran, dan `read_file` di luar folder kerja. *(rekomendasi)*
2. Hanya web, browser, dan MCP.
3. Semua giliran yang memakai tool apa pun.

**K-3. Tambah mode belajar "tinjau dulu" (semua usulan memori menunggu persetujuan)?**
1. Ya, sebagai pilihan; bawaan tetap seperti sekarang. *(rekomendasi)*
2. Ya, dan jadikan bawaan.
3. Tidak.

### Agent eksternal (22.5): keamanan dan syarat layanan
**K-4. Cara autentikasi Claude Code untuk `coding_agent` dan penilai.**
1. Works berhenti menyimpan token; CLI resmi memakai login-nya sendiri. *(rekomendasi: paling dekat dengan kalimat kebijakan "end user signing in to the unmodified Claude Code binary")*
2. Tetap seperti sekarang (token di `secret_store`), dengan catatan risiko, selama Works hanya dipakai pemilik.
3. Pindah ke kunci API Anthropic (bayar per pemakaian) untuk agent dan penilai.
4. Pisahkan saja: token berbeda untuk penilai dan agent, cara simpan tetap.

**K-5. Codex CLI sebagai agent kedua?**
1. Tunda sampai K-4 selesai dan terbukti stabil. *(rekomendasi)*
2. Ya, dengan kunci API OpenAI (sesuai saran OpenAI untuk alur terprogram).
3. Ya, dengan login ChatGPT milik CLI (pemakaian paket; risiko kebijakan lebih tinggi untuk otomasi).
4. Tidak.

### Gaya keluaran (22.3): membalik keputusan 2026-10-25
**K-6. Aturan koding ala Ponytail sebagai pengaturan?**
1. Ya, blok aturan tulisan sendiri, mati bawaan, level lite/full/ultra, hanya untuk tugas koding. *(rekomendasi)*
2. Ya, tetapi salin teks Ponytail (MIT; butuh atribusi).
3. Tidak; keputusan 2026-10-25 tetap.

**K-7. Gaya "caveman" sebagai level jawaban?**
1. Tidak sekarang; cukup kontrol Answer length (22.3-a). *(rekomendasi: hemat tambahan 3% menurut penulisnya)*
2. Ya, sebagai level "Terse" tulisan sendiri, dengan gerbang ukur 10%.
3. Ya, salin teks Caveman (Apache-2.0; butuh atribusi dan NOTICE).

### Provider (22.2)
**K-8. Daftar preset awal.**
1. Groq, OpenRouter, Anthropic, OpenAI, DeepSeek, Mistral, xAI, Ollama (lokal), LM Studio (lokal). *(rekomendasi)*
2. Hanya yang punya paket gratis: Groq, OpenRouter, Ollama, LM Studio.
3. Pemilik memberi daftar sendiri.

**K-9. Setelah provider ditambahkan, apakah modelnya otomatis masuk rute peran?**
1. Tidak; hanya terdaftar dan muncul di pemilih model. *(rekomendasi: tidak mengubah perilaku agent tanpa diminta)*
2. Ya, ditambahkan ke akhir rute `agent_step` sebagai cadangan.
3. Tanya di langkah terakhir alur.

### Lain-lain
**K-10. Gerbang kompresi 15.10 a+b (mode bayangan sejak 2026-10-26, tinjauan dijadwalkan 2026-11-02).**
1. Tinjau angka Usage sekarang dan putuskan `on` atau `off` sebelum Fase 22. *(rekomendasi)*
2. Biarkan `shadow`.
3. Matikan dan hapus.

**K-11. Bawaan izin perangkat jarak jauh (22.4-a).**
1. Perangkat yang sudah ada tetap bisa menyetujui; perangkat baru memilih saat pairing, bawaan "can approve". *(rekomendasi)*
2. Perangkat baru bawaan "view only"; menyetujui harus dinyalakan dari desktop.
3. Tidak perlu izin per perangkat.

**K-12. Notifikasi push web-remote (22.4-0, -b, -c).**
1. Kerjakan ADR dulu, putuskan setelah spike di HP pemilik. *(rekomendasi)*
2. Lewati; Telegram sudah cukup.
3. Langsung kerjakan tanpa spike.

### Dari inventaris fitur (22.6; ditambahkan 2026-11-17)
**K-13. Cek advisori paket: perilaku saat OSV tidak terjangkau.**
1. Pemasangan lanjut dengan peringatan di kartu persetujuan dan catatan di audit; advisori `MAL-` selalu menolak. *(rekomendasi: pin versi dan analisis statis tetap berlaku)*
2. Pemasangan ditolak sampai OSV terjangkau.
3. Tidak perlu cek advisori.

**K-14. Cakupan henti darurat.**
1. Jadwal, proactive, webhook, belajar latar, dan pesan masuk kanal (dijawab "Works is paused"); tugas yang sedang berjalan tidak dibunuh. *(rekomendasi)*
2. Seperti opsi 1, ditambah menghentikan semua tugas yang sedang berjalan.
3. Hanya jadwal, proactive, dan webhook; kanal tetap menjawab.
4. Tidak perlu.

**K-15. Diagnostik.**
1. Ya, hanya-baca, dijalankan saat pemilik menekan tombol. *(rekomendasi)*
2. Ya, dan juga berjalan saat aplikasi mulai; kegagalan memunculkan notifikasi.
3. Tidak.

**K-16. Penyedia web search cadangan.**
1. Brave Search API (API resmi berkunci). *(rekomendasi; harga dan paket gratisnya belum saya verifikasi, dibaca saat sub-fase dimulai)*
2. SearXNG yang dijalankan pemilik sendiri (tanpa kunci, perlu Docker menyala).
3. Exa.
4. Tidak perlu cadangan.

**K-17. Saat batas belanja bulanan terlampaui.**
1. Pemicu otomatis (jadwal, proactive, webhook, tugas latar) berhenti; chat yang diketik pemilik tetap jalan. *(rekomendasi)*
2. Semua giliran berhenti sampai batas dinaikkan.
3. Hanya notifikasi; tidak ada yang dihentikan.
4. Hapus isian batas bulanan.

**K-18. Tempat 22.6 dalam urutan.**
1. 22.6-a, -b, -d masuk rilis 1.12.0 bersama 22.1 (kecil dan menyangkut keselamatan); 22.6-c, -e, -f masuk 1.13.0. *(rekomendasi)*
2. Seluruh 22.6 setelah 22.5.
3. Hanya 22.6-a, -b, -d; sisanya ke cadangan.
4. 22.6 tidak dikerjakan.

### Visual (semua menunggu jawaban sebelum kode UI ditulis)
**K-V1. Bentuk alur tambah provider.**
1. Sheet tiga langkah di atas pane Models & keys, satu tombol primary per langkah; form lama di balik tautan "Advanced". *(rekomendasi)*
2. Langkah-langkah terbuka di dalam kartu Providers (tanpa sheet).
3. Halaman penuh seperti wizard setup.

**K-V2. Letak Answer length dan Coding rules.**
1. Answer length di pane Chat; Coding rules di pane Coding agents. *(rekomendasi)*
2. Keduanya di pane Personal.
3. Keduanya di pane Chat.

**K-V2b. Bentuk kontrol Answer length.**
1. Segmented control tiga pilihan (sesuai `apple-design.md` §4 untuk 2–5 pilihan setara). *(rekomendasi)*
2. `Select`.

**K-V5. Letak henti darurat dan diagnostik (22.6-b, 22.6-c).**
1. `Switch` "Pause automations" di puncak pane Automations dan butir yang sama di menu tray; pane baru "Diagnostics" di grup General dengan satu tombol "Run checks". *(rekomendasi)*
2. Tombol jeda di kaki sidebar; diagnostik sebagai bagian di pane yang sudah ada (tanpa pane baru).
3. Hanya menu tray untuk jeda; diagnostik sebagai sheet dari menu Help.

**K-V6. Tanda batas belanja terlampaui (22.6-d).**
1. Baris status di pane Usage dan satu notifikasi desktop; tanpa banner di chat. *(rekomendasi)*
2. Banner menetap di atas composer sampai batas dinaikkan.

**K-V3. Izin dan push di Settings > Remote.**
1. Satu baris per perangkat: nama, terakhir terlihat, `Switch` "Can approve", lencana "Notifications on/off", menu ⋯ Revoke. *(rekomendasi)*
2. Kartu terpisah "Notifications" di bawah daftar perangkat.

**K-V4. Lencana preset di daftar provider.**
1. Tanpa lencana; hanya nama dan label biaya yang sudah ada (`free`/`cheap`/`paid`). *(rekomendasi)*
2. Lencana "Free tier" dan "Local".

## 6. Jawaban pemilik (2026-11-17)

Semua Keputusan terbuka §5 dijawab pemilik lewat tanya-jawab di sesi audit. Teks sub-fase di §3 **belum ditulis ulang**; tabel "Akibat" di bawah mengalahkan §3 bila berbeda. Main chat memakai bagian ini saat memecah sub-fase menjadi brief worktree. Belum ada implementasi.

| Keputusan | Jawaban pemilik | Sama dengan rekomendasi |
|---|---|---|
| K-1 | Fase 22 setelah 14c (1.11.0); 22.0 boleh sekarang | ya |
| K-2 | Opsi 1 **tanpa MCP dan `coding_agent`**: giliran bersumber luar = web, browser, lampiran, `read_file` di luar folder kerja | tidak |
| K-3 | Tidak ada mode "tinjau dulu" | tidak |
| K-4 | Works berhenti menyimpan token; CLI resmi memakai login-nya sendiri | ya |
| K-5 | Codex CLI ya, dengan **login ChatGPT** milik CLI | tidak |
| K-6 | Coding rules ya, **menyalin teks Ponytail** (MIT) | tidak |
| K-7 | Level Terse ya, **menyalin teks Caveman** (Apache-2.0); gerbang ukur 10% tetap | tidak |
| K-8 | Preset **seluas mungkin** (setara cakupan OpenRouter), provider lokal (Ollama, LM Studio, dan lokal lain) di urutan teratas, **dan** katalog model otomatis | tidak |
| K-9 | Model baru tidak otomatis masuk rute peran | ya |
| K-10 | Tinjau angka Usage sekarang, putuskan `on`/`off` sebelum Fase 22 | ya |
| K-11 | Perangkat lama tetap bisa menyetujui; perangkat baru memilih saat pairing, bawaan "can approve" | ya |
| K-12 | ADR dan spike di HP pemilik dulu | ya |
| K-13 | OSV tidak terjangkau: lanjut dengan peringatan; advisori `MAL-` selalu menolak | ya |
| K-14 | Henti darurat mencakup jadwal, proactive, webhook, belajar latar, pesan masuk kanal; tugas berjalan tidak dibunuh. Pengecualian (disetujui 2026-12-23, [ADR 31d](adr-31d-full-access.md)): tugas yang sedang Full access ikut dihentikan | ya |
| K-15 | Diagnostik hanya-baca, dijalankan manual | ya |
| K-16 | Brave Search API sebagai cadangan | ya |
| K-17 | Opsi 1 digabung opsi 3: notifikasi pada 80% dan 100%; pada 100% pemicu otomatis berhenti, chat yang diketik tetap jalan | ya (notifikasi sudah ada di 22.6-d) |
| K-18 | 22.6-a, -b, -d di 1.12.0; 22.6-c, -e, -f di 1.13.0 | ya |
| K-19 *(baru)* | Sumber katalog model: **OpenRouter dan models.dev** | tidak |
| K-V1 | Sheet tiga langkah; form lama di balik "Advanced" | ya |
| K-V2 | Answer length di pane Chat; Coding rules di pane Coding agents | ya |
| K-V2b | Segmented control, empat nilai (Terse / Brief / Standard / Detailed) | ya |
| K-V3 | Satu baris per perangkat | ya |
| K-V4 | Lencana **"Free tier" dan "Local"** | tidak |
| K-V5 | `Switch` di puncak pane Automations + menu tray; pane baru Diagnostics di grup General | ya |
| K-V6 | **Banner di atas composer** sampai batas dinaikkan | tidak |

### Akibat pada sub-fase

| Sub-fase | Perubahan terhadap §3 | Risiko yang ikut |
|---|---|---|
| 22.1-a | Konstanta tool bersumber luar tidak memuat tool MCP dan `coding_agent`. | Temuan S2 tetap terbuka untuk dua sumber itu: teks dari server MCP atau dari keluaran agent eksternal masih bisa tersimpan otomatis sebagai memori. Ditulis di `security-model.md` sebagai risiko yang diterima pemilik. |
| 22.1-c | **Dibatalkan** (K-3). | — |
| 22.2-a | Preset tidak lagi sembilan: sebanyak yang bisa diverifikasi (`base_url`, halaman kunci), provider lokal di urutan teratas. Preset lokal tidak butuh kunci dan boleh `http://localhost`. | Tiap `base_url` harus diperiksa dari dokumentasi resmi provider saat sub-fase; preset yang tidak terverifikasi tidak dimasukkan. |
| 22.2-e *(baru)* | **Katalog model otomatis** dari OpenRouter dan models.dev: nama, harga, kapabilitas. Baris "Tidak termasuk: katalog models.dev" di 22.2 dicabut. Butuh brief sendiri: berkas, cache, jadwal segar, perilaku luring, dan apakah snapshot ikut installer. | Dua sumber pihak ketiga; harga OpenRouter bukan harga langsung ke provider; syarat pakai kedua sumber belum diverifikasi; menyentuh perhitungan biaya di Usage dan 22.6-d. **ADR pendek dan titik BERHENTI sebelum kode.** |
| 22.2-d | Menampilkan lencana "Free tier" dan "Local" (K-V4). | — |
| 22.3-b | Blok aturan adalah salinan teks Ponytail pada SHA `96608e078b2d`, bukan tulisan sendiri. Tambah atribusi MIT di `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`. | Teks berubah di hulu; versi dikunci pada SHA. |
| 22.3-c | Dikerjakan; blok gaya adalah salinan teks Caveman pada SHA `9b243662ff98`. Tambah `NOTICE` dan atribusi Apache-2.0. Gerbang 10% tetap: di bawah itu level Terse tidak dirilis. Answer length menjadi empat nilai. | Sama. |
| 22.5-a | Sesuai §3 (opsi anjuran). | — |
| 22.5-b | Dikerjakan setelah 22.5-a, memakai login ChatGPT milik Codex CLI. ADR 22.5-0 wajib membaca ulang kebijakan OpenAI pada hari itu dan mencatat bahwa pemakaian paket langganan untuk otomasi adalah pilihan pemilik dengan risiko kebijakan lebih tinggi daripada kunci API. | Syarat layanan OpenAI; akun langganan pemilik. |
| 22.6-d | Tanda terlampaui adalah banner di atas composer, jadi menyentuh berkas composer: dikerjakan setelah 14c dan tidak paralel dengan irisan lain yang menyentuh composer. | — |
| 22.6-e | Penyedia cadangan Brave Search API; harga dan paket gratis dibaca saat sub-fase dimulai. | — |
| K-10 | Bukan sub-fase: pemilik membuka Settings > Usage (bagian kompresi) dan memutuskan `on` atau `off`. Sesi tidak membaca database aplikasi dari skrip. | — |

Urutan setelah jawaban: 22.0 boleh mulai sekarang. Sisanya setelah 14c: 1.12.0 = 22.1 (a, b), 22.2 (a–e), 22.3 (a–c), 22.6-a/-b/-d; 1.13.0 = 22.4, 22.5 (a, b, c), 22.6-c/-e/-f.
