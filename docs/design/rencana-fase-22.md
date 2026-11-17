# Rencana Fase 22: adopsi rujukan

Status: **rencana utuh, disusun 2026-11-17 setelah pemilik menjawab semua keputusan dan menyetujui mockup. Belum ada implementasi.** Dokumen ini adalah satu-satunya sumber pelaksanaan Fase 22. Bila berbeda dengan [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md), dokumen ini yang berlaku; dokumen itu tinggal sebagai catatan asal-usul keputusan.

Bahan:
- Temuan: [audit-rujukan-eksternal.md](audit-rujukan-eksternal.md) (ID `S1`, `C3-b`, dst.) dan [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md) (ID `M-38`, dst.).
- Keputusan pemilik: tabel §2 di bawah (asal: rencana-adopsi-rujukan.md §6).
- UI: [mockup-fase-22.html](mockup-fase-22.html), disetujui pemilik 2026-11-17. **Mockup adalah sumber kebenaran** untuk tata letak, teks, dan keadaan. Bila mockup diam atau bertentangan dengan `apple-design.md`, sesi berhenti dan bertanya.

`docs/PLAN.md` belum diubah; baris Fase 22 ditambahkan oleh sub-fase 22.0.

## 1. Tujuan dan batas

Fase 22 menutup dua celah keamanan yang ditemukan audit (memori tersimpan otomatis dari sumber luar; token Claude dipakai bersama), mempermudah penambahan provider, memberi kontrol gaya jawaban, dan menambah enam butir kecil dari inventaris fitur. Lapisan: Kemampuan. Dua rilis: **1.12.0** dan **1.13.0**.

Tidak termasuk (alasan di dokumen bahan): login langganan sebagai provider, endpoint `/v1`, adapter provider baru, aplikasi seluler asli, identitas Ed25519 per perangkat, ACP/PTY, adu hasil agent (tetap 15.12-g), proxy kompresi, platform pesan baru, perbaikan otomatis oleh diagnostik, membunuh tugas berjalan lewat henti darurat, batas belanja per provider.

## 2. Keputusan pemilik yang mengikat

| ID | Keputusan |
|---|---|
| K-1 | Fase 22 setelah 14c (1.11.0). Hanya 22.0 yang boleh mulai sekarang. |
| K-2 | Giliran "bersumber luar" = web, browser, lampiran, `read_file` di luar folder kerja. **MCP dan `coding_agent` tidak termasuk.** |
| K-3 | Tidak ada mode belajar "tinjau dulu". |
| K-4 | Works berhenti menyimpan token Claude; CLI memakai login-nya sendiri. |
| K-5 | Codex CLI ditambahkan, memakai login ChatGPT milik CLI. |
| K-6 | Coding rules memakai **salinan teks Ponytail** (MIT), mati bawaan, level Off/Lite/Full/Ultra. |
| K-7 | Level Terse memakai **salinan teks Caveman** (Apache-2.0); dibatalkan bila hemat token keluaran < 10% terhadap Brief. |
| K-8 | Preset provider seluas mungkin, provider lokal di urutan teratas, ditambah katalog model otomatis. |
| K-9 | Model baru tidak otomatis masuk rute peran. |
| K-10 | **Masih terbuka:** pemilik melihat angka kompresi di Settings > Usage lalu memutuskan `on`/`off`. Bukan sub-fase. |
| K-11 | Perangkat lama tetap bisa menyetujui; perangkat baru bawaan boleh menyetujui. |
| K-12 | Web Push: ADR dan spike di HP pemilik dulu. |
| K-13 | OSV tidak terjangkau: pemasangan lanjut dengan peringatan; advisori `MAL-` selalu menolak. |
| K-14 | Henti darurat: jadwal, proactive, webhook, belajar latar, pesan masuk kanal. Tugas berjalan tidak dibunuh. |
| K-15 | Diagnostik hanya-baca, dijalankan manual. |
| K-16 | Web search cadangan: Brave Search API. |
| K-17 | Batas bulanan: notifikasi pada 80% dan 100%; pada 100% pemicu otomatis berhenti, chat tetap jalan. |
| K-18 | 22.6-a, -b, -d di 1.12.0; 22.6-c, -e, -f di 1.13.0. |
| K-19 | Katalog model dari OpenRouter dan models.dev. |
| K-V1 | Sheet tiga langkah; form lama di balik "Advanced…". |
| K-V2, K-V2b | Answer length di pane Chat (segmented, empat nilai); Coding rules di pane Coding agents. |
| K-V3 | Satu baris per perangkat: `Switch` Can approve, lencana Notifications, menu ⋯ Revoke. |
| K-V4 | Lencana "Local" dan "Free tier". |
| K-V5 | `Switch` Pause automations di puncak pane Automations dan di menu tray. **Health checks adalah kartu di pane Diagnostics yang sudah ada** (koreksi yang disetujui lewat mockup). |
| K-V6 | Banner di atas composer saat batas terlampaui. |
| Mockup | Izin perangkat baru diatur dari desktop (sakelar "New devices can approve actions"), bukan dari HP. Kartu Model catalog hanya punya Refresh manual sampai ADR 22.2-e0 memutuskan lain. |

