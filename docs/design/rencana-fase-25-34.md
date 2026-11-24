# Rencana induk Fase 25–34: sisa Fase 22/22S/23/23W/23X/23M/23R/24 disusun ulang + adopsi tujuh dokumen 2026-11-24

Status: **disetujui pemilik 2026-11-24** (arah rencana, keputusan KB-1..KB-9, dan mockup [mockup-fase-25-34.html](mockup-fase-25-34.html)). Dokumen ini **menggantikan** urutan dan penomoran di [rencana-fase-22.md](rencana-fase-22.md) (§4, §5 untuk irisan yang belum merge) dan [rencana-fase-24-kanal-grup.md](rencana-fase-24-kanal-grup.md). Kedua dokumen lama tetap ada sebagai jejak keputusan; bila berbeda, dokumen ini yang berlaku.

Isi irisan lama **disalin apa adanya** dari dokumen asal (kolom Irisan menyebut nomor asal). Rujukan `apple-design.md` di baris yang disalin dibaca sebagai [works-design.md](works-design.md) (acuan desain Works, menggantikan apple-design sejak 2026-11-24; §11 lama = Lampiran A §11). Path backend tanpa awalan berada di `services/agent/`; path UI tanpa awalan berada di `apps/ui/src/`.

Bahan tujuh dokumen (Downloads pemilik, 2026-11-24): D1 key pool Gemini, D2 kirim berkas ke WhatsApp/Telegram, D3 delegasi worktree CLI, D4 Popular MCPs, D5 menu `/` composer, D6 riset Antigravity, D7 riset Grok Bot. Ringkasan audit di §1.

## 1. Tujuan dan batas

Menyelesaikan semua irisan yang belum merge dari Fase 22, 22S, 23, 23W, 23X, 23M, 23R, dan 24, ditambah delta dari tujuh dokumen, tanpa pekerjaan ganda, berurutan dari dasar ke permukaan, dalam irisan kecil yang mudah dikerjakan, diaudit, dan dites. Tiap fase adalah satu rilis tematik dengan urutan backend → kanal → UI → audit (KB-9).

| # | Dokumen | Sudah ada di Works | Delta yang diambil | Irisan baru |
|---|---|---|---|---|
| D1 | Key pool Gemini | `key_pool.py` 15.3-e: priority + round_robin, cooldown 429, nonaktif 401/402, `POST /keys/reset`, `public_keys()`, fallback peran | Batas 7 → 50 kunci per provider, impor banyak kunci, metrik per kunci, daftar status + hitung mundur | 25.6, 25.9 |
| D2 | Kirim berkas WA/TG | `send_message(file_path)` untuk Telegram (15.6-c), selalu kartu; WA hanya teks (`tools_send.py`) | WA kirim berkas, batas 50 MB, berkas di luar folder kerja lewat kartu, tombol cepat, pilihan bernomor | 33.1, 33.2, 33.3 |
| D3 | Delegasi worktree | 23W (disetujui 2026-11-20), `worktrees.py`, `agent_runs` | Pemilih model pekerja di kartu `start_session`, saran model anak ≤ induk, merge lokal + bersihkan worktree | 31.0 (tambahan), 31.2 (tambahan), 31.5 |
| D4 | Popular MCPs | Katalog terkurasi Fase 19, `plugins-section.tsx`, OSV 22.6-a | Grid kartu + tampilan 3/5/1 | 30.3 |
| D5 | Menu `/` | `chat-composer.tsx` (filter, panah, Enter, perintah plugin 15.8-f, `/btw`) | Ikon per jenis, urutan Aksi → Fitur Works → Skill, pil perintah | 30.1, 30.2 |
| D6 | Antigravity | Subagen, mode Manual/Plan/Auto, aturan izin + izin sesi, sandbox, hooks | A1 Always allow / Edit rule, A7 audit hooks | 26.1, 26.2, 26.4 |
| D7 | Grok Bot | Kartu izin, skill, automations, vault, MCP | A1, A2 kartu rahasia | 26.3, 26.5 |

Tidak termasuk: semua yang tercantum "Tidak termasuk" di rencana-fase-22.md §1 dan rencana-fase-24-kanal-grup.md §1; A3–A6 dan A8 (ke Cadangan §9).

## 2. Keputusan

Keputusan pemilik 2026-11-24 (KB = keputusan baru):

| ID | Keputusan |
|---|---|
| KB-1 | D1: ambil delta saja, batas **50 kunci per provider**. Risiko ketentuan Google (banyak kunci gratis lintas akun) dicatat di §8 |
| KB-2 | D2: berkas ke kanal **selalu lewat kartu izin**, juga di mode Auto (sejalan 15.6-c dan KG-6) |
| KB-3 | D2: sumber berkas **seluruh disk kecuali rahasia** (`.env*`, `.ssh`, berkas kunci dan sertifikat, folder sistem Windows dan Program Files), lewat kartu dengan peringatan bila di luar folder kerja. Risiko eksfiltrasi lewat injeksi prompt diterima pemilik (§8). Lampiran `group_send` (Fase 34) tetap mengikuti KG-7 (hanya folder yang diizinkan) |
| KB-4 | D3 dilebur ke ADR sesi worktree (31.0), bukan fase baru |
| KB-5 | D4: logo resmi hanya bila sumber dan izinnya tercatat di `docs/PROVENANCE.md`; selain itu monogram. 5 kolom jatuh ke 3 di bawah 900 px |
| KB-6 | D5: bagian Fitur berisi fitur Works yang ada (daftar final dipastikan audit mini 30.1), skill terpasang di bawahnya, pil perintah di composer |
| KB-7 | Adopsi A1 (Always allow / Edit rule di kartu izin), A2 (kartu rahasia: nilai langsung ke `secret_store`, tidak lewat model atau transkrip), A7 (audit: hook tidak boleh mengubah argumen tool diam-diam). A3–A6, A8 ke Cadangan |
| KB-8 | Tulis ulang total dengan **nomor baru** dan tabel peta lama → baru (§7). Nama keputusan lama (K-, KT-, KI-, KU-, K-V, KL-, KD-, KS-, KX-, KM-, KR-, KG-) tetap |
| KB-9 | Lapisan per rilis tematik: tiap fase berurutan backend → kanal → UI → audit; fase diurut menurut ketergantungan |
| KB-10 | Acuan desain UI: [works-design.md](works-design.md) (disetujui 2026-11-24, PR 750); `apple-design.md` dipensiunkan lewat irisan 25.0. Composer radius 16 px |

Keputusan lama yang tetap mengikat: rencana-fase-22.md §2 (K-1..K-25, KT-, KI-, KU-, K-V) dan keputusan di bagian §5-nya (KL-, KD-, KS-, KX-, KM-, KR-); rencana-fase-24-kanal-grup.md §3 (KG-1..KG-7) dan asumsi §4. Tabel keputusan per bagian disalin di §5 pada fase terkait.

Pilihan visual pemilik untuk mockup 25–34 tercatat di [status/fase-25-rencana-induk.md](../status/fase-25-rencana-induk.md).

## 3. Aturan kerja

Disalin dari rencana-fase-22.md §3 tanpa ubah isi, dengan tiga penyesuaian: cabang memakai `fase-<NN>-<M>-<slug>` (mis. `fase-25-6-key-pool`); kasus UI baru dicatat di `works-design.md` Lampiran A §11 (bukan `apple-design.md` §11); checklist review UI memakai `works-design.md` §13.

> Mengikuti `CLAUDE.md` dan §0 `docs/PLAN.md`. Yang khusus fase ini:
>
> - Satu irisan = satu worktree = satu cabang `fase-22-<irisan>-<slug>` = satu PR. Sesi berhenti di PR; merge hanya dengan izin pemilik per PR dan CI hijau.
> - Brief tiap sesi menyalin baris irisannya dari §5, menyebut dokumen ini, bagian mockup yang relevan, dan aturan graphify/zvec dari `CLAUDE.md`.
> - Tiap irisan dibuka dengan **audit mini** (≤ 30 menit, hanya baca): memastikan nama berkas dan fungsi di kolom Berkas masih benar pada `main` saat itu. Nama berkas di sini diambil pada HEAD `477c0327`; 14c akan mengubah sebagian. Bila berbeda jauh, sesi berhenti dan melapor.
> - Uji: bertahap ringan. Backend lewat `run_offline_tests.py` per berkas test yang disentuh; UI lewat vitest per folder (`maxWorkers=2`); suite penuh di CI. Irisan UI diuji di Electron nyata, terang dan gelap, lebar 720/1280/1920, semua keadaan yang ada di mockup. Paling banyak tiga uji Electron bersamaan.
> - Skrip tidak pernah menyentuh database aplikasi; uji memakai `WORKS_DATA_DIR` sementara.
> - UI: token dan komponen bersama saja, teks Inggris sentence case, satu tombol primary per pane, teks tampil dibuat klien dari `kind`/`code` (K6). Kasus baru dicatat di `apple-design.md` §11 oleh irisan yang membuatnya.
> - Fitur berisiko mati bawaan. Irisan keamanan (bertanda 🔒) diaudit dengan skill yang disebut sebelum PR dibuka.
> - Migrasi: nomor kosong berikutnya saat dokumen ini ditulis adalah `0076`; nomor pasti diambil saat irisan dimulai.
> - **Teks UI baru di semua irisan** (Fase 22, 22U, 23) sudah mengikuti keputusan teks: agen disebut "Works" (KT-1); tanggal lewat pembantu `formatWhen()` dari U-0, tidak `toLocaleString()` tanpa locale; "…" bukan "..."; sentence case; istilah ramah dari kamus berikut (KU-1):
>
>   | Hindari di layar pengguna | Pakai |
>   |---|---|
>   | MCP server | Connector |
>   | Compact | Shorten history |
>   | Fork | Branch from here |
>   | Tool hooks | Scripts around tools |
>   | Webhook | Start from another app |
>   | Manifest folder | Your own catalog folder |
>   | id tool (`web_search`, `run_shell`) | nama ramah dari `lib/tool-descriptions.ts` ("Search the web", "Run a command"); id hanya di rincian |
>   | regex mentah di kartu izin | kalimat ("Always allow `npm run build` for this job") |
>
>   Istilah di Developer mode dan pane "Advanced" boleh tetap teknis.
> - **Form dan daftar (KU-1):** form tambah tertutup sampai tombolnya ditekan; baris daftar paling banyak dua tombol, sisanya di menu ⋯ baris; rincian teknis di bagian "Advanced" terlipat (KU-2).
> - Model sesi: lihat kolom Sesi. "S-m" = Sonnet medium, "S-h" = Sonnet high, "H-m" = Haiku medium.

## 4. Urutan gelombang

Gelombang berikutnya dibuka setelah semua PR gelombang sebelumnya merge dan pemilik memberi aba-aba. Irisan dalam satu gelombang (∥) tidak menyentuh berkas yang sama. ⏸ = BERHENTI menunggu pemilik. 🔒 = tinjauan keamanan pemilik sebelum merge.

| Fase · rilis | Gelombang |
|---|---|
| 25 · 1.12.0 | 25.0 ∥ 25.1 ∥ 25.7 → 25.2 🔒 → 25.3 ⏸ → 25.4 → 25.5 🔒 → 25.6 → 25.8 → 25.9 ∥ 25.10 → 25.11 |
| 26 · 1.13.0 (1) | 26.1 🔒 → 26.2 🔒 ∥ 26.3 🔒 → 26.4 ∥ 26.5 → 26.6 |
| 27 · 1.13.0 (2) | 27.0 ⏸ ∥ 27.4 ∥ 27.5 ∥ 27.6 → 27.1 🔒 → 27.2 🔒 → 27.3 → 27.7 (sendirian) → 27.8 |
| 28 · 1.13.1 | 28.0 ⏸ → 28.1 🔒 → 28.2 🔒 ∥ 28.3 → 28.4 → 28.5 |
| 29 · 1.14.0 | 29.0 ⏸ → 29.1 → 29.2 → 29.3 🔒 → 29.4 🔒 → 29.5 🔒 → 29.6 🔒 ∥ 29.9 🔒 → 29.7 🔒 → 29.8 🔒 → 29.10 🔒 → 29.11 → 29.12 |
| 30 · 1.14.1 | 30.1 → 30.2 ∥ 30.3 → 30.4 |
| 31 · 1.15.0 | 31.0 ⏸ → 31.1 🔒 → 31.2 🔒 → 31.3 🔒 ∥ 31.6 → 31.4 🔒 ∥ 31.7 → 31.5 🔒 → 31.8 |
| 32 · 1.16.0 | 32.0 ⏸ → 32.1 🔒 → 32.2 ∥ 32.3 (`registry.py` berurutan) → 32.4 → 32.5 → 32.6 |
| 33 · 1.17.0 | 33.0 ⏸ → 33.1 🔒 → 33.2 🔒 → 33.3 → 33.4 🔒 ∥ 33.5 🔒 → 33.6 🔒 → 33.7 |
| 34 · 1.18.0 | 34.0 ⏸ → 34.1 ⏸ → 34.2 🔒 ∥ 34.3 🔒 → 34.4 🔒 → 34.5 ∥ 34.6 → 34.7 |

Berkas yang dipakai lebih dari satu irisan (alasan urutan, ditambah dari rencana-fase-22.md §4): `routers/providers.py`, `provider_admin.py` (25.2, 25.4, 25.5, lalu 25.6); `providers-section.tsx` (25.8, 25.9, lalu 32.4); `keys-section.tsx` (25.9, lalu 27.5 baris Brave Search, lalu 29.9 menghapus baris token Claude Code); `chat-dock.tsx`, `chat-section.tsx` (25.10); `approval_policy.py` (26.2, lalu 29.3); kartu izin di `components/question-card/` (26.4, 26.5, lalu 28.3, 31.7, 34.6); `tool_hooks.py` (26.1, lalu 29.4); `chat-composer.tsx`, `composer-editor.tsx` (29.11, lalu 30.2); `model-picker.tsx` (29.11 saja; profil 32.2/32.3 tampil dari data); `tools_send.py` (33.1, lalu 34.4); `whatsapp_sidecar/sidecar.py`, `whatsapp_gateway.py` (33.2, 33.3, 33.4, lalu 34.3); `telegram_gateway.py` (33.3, lalu 33.4); `chat_pipeline/stream_response.py` (28.1, 29.2, lalu 29.8).

## 5. Fase dan irisan

### Fase 25 Provider lokal, katalog model, kunci (rilis 1.12.0)

Gabungan sisa 22.2 dan 22.3 (rencana-fase-22.md §5) ditambah D1. Catatan asal yang tetap berlaku (disalin):

Mockup: Settings › Models & keys (termasuk sheet dan keadaan katalog); pemilih sumber per model ditambahkan di awal 22.2-e. **Disetujui pemilik 2026-11-19:** mockup versi ringkas (tiga segmen, model dikelompokkan per provider, accordion, pemilih sumber harga di detail model) ada untuk 22.2-r. Titik berhenti: tabel verifikasi preset ditinjau pemilik sebelum merge 22.2-a; ADR 22.2-e0 (disetujui); mockup pemilih dan skema `price_source` di 22.2-e.

Keputusan pemilik dashboard gaya (2026-11-20): **KD-1** satu dashboard gabungan Caveman (Terse) dan Ponytail (Coding rules), berbentuk chip ringkas di baris dock yang membuka kartu melayang; tidak memakai strip K1. **KD-2** statistik: token keluaran per giliran, perkiraan hemat (ditandai estimated), dan perkiraan biaya hemat dalam USD. **KD-3** kontrol di dashboard mengubah pengaturan global yang sama dengan Settings, tidak per percakapan. **KD-4** tampil di semua chat, bisa disembunyikan lewat "Show style dashboard" di pane Chat. Batas yang diterima: angka hemat tidak bisa diukur langsung per giliran (tidak ada pembanding), jadi selalu perkiraan dari rasio 22.3-c; bila 22.3-c ditutup tanpa merge (gerbang 10%), dashboard hanya memuat Coding rules dan perkiraan hemat Terse tidak ada.