## 3. Aturan kerja

Mengikuti `CLAUDE.md` dan §0 `docs/PLAN.md`. Yang khusus fase ini:

- Satu irisan = satu worktree = satu cabang `fase-22-<irisan>-<slug>` = satu PR. Sesi berhenti di PR; merge hanya dengan izin pemilik per PR dan CI hijau.
- Brief tiap sesi menyalin baris irisannya dari §5, menyebut dokumen ini, bagian mockup yang relevan, dan aturan graphify/zvec dari `CLAUDE.md`.
- Tiap irisan dibuka dengan **audit mini** (≤ 30 menit, hanya baca): memastikan nama berkas dan fungsi di kolom Berkas masih benar pada `main` saat itu. Nama berkas di sini diambil pada HEAD `477c0327`; 14c akan mengubah sebagian. Bila berbeda jauh, sesi berhenti dan melapor.
- Uji: bertahap ringan. Backend lewat `run_offline_tests.py` per berkas test yang disentuh; UI lewat vitest per folder (`maxWorkers=2`); suite penuh di CI. Irisan UI diuji di Electron nyata, terang dan gelap, lebar 720/1280/1920, semua keadaan yang ada di mockup. Paling banyak tiga uji Electron bersamaan.
- Skrip tidak pernah menyentuh database aplikasi; uji memakai `WORKS_DATA_DIR` sementara.
- UI: token dan komponen bersama saja, teks Inggris sentence case, satu tombol primary per pane, teks tampil dibuat klien dari `kind`/`code` (K6). Kasus baru dicatat di `apple-design.md` §11 oleh irisan yang membuatnya.
- Fitur berisiko mati bawaan. Irisan keamanan (bertanda 🔒) diaudit dengan skill yang disebut sebelum PR dibuka.
- Migrasi: nomor kosong berikutnya saat dokumen ini ditulis adalah `0076`; nomor pasti diambil saat irisan dimulai.
- Model sesi: lihat kolom Sesi. "S-m" = Sonnet medium, "S-h" = Sonnet high, "H-m" = Haiku medium.

## 4. Urutan

Gelombang berikutnya baru dibuka setelah semua PR gelombang sebelumnya di-merge dan pemilik memberi aba-aba. Irisan dalam satu gelombang tidak menyentuh berkas yang sama.

| Gelombang | Irisan | Catatan |
|---|---|---|
| G0 (sekarang) | 22.0 | Hanya dokumen |
| **menunggu 14c dirilis (1.11.0)** | | |
| G1 | 22.1-a 🔒 · 22.2-a · 22.2-e0 (ADR) · 22.3-a · 22.6-a 🔒 · 22.6-b 🔒 | 22.2-e0 berhenti menunggu pemilik |
| G2 | 22.1-b 🔒 · 22.2-b · 22.3-b · 22.6-d | 22.6-d setelah 22.6-b (berkas pemicu sama) |
| G3 | 22.2-c · 22.3-c | 22.3-c setelah 22.3-b (`prompt_modules.py`) |
| G4 | 22.2-d · 22.2-e | 22.2-e hanya bila ADR disetujui |
| R1 | Rilis **1.12.0** | Prosedur rilis di PLAN |
| G5 | 22.4-0 (ADR + spike) · 22.5-0 (ADR) · 22.6-c · 22.6-e · 22.6-f | Dua ADR berhenti menunggu pemilik |
| G6 | 22.4-a 🔒 · 22.5-a 🔒 | |
| G7 | 22.4-b 🔒 · 22.5-b 🔒 | |
| G8 | 22.4-c · 22.5-c (audit) | |
| R2 | Rilis **1.13.0** | |

Berkas yang dipakai lebih dari satu irisan (alasan urutan): `scheduler.py`, `proactive.py`, `webhooks.py` (22.6-b lalu 22.6-d); `provider_admin.py`, `routers/providers.py` (22.2-a, -b, -c, -e berurutan); `prompt_modules.py` (22.3-b lalu -c); `external_agents.py`, `tools_coding_agent.py`, `external-agents-section.tsx` (22.3-b, 22.5-a, 22.5-b berurutan); `remote-section.tsx`, `store/remote.py` (22.4-a, -b, -c berurutan); `notifier.py` (22.6-d lalu 22.4-b).

## 5. Sub-fase

Path backend tanpa awalan berada di `services/agent/`; path UI tanpa awalan berada di `apps/ui/src/`.

### 22.0 Perbaikan dokumen status (sekarang)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.0 | Baris Fase 15 di tabel fase PLAN ditulis selesai (rujuk §8). Baris baru Fase 22 menunjuk dokumen ini. Tiap baris 1–16 `parity.md` bertanda selesai dengan sub-fase penutupnya. Bagian "Status migrasi" `providers.md` disamakan dengan `provider_router._build`. | `docs/PLAN.md`, `docs/design/parity.md`, `services/agent/docs/providers.md` | Tiga dokumen sesuai kode; tidak ada perubahan lain | `test_docs_sync.py` | H-m |

Titik berhenti: PR dibuka.

### 22.1 Memori: gerbang asal dan pola anti-racun 🔒

Menutup temuan S2. Audit: `securitymaxxing:diff` + `securitymaxxing:llm`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.1-a | **Gerbang asal.** `learning.review_after_turn` menerima `trace` yang sudah ada. Bila giliran memanggil tool di satu konstanta `UNTRUSTED_SOURCE_TOOLS` (`web_search`, `web_extract`, tool browser, `view_image` atas lampiran, `read_file` di luar folder kerja), usulan memori masuk `pending` dengan `reason = untrusted_source` dan `source_kind` (`web`/`browser`/`attachment`/`outside_file`). Ekstraksi saat flush kompaksi mengikuti aturan yang sama. Kartu "Waiting for you" menampilkan alasannya dari `source_kind`. | `learning.py`, `learning_turn.py`, `routers/learning.py`, `components/settings/learning-card.tsx`, `docs/security-model.md`, `docs/memory.md` | Giliran dengan `web_search` di `trace` tidak menambah baris `agent_memories`; usulannya `pending`. Giliran bersih tetap simpan otomatis. `security-model.md` mencatat MCP dan `coding_agent` sebagai risiko yang diterima pemilik (K-2). | `test_learning_pipeline_21_5.py`: trace bersih; satu kasus per tool di konstanta; MCP dan `coding_agent` tetap simpan otomatis; flush kompaksi. `learning-card.test.tsx` | S-h |
| 22.1-b | **Pola tambahan** di `injection_scan.py`, ditulis sendiri dari kategori: eksfiltrasi rahasia, pengalihan peran, perintah memanggil tool, URL dengan data tertanam. Tiap pola berbatas panjang. | `injection_scan.py` | Contoh serangan ditolak; vonis korpus skill terpasang dan `AGENTS.md` uji tidak berubah | Berkas test baru (positif dan negatif per pola); pemindai dijalankan pada `fixtures/skills/`, jumlah salah positif ditulis di PR | S-m |

Mockup: Settings › Personal. Titik berhenti: pemilik meninjau jumlah salah positif 22.1-b sebelum merge.

### 22.2 Provider: preset, tambah cepat, katalog model