Mockup: Settings › Chat; Settings › Coding agents (kartu Coding rules). Titik berhenti: pemilik melihat angka ukur 22.3-c sebelum merge.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 25.0 *(baru, KB-10)* | **Pensiun `apple-design.md`.** `desktop-commands.test.ts` (tabel pintasan) dan `settings-panes.test.tsx` (urutan pane) membaca tabel yang sama dari `works-design.md` Lampiran A; rujukan `apple-design.md` di komentar `apps/ui`, `apps/ui/CLAUDE.md`, `apps/ui/GEMINI.md`, dan dokumen yang masih menunjuknya diganti ke `works-design.md`; `apple-design.md` dihapus. Tidak mengubah UI. | `apps/ui/src/**/desktop-commands.test.ts`, `apps/ui/src/**/settings-panes.test.tsx`, `apps/ui/CLAUDE.md`, `apps/ui/GEMINI.md`, `docs/design/apple-design.md` (hapus), dokumen yang menunjuknya | `grep -r apple-design` hanya menemukan catatan sejarah; kedua tes lulus membaca `works-design.md` | Vitest dua berkas itu; `test_docs_sync.py` | H-m |
| 25.1 *(asal 22.2-a2)* | **Preset model gratis (KL-6, disetujui pemilik 2026-11-20).** Tambahan data untuk `catalog/provider_presets.json` setelah 22.2-a merge: OpenRouter (model `:free`) dan Nous Portal, dengan `free_tier = true`, hanya bila `base_url`, halaman kunci, dan syarat tier gratis terverifikasi dari dokumentasi resmi pada hari irisan dimulai; yang tidak terverifikasi tidak dimasukkan. Model gratis yang dianjurkan untuk tool calling dicatat di tabel sumber PR (nama, konteks, dukungan tool calling menurut dokumentasi), bukan di kode. | `catalog/provider_presets.json`, `docs/design/verifikasi-preset-provider.md` | Loader 22.2-a menerima entri baru; tabel sumber lengkap dengan tanggal | Test loader 22.2-a; `test_shipped_manifest.py` | S-m |
| 25.2 🔒 *(asal 22.2-b2)* | **Nyalakan server lokal sekali klik.** Disetujui pemilik 2026-11-20 (KL-1). Saat probe 22.2-b atau giliran chat mendapat `not_reachable` dari preset lokal Ollama atau LM Studio, dan programnya terdeteksi terpasang, galat menampilkan tombol "Start Ollama" / "Start LM Studio server". Klik menjalankan sekali `ollama serve` atau `lms server start` lewat `POST /api/providers/local/start` (`preset_id`), menunggu port menjawab (batas waktu 20 detik), lalu mencoba ulang probe atau giliran. Deteksi hanya dari lokasi pasang resmi yang dipin di kode (mis. `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, CLI `lms` milik LM Studio), dipastikan di audit mini; tidak ada path dari pengguna atau model, tidak ada unduh, tidak ada argumen tambahan. Proses dijalankan terlepas (tidak dimatikan saat Works Quit, karena server milik aplikasi pemilik), tercatat di `audit_log`. Bukan tool agent: model tidak bisa memicunya. Preset lokal lain (llama.cpp server, Jan, vLLM) tidak mendapat tombol. | `local_runtime.py` *(baru)*, `routers/providers.py`, kartu galat chat K9 (komponen galat provider), `lib/settings-api.ts`, `apple-design.md` §11; sheet 22.2-d memakai tombol yang sama | Dengan Ollama terpasang tetapi mati, satu klik menyalakannya dan giliran berhasil tanpa membuka terminal; program tidak terpasang = tidak ada tombol; port sudah hidup = tidak menjalankan apa pun | Test dengan runner proses palsu: terpasang/tidak, mulai berhasil, port tidak menjawab dalam batas waktu, dipanggil dua kali, preset bukan Ollama/LM Studio ditolak, `preset_id` tak dikenal; test tidak ada argumen dari permintaan yang sampai ke perintah; `test_route_inventory.py`; Vitest tombol galat; uji Electron dengan Ollama nyata dimatikan. Audit `securitymaxxing:diff` + `injection` | S-h |
| 25.3 *(asal 22.2-e)* | **Katalog model** sesuai ADR `ARCHITECTURE.md` §9 (disetujui 2026-11-19: Refresh manual + harian saat dibuka bila salinan > 24 jam; installer hanya membawa snapshot models.dev, OpenRouter lewat Refresh; cache JSON di folder data; pilihan sumber harga per model di `app_settings`, satu kunci per model; `usage_calls.price_source` dengan satu migrasi). **Urutan dan titik berhenti:** (1) mockup pemilih sumber per model, lalu **BERHENTI** menunggu persetujuan pemilik; (2) skema migrasi `price_source`, **BERHENTI** untuk persetujuan skema; (3) kode. **Disetujui pemilik 2026-11-19:** kartu Model catalog di bawah kartu Models (kerangka dari 22.2-r) dan pemilih sumber harga di detail baris model (mockup 22.2-r: Price source Manual / models.dev / OpenRouter, hanya sumber yang punya entri); langkah (1) "mockup lalu BERHENTI" dianggap terpenuhi dan 22.2-e langsung ke langkah (2). Minimum yang sudah disetujui lewat mockup: kartu "Model catalog" dengan waktu pembaruan terakhir, tombol Refresh, keadaan gagal yang tetap memakai salinan terakhir, dan catatan bahwa harga OpenRouter bukan harga langsung. Harga dan kapabilitas dari katalog mengisi langkah 3 sheet dan harga model yang belum diisi pemilik; harga yang diisi manual tidak ditimpa; harga katalog tidak ditulis ke `provider_models`. Ukur snapshot models.dev dan catat di PR (> 5 MB: berhenti). **Rencana induk 2026-11-24:** irisan ini dipecah: 25.3 = langkah (2) skema migrasi `price_source`, BERHENTI untuk persetujuan skema; 25.4 = langkah (3) kode. | sesuai ADR; setidaknya `model_catalog.py` *(baru)*, `routers/providers.py`, `providers-section.tsx`, `store/migrations` *(baru)*, `provider_router.py`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md`, `docs/design/mockup-fase-22.html` | Tanpa jaringan, Works tetap jalan dengan salinan terakhir; harga manual menang | Test dengan transport palsu: segar, basi, rusak, raksasa, luring; test bahwa harga manual tidak tertimpa; test migrasi `price_source` pada salinan; test pilihan per model (`app_settings`) dan bawaan; test snapshot models.dev tanpa jaringan | S-h |
| 25.4 *(asal 22.2-e langkah 3)* | **Katalog model, kode.** Langkah (3) baris 25.3 setelah skema disetujui; isi, berkas, selesai bila, dan test sama dengan baris 25.3. | lihat 25.3 | lihat 25.3 | lihat 25.3 | S-h |
| 25.5 🔒 *(asal 22.2-f)* | **Katalog dan unduh model Ollama (backend).** `catalog/ollama_models.json` *(baru)*: tiap entri `name`, `tag`, `family`, `group`, `params` (miliar), `quant`, `size_bytes`, `context_tokens`, `capabilities` (`tools`, `vision`, `thinking`, `embedding`), `license`, `min_ram_gb` (perkiraan), `runs_on` (`local`/`cloud`), `source_url`, `verified_at`. **KL-5 (disetujui pemilik 2026-11-20):** model cloud Ollama (tag `-cloud`, dilayani lewat server lokal setelah `ollama signin`) masuk katalog dengan `runs_on = cloud`; `size_bytes` dan `min_ram_gb` kosong untuk model cloud; `pull` untuk model cloud hanya mendaftarkan tag tanpa unduhan besar, dan bila server belum masuk akun Ollama kembali `ollama_signin_required`. Hanya entri yang spesifikasinya terverifikasi dari halaman resmi model di ollama.com pada hari irisan dimulai; PR memuat tabel sumber. Loader menolak entri ganda, field kosong, ukuran tidak masuk akal. `GET /api/providers/local/models` menggabungkan katalog dengan model terpasang (`/api/tags` Ollama). `POST /api/providers/local/pull` (`model` harus ada di katalog; tidak menerima nama bebas) meneruskan `/api/pull` Ollama di localhost dan mengalirkan progres (SSE: status, `completed`, `total`); `DELETE` membatalkan. Sebelum mulai: cek ruang disk di folder model Ollama, tolak `insufficient_disk` bila kurang. Satu unduhan berjalan pada satu waktu. Tercatat di `audit_log` (mulai, selesai, batal, gagal). Bukan tool agent. | `local_models.py` *(baru)*, `catalog/ollama_models.json` *(baru)*, `routers/providers.py`, `docs/code-map.md` | Model dari katalog terunduh dengan progres yang benar; nama di luar katalog ditolak; batal menghentikan unduhan; disk kurang ditolak sebelum mulai | Test dengan server Ollama palsu: progres bertahap, selesai, batal, Ollama mati di tengah, respons rusak, disk kurang, unduhan kedua ditolak, nama di luar katalog; test loader katalog; `test_route_inventory.py`; `test_shipped_manifest.py`. Audit `securitymaxxing:diff` | S-h |
| 25.6 *(baru, D1, KB-1)* | **Key pool: batas 50, impor, metrik per kunci.** Di atas 15.3-e (`key_pool.py`: priority/round_robin, cooldown 429, nonaktif 401/402, `POST /keys/reset`, `public_keys()`). Batas kunci tambahan 7 → 49 (total 50 per provider termasuk kunci utama). `POST /api/providers/{id}/keys/import` menerima teks satu kunci per baris: spasi dibuang, duplikat (dengan yang tersimpan dan di dalam kiriman) dilewati, baris yang bukan kunci menurut pola `kind` ditolak; hasil `{found, duplicates, invalid, total}` sama dengan pratinjau UI; total > 50 = seluruh impor ditolak (`key_limit`), tanpa sisa. Metrik per kunci di memori proses (`calls`, `tokens`, `status`, `cooldown_until`, `last_error_code`) lewat `public_keys()`, sejak backend mulai. Nilai kunci tidak pernah ada di respons, log, atau `audit_log`; hanya "…abcd". | `key_pool.py`, `provider_admin.py`, `routers/providers.py` | Impor dengan duplikat dan baris rusak menghasilkan hitungan yang sama dengan pratinjau; impor melewati 50 tidak menyimpan apa pun; metrik naik per panggilan dan cooldown terlihat dengan sisa detik | Test impor (duplikat, baris rusak, batas 50, atomik); test `public_keys` tanpa nilai kunci; test metrik dan cooldown 429 | S-m |
| 25.7 *(asal 22.3-d)* | **Statistik gaya (backend).** Tiap baris `usage_calls` punya satu baris `usage_call_style` yang mencatat `response_length`, `coding_rules`, `high_risk_skipped`, `rules_applied` yang berlaku pada panggilan itu (migrasi 0078 sesuai 22.3-d0, nomor diperiksa ulang saat mulai; baris lama di-backfill `level_known=0`; statistik hanya menghitung `level_known=1`; level Answer efektif mengeluarkan `terse` dengan `high_risk_skipped=1`; level Coding efektif `off` bila `rules_applied=0`). `GET /api/usage/style` (`conversation_id` opsional): rata-rata token keluaran per giliran per level untuk percakapan ini dan 7 hari; perkiraan hemat = selisih terhadap baseline (Brief untuk Terse, `off` untuk Coding rules) memakai rasio ukur 22.3-c yang disimpan di berkas data, ditandai `estimated`; perkiraan biaya hemat = token hemat × harga keluaran model (hanya mesin `works` dengan harga diketahui; selain itu `null`). Tidak ada teks UI dari server. | `store/usage_calls.py`, migrasi *(baru)*, `style_stats.py` *(baru)*, `routers/usage.py` (atau router Usage yang ada), `docs/code-map.md` | Angka sama dengan hitungan manual dari baris uji; baris `NULL` dan mesin CLI tidak merusak rata-rata | Test: tanpa data, satu level, campuran level, baris lama `NULL`, mesin CLI (USD `null`), model tanpa harga, batas 7 hari UTC; `test_migration_upgrade.py`; `test_route_inventory.py` | S-m |
| 25.8 *(asal 22.2-g)* | **UI katalog accordion dan progress bar.** Sesuai mockup 22.2-f0: accordion model di langkah 3 sheet Add provider (preset Ollama) dan di baris provider Ollama pada pane Models & keys; spesifikasi tiap model (parameter, kuantisasi, ukuran unduhan, konteks, kapabilitas tools/vision/thinking, lisensi, perkiraan RAM); tombol Download dengan `ConfirmDialog` (ukuran dan ruang tersisa); progress bar dengan persen, ukuran, kecepatan, sisa waktu, Cancel; progres tetap terlihat bila sheet ditutup lalu dibuka lagi; model selesai diunduh langsung bisa dipilih dan didaftarkan. Model `runs_on = cloud` mendapat lencana "Cloud" dan keterangan satu kalimat bahwa pesan dan isi yang dibaca agent dikirim ke Ollama; tidak ada tombol Download untuknya, diganti langkah "Sign in to Ollama" bila server belum masuk akun (KL-5). Baris provider Ollama yang memakai model cloud tidak berlabel "Local" saja. **KL-4 (disetujui pemilik 2026-11-20):** untuk preset LM Studio yang terdeteksi terpasang (deteksi 22.2-b2), sheet dan baris provider LM Studio menampilkan "Open LM Studio" (membuka aplikasinya lewat `shell.openPath` Electron pada path yang dipin di kode, IPC `local-app:open-lm-studio` dengan `assertTrusted`, tanpa argumen dari renderer, bukan tool agent, hanya desktop) dan "Refresh models" (menjalankan ulang probe 22.2-b agar model yang baru diunduh di LM Studio muncul). Tautan langsung ke halaman model di LM Studio hanya ditambahkan bila skemanya terverifikasi dari dokumentasi resmi saat audit mini. Accordion dan progress bar dijangkau keyboard dan pembaca layar (`aria-expanded`, `role="progressbar"` dengan nilai). | `components/settings/provider-quick-add.tsx`, `components/settings/local-model-catalog.tsx` *(baru)*, `components/settings/providers-section.tsx`, `lib/settings-api.ts`, `apps/desktop/src/main.mjs`, `apps/desktop/src/preload.cjs`, `apple-design.md` §11 | Semua keadaan mockup ada; unduh dari katalog sampai model terdaftar tanpa terminal; "Open LM Studio" membuka aplikasinya dan "Refresh models" menampilkan model barunya; tombol tidak ada bila LM Studio tidak terpasang atau di halaman remote | Vitest accordion, progres (bertahap, batal, gagal, disk kurang), buka-tutup sheet saat unduh, tombol LM Studio (terpasang/tidak, desktop/remote); test IPC desktop (path dipin, argumen renderer diabaikan); uji Electron terang dan gelap, 720/1280/1920 dengan Ollama nyata dan satu model kecil | S-h |
| 25.9 *(baru, D1)* | **UI daftar kunci + impor.** Sesuai `mockup-fase-25-34.html` tab D1: baris provider di segmen API keys (22.2-r) dibuka menjadi daftar kunci (status Ready / Cooling down · Ns / Disabled dengan titik status, "…abcd", panggilan, token, ⋯ berisi Disable dan Remove…), 8 baris lalu "Show all N keys"; Import keys dan Reset cooldowns di kepala daftar; sheet Import keys dengan textarea satu kunci per baris dan pratinjau langsung (ditemukan, duplikat, bukan kunci, total dari 50; galat melewati 50); callout bila semua kunci kena batas (pindah ke fallback peran). | `components/settings/keys-section.tsx`, `lib/settings-api.ts`, `works-design.md` Lampiran A §11 | Semua keadaan tab D1 ada; teks dibuat klien | Vitest daftar dan sheet; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 25.10 *(asal 22.3-e)* | **Dashboard gaya di atas composer (UI).** Chip di baris dock sesuai mockup terpilih; klik membuka kartu melayang berisi kontrol level Answer length (Brief/Standard/Detailed/Terse) dan Coding rules (off/lite/full/ultra), plus statistik token keluaran, perkiraan hemat (label "Estimated"), dan perkiraan biaya hemat. Kontrol menulis pengaturan global yang sama dengan pane Chat dan Coding agents (satu sumber kebenaran; perubahan di satu tempat langsung terlihat di tempat lain). Chip bukan strip K1, jadi tetap muat bersama banner 22.6-d. Pengaturan "Show style dashboard" (bawaan nyala) di pane Chat. Esc menutup kartu; keyboard dan pembaca layar menjangkau semua kontrol. | `components/chat-dock.tsx`, `components/style-dashboard.tsx` *(baru)*, `components/settings/chat-section.tsx`, `lib/settings-api.ts`, `lib/settings-index.ts`, `apple-design.md` §11 | Semua keadaan mockup ada; mengubah level dari kartu mengubah giliran berikutnya dan nilai di Settings; menyembunyikan dashboard menghilangkan chip | Vitest `style-dashboard.test.tsx`, `chat-dock.test.tsx`, `chat-section.test.tsx`; uji Electron terang dan gelap, 720/1280/1920, bersama banner 22.6-d | S-h |
| 25.11 *(asal R1)* | **Audit fase + rilis 1.12.0.** Angka ukur Terse 22.3-c (gerbang 10%: hemat < 10% = Terse dicabut, keputusan pemilik 2026-11-20); `security-model.md` (KL-1, D1); prosedur rilis di PLAN. | dokumen | Rilis 1.12.0 terbit; angka ukur tercatat | — | S-m |

Titik berhenti: skema 25.3; tinjauan keamanan pemilik sebelum merge 25.2 dan 25.5; angka ukur Terse sebelum rilis.

### Fase 26 Izin dan rahasia (rilis 1.13.0 bagian 1) 🔒

Dari D6 dan D7 (KB-7). Mockup disetujui pemilik 2026-11-24: `mockup-fase-25-34.html` tab A1 (Always allow / Edit rule) dan A2 (kartu rahasia); irisan mockup tidak diperlukan lagi. Audit fase: `securitymaxxing:diff` + `secrets` + `authz`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 26.1 🔒 *(baru, A7)* | **Hook tidak mengubah argumen diam-diam.** Audit jalur hook sebelum tool (`tool_hooks.py`, hook plugin di `plugin_extras.py`, pemanggilnya di jalur eksekusi tool): bila hook mengubah argumen, perubahan dicatat di `audit_log` (nama hook, sebelum, sesudah, rahasia tersamar) dan kartu izin menampilkan argumen sesudah hook dengan baris "Changed by script <nama>"; argumen dikunci saat kartu dibuat, perubahan setelah disetujui ditolak (`hook_changed_after_approval`). | `tool_hooks.py`, `plugin_extras.py`, jalur eksekusi tool (dipastikan audit mini) | Tidak ada jalur di mana argumen yang dijalankan berbeda dari yang tampil di kartu tanpa tercatat | Test hook mengubah argumen (tercatat, tampil); test perubahan setelah persetujuan ditolak; test hook yang tidak mengubah apa pun tidak menambah baris | S-h |
| 26.2 🔒 *(baru, A1)* | **Aturan dari kartu izin.** `POST /api/approvals/{id}/rule` (`pattern`, `scope` = `folder` / `everywhere`) membuat aturan allow di penyimpanan aturan `approval_policy` dari target kartu, lalu menyetujui kartu itu. Server menyarankan pola (perintah dengan argumen akhir diganti `*`; path folder kerja untuk `folder`) dan menghitung "Matches" untuk pratinjau. Pola terlalu luas ditolak (`*` saja, perintah kosong, tool berisiko tinggi di luar daftar yang boleh diaturkan). Agent tidak punya tool untuk membuat aturan. Rute ditolak dari perangkat remote tanpa `can_approve` (22.4-a / 27.1). Aturan tampil dan bisa dihapus di pane Approvals & safety yang ada. | `approval_policy.py`, `routers/approvals.py` | Kartu berikutnya yang cocok tidak muncul; yang tidak cocok tetap muncul; pola terlalu luas ditolak dengan galat | Test rute (folder vs everywhere, pola ditolak, kartu ikut disetujui, perangkat tanpa izin ditolak); test kecocokan aturan | S-h |
| 26.3 🔒 *(baru, A2)* | **Tool `request_secret`.** Argumen `name` (`[a-z0-9_]`), `service`, `reason`. Membuat kartu rahasia; nilai dikirim UI langsung ke `POST /api/secrets/requests/{id}` → `secret_store`; model hanya menerima `secret:<name>` atau `cancelled`. Nilai tidak pernah masuk `messages`, `audit_log`, log, atau SSE. Menimpa rahasia yang ada butuh konfirmasi di kartu. Dipanggil dari giliran kanal → galat `secret_needs_desktop` dan kanal mengirim arahan ke desktop atau halaman remote. Mati untuk subagen. | `tools_secret.py` *(baru)*, `secret_store.py`, `routers/secrets.py`, registrasi tool | Nilai rahasia tidak muncul di transkrip, log, atau event; kanal ditolak dengan arahan | Test pencarian string nilai di `messages`/`audit_log`/log setelah simpan; test batal; test kanal ditolak; test subagen tidak punya tool | S-h |
| 26.4 *(baru, A1)* | **UI Always allow / Edit rule.** Sesuai `mockup-fase-25-34.html` tab A1: opsi 2 "Always allow…" di kartu izin (1 Allow, 2 Always allow…, 3 Deny) membuka panel Edit rule di dalam kartu: kolom pola terisi saran, cakupan This folder / Everywhere, pratinjau "Matches", "Save rule and allow" / Cancel; keadaan dijawab = baris aktivitas "Rule saved". | komponen kartu izin (`components/question-card/`, dipastikan audit mini), `lib/chat-api.ts`, `works-design.md` Lampiran A §11 | Semua keadaan tab A1 ada; keyboard 1/2/3 tetap jalan | Vitest kartu; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 26.5 *(baru, A2)* | **UI kartu rahasia.** Sesuai `mockup-fase-25-34.html` tab A2, di chat dan Inbox: layanan, nama `secret:`, input tersamar + Show, kalimat "The model never sees the value.", Save / Cancel; keadaan menunggu, tersimpan (transkrip hanya "Saved as secret:nama"), dibatalkan, diminta dari kanal. | komponen kartu (`components/question-card/` atau komponen baru sesuai audit mini), Inbox, `works-design.md` Lampiran A §11 | Semua keadaan tab A2 ada; nilai tidak tersimpan di state chat setelah Save | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 26.6 | **Audit fase + dokumen.** `securitymaxxing:diff`, `secrets`, `authz`; `tools-and-permissions.md`, `security-model.md`, kasus `uji-kapabilitas.md`. | dokumen | Temuan tinggi ditutup | — | S-h |

### Fase 27 Remote, diagnostik, butir kecil (rilis 1.13.0 bagian 2)

Sisa 22.4, 22.6, dan U-H. Catatan asal (disalin):

Audit 22.4: `securitymaxxing:diff` + `securitymaxxing:api`.

Mockup: Settings › Remote; tab Web-remote (HP). Titik berhenti: ADR 22.4-0; tinjauan keamanan pemilik sebelum merge 22.4-b; uji perangkat nyata sebelum rilis.

Mockup: Settings › Automations, Usage & budget, Diagnostics, Models & keys (API keys); tab Chat (banner, cek advisori, web search cadangan); tab Tray dan notifikasi; tab Telegram / WhatsApp. Titik berhenti: 22.6-a dan 22.6-b ditinjau pemilik sebelum merge.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 27.0 *(asal 22.4-0)* | **ADR + spike, BERHENTI.** Web Push dari backend (kunci VAPID di `secret_store`, tabel `push_subscriptions` terikat `remote_devices.id`), isi notifikasi (judul umum dan jumlah saja), pustaka, PWA minimal tanpa cache data, perilaku iOS/Android. Spike dijalankan pemilik di HP-nya. | `docs/ARCHITECTURE.md`, `scripts/manual/spike_web_push.py` *(tidak dikirim)* | Pemilik menyetujui ADR dan dependensinya, atau memutuskan 22.4-b/-c dibatalkan | — | S-h |
| 27.1 *(asal 22.4-a)* | **Izin per perangkat.** Kolom `remote_devices.can_approve` (migrasi; baris lama `1`). Pengaturan `new_devices_can_approve` (bawaan nyala) menentukan nilai perangkat baru. Gerbang menolak `POST /api/chat/(ask-user-response\|action-response)` dan `POST /api/tasks/{id}/stop` dari perangkat tanpa izin (403 `device_read_only`). Baris perangkat sesuai mockup; Revoke pindah ke menu ⋯ dengan `ConfirmDialog`. Halaman remote menampilkan keadaan view-only. | `store/remote.py`, `remote_access.py`, migrasi *(baru)*, `components/settings/remote-section.tsx`, halaman remote | Perangkat view-only bisa membaca dan mengirim pesan, tidak bisa menyetujui; izin hanya bisa diubah dari desktop | `test_remote_access.py`: matriks rute × izin, perangkat tidak bisa mengubah izinnya sendiri; `test_migration_upgrade.py`; Vitest; uji Electron | S-h |
| 27.2 *(asal 22.4-b)* | **Backend push** (bila ADR disetujui). `POST/DELETE /api/remote/push-subscription` dari perangkat berpasangan; pengirim menempel pada `notifier` untuk `waiting` dan `done` latar dengan `dedupe_key`; langganan mati dihapus; perangkat dicabut = langganan dihapus. | `push_web.py` *(baru)*, `notifier.py`, `routers/remote.py`, `store/remote.py`, migrasi *(baru)* | Kartu menunggu memicu satu push per perangkat; payload tanpa isi tool | Layanan push palsu: kirim, dedupe saat restart, 410, perangkat dicabut, payload hanya field yang diizinkan | S-h |
| 27.3 *(asal 22.4-c)* | **PWA + UI.** Manifest, service worker yang hanya menangani `push` dan `notificationclick`, kartu notifikasi di halaman remote (belum nyala, nyala, diblokir, iPhone belum dipasang), lencana Notifications di baris perangkat. | `apps/ui/public/` *(baru)*, halaman remote, `remote-section.tsx`, `remote_access.py` (CSP) | Uji pemilik di HP: pasang, terima push, ketuk membuka percakapan | Vitest; `test_remote_access.py` (CSP); uji perangkat nyata oleh pemilik | S-h |
| 27.4 *(asal 22.6-c)* | **Health checks (M-82).** `GET /api/diagnostics` menjalankan pemeriksaan hanya-baca: kunci provider (lewat `probe`), rute peran, Docker, Tailscale serve, kanal, pin MCP, `PRAGMA quick_check` pada sambungan baca, umur cadangan, ruang disk. Hasil `{id, status, code, data}`; teks dibuat klien. Kartu "Health checks" di pane Diagnostics: belum dijalankan, berjalan, hasil terurut gagal dulu, tautan ke pane terkait. Tanpa perbaikan otomatis. Rute tidak masuk daftar putih remote. | `diagnostics.py` *(baru)*, `routers/health.py`, `components/settings/diagnostics-section.tsx` | Tiap pemeriksaan punya batas waktu sendiri; satu yang macet tidak menahan yang lain; tidak ada rahasia di respons | Test per pemeriksaan (ok, warn, fail, batas waktu); `test_route_inventory.py`; `diagnostics-section.test.tsx`; uji Electron | S-m |
| 27.5 *(asal 22.6-e)* | **Web search cadangan (M-30).** Brave Search API di belakang antarmuka yang sama; dipakai hanya bila Tavily gagal karena kuota, kunci, atau batas waktu. Kunci di `secret_store`, baris "Brave Search" di API keys dengan pemeriksaan kunci. Baris aktivitas menyebut penyedia saat cadangan dipakai. Syarat layanan dan harga Brave dibaca saat irisan dimulai dan ditulis di PR. | `tools_web_search.py`, `routers/secrets.py`, `components/settings/keys-section.tsx`, `lib/tool-descriptions.ts` | Dengan kunci Tavily dikosongkan, `web_search` tetap menjawab; bentuk hasil ke model tidak berubah | Transport palsu: Tavily 429 → cadangan; keduanya gagal → galat jelas; hasil bernormal sama | S-m |
| 27.6 *(asal 22.6-f)* | **Skill riset mendalam (M-45).** Satu skill tulisan sendiri: pecah pertanyaan, cari dan baca dengan `web_search`/`web_extract`, tiap temuan membawa sumber, bagian "belum terjawab" eksplisit, jumlah pencarian berbatas, memakai subagen bila tersedia. | skill baru di jalur skill bawaan (dipastikan di audit mini) | Lulus gerbang katalog; contoh jawaban memuat sumber per temuan | Gerbang `catalog_verify`; satu kasus `uji-kapabilitas.md` oleh pemilik | S-m |
| 27.7 *(asal U-H)* | **Sapuan teks (GU3).** Agen disebut "Works" di semua teks (KT-1, X-04); kamus istilah ramah §3 diterapkan pada teks yang belum tersentuh irisan lain (X-01); sisa "...", huruf kapital, dan string Indonesia (X-02). | seluruh `apps/ui/src`, `lib/tool-descriptions.ts` | Pemindai teks menemukan 0 "the agent"/"the assistant" di teks tampil (selain kutipan model) | Test pemindai string (perluas pemindai Indonesia 14.5-d dengan daftar istilah); vitest per folder | S-m |
| 27.8 *(asal R2)* | **Audit fase + rilis 1.13.0** (Fase 26 dan 27). Uji perangkat nyata 27.3. | dokumen | Rilis 1.13.0 terbit | — | S-m |

Temuan audit UI yang dilebur (disalin dari tabel lebur rencana-fase-22.md §5 22U; brief irisan menyalin baris ini):

| Irisan | Temuan tambahan yang dikerjakan di sana |
|---|---|
| 27.1 (asal 22.4-a) | Pane Remote: lencana status di kepala tiap kartu kanal, kalimat awam di awal, rincian teknis (listener, perintah serve, ffmpeg, WAV) di "Advanced" (R-01, KU-2); umpan balik "Copied" (R-02); label baris kata benda dan alasan sakelar nonaktif (R-03) |
| 27.4 (asal 22.6-c) | Kartu Connection ("Session token", "Backend address") hanya di Developer mode (S-18, aturan §3.2) |

### Fase 28 Side chat yang bekerja (rilis 1.13.1) 🔒

Disalin dari rencana-fase-22.md §5 22S:

Disetujui pemilik 2026-11-20. Side chat tidak lagi hanya menjawab teks: ia memakai tool yang sama dengan main chat dan bisa mengirim hasil kerjanya ke main chat setelah dikonfirmasi pemilik.

Keadaan sekarang (diaudit 2026-11-20 pada `main`):
- Side chat dipaksa incognito (`chat_pipeline/stream_response.py:1073`, `is_incognito = requested_incognito or side_chat_mode`). Tool dibatasi `[WEB_SEARCH_TOOL, CALCULATOR_TOOL]` (`:540-542`). `ASK_USER_QUESTION_TOOL` dan `caps.tools()` (berkas, shell, memori, MCP) hanya ditawarkan di cabang bukan-incognito (`:543-546`).
- `side_chat.py:29-34` (`SIDE_CHAT_INSTRUCTION`) melarang artifact, file, dan aksi. Pertanyaan tentang berkas main chat dialihkan (`needs_main_chat`, `REDIRECT_TEXT`).
- Riwayat tab disimpan sebagai JSON di tabel `side_chats` (`side_chat.py`, `routers/side_chat.py`), bukan di `messages`.
- Penjaga `conversation_busy` tidak berlaku untuk side chat (`ARCHITECTURE.md` "Penjaga percakapan sibuk").
- "Send to main chat" hanya mengisi composer main (`routes/chat.tsx:1018-1021`, `setChatPrefill`). Di jendela OS lewat IPC `side-chat:send-to-main` (`apps/desktop/src/main.mjs:758`, `preload.cjs:50`).
- Teks UI "nothing here is added to it" (`side-chat-window.tsx:69`, `chat-side-chat.tsx:300`) dan `apple-design.md` §3 butir Side chat menyatakan side chat tidak memengaruhi main chat.

Keputusan pemilik (2026-11-20):

| ID | Keputusan |
|---|---|
| KS-1 | Side chat memakai tool yang sama dengan main chat: `ask_user_question`, baca/tulis berkas, shell, memori (baca), MCP, skill. Mode kerja (Ask/Plan/Auto) dan folder kerja mengikuti main chat. Semua tool tulis lewat kartu izin yang sama dengan main chat |
| KS-2 | Hasil yang dikirim muncul di main chat sebagai kartu "From side chat" (judul tab, isi, daftar berkas yang diubah, tautan buka tab). Kartu tidak memicu jawaban main chat; agent main membacanya sebagai konteks di giliran berikutnya |
| KS-3 | Agent side chat mengusulkan pengiriman lewat tool `send_to_main`. Konfirmasi muncul di side chat: kartu dengan pratinjau isi yang bisa disunting, tombol Send dan Don't send. Tanpa Send, tidak ada yang masuk ke main chat |
| KS-4 | Selama main chat sedang berjalan di folder kerja yang sama, tool tulis side chat ditolak dengan galat jelas; baca dan bertanya tetap boleh |

Asumsi yang dipastikan di 22S-0 (diusulkan main chat, belum diputuskan pemilik): (a) giliran side chat selalu tercatat di `audit_log` dan checkpoint berkas, tetapi **belajar memori latar tidak jalan** dari side chat; (b) tombol manual "Send to main chat" di jawaban tetap mengisi composer seperti sekarang; (c) side chat dari kanal remote tetap tidak ada.


Titik berhenti: ADR dan mockup 22S-0; tinjauan keamanan pemilik sebelum merge 22S-a dan 22S-b. Mekanisme kartu laporan 22S-b (28.2) dipakai ulang oleh laporan balik sesi worktree 23W-c (31.3) bila ADR 23W-0 menyetujuinya.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 28.0 *(asal 22S-0)* | **ADR + mockup, BERHENTI.** Bagian baru di `docs/ARCHITECTURE.md`: (1) giliran side chat menjadi giliran tercatat yang bukan incognito, tetapi pesannya tetap di `side_chats` (bukan `messages`); bagaimana Run, kartu izin, jawaban ask user, dan Inbox menunjuk tab side chat (`side_chat_id`); (2) pewarisan mode dan folder dari main chat, termasuk Plan; (3) penjaga KS-4 (sumber kebenaran "main sedang berjalan di folder ini": `layer.runs.active_for` atau penjaga folder `run_manager.py:274`); (4) bentuk penyimpanan kartu "From side chat" di main chat (baris `messages` ber-`kind` khusus atau tabel baru; migrasi atau tidak) dan cara agent main membacanya sebagai konteks bertanda asal side chat; (5) asumsi (a)–(c) di atas; (6) batas isi kartu (panjang, jumlah berkas); (7) side chat yang ditutup atau dihapus saat izin masih menunggu. Mockup di `mockup-fase-22.html` tab baru "Side chat": kartu izin dan kartu ask user di side chat, kartu konfirmasi Send (pratinjau bisa disunting), galat KS-4, kartu "From side chat" di main chat, teks header pengganti "nothing here is added to it". Tiap pilihan visual ditanyakan ke pemilik. | `docs/ARCHITECTURE.md`, `docs/design/mockup-fase-22.html` | Pemilik menyetujui ADR dan memilih mockup | — | S-h |
| 28.1 🔒 *(asal 22S-a)* | **Tool penuh di side chat (KS-1, KS-4).** Side chat berhenti dipaksa incognito: daftar tool sama dengan main chat (`ask_user_question`, `caps.tools()`, `OPEN_FILE_TOOL`, artifact sesuai ADR) dengan mode dan folder main chat. Run, kartu izin, dan jawaban ask user terikat ke tab side chat dan tampil di Inbox dengan nama tab. `SIDE_CHAT_INSTRUCTION` dan `needs_main_chat` diganti sesuai ADR. Tool tulis ditolak `main_chat_busy_folder` selama main chat berjalan di folder yang sama. `audit_log` dan checkpoint berkas jalan; belajar memori latar mati untuk side chat (bila ADR menyetujui asumsi a). | `chat_pipeline/stream_response.py`, `side_chat.py`, `routers/side_chat.py`, `routers/chat_stream.py`, `routers/inbox.py`, `learning_turn.py` (hanya pengecualian side chat), migrasi bila ADR butuh | Side chat bisa bertanya ke pemilik, membaca dan menulis berkas lewat kartu izin; tool tulis ditolak saat main berjalan di folder sama; main chat tidak berubah selama tidak ada Send | Test: daftar tool side chat = main chat; kartu izin side chat (allow, deny, kedaluwarsa); ask user dijawab dari side chat dan Inbox; KS-4 (main berjalan → tulis ditolak, baca jalan); Plan mode; tidak ada baris `messages` main bertambah; belajar latar tidak terpicu; `test_logging_privacy.py`. Audit `securitymaxxing:diff` + `llm` | S-h |
| 28.2 🔒 *(asal 22S-b)* | **Tool `send_to_main` + kartu "From side chat" (KS-2, KS-3).** Tool side chat membuat usulan (isi, daftar berkas yang diubah di side chat) berstatus menunggu; Send dengan isi hasil suntingan menulis kartu ke main chat sesuai bentuk ADR; Don't send menolak. Kartu tidak memulai giliran. Giliran main berikutnya menerima isi kartu sebagai konteks bertanda asal side chat (`untrusted` bila tab memakai sumber tidak tepercaya, mengikuti gerbang asal 22.1-a). Satu usulan menunggu per tab. | `tools_side_chat.py` *(baru)*, `side_chat.py`, `chat_pipeline/` (konteks giliran main), `routers/side_chat.py`, migrasi bila ADR butuh | Tanpa Send tidak ada yang masuk ke main; dengan Send kartu muncul tepat sekali dan tidak memicu jawaban; giliran main berikutnya melihat isi kartu | Test: usulan, Send, Send dengan suntingan, Don't send, dobel klik, tab dihapus saat menunggu, main sedang berjalan saat Send, batas isi; konteks main memuat kartu dengan tanda asal | S-h |
| 28.3 *(asal 22S-c)* | **UI side chat.** Kartu izin, kartu ask user, aktivitas tool (K12), kartu konfirmasi Send (pratinjau bisa disunting, Send dan Don't send), galat KS-4, teks header baru, sesuai mockup terpilih. Berlaku di panel, mode mengapung, dan jendela OS (IPC). | `components/chat-side-chat.tsx`, `components/side-chat-window.tsx`, `components/side-chat-layout*.tsx`, `apps/desktop/src/side-chat-window.mjs` (bila perlu), `apple-design.md` §3 butir Side chat dan §11 | Semua keadaan mockup ada di panel dan jendela OS | Vitest per komponen; uji Electron terang dan gelap, 720/1280/1920, termasuk jendela OS | S-h |
| 28.4 *(asal 22S-d)* | **UI kartu "From side chat" di main chat.** Kartu sesuai mockup: judul tab, isi (bisa dilipat), berkas yang diubah, "Open side chat". Muncul langsung tanpa muat ulang dan tetap ada setelah muat ulang. | komponen daftar pesan chat, `routes/chat.tsx`, `lib/chat-store.ts`, `apple-design.md` §11 | Kartu tampil benar setelah Send dan setelah muat ulang; tautan membuka tab yang benar | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 28.5 *(asal 22S-e)* | **Audit + dokumen.** `ARCHITECTURE.md` (penjaga percakapan sibuk, side chat), `tools-and-permissions.md`, `security-model.md` (side chat dengan tool tulis), kasus `uji-kapabilitas.md`. Uji live pemilik: side chat bertanya, menulis berkas lewat izin, ditolak saat main berjalan, mengirim hasil ke main dengan konfirmasi. Ditambah rilis 1.13.1. | dokumen | Kasus live lulus oleh pemilik | — | S-m |

### Fase 29 Mesin CLI di chat + mode mesin (rilis 1.14.0) 🔒

Disalin dari rencana-fase-22.md §5 Fase 23 dan 23M (tabel keputusan KM-1..KM-6 berlaku):

Rancangan dan keputusan: [adr-cli-di-chat.md](adr-cli-di-chat.md). Mockup: tab "CLI di chat" di `mockup-fase-22.html`. Audit fase: `code-review` + `securitymaxxing:diff` + `injection` + `llm` + `authz`. Semua irisan memakai `cli_engine/` *(baru)* di `services/agent`; nama modul di bawah adalah usulan dan dipastikan di 23-0.


Titik berhenti: ADR 23-0; tinjauan keamanan pemilik sebelum merge 23-b, 23-c, 23-f; uji live pemilik sebelum rilis 1.14.0. Answer length, Terse, dan Coding rules (22.3) diteruskan ke CLI lewat `--append-system-prompt` di 23-a (Codex sesuai temuan 23-0).

Disetujui pemilik 2026-11-20 (KM-1 sampai KM-6). Sub-fase UI dan backend yang menyatukan cara memilih mesin di Works setelah Fase 23 (Claude Code, Codex) dan 23X (Hermes, OpenClaw), plus cara konteks percakapan dibawa saat mesin diganti.

Fakta teknis yang mendasari (dicatat agar implementasi tidak salah arah):
- "Works (Cloud)" dan "Ollama (Local)" adalah **mesin yang sama** (loop agentik Works); bedanya hanya provider model. Ollama, LM Studio, dan provider lokal lain masuk lewat `openai_compat` (`providers/openai_compat.py`).
- Label Cloud/Local pada Hermes dan OpenClaw berasal dari provider yang dipakai agen itu, bukan mesin yang berbeda.
- Konteks percakapan punya empat lapis: (1) transkrip di `messages`, ditulis semua mesin; (2) memori jangka panjang `agent_memories`, dibagi ke Claude/Codex lewat K-25, tidak ke Hermes/OpenClaw (KX-1); (3) folder kerja dan berkas, otomatis sama (K-21); (4) isi sesi internal mesin (hasil tool, berkas yang sudah dibaca, kompaksi CLI, id sesi `--resume`/`thread`), tidak bisa dipindah utuh.

| ID | Keputusan pemilik |
|---|---|
| KM-1 | Pemilih di composer berupa **enam mode datar** dengan urutan: Works (Cloud), Claude Code, Codex, Hermes, OpenClaw, Ollama (Local). "Ollama (Local)" = mesin Works yang dibatasi ke provider lokal (Ollama, LM Studio, llama.cpp server, Jan, vLLM); "Works (Cloud)" = mesin Works dengan provider cloud. Hermes dan OpenClaw membawa lencana Cloud atau Local sesuai provider yang mereka pakai. Model dipilih di dalam mode. Mode yang mesinnya belum terpasang, belum masuk akun, atau belum didukung tampil dengan keadaannya (bukan disembunyikan diam-diam), sesuai mockup 23M-0 |
| KM-2 | Mesin **boleh diganti kapan saja** di tengah percakapan. Konteks dibawa lewat **paket serah-terima** (KM-3). Sesi asli tiap mesin disimpan per percakapan (peta mesin → id sesi); kembali ke mesin yang pernah dipakai = melanjutkan sesi aslinya, paket hanya untuk mesin yang belum pernah dipakai atau sesinya kedaluwarsa |
| KM-3 | Paket serah-terima disusun Works dari: `running_summary` percakapan, N pesan terakhir, ringkasan aktivitas (berkas yang diubah dari `tool_checkpoints`, perintah yang dijalankan, galat terakhir), folder kerja, todo, goal, dan memori relevan (kecuali untuk mesin tanpa memori Works). Disuntikkan ke giliran pertama mesin baru (system prompt Works, `--append-system-prompt` Claude, padanan Codex dari 23-0, prompt awal ACP) dengan tanda asal serah-terima; isi dari sumber tidak tepercaya tetap `untrusted` (gerbang asal 22.1-a). Di chat tampil pembatas "Switched to … · context passed" yang bisa dibuka untuk melihat isi paket |
| KM-4 | Settings > **Models & keys** disusun per mode KM-1: tiap mode punya bagian dengan status (terpasang, masuk akun, siap), provider dan model yang dipakainya, dan tautan ke pengaturannya. Provider cloud dan lokal untuk mesin Works tetap satu daftar dengan lencana Local/Cloud (22.2-d), tidak dipecah ke dua tempat |
| KM-5 | Settings > **Subagents**: tiap profil subagen Works bisa memilih mesin (Works, atau mesin lain bila mendukung dijalankan sebagai subagen menurut ADR 23-0 dan 23X-0). Bagian hanya-baca **"Built-in subagents"** menampilkan mesin yang punya subagen sendiri (K-26) beserta batasnya (K-28). **Tampilan seringkas mungkin**: satu baris per mesin, rincian di balik pengungkapan |
| KM-6 | Hermes dan OpenClaw tidak berbagi memori jangka panjang Works secara bawaan. ADR 23X-0 menilai opsi satu tool Works MCP hanya-baca `memory_search` untuk mereka (opt-in per mesin) |

Batas yang diterima pemilik: paket serah-terima adalah ringkasan, sehingga detail hasil tool hilang (mesin baru bisa membaca ulang berkas); tiap pergantian memakan token tambahan untuk ringkasan dan paket; mesin luar tidak "ingat" isi sesi internal mesin lain.


Titik berhenti: mockup dan rancangan 23M-0; tinjauan keamanan pemilik sebelum merge 23M-a dan 23M-b; uji live pemilik sebelum rilis. 23M-0 dikerjakan **sebelum 23-d** agar pemilih model 23-d dan 23X-d langsung mengikuti struktur enam mode; 23M-a dan 23M-b setelah 23-e (kedua adapter CLI ada); bagian Hermes dan OpenClaw di 23M-c sampai 23M-e menyala setelah 23X selesai. Rilis bersama 1.16.0.

**Rencana induk 2026-11-24:** 23-0 dan 23M-0 menjadi satu titik berhenti (29.0). 23-d, 23M-c, dan bagian pemilih 23X-d dibangun **sekali** sebagai 29.11; mode Hermes dan OpenClaw muncul di pemilih yang sama dari data profil 32.2/32.3 tanpa irisan UI kedua. 23M-d dan 23M-e pindah ke Fase 32 (butuh profil agen eksternal).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 29.0 *(asal 23-0)* | **ADR + spike, BERHENTI.** Membaca ulang kebijakan Anthropic dan OpenAI pada hari itu (kutip dengan tanggal). Spike tidak dikirim: `claude -p --input-format stream-json --output-format stream-json --verbose --mcp-config … --permission-prompt-tool …` dan `codex app-server` (`initialize` → `thread/start` → `turn/start`) dengan server MCP palsu. Menjawab lima butir "Belum terverifikasi" di ADR, termasuk resume lintas folder dan **autentikasi penilai supervisor tanpa token tersimpan**, plus butir 6–9 integrasi penuh K-25 (skill, MCP pihak ketiga dan plugin, subagen, suntikan memori). Menetapkan versi minimum kedua CLI. **Digabung dengan 23M-0** (baris berikut): satu PR, satu titik berhenti. | `docs/design/adr-cli-di-chat.md`, `scripts/manual/spike_cli_engine.py` *(tidak dikirim)* | Pemilik menyetujui ADR yang diperbarui | Rekaman event spike disimpan sebagai fixture untuk 23-a dan 23-e | S-h |
| 29.0b *(asal 23M-0)* | **Mockup + rancangan, BERHENTI.** Mockup di `mockup-fase-22.html` tab baru "Engine modes": (1) pemilih enam mode di composer (urutan KM-1, ikon atau lencana per mode, model di dalam mode, keadaan: siap, belum terpasang, belum masuk akun, kuota habis, belum didukung); (2) pembatas "Switched to …" dan isi paket yang bisa dibuka; (3) Settings > Models & keys per mode (KM-4); (4) Settings > Subagents: pilihan mesin per profil dan bagian "Built-in subagents" yang ringkas (KM-5); lebar 720/1280/1920, terang dan gelap. Rancangan di `docs/design/adr-cli-di-chat.md` bagian baru "Mode mesin dan serah-terima": skema peta mesin → id sesi per percakapan (menggantikan kolom tunggal "mesin, id sesi CLI" di 23-a bila perlu; keputusan migrasi milik pemilik), batas ukuran paket, kapan sesi dianggap kedaluwarsa, siapa yang membuat ringkasan (model peran `light`), dan perilaku bila pergantian terjadi saat giliran berjalan (ditolak, tunggu selesai). Tiap pilihan visual ditanyakan ke pemilik. | `docs/design/mockup-fase-22.html`, `docs/design/adr-cli-di-chat.md` | Pemilik memilih mockup dan menyetujui rancangan | — | S-h |
| 29.1 *(asal 23-a0)* | **Kerangka mesin netral vendor (K-24).** `cli_engine/base.py` (`AgentEngine`, `EngineSession`, `EngineCapabilities`), `events.py` (skema event bersama → K12), `registry.py` + `GET /api/engines`, `session_manager.py`, `auth_env.py`, `transport/`, dan himpunan test kontrak dengan `FakeEngine`. Belum ada mesin nyata; belum ada UI. Bentuk mengikuti [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md). | `cli_engine/` *(baru)*, `routers/engines.py` *(baru)* | `FakeEngine` lulus test kontrak; enam invarian dokumen arsitektur punya test | test kontrak dengan biner palsu; invarian izin, token, mati bawaan | S-h |
| 29.2 *(asal 23-a)* | **Adapter Claude Code + penerjemah event** (di atas kerangka 23-a0). Satu proses `claude` stream-json per percakapan aktif lewat `process_manager`; berhenti setelah diam, dilanjutkan dengan `--resume`. Event → `kind` activity stream K12 dan teks mengalir di `chat_pipeline`. Kolom percakapan baru: mesin, model CLI, id sesi CLI, folder kerja (migrasi). Lingkungan anak `executor.minimal_env` tanpa kunci Works dan tanpa token tersimpan; tool bawaan berkas/Bash dimatikan sampai 23-b. Di balik pengaturan mati bawaan. Stop memakai 14c-1; output mengalir memakai frame 14c-2; tiap giliran dicatat di tabel 14c-3 (biaya kosong); steer diantre ke giliran berikut (14c-6). | `cli_engine/session.py`, `cli_engine/claude.py`, `cli_engine/events.py` *(baru)*, `chat_pipeline/stream_response.py`, `process_manager.py`, migrasi *(baru)* | Percakapan dengan mesin Claude Code menjawab mengalir, aktivitas tampil sebagai baris K12, percakapan berlanjut setelah Works dimulai ulang | Fixture rekaman event → urutan `kind`; biner palsu: mulai, diam, resume, keluar galat, kuota habis (galat K9), proses yatim dibersihkan | S-h |
| 29.3 🔒 *(asal 23-b)* | **Izin satu pintu + mode.** Works MCP sesi (127.0.0.1, token acak per proses) dengan tool `approve`; `--permission-prompt-tool` menunjuknya, sehingga izin Bash/Edit/Write/WebFetch tampil sebagai kartu izin Works (K2) dan jawabannya kembali ke CLI. Mode Manual → `default`, Plan → `plan`, Auto → `acceptEdits`. Stop menghentikan giliran. | `cli_engine/permissions.py` *(baru)*, `mcp_serve.py`, `approval_policy.py`, kartu izin | Tidak ada tool bawaan CLI yang berjalan tanpa kartu di mode Manual; `bypassPermissions` tidak pernah dipakai | Biner palsu memanggil `approve`: allow once, allow for this chat, deny, kedaluwarsa; token sesi lain ditolak; matriks mode | S-h |
| 29.4 🔒 *(asal 23-c)* | **Semua tool Works lewat MCP (K-20).** Works MCP sesi memberi tool dari `tool_registry` ke CLI. Tiap panggilan masuk jalur eksekusi tool Works yang sama dengan chat biasa (`approval_policy`, mode kerja, `audit_log`, penyamaran rahasia, `untrusted`). Tool yang di Works terkunci untuk subagen tetap terkunci. | `cli_engine/works_mcp.py` *(baru)*, `mcp_serve.py`, `tool_registry.py` | Setiap tool tulis Works yang dipanggil CLI memunculkan kartu izin yang sama dengan chat biasa | Test matriks: semua tool tulis butuh izin; tool hanya-baca jalan; keluaran ditandai `untrusted`; rahasia tersamar; token salah ditolak | S-h |
| 29.5 🔒 *(asal 23-c2)* | **Integrasi penuh (K-25).** Di atas Works MCP sesi 23-c, sesuai jawaban ADR 23-0 butir 6–9: skill Works (`list_skills`/`load_skill`, hanya skill yang disetujui, lolos `injection_scan`); server MCP pihak ketiga dan tool plugin diproksi lewat Works MCP dengan pin dan cek OSV yang sama; tool `delegate` menjalankan profil subagen Works dengan pagar token dan izinnya; konteks memori relevan disuntik sesuai ADR. Codex mengikuti bila 23-e sudah ada; bila belum, Codex menyusul di 23-e. | `cli_engine/works_mcp.py`, `cli_engine/context.py` *(baru)*, `mcp_serve.py`; nama dipastikan di 23-0 | CLI bisa memuat skill Works, memanggil tool server MCP pihak ketiga dan plugin, mendelegasikan ke subagen Works, dan melihat memori relevan, semuanya dengan kartu izin dan `audit_log` yang sama dengan chat biasa | Test matriks: skill belum disetujui tidak tampil; tool MCP pihak ketiga tanpa pin ditolak; `delegate` patuh pagar token; nama tool bentrok; memori tersuntik dibatasi ukuran dan ditandai `untrusted` bila asalnya tidak tepercaya | S-h |
| 29.6 🔒 *(asal 23-e)* | **Adapter Codex app-server.** JSON-RPC stdio: `initialize`, `thread/start`/`resume`/`fork`, `turn/start`/`steer`/`interrupt`, `model/list`; permintaan approval → kartu Works; event `item/*` → K12. Login ChatGPT milik CLI (K-5). | `cli_engine/codex.py` *(baru)*, `cli_engine/events.py` | Percakapan dengan mesin Codex setara 23-a sampai 23-c | Fixture rekaman 23-0; biner palsu: approval, interrupt, steer, keluar galat | S-h |
| 29.7 🔒 *(asal 23M-a)* | **Sesi per mesin per percakapan (backend).** Tabel atau kolom sesuai 23M-0 (migrasi nomor kosong berikutnya): percakapan menyimpan mesin aktif dan id sesi tiap mesin yang pernah dipakai. `PATCH /api/conversations/{id}/engine` (`mode`, `model`) mengganti mesin aktif; ditolak 409 `conversation_busy` saat giliran berjalan. Mode "Ollama (Local)" menolak model non-lokal; mode "Works (Cloud)" menolak model lokal. Adapter 23-a, 23-e, 23X-a membaca id sesi dari peta ini untuk resume. | migrasi *(baru)*, `store/chat_data.py` (atau modul percakapan yang dipastikan di audit mini), `routers/conversations.py`, `cli_engine/session_manager.py` | Ganti mesin dan kembali lagi melanjutkan sesi asli mesin itu; mode lokal tidak pernah memakai provider cloud | `test_migration_upgrade.py`; test ganti mesin (pertama kali, kembali, sesi kedaluwarsa, saat sibuk); test batas mode lokal/cloud; `test_route_inventory.py` | S-h |
| 29.8 🔒 *(asal 23M-b)* | **Paket serah-terima (KM-3).** `engine_handoff.py` *(baru)* menyusun paket dari `running_summary`, pesan terakhir, `tool_checkpoints`, aktivitas, folder, todo, goal, dan memori relevan (dilewati untuk mesin tanpa memori Works); ringkasan oleh peran `light`; dibatasi ukuran dari 23M-0; disuntik di giliran pertama mesin baru lewat jalur instruksi tiap mesin; bagian dari sumber tidak tepercaya ditandai `untrusted`. Pembatas di transkrip disimpan sebagai baris dengan isi paket (bisa dibuka di UI). | `engine_handoff.py` *(baru)*, `chat_pipeline/stream_response.py`, `cli_engine/claude.py`, `cli_engine/codex.py`, `cli_engine/acp.py`, `conversation_summary.py` | Mesin baru menjawab pertanyaan tentang isi percakapan sebelumnya dengan benar tanpa diulang pemilik; paket tidak memuat rahasia | Test: paket dari percakapan berisi tool, berkas berubah, todo, goal; batas ukuran; `untrusted` dari web; tanpa memori untuk Hermes/OpenClaw; `test_logging_privacy.py`; satu skenario live per mesin di 23M-e. Audit `securitymaxxing:diff` + `llm` | S-h |
| 29.9 🔒 *(asal 23-g)* | **`coding_agent` memakai mesin baru; token lama dihapus (K-4).** `coding_agent` menjalankan sesi CLI di worktree lewat `cli_engine`, bukan `claude -p` satu-tembak. Rahasia `claude_code_oauth_token` dihapus lewat "Remove token…" (`ConfirmDialog`). Penilai supervisor mengikuti ADR 23-0. | `external_agents.py`, `tools_coding_agent.py`, `supervisor/judge_runner.py`, `routers/external_agents.py`, `external-agents-section.tsx` | Tidak ada token langganan di `secrets`; `coding_agent` dan penilai tetap jalan | `test_external_agents.py`, `test_coding_agent.py`, `test_supervisor_judge.py` | S-h |
| 29.10 🔒 *(asal 23-f)* | **Otomasi dan kanal lewat CLI (K-23).** Jadwal, webhook, Telegram, WhatsApp, email boleh memilih mesin CLI, **mati bawaan per jadwal dan per kanal**; batas jumlah run CLI otomatis per hari; henti darurat 22.6-b ikut menghentikan; tanpa folder kecuali dipilih di jadwal. Progres kanal memakai gelembung 14c-7. | `scheduler.py`, `webhooks.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`, `components/settings/automations-section.tsx`, `remote-section.tsx` | Jadwal dengan mesin CLI jalan bila dinyalakan, berhenti saat batas harian atau jeda | Test pemicu × (mati bawaan, nyala, batas harian, jeda); test pengirim kanal tak dikenal tetap diabaikan | S-h |
| 29.11 *(asal 23-d + 23M-c + pemilih 23X-d, dilebur)* | **UI pemilih enam mode + folder + nama model ramah.** Satu irisan yang mengerjakan isi tiga baris asal di bawah tabel: pemilih enam mode KM-1 di composer (mockup 29.0), model di dalam mode, keadaan mode tidak siap dengan tautan ke Settings, pembatas "Switched to … · context passed", pemilih folder dari Access, catatan satu kali per mesin luar; mode Hermes/OpenClaw tampil otomatis bila profil 32.2/32.3 terpasang (lencana Cloud/Local dari provider agen). Ditambah temuan lebur C-02 dan C-09 (tabel lebur di bawah). | `components/model-picker.tsx`, composer (`chat-composer.tsx`), rute folder per percakapan, komponen daftar pesan chat, `lib/chat-store.ts`, `components/settings/external-agents-section.tsx` (status CLI), `works-design.md` Lampiran A §11 | Semua keadaan mockup 29.0 ada; ganti mode di tengah chat menampilkan pembatas dan jawaban berikutnya dari mesin baru | Vitest pemilih (enam mode, keadaan, mode lokal hanya model lokal), folder, pembatas; test rute; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 29.12 *(asal 23-h)* | **Audit fase + dokumen.** `tools-and-permissions.md`, `security-model.md`, kasus `uji-kapabilitas.md`; uji live pemilik dengan kedua CLI. Ditambah rilis 1.14.0. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

Baris asal 29.11 (disalin, untuk brief):

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 29.11 *(asal 23-d)* | **UI: pemilih model dan folder.** Mode Claude Code dan Codex di pemilih composer mengikuti struktur enam mode mockup 23M-0 (KM-1), tampil bila CLI terpasang dan masuk; model Codex dari `model/list`, model Claude dari alias resmi. Pemilih folder di composer dari daftar Access; ganti folder di tengah sesi = mulai ulang proses dengan resume. Catatan satu kali "Some Works features are not used with Claude Code". Keadaan: belum terpasang, belum masuk, kuota habis. | `components/model-picker.tsx`, composer, rute folder per percakapan, `components/settings/external-agents-section.tsx` (status CLI), `apple-design.md` §11 | Semua keadaan mockup tab "CLI di chat" ada; teks dibuat klien | Vitest pemilih model dan folder; test rute; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 29.11 *(asal 23M-c)* | **UI pemilih enam mode + pembatas.** Pemilih di composer sesuai mockup 23M-0 dan KM-1, menggantikan pengelompokan model di 23-d dan 23X-d; model dipilih di dalam mode; keadaan mode tidak siap dengan tautan ke Settings. Pembatas "Switched to … · context passed" dengan isi paket bisa dibuka. Keyboard dan pembaca layar menjangkau semua mode. | `components/model-picker.tsx`, composer, komponen daftar pesan chat, `lib/chat-store.ts`, `apple-design.md` §11 | Semua keadaan mockup ada; ganti mode di tengah chat menampilkan pembatas dan jawaban berikutnya dari mesin baru | Vitest pemilih (enam mode, keadaan, mode lokal hanya model lokal), pembatas; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 29.11 *(asal 23X-d)* | **UI agen eksternal.** Mode Hermes dan OpenClaw di pemilih composer mengikuti struktur enam mode 23M-0 (KM-1), dengan lencana Cloud/Local dari provider agen, tampil hanya untuk agen yang terpasang; catatan satu kali tentang batas (memori, skill, jadwal Works tidak dipakai; izin mengikuti agen itu); status di pane Coding agents; keadaan belum terpasang, belum dikonfigurasi, galat. Mockup ditanyakan ke pemilik sebelum implementasi. | `components/model-picker.tsx`, `components/settings/external-agents-section.tsx`, `apple-design.md` §11 | Semua keadaan mockup ada | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-h |

| Irisan | Temuan tambahan yang dikerjakan di sana |
|---|---|
| 29.11 (asal 23-d) | Nama model ramah di pemilih model, dengan tanda "needs a key" untuk provider tanpa kunci; id mentah panjang tidak terpotong tanpa nama (C-02, foto pemilik). Tooltip Attach "Attach files (up to 5)", rincian saat berkas ditolak (C-09) |

### Fase 30 Composer dan katalog (rilis 1.14.1)

Dari D4 dan D5 (KB-5, KB-6). Mockup disetujui pemilik 2026-11-24: `mockup-fase-25-34.html` tab D4 dan D5. Setelah 29.11 karena berkas composer sama.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 30.1 *(baru, D5)* | **Data item menu `/`.** `lib/composer-commands.ts` *(baru)* menyusun item dari: aksi tetap (Add files), fitur Works yang ada (daftar final dari audit mini; usulan: Side chat `/btw`, Usage, New document, Schedule a task), skill terpasang (rute skill yang ada), perintah plugin (15.8-f); tiap item punya jenis dan nama ikon lucide; urutan Aksi → Fitur Works → Skill → Plugin; filter tanpa beda huruf besar. | `lib/composer-commands.ts` *(baru)*, pemanggil di `chat-composer.tsx` | Daftar sama dengan perilaku menu sekarang ditambah jenis dan urutan baru; tidak ada perintah yang hilang | Vitest penyusun daftar (urutan, filter, skill kosong, plugin) | S-m |
| 30.2 *(baru, D5)* | **UI menu `/` + pil perintah.** Sesuai `mockup-fase-25-34.html` tab D5: panel di atas composer (popover radius 12, bayangan melayang), seksi Actions / Works / Skills dengan ikon, item pertama terpilih, filter diketik langsung di composer setelah `/`, petunjuk "Type to filter · ↑↓ to move · Enter to choose · Esc to close" di dasar; pilihan menjadi pil aksen di composer yang terhapus sekali Backspace; keadaan terbuka, difilter, kosong, sesudah memilih. | `chat-composer.tsx`, `composer-editor.tsx`, `works-design.md` Lampiran A §11 | Semua keadaan tab D5 ada; keyboard dan pembaca layar menjangkau daftar | Vitest menu dan pil; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 30.3 *(baru, D4, KB-5)* | **UI Popular MCPs.** Sesuai `mockup-fase-25-34.html` tab D4: bagian "Popular MCPs" (judul 17 px) di puncak pane Plugins, segmented ikon 3 / 5 / 1 di kanan judul (mode 5 menyembunyikan deskripsi dan "By"), 5 kolom jatuh ke 3 di bawah 900 px; kartu: monogram 40 px (logo resmi hanya bila tercatat di `docs/PROVENANCE.md`), nama, deskripsi 2 baris, "By …", Set Up memakai alur pasang + cek OSV yang ada (22.6-a); keadaan belum terpasang, terpasang, cek OSV berjalan. Entri dari katalog terkurasi Fase 19 (penanda "popular" ditambahkan di data katalog bila belum ada). | `components/settings/plugins-section.tsx`, data katalog (dipastikan audit mini), `docs/PROVENANCE.md`, `works-design.md` Lampiran A §11 | Semua keadaan tab D4 ada; Set Up memakai alur yang sama dengan daftar katalog | Vitest grid dan segmented; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 30.4 | **Audit fase + rilis 1.14.1.** | dokumen | Rilis 1.14.1 terbit | — | S-m |

### Fase 31 Sesi worktree (rilis 1.15.0) 🔒

Disalin dari rencana-fase-22.md §5 23W, ditambah D3 (KB-4):

Disetujui pemilik 2026-11-20. Satu sesi (percakapan induk) bisa memulai sesi lain (sesi anak) yang bekerja sendiri di git worktree terpisah; hasilnya dikembalikan ke induk. Sesi anak adalah percakapan biasa, jadi bisa memakai subagen Works, tool, skill, dan memori seperti chat biasa. Mesin sesi anak bisa model bawaan Works atau mesin CLI Fase 23. Worktree dan subagen buatan CLI sendiri (K-26 sampai K-30 di [adr-cli-di-chat.md](adr-cli-di-chat.md)) memakai relasi dan tampilan yang sama. Rancangan: `docs/design/adr-sesi-worktree.md` *(baru, ditulis di 23W-0)*. Audit fase: `code-review` + `securitymaxxing:diff` + `authz` + `llm`.

Fondasi yang sudah ada dan dipakai ulang (bukan ditulis ulang): `worktrees.py` (`create`, `list_worktrees`, `remove`, `resolve_worktree`, `git_info`), tabel `agent_runs` (`worktree_path`, `branch`, `base_commit`, `conversation_id`), rute `/api/conversations/{id}/git/worktree`, folder kerja per percakapan, `run_manager.py` dan `background.py` (kerja latar tahan restart), penjaga folder `run_manager.py:274` dan 409 `conversation_busy`, kartu Subagents `components/inspector/subagents-card.tsx`, daftar riwayat `components/sidebar-recents.tsx`.

Istilah UI: "session" untuk percakapan, "worktree session" untuk sesi anak (dipastikan di kamus istilah ramah saat 23W-0). Teks UI mengikuti §3.


Titik berhenti: ADR dan mockup 23W-0; tinjauan keamanan pemilik sebelum merge 23W-b, 23W-c, 23W-f; uji live pemilik sebelum rilis 1.15.0. 23W-f butuh 23-a, 23-e, dan jawaban 23-0; bila Fase 23 belum lengkap, 23W-a sampai 23W-e tetap bisa dikerjakan untuk mesin Works.

Tampilan D3 sudah disetujui pemilik 2026-11-24 di `mockup-fase-25-34.html` tab D3 (pemilih model di kartu `start_session`, kartu laporan dengan Review diff / Merge into <cabang>… / Clean up worktree…, ConfirmDialog merge, keadaan kotor). Mockup 31.0 hanya menggambar bagian 23W yang belum ada di tab itu.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 31.0 *(asal 23W-0)* | **ADR + mockup, BERHENTI.** `docs/design/adr-sesi-worktree.md` menjawab: (1) model data: kolom `parent_conversation_id`, `session_kind` (`chat`/`worktree`), `child_status` (`starting`/`working`/`waiting`/`done`/`failed`/`stopped`), tautan ke baris `agent_runs` dan worktree; (2) siklus hidup dan perilaku saat Works dimulai ulang; (3) batas: jumlah sesi anak serentak per induk dan total (usulan bawaan 3), kedalaman (usulan: sesi anak tidak boleh membuat sesi anak), pagar token dan batas belanja 22.6-d per sesi anak; (4) bentuk laporan balik ke induk (kartu ringkasan + tautan; induk otomatis memulai giliran baru atau menunggu pemilik); (5) izin: kartu izin sesi anak muncul di Inbox dan rail induk, sesi anak tidak mewarisi "allow for this chat" milik induk; (6) mode kerja anak (Manual/Plan/Auto), usulan tidak boleh lebih longgar dari induk; (7) pembersihan worktree: kapan ditawarkan, ditolak bila ada perubahan belum di-commit atau komit belum di-merge; (8) penggabungan hasil: hanya laporan dan cabang, Works tidak merge atau push otomatis; (9) deteksi worktree dan subagen buatan CLI (mengikuti jawaban 23-0 butir 8); (10) henti darurat 22.6-b dan Stop di induk: ikut menghentikan sesi anak atau tidak. Mockup di `mockup-fase-22.html` tab baru "Worktree sessions": baris anak di sidebar di bawah judul induk (K-30), kartu sesi anak dan kartu subagen CLI di rail (K-29), kartu laporan balik di percakapan induk, kartu izin dari sesi anak, dialog pembersihan. Tiap pilihan visual ditanyakan ke pemilik (pilihan ganda, rekomendasi pertama). **Ditambah D3:** ADR juga menjawab (10) pemilih model pekerja di kartu `start_session` dengan saran model anak ≤ model induk (saran, bukan kunci; model di atas induk boleh dengan peringatan kuning); (11) merge lokal ke cabang induk tanpa push dan bersihkan worktree sebagai dua aksi pemilik terpisah dengan `ConfirmDialog`, mati bila worktree kotor atau konflik. | `docs/design/adr-sesi-worktree.md` *(baru)*, `docs/design/mockup-fase-22.html` | Pemilik menyetujui ADR dan memilih mockup | — | S-h |
| 31.1 🔒 *(asal 23W-a)* | **Relasi induk–anak (backend).** Migrasi nomor kosong berikutnya: kolom di tabel percakapan sesuai ADR, indeks `parent_conversation_id`, baris lama `session_kind = chat`. Store: buat anak, daftar anak per induk, ubah status, putus relasi saat induk dihapus (anak tidak ikut terhapus tanpa konfirmasi). Rute `GET /api/conversations/{id}/children` dan field induk/anak di daftar percakapan. Rute tidak masuk daftar putih remote kecuali ADR menetapkan lain. | migrasi *(baru)*, `store/chat_data.py` (atau modul percakapan yang dipastikan di audit mini), `routers/conversations.py`, `docs/code-map.md` | Relasi tersimpan dan terbaca; status hanya berpindah lewat transisi yang sah; hapus induk tidak menghapus anak diam-diam | `test_migration_upgrade.py`; test store (buat, daftar, transisi sah dan tidak sah, hapus induk); `test_route_inventory.py` | S-h |
| 31.2 🔒 *(asal 23W-b)* | **Tool `start_session` + runner latar.** Tool untuk agent induk: brief, judul, mesin (Works, atau CLI bila Fase 23 tersedia), cabang dasar. Membuat worktree lewat `worktrees.create` di folder kerja induk (harus repo git dan diizinkan di Access), membuat percakapan anak dengan brief sebagai pesan pertama, lalu menjalankannya di latar lewat `run_manager`. Selalu lewat kartu izin (tool tulis). Menegakkan batas ADR: serentak, kedalaman, pagar token, `budget_guard` 22.6-d, `automation_paused` 22.6-b. Tool `message_session` mengirim tindak lanjut ke anak; `list_sessions` hanya-baca. Sesi anak memakai subagen Works seperti chat biasa. **Ditambah D3:** argumen `model` di `start_session` (saran agent induk, bisa diganti pemilik di kartu sebelum Launch). | `tools_sessions.py` *(baru)*, `tool_registry.py`, `run_manager.py`, `background.py`, `worktrees.py` (hanya bila perlu fungsi kecil), `approval_policy.py`, `docs/tools-and-permissions.md` | Induk memulai dua sesi anak di worktree berbeda; keduanya berjalan bersamaan tanpa saling menimpa folder; melewati batas ditolak dengan galat jelas; folder bukan repo git atau di luar Access ditolak; restart Works melanjutkan atau menandai sesi anak sesuai ADR | Test dengan repo git sementara dan model palsu: mulai, batas serentak, kedalaman, folder tidak sah, budget habis, jeda darurat, restart, subagen di dalam anak; `test_logging_privacy.py` | S-h |
| 31.3 🔒 *(asal 23W-c)* | **Laporan balik + izin latar.** Saat anak selesai, gagal, atau menunggu, induk menerima kartu laporan (judul, status, ringkasan hasil, cabang, jumlah berkas berubah) sesuai ADR; teks ringkasan ditandai `untrusted` saat dibaca agent induk. Kartu izin dari sesi anak tampil di Inbox dan rail induk dengan nama sesi anak; jawaban kembali ke anak. Notifikasi OS dan kanal lewat `notifier` dengan `dedupe_key`. | `notifier.py`, `chat_pipeline/finalize.py`, `routers/inbox.py`, `routers/session_state.py`, `tools_sessions.py` | Izin anak terlihat di Inbox dan rail induk dan bisa dijawab dari sana; laporan muncul tepat sekali per perubahan status; isi laporan tidak bisa memicu tool di induk tanpa kartu izin | Test: laporan sekali (dedupe saat restart), izin anak dijawab dari Inbox, laporan berisi teks injeksi tetap `untrusted`, anak gagal; Vitest kartu laporan | S-h |
| 31.4 🔒 *(asal 23W-f)* | **Subagen dan worktree buatan CLI (K-26, K-27, K-28).** Penerjemah event `cli_engine` memetakan event subagen CLI (sesuai temuan 23-0 butir 8) ke baris subagen yang dipakai kartu rail. Worktree buatan CLI dideteksi (event CLI atau `git worktree list` sebelum dan sesudah giliran), dicek berada di dalam folder Access, dicatat di aktivitas dan `audit_log`, lalu didaftarkan sebagai sesi worktree anak dari percakapan CLI itu. Worktree di luar Access memicu galat dan peringatan, bukan pendaftaran. Batas K-28 dipasang ke proses CLI. | `cli_engine/events.py`, `cli_engine/claude.py`, `cli_engine/codex.py`, `cli_engine/worktree_watch.py` *(baru)*, store relasi 23W-a | Subagen CLI muncul di rail; worktree buatan CLI muncul di sidebar di bawah percakapannya; Works tidak pernah menghapus worktree CLI tanpa konfirmasi | Fixture rekaman 23-0 berisi subagen dan worktree; test worktree di luar Access; test deteksi tanpa event (fallback `git worktree list`) | S-h |
| 31.5 🔒 *(baru, D3)* | **Merge lokal + bersihkan worktree.** `POST /api/conversations/{id}/worktree/merge`: merge cabang anak ke cabang induk di repo lokal, **tanpa push**; ditolak bila worktree kotor (`worktree_dirty`) atau ada konflik (`merge_conflict`), tanpa merge setengah jalan. `POST /api/conversations/{id}/worktree/cleanup` memakai `worktrees.remove` dan menandai sesi anak. Keduanya aksi pemilik dari UI (kartu laporan, menu ⋯ sidebar), bukan tool agent; tercatat di `audit_log`. | `worktrees.py`, rute percakapan (sesuai ADR 31.0) | Merge berhasil di pohon bersih; pohon kotor atau konflik ditolak tanpa perubahan; cleanup menghapus worktree dan cabang sesuai pilihan | Test dengan repo git sementara: bersih, kotor, konflik, cleanup | S-h |
| 31.6 *(asal 23W-d)* | **UI sidebar (K-30).** Baris sesi anak di bawah judul induk di `sidebar-recents.tsx` sesuai mockup terpilih: indentasi, judul, status, nama cabang; bisa dilipat; klik membuka sesi anak; menu ⋯ berisi Open, Stop, Archive, dan "Remove worktree…" (`ConfirmDialog`, ditolak bila ada perubahan belum di-commit). Status diperbarui langsung tanpa muat ulang. Sesi worktree buatan CLI (K-27) memakai baris yang sama dengan penanda mesin. Menu ⋯ ditambah "Merge into <cabang induk>…" (31.5). | `components/sidebar-recents.tsx`, `components/app-sidebar.tsx`, API percakapan di `lib/`, `apple-design.md` §11 | Semua keadaan mockup ada (berjalan, menunggu izin, selesai, gagal, dihentikan, worktree sudah dihapus); keyboard dan pembaca layar menjangkau baris anak | Vitest `sidebar-recents.test.tsx` dan `app-sidebar.test.tsx`; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 31.7 *(asal 23W-e)* | **UI rail (K-29).** Kartu "Worktree sessions" di rail induk (status tiap anak, tautan buka, izin menunggu) dan subagen CLI di `subagents-card.tsx` dengan penanda mesin, status, dan aktivitas, sesuai mockup terpilih. Kartu laporan balik di percakapan induk. Kartu laporan memakai tampilan `mockup-fase-25-34.html` tab D3 (Review diff, Merge into <cabang>…, Clean up worktree…, ConfirmDialog, keadaan kotor). | `components/inspector/subagents-card.tsx`, `components/inspector/worktree-sessions-card.tsx` *(baru)*, kartu laporan di daftar pesan chat, `apple-design.md` §11 | Keadaan mockup rail dan kartu laporan ada; subagen Works dan subagen CLI tampil dengan bentuk yang sama | Vitest kartu; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 31.8 *(asal 23W-g)* | **Audit fase + dokumen.** `tools-and-permissions.md`, `security-model.md` (sesi anak, izin latar, worktree CLI), `docs/memory.md` bila memori sesi anak berbeda, kasus `uji-kapabilitas.md`. Uji live pemilik: induk memulai dua sesi anak (satu Works, satu CLI), keduanya memakai subagen, hasil kembali ke induk, satu worktree dibersihkan. Ditambah rilis 1.15.0. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

### Fase 32 Agen eksternal lewat ACP (rilis 1.16.0) 🔒

Disalin dari rencana-fase-22.md §5 23X (tabel keputusan KX-1..KX-4 berlaku):

Disetujui pemilik 2026-11-20 (KX-1 sampai KX-4). Works menjadi GUI dan runner untuk agen eksternal seperti Hermes Agent (Nous Research) dan OpenClaw: otak, tools, memori, skill, dan provider tetap milik agen itu; Works menjalankan prosesnya, mengirim pesan, menampilkan aliran jawaban dan aktivitas, dan meneruskan permintaan izin ke kartu Works bila protokolnya menyediakan. Berbeda dengan mesin Fase 23 (Claude Code, Codex) yang memakai tool Works lewat Works MCP.

| ID | Keputusan pemilik |
|---|---|
| KX-1 | Pendekatan "Works sebagai GUI/runner", bukan mesin yang memakai tool Works. Tidak ada Works MCP untuk agen eksternal kecuali ADR 23X-0 menetapkan lain |
| KX-2 | Hanya lewat protokol terprogram resmi (diutamakan ACP, Agent Client Protocol). Agen tanpa protokol resmi tidak didukung; Works tidak membungkus terminal |
| KX-3 | Satu adapter ACP umum di atas kerangka netral vendor `cli_engine/` (K-24), lalu profil per agen; bukan adapter khusus per agen kecuali protokolnya bukan ACP |
| KX-4 | Instalasi, pembaruan, akun, dan kunci agen eksternal urusan pemilik; Works tidak mengunduh paket dan tidak menyimpan kunci agen itu. Batas keamanan diterima: tool agen eksternal berjalan dengan aturan izinnya sendiri |


Titik berhenti: ADR 23X-0; tinjauan keamanan pemilik sebelum merge 23X-a; uji live pemilik sebelum rilis 1.16.0. 23X butuh kerangka 23-a0 (29.1) dan pemilih 29.11.

Tidak ada irisan UI pemilih sendiri: 23X-d dilebur ke 29.11.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 32.0 *(asal 23X-0)* | **ADR riset + spike, BERHENTI.** `docs/design/adr-agen-eksternal.md` *(baru)*: membaca dokumentasi resmi Hermes Agent dan OpenClaw pada hari itu (kutip dengan tanggal): apakah ada ACP atau protokol terprogram lain, versi minimum, dukungan Windows (asli atau WSL), aliran teks, event tool, permintaan izin dan bentuk balasannya, resume sesi, pilihan model dan provider, lokasi data dan transkrip, lisensi. Spike tidak dikirim, dengan instalasi milik pemilik (Hermes lokal di `D:\AI\Hermes\hermes-agent` hanya dibaca; tidak membuka `auth.json`, `config.yaml`, `.env`). Menetapkan: agen mana yang didukung, apa yang tampil di Works (aktivitas K12, kartu izin), apa yang tidak berlaku (tabel seperti "Fitur Works yang tidak berlaku" di `adr-cli-di-chat.md`), dan apakah Works MCP ditawarkan sebagai opsi, termasuk tool hanya-baca `memory_search` agar memori Works bisa dibaca agen eksternal (KM-6), serta apakah agen itu bisa dijalankan sebagai subagen Works (KM-5). | `docs/design/adr-agen-eksternal.md` *(baru)*, `scripts/manual/spike_acp.py` *(tidak dikirim)* | Pemilik menyetujui ADR; agen tanpa protokol resmi dicatat sebagai tidak didukung | Rekaman event spike disimpan sebagai fixture | S-h |
| 32.1 🔒 *(asal 23X-a)* | **Adapter ACP umum.** `cli_engine/acp.py` *(baru)*: klien ACP lewat stdio (JSON-RPC), inisialisasi, sesi baru/lanjut, kirim giliran, batal; event → `kind` activity stream K12; permintaan izin → kartu izin Works (bila protokol menyediakan) dengan jawaban kembali ke agen; tanpa permintaan izin = kartu tidak muncul dan catatan batas KX-4 tampil. Lingkungan anak `executor.minimal_env` tanpa kunci Works. Proses lewat `process_manager`; Stop memakai 14c-1; tiap giliran dicatat di `usage_calls` (`engine` baru sesuai ADR, biaya kosong). Lulus test kontrak `AgentEngine` 23-a0. | `cli_engine/acp.py` *(baru)*, `cli_engine/registry.py`, `cli_engine/events.py`, `process_manager.py`, migrasi bila `engine` butuh nilai baru di `usage_calls` | Agen ACP palsu bisa diajak bicara dari Works dengan aliran, aktivitas, izin, Stop, dan resume | Test kontrak dengan biner ACP palsu: mulai, giliran, aliran, izin (allow/deny/kedaluwarsa), batal, keluar galat, proses yatim dibersihkan; kunci Works tidak ada di lingkungan anak | S-h |
| 32.2 *(asal 23X-b)* | **Profil Hermes Agent** (bila didukung ADR). Deteksi instalasi dari lokasi resmi yang dipin, versi minimum, perintah ACP dari ADR, keadaan: belum terpasang, belum dikonfigurasi, siap. | `cli_engine/profiles/hermes.py` *(baru)*, `cli_engine/registry.py` | Percakapan dengan Hermes dari Works menjawab mengalir dan berlanjut setelah Works dimulai ulang | Fixture rekaman 23X-0; biner palsu per keadaan | S-m |
| 32.3 *(asal 23X-c)* | **Profil OpenClaw** (bila didukung ADR). Sama dengan 23X-b untuk OpenClaw. | `cli_engine/profiles/openclaw.py` *(baru)*, `cli_engine/registry.py` | Sama dengan 23X-b | Sama dengan 23X-b | S-m |
| 32.4 *(asal 23M-d)* | **Settings > Models & keys per mode (KM-4).** Bagian per mode dengan status dan tautan pengaturan; daftar provider mesin Works tetap satu dengan lencana Local/Cloud; status Claude Code, Codex, Hermes, OpenClaw dipindah atau ditautkan dari pane Coding agents sesuai mockup. | `components/settings/providers-section.tsx`, `components/settings/external-agents-section.tsx`, `routes/settings.tsx`, `lib/settings-index.ts`, `apple-design.md` §11 | Semua keadaan mockup ada; tidak ada pengaturan yang hilang atau tampil di dua tempat tanpa alasan | Vitest pane; `settings-index` (`SOURCE_PANE`); uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 32.5 *(asal 23M-e)* | **Settings > Subagents (KM-5) + audit fase.** Pilihan mesin per profil subagen (hanya mesin yang didukung ADR), migrasi kolom mesin di profil bila 23M-0 menyetujui; bagian "Built-in subagents" hanya-baca, satu baris per mesin, rincian di balik pengungkapan. Lalu audit fase: `security-model.md`, `tools-and-permissions.md`, kasus `uji-kapabilitas.md`; uji live pemilik: satu percakapan berganti Works → Claude Code → Codex → Works dan konteks tetap terbawa. | `components/settings/subagents-section.tsx`, `store/subagents.py`, migrasi bila perlu, dokumen | Profil subagen bisa memakai mesin yang didukung; bagian bawaan ringkas sesuai mockup; kasus live lulus | Vitest; test store profil; uji Electron; uji live pemilik | S-h |
| 32.6 *(asal 23X-e)* | **Audit + dokumen.** `security-model.md` (batas KX-4), `tools-and-permissions.md`, kasus `uji-kapabilitas.md`; uji live pemilik dengan agen yang didukung. Ditambah rilis 1.16.0 (23X dan 23M). | dokumen | Kasus live lulus oleh pemilik | — | S-m |

### Fase 33 Kanal: berkas dan mesin (rilis 1.17.0) 🔒

D2 (KB-2, KB-3) ditambah 23R. Disalin dari rencana-fase-22.md §5 23R (tabel keputusan KR-1..KR-5 berlaku):

Disetujui pemilik 2026-11-20 (KR-1 sampai KR-5). Keadaan sekarang (diaudit 2026-11-20): remote tidak menjalankan model sendiri; halaman remote dan kanal mengirim pesan ke backend di laptop pemilik, dan daftar putih remote mengizinkan `POST /api/chat/(stream|ask-user-response|action-response)` serta `GET /api/(models|roles|providers)` (`remote_access.py:45`, `:56`), jadi model mana pun yang terdaftar (termasuk Ollama) sudah bisa dipakai dari remote. Yang belum ada: memilih atau mengganti mesin dari remote (rute 23M-a tidak di daftar putih; pemilih 23M-c tidak menyebut halaman remote), dan Hermes/OpenClaw di kanal (23-f hanya Claude Code dan Codex).

| ID | Keputusan pemilik |
|---|---|
| KR-1 | Telegram dan WhatsApp memilih mesin dan model lewat perintah: `/model` kapan saja, dan setelah `/new` Works mengirim menu bernomor (langkah 1: enam mode KM-1; langkah 2: model di mode itu). Pemilik membalas dengan nomor. Mesin bisa diganti di tengah percakapan dengan paket serah-terima KM-3. Halaman remote (PWA) memakai pemilih enam mode yang sama dengan desktop |
| KR-2 | Perangkat remote view-only (22.4-a, `can_approve = 0`) **boleh** memakai mesin CLI dan agen eksternal. Izin menyetujui tool tetap mengikuti 22.4-a (view-only tidak bisa menyetujui kartu izin) |
| KR-3 | Hermes dan OpenClaw boleh dipakai di kanal (Telegram, WhatsApp, email), jadwal, dan webhook dengan perlakuan sama seperti 23-f: mati bawaan per kanal dan per jadwal, batas jumlah run per hari, ikut berhenti saat henti darurat 22.6-b |
| KR-4 | **Setiap aksi memilih atau mengganti mesin dari remote meminta konfirmasi.** Kanal: Works membalas ringkasan ("Switch to Codex · gpt-x? Reply 1 to confirm, 2 to cancel") dengan masa berlaku (pola persetujuan angka 21.8); tanpa konfirmasi dalam masa berlaku = batal. PWA: `ConfirmDialog`. Berlaku juga untuk pilihan pertama setelah `/new` |
| KR-5 | Hanya pengirim di allowlist kanal yang bisa memakai `/model` dan menu; pengirim lain diabaikan seperti perintah kanal lain. Email tidak mendapat menu pemilihan; email memakai mesin bawaan yang diatur di pane Remote |


Titik berhenti: teks dan mockup 23R-0; tinjauan keamanan pemilik sebelum merge 23R-a, 23R-b, 23R-c; uji live pemilik sebelum rilis 1.17.0. 23R butuh 29.7, 29.8, 29.11, 29.10, Fase 32, dan 27.1.

Tampilan D2 sudah disetujui pemilik 2026-11-24 di `mockup-fase-25-34.html` tab D2 (Telegram: daftar bernomor + tombol inline angka dan Cancel; WhatsApp: balas angka; kartu Allow/Deny dengan nama, ukuran, path lengkap, peringatan di luar folder kerja; tombol cepat).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 33.0 *(asal 23R-0)* | **Teks dan mockup, BERHENTI.** Teks pesan kanal (menu bernomor langkah 1 dan 2, konfirmasi KR-4, batal, kedaluwarsa, mode belum siap, galat) dalam bahasa Inggris sesuai kamus istilah ramah; masa berlaku konfirmasi (usulan 5 menit, mengikuti 21.8); mockup halaman remote (pemilih enam mode, `ConfirmDialog`, keadaan view-only) dan kartu kanal di pane Remote (mesin bawaan email, sakelar per kanal KR-3). Tiap pilihan teks dan visual ditanyakan ke pemilik. Tampilan berkas D2 tidak digambar ulang (sudah di tab D2). | `docs/design/mockup-fase-22.html`, `docs/design/rencana-fase-22.md` (lampiran teks kanal) | Pemilik menyetujui teks dan mockup | — | S-m |
| 33.1 🔒 *(baru, D2, KB-2, KB-3)* | **Kirim berkas: aturan dan batas.** `tools_send.py`: WhatsApp boleh `file_path` (sebelumnya hanya Telegram); `MAX_REMOTE_SEND_FILE_BYTES = 50 MB` di `upload_limits.py` (galat `file_too_large` dengan ukuran); berkas di seluruh disk boleh lewat kartu izin, dengan penanda "outside work folders" bila di luar folder kerja (KB-3); daftar rahasia diblokir keras sebelum kartu (`.env*`, `.ssh/`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_*`, folder sistem Windows dan Program Files; dipusatkan dengan pemeriksa path rahasia yang ada bila ada); kartu selalu muncul, juga di Auto (KB-2); tujuan dan path dikunci saat kartu dibuat (15.6-c). | `tools_send.py`, `upload_limits.py`, pemeriksa path (dipastikan audit mini) | WA menerima berkas lewat kartu; berkas rahasia ditolak tanpa kartu; > 50 MB ditolak; Auto tetap kartu | Test per aturan (WA, ukuran, tiap pola rahasia, di luar folder kerja, Auto, path diganti setelah kartu) | S-h |
| 33.2 🔒 *(baru, D2)* | **Sidecar WhatsApp `send_file`.** Perintah sidecar `send_file` (path yang sudah disetujui, nama, mime, caption) dan `WhatsAppGateway.send_to_chat` untuk berkas; dipakai ulang oleh `group_send` (34.4). | `whatsapp_sidecar/sidecar.py`, `whatsapp_gateway.py` | Berkas terkirim ke chat WA pemilik di uji live; galat sidecar menjadi galat tool yang jelas | Test dengan sidecar palsu (sukses, galat, berkas hilang) | S-h |
| 33.3 *(baru, D2)* | **Tombol cepat dan pilihan bernomor.** Telegram: setelah giliran yang membuat berkas, tombol inline "Send <berkas> here" (maks 3; lebih = "Send files…" → daftar bernomor nama/ukuran/tanggal dengan tombol angka dan Cancel). WhatsApp: "Reply 1 to get <berkas>" dan daftar bernomor. Semua jalur membuka kartu izin (KB-2). Arahan prompt kanal agar agent memakai `send_message(file_path)`. | `telegram_gateway.py`, `whatsapp_gateway.py`, prompt kanal | Semua keadaan tab D2 terjadi di kanal nyata; tidak ada berkas terkirim tanpa kartu | Test gateway (tombol, angka, kedaluwarsa, Cancel) | S-m |
| 33.4 🔒 *(asal 23R-a)* | **Perintah kanal `/model` dan menu `/new` (KR-1, KR-4, KR-5).** Keadaan menu per chat kanal (langkah, pilihan sementara, kedaluwarsa) disimpan di store kanal; balasan angka diproses sebelum pesan biasa hanya bila ada menu atau konfirmasi aktif; konfirmasi memanggil jalur ganti mesin 23M-a (paket serah-terima 23M-b); mode tidak siap ditolak dengan pesan dari 23R-0. Sama untuk Telegram dan WhatsApp lewat satu modul bersama. Setelah 33.3 (berkas gateway sama). | `channel_engine_menu.py` *(baru)*, `telegram_gateway.py`, `whatsapp_gateway.py`, `channels.py`, store kanal, `docs/channels.md` (atau dokumen kanal yang ada) | `/new` → menu → nomor → konfirmasi → giliran berikutnya memakai mesin terpilih; tanpa konfirmasi tidak ada perubahan; pengirim di luar allowlist diabaikan | Test gateway palsu: alur lengkap, nomor salah, kedaluwarsa, batal, `/model` di tengah percakapan, mode tidak siap, pengirim tak dikenal, giliran sedang berjalan; angka biasa tanpa menu aktif tetap diperlakukan sebagai pesan | S-h |
| 33.5 🔒 *(asal 23R-b)* | **Remote PWA memilih mesin (KR-1, KR-2, KR-4).** Daftar putih remote ditambah `GET /api/engines` dan `PATCH /api/conversations/{id}/engine`; perangkat view-only boleh memanggilnya (KR-2), tetapi rute persetujuan tool tetap ditolak untuk view-only (22.4-a). Halaman remote memakai pemilih enam mode 23M-c dengan `ConfirmDialog` untuk tiap pilihan dan pergantian. | `remote_access.py`, halaman remote, `components/model-picker.tsx` (varian remote bila perlu), `test_remote_access.py` | Dari HP, pemilik bisa memilih dan mengganti mesin setelah konfirmasi; view-only bisa memakai mesin tetapi tidak menyetujui tool | `test_remote_access.py`: matriks rute × izin perangkat untuk rute baru; Vitest pemilih varian remote; uji HP oleh pemilik | S-h |
| 33.6 🔒 *(asal 23R-c)* | **Hermes dan OpenClaw di kanal, jadwal, webhook (KR-3).** Perluasan 23-f ke mesin 23X: pilihan mesin per jadwal dan per kanal (mati bawaan), batas run per hari bersama dengan mesin CLI, henti darurat 22.6-b menghentikan, mesin bawaan email bisa dipilih di pane Remote (KR-5). Progres kanal memakai gelembung 14c-7 bila protokol agen menyediakan aliran. | `scheduler.py`, `webhooks.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`, `cli_engine/acp.py`, `components/settings/remote-section.tsx`, `components/settings/automations-section.tsx` | Jadwal dan kanal yang memilih Hermes/OpenClaw berjalan; mati bawaan; batas harian dan henti darurat berlaku | Test per pemicu dengan agen ACP palsu; test batas harian; test henti darurat; Vitest kartu | S-h |
| 33.7 *(asal 23R-d)* | **Audit + dokumen.** `security-model.md` (mesin dari remote, view-only, konfirmasi), `docs/remote.md` (atau dokumen remote yang ada), kasus `uji-kapabilitas.md`. Uji live pemilik dari HP: Telegram `/new` → pilih Codex → konfirmasi → jawab; WhatsApp `/model` ganti ke Hermes; PWA ganti mesin dengan konfirmasi; perangkat view-only. Ditambah uji live D2: minta berkas di Telegram dan WhatsApp, kartu Allow, berkas tiba; rilis 1.17.0. | dokumen | Kasus live lulus oleh pemilik | — | S-m |

### Fase 34 Kanal grup (rilis 1.18.0) 🔒

Disalin dari rencana-fase-24-kanal-grup.md §1–§4 dan §7–§8 (keputusan KG-1..KG-7, asumsi (a)–(g)):

**Tujuan dan batas**

Works punya profil sendiri di Telegram dan WhatsApp, bisa dimasukkan ke grup atau saluran, menjawab pertanyaan pemilik tentang isinya ("apa yang dibahas di grup X hari ini?"), dan mengirim pesan ke sana atas perintah pemilik. Ini terpisah dari fungsi remote (DM pemilik ke Works) yang sudah ada.

Di luar batas: Works membalas sendiri di grup tanpa perintah pemilik; anggota grup memerintah Works; mode Auto untuk pesan keluar; meneruskan isi grup ke tempat lain selain jawaban untuk pemilik.

**Keadaan sekarang (diaudit 2026-11-21 pada `main`)**

- Telegram remote memakai **Bot API** dan hanya menerima chat pribadi: `telegram_gateway.py:298` (`chat.get("type") != "private"` dibuang), `allowed_updates=["message", "callback_query"]` (`:244`).
- WhatsApp remote memakai sidecar `neonize==0.5.2` (pembungkus `whatsmeow`) di proses anak `services/agent/whatsapp_sidecar/` (ADR-19.6b, `ARCHITECTURE.md` §8.2) pada **nomor kedua**, dan membuang pesan grup: `whatsapp_gateway.py:280` (`is_group`, `from_me`, server bukan DM).
- Tool `send_message` (`tools_send.py`, 15.6-c) sengaja tanpa argumen tujuan: hanya ke rute percakapan yang sedang berjalan; berkas selalu lewat kartu persetujuan, tujuan dikunci saat kartu dibuat.
- Belum ada klien akun pengguna Telegram (MTProto) di repo.
- Migrasi terakhir di `main`: `0077_tool_checkpoints.sql` (0078 dipesan 22.3-d untuk `usage_call_style`; nomor fase ini diambil saat irisan mulai).

**Keputusan pemilik (2026-11-21)**

| ID | Keputusan |
|---|---|
| KG-1 | Profil Works memakai **akun kedua**: Telegram lewat akun pengguna (MTProto), bukan bot; WhatsApp lewat **nomor kedua** yang ditautkan sebagai perangkat |
| KG-2 | WhatsApp dan Telegram keduanya dibangun. Pemilik **menerima risiko nomor/akun diblokir** |
| KG-3 | Telegram (grup dan saluran) dan saluran WhatsApp **dibaca langsung dari server saat ditanya, tidak disimpan** (source of truth tetap di grup/saluran) |
| KG-4 | Grup WhatsApp **terpaksa disimpan lokal** (pesan terenkripsi ujung-ke-ujung, tidak bisa diambil ulang dari server), hanya untuk grup yang diizinkan, dengan **masa simpan per grup** (bawaan 30 hari, bisa diubah per grup di Settings), dihapus otomatis |
| KG-5 | Works juga **mengirim** pesan ke grup/saluran, **hanya atas perintah pemilik** (chat Works atau DM remote); anggota grup tidak bisa menyuruh Works |
| KG-6 | Tiap pesan keluar **selalu lewat kartu izin** (draf + tujuan + lampiran); tidak ada Auto |
| KG-7 | Isi kiriman: **teks dan lampiran** (lampiran hanya dari folder yang diizinkan, bukan berkas rahasia) |

**Asumsi yang diusulkan main chat (dipastikan di 24-0, belum diputuskan pemilik)**

- (a) **WhatsApp memakai nomor yang sama dengan remote** (nomor kedua yang sudah ditautkan, satu sidecar, satu sesi). Alternatif: nomor ketiga khusus grup (sidecar kedua). Usulan: sama, karena satu nomor lebih sedikit risiko dan perawatan; DM pemilik tetap jalur remote, grup jalur baru.
- (b) **Telegram akun pengguna di sidecar sendiri** (proses anak seperti WhatsApp, invarian 4), bukan di proses agent. Kandidat pustaka diperiksa di 24-0 (mis. Telethon, MIT); pemilihan berdasarkan lisensi, perawatan, dan ukuran.
- (c) **Login Telegram dilakukan pemilik sendiri** di UI Works (nomor HP, kode, kata sandi 2FA); Works tidak menyimpan kata sandi 2FA, hanya berkas sesi terenkripsi di folder data / `secret_store`. `api_id`/`api_hash` dari my.telegram.org diisi pemilik sebagai rahasia.
- (d) Isi grup/saluran adalah **masukan tidak tepercaya**: ditandai `untrusted` (gerbang asal 22.1-a), dipindai pola anti-injeksi (22.1-b), tidak pernah memulai giliran, tidak pernah memicu tool, dan tidak dipelajari memori latar.
- (e) Isi grup dikirim ke penyedia model **hanya saat pemilik bertanya**; UI memberi tahu hal ini sekali saat grup pertama diizinkan.
- (f) Subagent tidak mendapat tool kanal grup.
- (g) Bawaan semuanya **mati**; tiap grup/saluran diizinkan satu per satu dengan saklar terpisah Read dan Send.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 34.0 *(asal 24-0)* | **ADR + spike, BERHENTI.** Bagian baru `ARCHITECTURE.md` §10: (1) pustaka Telegram akun pengguna (lisensi, perawatan, wheel Windows, ukuran) dan bentuk sidecar JSON-lines; (2) alur login pemilik, penyimpanan sesi, `api_id`/`api_hash`; (3) kemampuan `neonize` 0.5.2: event grup, baca saluran (newsletter) sesuai kebutuhan, permintaan riwayat dari HP (on-demand history sync), kirim ke grup/saluran dengan lampiran; bila 0.5.2 tidak cukup, usulan naik versi; (4) asumsi (a)–(g); (5) skema: sumber yang diizinkan (`group_sources`: kanal, id chat, nama, read, send, retensi) dan pesan grup WhatsApp (`group_messages`, FTS5) dengan retensi per grup; (6) bentuk tool `group_read` dan `group_send`; (7) batas laju dan risiko blokir. Spike: login akun Telegram uji dan baca satu grup; baca satu saluran WhatsApp dan terima satu pesan grup di sidecar (akun/nomor milik pemilik, dijalankan pemilik bila butuh kode/QR). | `docs/ARCHITECTURE.md`, `docs/status/fase-24-0.md`, skrip spike di `scripts/manual/` | Pemilik menyetujui ADR dan skema | Spike tercatat di status | S-h |
| 34.1 *(asal 24-m)* | **Mockup, BERHENTI.** `mockup-fase-24.html` *(baru)*: pane Settings "Groups & channels" (akun Telegram: login/keluar/status; WhatsApp: nomor tertaut; daftar grup dan saluran dari akun dengan saklar Read, Send, dan masa simpan untuk grup WhatsApp; hapus data grup; keadaan kosong, belum login, akun diblokir/terputus), kartu izin `group_send` (tujuan, draf bisa disunting, lampiran, Send/Don't send), jawaban chat yang mengutip pesan grup (nama grup, pengirim, waktu), pemberitahuan sekali soal isi dikirim ke model. Tiap pilihan visual ditanyakan ke pemilik. | `docs/design/mockup-fase-24.html` | Pemilik memilih mockup | — | S-m |
| 34.2 🔒 *(asal 24-a)* | **Sidecar Telegram akun pengguna.** Proses anak sesuai ADR: login (kode dan 2FA diketik pemilik di UI), sesi terenkripsi, daftar dialog, baca pesan grup/saluran sesuai permintaan (rentang waktu, cari, batas jumlah), kirim teks dan lampiran. Mati bawaan. Rute backend untuk status, login, keluar, daftar dialog (tidak masuk daftar putih remote). Lisensi di `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`, pin hash. | `telegram_user_sidecar/` *(baru)*, `telegram_user.py` *(baru)*, `routers/` (rute kanal grup), migrasi sesuai ADR | Login, daftar dialog, baca 50 pesan terakhir grup uji, kirim teks + berkas ke grup uji | Test dengan sidecar palsu: login sukses/kode salah/2FA, sesi kedaluwarsa, akun diblokir, batas laju, respons raksasa; `test_route_inventory.py`; `test_shipped_manifest.py` | S-h |
| 34.3 🔒 *(asal 24-b)* | **WhatsApp grup dan saluran.** Gateway menerima `is_group` hanya dari grup yang Read-nya nyala, menyimpan ke `group_messages` (tidak ke agent, tidak memulai giliran); tugas pembersih menghapus sesuai retensi per grup dan saat grup dimatikan; baca saluran WhatsApp sesuai permintaan; kirim teks dan lampiran ke grup/saluran lewat sidecar. Jalur DM remote tidak berubah. | `whatsapp_gateway.py`, `whatsapp_sidecar/sidecar.py`, `store/group_messages.py` *(baru)*, migrasi sesuai ADR | Pesan grup uji tersimpan dan terhapus sesuai retensi; saluran terbaca; DM remote tetap lulus semua tes lama | `test_whatsapp.py` diperluas: grup tidak diizinkan dibuang, grup diizinkan tersimpan, retensi, hapus per grup, saluran, kirim; `test_migration_upgrade.py` | S-h |
| 34.4 🔒 *(asal 24-c)* | **Tool `group_read` dan `group_send`.** `group_read(source, chat, since?, query?, limit?)`: Telegram dan saluran WhatsApp lewat sidecar, grup WhatsApp dari `group_messages`; hasil ditandai `untrusted`, dipindai pola 22.1-b, dibatasi panjang. `group_send(chat, text, files?)`: hanya ke sumber yang Send-nya nyala, selalu kartu izin (tujuan dikunci saat kartu dibuat, seperti `tools_send.py`), tanpa Auto, batas laju per chat, `audit_log`; hanya di giliran yang dimulai pemilik (chat Works atau DM remote), tidak untuk subagent. Lampiran memakai `send_file` 33.2 dan batas ukuran 33.1; sumber lampiran tetap KG-7 (hanya folder yang diizinkan). | `tools_groups.py` *(baru)*, `permissions.py` / daftar tool, `chat_pipeline/` (pendaftaran tool) | Dari chat Works: tanya isi grup Telegram, grup WhatsApp, saluran WhatsApp; kirim teks + lampiran lewat kartu izin | Test: sumber tidak diizinkan ditolak, Send mati ditolak, argumen tujuan di luar daftar ditolak, berkas rahasia/luar folder ditolak, injeksi di isi grup tidak memicu tool, subagent tidak punya tool, batas laju | S-h |
| 34.5 *(asal 24-d)* | **UI Settings "Groups & channels".** Sesuai mockup terpilih. | `components/settings/groups-section.tsx` *(baru)*, `routes/settings.tsx`, `lib/settings-api.ts`, `lib/settings-index.ts`, `apple-design.md` §11 | Semua keadaan mockup | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 34.6 *(asal 24-e)* | **UI chat: kartu izin `group_send` dan kutipan pesan grup.** Sesuai mockup terpilih; juga di kartu izin remote (Telegram/WhatsApp DM) bila pemilik memerintah dari sana. | komponen kartu izin, daftar pesan chat, gateway remote (teks kartu), `apple-design.md` §11 | Semua keadaan mockup | Vitest; uji Electron terang dan gelap, 720/1280/1920 | S-m |
| 34.7 *(asal 24-f)* | **Audit + dokumen + uji live.** Audit `securitymaxxing:llm` (injeksi dari isi grup, otoritas tool kirim) dan `securitymaxxing:secrets` (sesi dan `api_hash`); `security-model.md`, `tools-and-permissions.md`, kasus `uji-kapabilitas.md`. Uji live pemilik: login Telegram akun kedua, izinkan satu grup dan satu saluran di tiap kanal, tanya isi, kirim teks + lampiran, retensi grup WhatsApp, cabut izin. Ditambah rilis 1.18.0. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

### Di luar urutan

Fase 17 (item besar ber-ADR) tetap seperti di PLAN. Cadangan di §9.

## 6. Yang menunggu pemilik

| Kapan | Apa |
|---|---|
| 25.3 | Skema migrasi `price_source` |
| 25.2, 25.5 | Tinjauan keamanan sebelum merge |
| 25.11 | Angka ukur Terse (gerbang 10%) |
| 26.1–26.3 | Tinjauan keamanan sebelum merge |
| 27.0 | ADR 22.4-0 beserta spike di HP |
| 27.1–27.3 | Tinjauan keamanan 27.1, 27.2; uji HP 27.3 |
| 28.0 | ADR dan mockup side chat, termasuk asumsi (a)–(c) |
| 28.1, 28.2, 28.5 | Tinjauan keamanan; uji live |
| 29.0 | ADR 23-0 (termasuk autentikasi penilai) + mockup dan rancangan 23M-0 |
| 29.3–29.10 | Tinjauan keamanan tiap irisan 🔒; uji live kedua CLI 29.12 |
| 31.0 | ADR dan mockup sesi worktree (+ D3) |
| 31.1–31.5, 31.8 | Tinjauan keamanan; uji live |
| 32.0 | ADR riset agen eksternal |
| 32.1, 32.6 | Tinjauan keamanan; uji live |
| 33.0 | Teks kanal dan mockup menu `/model`, `/new` |
| 33.1, 33.2, 33.4–33.6, 33.7 | Tinjauan keamanan; uji live HP |
| 34.0, 34.1 | ADR, asumsi (a)–(g), spike login; mockup |
| 34.2–34.4, 34.7 | Tinjauan keamanan; uji live |
| Tiap PR | Izin merge |

## 7. Peta nomor lama → baru

| Lama | Baru |
|---|---|
| 22.2-a2 | 25.1 |
| 22.2-b2 | 25.2 |
| 22.2-e | 25.3 |
| 22.2-e | 25.4 |
| 22.2-f | 25.5 |
| 22.3-d | 25.7 |
| 22.2-g | 25.8 |
| 22.3-e | 25.10 |
| R1 | 25.11 |
| 22.4-0 | 27.0 |
| 22.4-a | 27.1 |
| 22.4-b | 27.2 |
| 22.4-c | 27.3 |
| 22.6-c | 27.4 |
| 22.6-e | 27.5 |
| 22.6-f | 27.6 |
| U-H | 27.7 |
| R2 | 27.8 |
| 22S-0 | 28.0 |
| 22S-a | 28.1 |
| 22S-b | 28.2 |
| 22S-c | 28.3 |
| 22S-d | 28.4 |
| 22S-e | 28.5 |
| 23-0 | 29.0 |
| 23M-0 | 29.0b |
| 23-a0 | 29.1 |
| 23-a | 29.2 |
| 23-b | 29.3 |
| 23-c | 29.4 |
| 23-c2 | 29.5 |
| 23-e | 29.6 |
| 23M-a | 29.7 |
| 23M-b | 29.8 |
| 23-g | 29.9 |
| 23-f | 29.10 |
| 23-d | 29.11 |
| 23-h | 29.12 |
| 23M-c | 29.11 |
| 23X-d | 29.11 |
| 23W-0 | 31.0 |
| 23W-a | 31.1 |
| 23W-b | 31.2 |
| 23W-c | 31.3 |
| 23W-f | 31.4 |
| 23W-d | 31.6 |
| 23W-e | 31.7 |
| 23W-g | 31.8 |
| 23X-0 | 32.0 |
| 23X-a | 32.1 |
| 23X-b | 32.2 |
| 23X-c | 32.3 |
| 23M-d | 32.4 |
| 23M-e | 32.5 |
| 23X-e | 32.6 |
| 23R-0 | 33.0 |
| 23R-a | 33.4 |
| 23R-b | 33.5 |
| 23R-c | 33.6 |
| 23R-d | 33.7 |
| 24-0 | 34.0 |
| 24-m | 34.1 |
| 24-a | 34.2 |
| 24-b | 34.3 |
| 24-c | 34.4 |
| 24-d | 34.5 |
| 24-e | 34.6 |
| 24-f | 34.7 |
| 23X-d (pemilih) | 29.11 |
| R2b / R3 / R4 / R5 / R6 (rilis) | 28.5 / 29.12 / 31.8 / 32.6 / 33.7 |
| 22.0, 22.5 | tidak ada (22.0 selesai lewat PR dokumen; 22.5 digantikan Fase 23 sejak 2026-11-17) |

Sudah merge dan tidak masuk rencana ini: seluruh 14c (1.11.0) · 22U GU1, GU2, GU2b, 22.U-sa-1/2 · 22.1-a, 22.1-b · 22.2-a, -b, -c, -d, -r, -e0, -f0 · 22.3-a, -b, -c, -d0 · 22.6-a, -b, -d.

## 8. Risiko yang diterima dan asumsi

Baru (2026-11-24):

- **KB-1:** banyak kunci gratis lintas akun Google bisa melanggar ketentuan layanan; akun atau kunci bisa diblokir penyedia. Works tidak membuat akun dan tidak memutar kunci untuk menghindari batas di luar mekanisme cooldown 15.3-e.
- **KB-3:** berkas di mana pun di disk (kecuali daftar rahasia) bisa dikirim ke kanal bila pemilik menyetujui kartu; injeksi prompt bisa mencoba meminta berkas sensitif yang tidak masuk daftar rahasia. Pagarnya: kartu selalu (KB-2), path lengkap dan peringatan di luar folder kerja tampil di kartu, daftar rahasia diblokir keras.
- **A1:** aturan Always allow yang terlalu luas mengurangi kartu izin. Pagarnya: pola dibatasi server, pratinjau Matches, aturan bisa dihapus di Approvals & safety.
- **A2:** rahasia yang diketik pemilik ke kartu bisa tetap diminta oleh isi web lewat injeksi prompt; pemilik melihat nama layanan dan alasan di kartu sebelum mengisi.

Disalin dari rencana-fase-22.md §7:

- **K-2:** teks dari server MCP dan dari keluaran `coding_agent` masih bisa tersimpan otomatis sebagai memori. Temuan S2 tertutup sebagian.
- **K-5:** pemakaian paket ChatGPT lewat Codex CLI untuk alur terprogram berisiko kebijakan lebih tinggi daripada kunci API.
- **K-6, K-7:** teks pihak ketiga dikunci pada SHA; pembaruan hulu tidak diikuti otomatis.
- **K-19:** dua sumber data pihak ketiga; syarat pakainya belum diverifikasi (tugas ADR 22.2-e0).
- **K-20:** tool tulis Works bisa dipicu CLI, termasuk dari isi web yang dibaca CLI; pagarnya hanya kartu izin Works dan penandaan `untrusted`.
- **K-23:** CLI dalam jadwal dan kanal paling jauh dari "ordinary, individual usage" Anthropic dan dari saran OpenAI untuk otomasi; kuota bisa habis tanpa disadari dan akun bisa dibatasi penyedia.
- **K-26, K-27, 23W:** subagen dan worktree buatan CLI hanya dipantau dan dibatasi, tidak dikendalikan penuh oleh Works. Sesi anak latar memperbanyak tool tulis yang berjalan tanpa pemilik menonton; pagarnya kartu izin, batas serentak, batas belanja, dan henti darurat.
- **KS-1:** side chat kini bisa menulis berkas dan menjalankan shell; pagarnya kartu izin, mode main chat, dan penjaga folder KS-4. Isi web yang dibaca side chat bisa memicu tool tulis seperti di main chat.
- **KL-1:** Works menjalankan program pihak ketiga (`ollama`, `lms`) atas klik pemilik. Pagarnya: path dipin di kode, tanpa argumen dari luar, bukan tool agent, tercatat di `audit_log`. Server yang dinyalakan tetap hidup setelah Works ditutup.
- **KL-2, KL-3:** unduh model lokal memakai ruang disk besar (beberapa GB per model) dan jaringan; tiap unduhan dikonfirmasi pemilik. Spesifikasi di katalog adalah salinan terverifikasi pada tanggal tertentu dan bisa usang; perkiraan RAM bukan jaminan model berjalan lancar.
- **KL-5:** model cloud Ollama mengirim pesan dan isi yang dibaca agent ke Ollama; kuota gratisnya terbatas dan aturannya bisa berubah.
- **KX-4:** agen eksternal (Hermes, OpenClaw) menjalankan tool dengan aturan izinnya sendiri; Works hanya meneruskan permintaan izin bila protokolnya menyediakan dan tidak bisa menjamin "tidak ada tool tanpa kartu izin".
- **KM-2, KM-3:** paket serah-terima antarmesin adalah ringkasan; detail hasil tool hilang dan tiap pergantian memakan token tambahan. Mesin luar tidak membawa isi sesi internal mesin lain.
- **KR-2, KR-3:** perangkat view-only dan kanal bisa menjalankan mesin CLI dan agen eksternal di laptop pemilik; pagarnya allowlist pengirim, konfirmasi KR-4, mati bawaan per kanal, batas harian, dan henti darurat. Pemakaian langganan Claude/Codex dari kanal paling jauh dari pemakaian individual biasa (K-23).
- **KT-9:** jawaban chat tetap satu elemen tombol; tautan di dalam tombol dan pembaca layar membacakan seluruh jawaban (audit C-04) tetap ada.
- **KT-4:** S-01 (keparahan tinggi) hanya tertutup sebagian: di jendela sempit pane aktif kini terlihat, tetapi kolom cari dan label grup Settings tetap tersembunyi.
- **Audit UI** tidak diuji di Electron nyata dan tanpa tangkapan layar yang andal; D-01 (`Ctrl+W`) dan pane khusus desktop baru terverifikasi di U-menu dan U-desktop-panes.
- **K-22:** token Claude bersama (temuan S3) baru dihapus di 23-g (1.14.0), bukan di 1.13.0 seperti rencana 22.5 sebelumnya.
- **Belum terverifikasi:** cara penilai supervisor mengautentikasi tanpa token tersimpan (23-0); lima butir di ADR CLI (23-0); harga dan paket Brave Search (22.6-e); `base_url` tiap preset (22.2-a); dukungan push di HP pemilik (22.4-0).
- **Asumsi saya, bukan keputusan pemilik:** email tidak dibalas otomatis saat dijeda (22.6-b), untuk menghindari balasan berantai. Bila pemilik ingin lain, ubah sebelum 22.6-b dimulai.
- Nama berkas diambil sebelum 14c; audit mini tiap irisan memperbaikinya.

Disalin dari rencana-fase-24-kanal-grup.md §8:

- Akun Telegram kedua dan nomor WhatsApp bisa diblokir (KG-2). Batas laju dan tanpa balasan otomatis mengurangi, tidak menghilangkan, risiko itu.
- Pesan orang lain di grup WhatsApp tersimpan lokal selama masa simpan grup itu (KG-4), dan isi grup apa pun dikirim ke penyedia model saat pemilik bertanya.
- Klien WhatsApp Web dan klien akun pengguna Telegram bergantung pada pustaka pihak ketiga; bila salah satu berhenti dirawat, kanal itu bisa mati sampai ADR baru.

## 9. Cadangan (tidak dijadwalkan)

Dari tujuh dokumen 2026-11-24 (KB-7): A3 simpan alur sebagai skill · A4 Test, riwayat, dan jeda per automation · A5 verifier hasil · A6 Take control browser · A8 duplikat profil.

Disalin dari rencana-fase-22.md §8:

Dari audit UI: T-07 templat contoh Workflows (KT-16).

Dari Orca: adapter ACP generik dan agent vendor lain di atas kerangka 23-a0, masing-masing lewat daftar periksa di [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md).

Dari inventaris: M-07 tingkat penalaran per percakapan · M-26 rincian konteks · M-35 arsip skill tak terpakai · M-43 transkripsi berkas audio · M-53 skill disiplin kerja di katalog · M-73 melanjutkan percakapan desktop dari kanal · M-87 templat jadwal · M-91 Search Ctrl+K menjalankan perintah. Rincian di [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md).