Tanpa migrasi kecuali 22.2-e memutuskan lain.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.2-a | **Data preset.** `catalog/provider_presets.json` *(baru)*: `id`, `name`, `kind`, `base_url`, `secret_name`, `key_page_url`, `local` (bool), `free_tier` (bool), `group`. Provider lokal dulu (Ollama, LM Studio, llama.cpp server, Jan, vLLM), lalu cloud sebanyak yang `base_url` dan halaman kuncinya terverifikasi dari dokumentasi resmi provider pada hari itu; yang tidak terverifikasi tidak dimasukkan. Loader murni + `GET /api/providers/presets`. Rute tidak masuk daftar putih remote. | `provider_presets.py` *(baru)*, `routers/providers.py`, `catalog/provider_presets.json` *(baru)* | Loader menolak id ganda, `kind` tak dikenal, `base_url` bukan https (kecuali localhost untuk `local`). PR memuat tabel sumber verifikasi tiap preset | Test loader; `test_route_inventory.py`; `test_shipped_manifest.py` | S-m |
| 22.2-b | **Uji sambungan dan daftar model.** `POST /api/providers/probe` (`kind`, `base_url`, nama rahasia atau kunci sementara; kunci boleh kosong untuk lokal) memanggil daftar model provider. Batas waktu 15 detik, tanpa pengalihan, badan dibatasi, kunci tidak dikembalikan atau dicatat. Alamat lokal hanya `localhost`/`127.0.0.1`/`[::1]`; alamat lain wajib publik (pakai penjaga `web_extract`). `check_key` lama memakai fungsi yang sama. | `routers/secrets.py`, `provider_admin.py`, `url_fetch.py` | Kunci salah → `key_rejected`; lokal tidak menjawab → `not_reachable`; provider tanpa daftar model → `no_model_list`, alur tetap bisa lanjut | `test_providers_http.py` dengan transport palsu: 200, 401, 404, batas waktu, respons raksasa, pengalihan, alamat privat non-lokal ditolak | S-h |
| 22.2-c | **Tambah cepat.** `POST /api/providers/quick-add` (preset id atau isian kustom, kunci, model terpilih): satu transaksi yang menyimpan rahasia, membuat provider, mendaftarkan model. **Tidak menyentuh rute peran** (K-9). Gagal di tengah = tidak ada sisa. | `provider_admin.py`, `routers/providers.py` | Setelah satu panggilan, model muncul di pemilih model chat dan tidak di rute mana pun | `test_providers_core.py`: jalur bahagia, rollback, id bentrok; `test_logging_privacy.py` (kunci tidak di respons/log/audit) | S-m |
| 22.2-d | **UI sheet tiga langkah** persis mockup: pilih provider (pencarian, hitungan "N of M", grup "On this computer" lalu "Cloud", lencana Local/Free tier) → sambungkan (kunci + "Get a key", atau alamat untuk lokal; galat inline) → pilih model (yang dianjurkan tercentang, harga, kapabilitas, "No price"). "Advanced…" membuka form lama. Tombol primary pane tetap satu ("Add provider"). | `components/settings/providers-section.tsx`, `provider-quick-add.tsx` *(baru)*, `lib/settings-api.ts`, `apple-design.md` §11 | Menambah Ollama dan Groq tanpa mengetik ID, URL, atau `secret:`; baris baru bertulisan "not used by any role yet" | Vitest tiap langkah, galat probe, batal, Esc; `primary-buttons.test.ts`; uji Electron | S-h |
| 22.2-e0 | **ADR katalog model, BERHENTI.** `docs/ARCHITECTURE.md` bagian baru: syarat pakai endpoint model OpenRouter dan data models.dev (dibaca hari itu, dikutip dengan tanggal), bentuk cache lokal, kapan disegarkan (manual saja atau terjadwal), perilaku luring, apakah snapshot ikut installer dan ukurannya, aturan bila dua sumber memberi harga berbeda, dan pengaruhnya pada angka Usage dan 22.6-d. | `docs/ARCHITECTURE.md` | Pemilik menyetujui ADR | — | S-m |
| 22.2-e | **Katalog model** sesuai ADR. Minimum yang sudah disetujui lewat mockup: kartu "Model catalog" dengan waktu pembaruan terakhir, tombol Refresh, keadaan gagal yang tetap memakai salinan terakhir, dan catatan bahwa harga OpenRouter bukan harga langsung. Harga dan kapabilitas dari katalog mengisi langkah 3 sheet dan harga model yang belum diisi pemilik; harga yang diisi manual tidak ditimpa. | sesuai ADR; setidaknya `model_catalog.py` *(baru)*, `routers/providers.py`, `providers-section.tsx` | Tanpa jaringan, Works tetap jalan dengan salinan terakhir; harga manual menang | Test dengan transport palsu: segar, basi, rusak, raksasa, luring; test bahwa harga manual tidak tertimpa | S-h |

Mockup: Settings › Models & keys (termasuk sheet dan keadaan katalog). Titik berhenti: tabel verifikasi preset ditinjau pemilik sebelum merge 22.2-a; ADR 22.2-e0.

### 22.3 Gaya jawaban dan aturan koding

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.3-a | **Answer length** di pane Chat: segmented control yang membaca dan menulis preferensi `response_length` yang sudah ada. Dirilis dengan tiga nilai (Brief / Standard / Detailed); nilai keempat ditambahkan 22.3-c. Bila nilai berasal dari chat, tampil keterangan "Set from a chat on …". | `components/settings/chat-section.tsx`, `lib/settings-api.ts`; backend hanya bila rute tulis preferensi belum ada | Mengubah kontrol mengubah profil respons giliran berikutnya | `chat-section.test.tsx`; test backend bahwa preferensi eksplisit mengalahkan kebiasaan terpelajar | S-m |
| 22.3-b | **Coding rules.** Pengaturan `coding_rules` = `off` (bawaan) / `lite` / `full` / `ultra`. Teks aturan disalin dari Ponytail `skills/ponytail/SKILL.md` pada SHA `96608e078b2d` ke satu berkas data, tanpa bagian yang khusus Claude Code (hook, perintah slash). Blok ditambahkan ke prompt `coding_agent` dan ke giliran yang memuat tool tulis berkas, di depan batas cache. Atribusi MIT di `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`. Kartu "Coding rules" di pane Coding agents dengan catatan "Rules text from Ponytail (MIT License)". | `coding_rules.py` *(baru)*, `tools_coding_agent.py`, `prompt_modules.py`, `routers/ui_settings.py`, `components/settings/external-agents-section.tsx`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md` | `off` menghasilkan prompt byte-identik dengan sekarang; level lain menambah tepat satu blok; chat biasa tidak menerima blok | `test_prompt_prefix.py`, `test_prompt_cache.py`, `test_coding_agent.py`; Vitest kartu | S-m |
| 22.3-c | **Level Terse.** Nilai keempat `response_length`. Blok gaya disalin dari Caveman `skills/caveman/SKILL.md` pada SHA `9b243662ff98`, tanpa bagian khusus host. Tidak berlaku untuk giliran berisiko tinggi, teks artefak, dan isi yang disimpan (dokumen, memori, pesan keluar). `NOTICE` dan atribusi Apache-2.0. Skrip ukur mencatat token keluaran per level pada ≥ 20 prompt tetap. | `account_memory.py`, `response_profile.py`, `prompt_modules.py`, `chat-section.tsx`, `scripts/manual/` *(skrip ukur)*, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md` | Angka ukur ditulis di PR. **Hemat < 10% terhadap Brief = PR ditutup tanpa merge** | `test_style_eval.py`, `test_quality_gate.py` | S-h |

Mockup: Settings › Chat; Settings › Coding agents (kartu Coding rules). Titik berhenti: pemilik melihat angka ukur 22.3-c sebelum merge.

### 22.4 Remote: izin per perangkat dan push 🔒

Audit: `securitymaxxing:diff` + `securitymaxxing:api`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.4-0 | **ADR + spike, BERHENTI.** Web Push dari backend (kunci VAPID di `secret_store`, tabel `push_subscriptions` terikat `remote_devices.id`), isi notifikasi (judul umum dan jumlah saja), pustaka, PWA minimal tanpa cache data, perilaku iOS/Android. Spike dijalankan pemilik di HP-nya. | `docs/ARCHITECTURE.md`, `scripts/manual/spike_web_push.py` *(tidak dikirim)* | Pemilik menyetujui ADR dan dependensinya, atau memutuskan 22.4-b/-c dibatalkan | — | S-h |
| 22.4-a | **Izin per perangkat.** Kolom `remote_devices.can_approve` (migrasi; baris lama `1`). Pengaturan `new_devices_can_approve` (bawaan nyala) menentukan nilai perangkat baru. Gerbang menolak `POST /api/chat/(ask-user-response\|action-response)` dan `POST /api/tasks/{id}/stop` dari perangkat tanpa izin (403 `device_read_only`). Baris perangkat sesuai mockup; Revoke pindah ke menu ⋯ dengan `ConfirmDialog`. Halaman remote menampilkan keadaan view-only. | `store/remote.py`, `remote_access.py`, migrasi *(baru)*, `components/settings/remote-section.tsx`, halaman remote | Perangkat view-only bisa membaca dan mengirim pesan, tidak bisa menyetujui; izin hanya bisa diubah dari desktop | `test_remote_access.py`: matriks rute × izin, perangkat tidak bisa mengubah izinnya sendiri; `test_migration_upgrade.py`; Vitest; uji Electron | S-h |
| 22.4-b | **Backend push** (bila ADR disetujui). `POST/DELETE /api/remote/push-subscription` dari perangkat berpasangan; pengirim menempel pada `notifier` untuk `waiting` dan `done` latar dengan `dedupe_key`; langganan mati dihapus; perangkat dicabut = langganan dihapus. | `push_web.py` *(baru)*, `notifier.py`, `routers/remote.py`, `store/remote.py`, migrasi *(baru)* | Kartu menunggu memicu satu push per perangkat; payload tanpa isi tool | Layanan push palsu: kirim, dedupe saat restart, 410, perangkat dicabut, payload hanya field yang diizinkan | S-h |
| 22.4-c | **PWA + UI.** Manifest, service worker yang hanya menangani `push` dan `notificationclick`, kartu notifikasi di halaman remote (belum nyala, nyala, diblokir, iPhone belum dipasang), lencana Notifications di baris perangkat. | `apps/ui/public/` *(baru)*, halaman remote, `remote-section.tsx`, `remote_access.py` (CSP) | Uji pemilik di HP: pasang, terima push, ketuk membuka percakapan | Vitest; `test_remote_access.py` (CSP); uji perangkat nyata oleh pemilik | S-h |

Mockup: Settings › Remote; tab Web-remote (HP). Titik berhenti: ADR 22.4-0; tinjauan keamanan pemilik sebelum merge 22.4-b; uji perangkat nyata sebelum rilis.

### 22.5 Agent eksternal: autentikasi dan Codex 🔒

Mengubah keputusan 15.12. Audit: `code-review` + `securitymaxxing:diff` + `injection` + `llm`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.5-0 | **ADR, BERHENTI.** Membaca ulang kebijakan Anthropic dan OpenAI pada hari itu. Harus menjawab: (1) cara `detect()` mengetahui CLI sudah masuk; (2) **bagaimana penilai supervisor mengautentikasi setelah token tidak disimpan**: penilai berjalan di citra Docker, dan apakah login CLI di host terjangkau dari sana belum diverifikasi; (3) catatan bahwa login ChatGPT untuk otomasi adalah pilihan pemilik dengan risiko kebijakan lebih tinggi daripada kunci API. | `docs/ARCHITECTURE.md` | Pemilik menyetujui, termasuk jawaban butir (2) | — | S-h |
| 22.5-a | **Claude tanpa token tersimpan.** `claude` dijalankan dengan login miliknya (lingkungan anak = `executor.minimal_env` + variabel profil yang dibutuhkan CLI, tanpa `ANTHROPIC_API_KEY`). Baris "Sign-in" menggantikan "Subscription token". Baris "Saved subscription token" dengan "Remove token…" (`ConfirmDialog`) tampil selama rahasia lama masih ada. Penilai supervisor mengikuti ADR. | `external_agents.py`, `supervisor/judge_runner.py`, `routers/external_agents.py`, `components/settings/external-agents-section.tsx` | Setelah token dihapus, tidak ada token langganan di `secrets`; run dan penilai tetap jalan | `test_external_agents.py`: env anak tanpa kunci dan token Works; belum masuk → pesan jelas; `test_supervisor_judge.py` | S-h |
| 22.5-b | **Adapter Codex.** `AGENTS = ("claude", "codex")`; `codex exec` headless di worktree, sandbox tulis-workspace, tanpa persetujuan interaktif, prompt lewat stdin. Kartu izin menyebut agent, akun yang ditagih, folder, dan batas. Batas tetap satu agent eksternal bersamaan. Kartu "Codex" di pane. | `external_agents.py`, `tools_coding_agent.py`, `store/agent_runs.py`, `external-agents-section.tsx`, kartu izin | Tugas yang sama bisa dititipkan ke salah satu agent; diff kembali lewat kartu yang sama | `test_external_agents.py` (agent palsu kedua), `test_coding_agent.py`; uji live oleh pemilik | S-h |
| 22.5-c | **Audit sub-fase** dan dokumen `tools-and-permissions.md`, kasus `uji-kapabilitas.md`. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

Mockup: Settings › Coding agents; tab Chat › "Izin agent eksternal". Titik berhenti: ADR 22.5-0; uji live pemilik.

### 22.6 Butir kecil dari inventaris

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.6-a 🔒 | **Cek advisori paket (M-38).** Sebelum server MCP `npx`/`uvx` atau item katalog berpaket dipasang, tanya OSV untuk `paket@versi` yang sudah dipin. `MAL-` menolak; advisori lain tampil di kartu izin; OSV tidak terjangkau = lanjut dengan keterangan "Not checked" (K-13). Hanya nama, versi, ekosistem yang dikirim. Hasil di-cache per `paket@versi`. Selalu tercatat di `audit_log`. | `osv_check.py` *(baru)*, `mcp_pin.py`, `plugin_store.py`, `url_fetch.py`, kartu izin pasang | Empat keadaan mockup muncul; tidak ada panggilan jaringan untuk server tanpa `npx`/`uvx` | Transport palsu: bersih, `MAL-`, advisori biasa, batas waktu, rusak, raksasa; `test_logging_privacy.py`. Audit `securitymaxxing:deps` + `diff` | S-h |
| 22.6-b 🔒 | **Henti darurat (M-80).** Pengaturan `automation_paused`. Saat nyala: jadwal jatuh tempo tidak jalan dan mengikuti `catch_up` setelah dilanjutkan; proactive dan belajar latar diam; webhook menjawab 503 `paused`; Telegram dan WhatsApp menjawab "Works is paused. Send /resume to continue."; **email tidak dibalas otomatis** dan diproses setelah dilanjutkan. `/pause` dan `/resume` hanya dari pengirim di allowlist. Sakelar di puncak pane Automations dan butir bercentang di menu tray. | `store/app_settings.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `learning_turn.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`, `routers/ui_settings.py`, `apps/desktop/src/main.mjs`, `apps/desktop/src/app-commands.json`, `components/settings/automations-section.tsx` | Jeda dan lanjut tanpa restart; tugas berjalan tidak terpengaruh; keadaan sama di Settings, tray, dan kanal | `test_scheduler*.py`, test webhook, test gateway (pengirim tak dikenal diabaikan), Vitest; uji Electron termasuk tray. Audit `securitymaxxing:diff` | S-h |
| 22.6-c | **Health checks (M-82).** `GET /api/diagnostics` menjalankan pemeriksaan hanya-baca: kunci provider (lewat `probe`), rute peran, Docker, Tailscale serve, kanal, pin MCP, `PRAGMA quick_check` pada sambungan baca, umur cadangan, ruang disk. Hasil `{id, status, code, data}`; teks dibuat klien. Kartu "Health checks" di pane Diagnostics: belum dijalankan, berjalan, hasil terurut gagal dulu, tautan ke pane terkait. Tanpa perbaikan otomatis. Rute tidak masuk daftar putih remote. | `diagnostics.py` *(baru)*, `routers/health.py`, `components/settings/diagnostics-section.tsx` | Tiap pemeriksaan punya batas waktu sendiri; satu yang macet tidak menahan yang lain; tidak ada rahasia di respons | Test per pemeriksaan (ok, warn, fail, batas waktu); `test_route_inventory.py`; `diagnostics-section.test.tsx`; uji Electron | S-m |
| 22.6-d | **Batas belanja ditegakkan (M-102).** `max_usd_per_month` berakibat: notifikasi satu kali pada 80% dan 100% (per bulan); pada 100% jadwal, proactive, webhook, dan tugas latar tidak memulai giliran (`budget_exceeded`); chat yang diketik tetap jalan. Banner di atas composer dengan "Raise limit…" yang membuka Usage & budget. Teks pane Usage dan keterangan baris "Per month" sesuai mockup. Komentar "belum ditegakkan" dihapus. | `budget_guard.py` *(baru)*, `routers/budget.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `background.py`, `notifier.py`, `components/settings/usage-section.tsx`, dock chat (`ChatDock`) | Menaikkan atau mengosongkan batas langsung memulihkan; banner mengikuti K1 (maksimal satu strip di dock) | Test `budget_guard` (di bawah, tepat, di atas; pergantian bulan UTC; `null` dan 0; notifikasi tidak berulang); test tiap pemicu; Vitest; uji Electron | S-h |
| 22.6-e | **Web search cadangan (M-30).** Brave Search API di belakang antarmuka yang sama; dipakai hanya bila Tavily gagal karena kuota, kunci, atau batas waktu. Kunci di `secret_store`, baris "Brave Search" di API keys dengan pemeriksaan kunci. Baris aktivitas menyebut penyedia saat cadangan dipakai. Syarat layanan dan harga Brave dibaca saat irisan dimulai dan ditulis di PR. | `tools_web_search.py`, `routers/secrets.py`, `components/settings/keys-section.tsx`, `lib/tool-descriptions.ts` | Dengan kunci Tavily dikosongkan, `web_search` tetap menjawab; bentuk hasil ke model tidak berubah | Transport palsu: Tavily 429 → cadangan; keduanya gagal → galat jelas; hasil bernormal sama | S-m |
| 22.6-f | **Skill riset mendalam (M-45).** Satu skill tulisan sendiri: pecah pertanyaan, cari dan baca dengan `web_search`/`web_extract`, tiap temuan membawa sumber, bagian "belum terjawab" eksplisit, jumlah pencarian berbatas, memakai subagen bila tersedia. | skill baru di jalur skill bawaan (dipastikan di audit mini) | Lulus gerbang katalog; contoh jawaban memuat sumber per temuan | Gerbang `catalog_verify`; satu kasus `uji-kapabilitas.md` oleh pemilik | S-m |

Mockup: Settings › Automations, Usage & budget, Diagnostics, Models & keys (API keys); tab Chat (banner, cek advisori, web search cadangan); tab Tray dan notifikasi; tab Telegram / WhatsApp. Titik berhenti: 22.6-a dan 22.6-b ditinjau pemilik sebelum merge.

## 6. Yang masih menunggu pemilik

| Kapan | Apa |
|---|---|
| Kapan saja | K-10: nasib kompresi 15.10 setelah melihat angka di Settings > Usage |
| Sekarang | Aba-aba memulai 22.0 |
| G1 | Persetujuan ADR 22.2-e0 (katalog model) |
| G2 | Tinjauan salah positif 22.1-b; tabel verifikasi preset 22.2-a |
| G3 | Angka ukur 22.3-c (gerbang 10%) |
| G5 | ADR 22.4-0 beserta spike di HP; ADR 22.5-0 (termasuk autentikasi penilai) |
| G7–G8 | Tinjauan keamanan 22.4-b; uji HP 22.4-c; uji live Codex 22.5-b |
| Tiap PR | Izin merge |

## 7. Risiko yang diterima dan asumsi

- **K-2:** teks dari server MCP dan dari keluaran `coding_agent` masih bisa tersimpan otomatis sebagai memori. Temuan S2 tertutup sebagian.
- **K-5:** pemakaian paket ChatGPT lewat Codex CLI untuk alur terprogram berisiko kebijakan lebih tinggi daripada kunci API.
- **K-6, K-7:** teks pihak ketiga dikunci pada SHA; pembaruan hulu tidak diikuti otomatis.
- **K-19:** dua sumber data pihak ketiga; syarat pakainya belum diverifikasi (tugas ADR 22.2-e0).
- **Belum terverifikasi:** cara penilai supervisor mengautentikasi tanpa token tersimpan (22.5-0); harga dan paket Brave Search (22.6-e); `base_url` tiap preset (22.2-a); dukungan push di HP pemilik (22.4-0).
- **Asumsi saya, bukan keputusan pemilik:** email tidak dibalas otomatis saat dijeda (22.6-b), untuk menghindari balasan berantai. Bila pemilik ingin lain, ubah sebelum 22.6-b dimulai.
- Nama berkas diambil sebelum 14c; audit mini tiap irisan memperbaikinya.

## 8. Cadangan (tidak dijadwalkan)

M-07 tingkat penalaran per percakapan · M-26 rincian konteks · M-35 arsip skill tak terpakai · M-43 transkripsi berkas audio · M-53 skill disiplin kerja di katalog · M-73 melanjutkan percakapan desktop dari kanal · M-87 templat jadwal · M-91 Search Ctrl+K menjalankan perintah. Rincian di [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md).
