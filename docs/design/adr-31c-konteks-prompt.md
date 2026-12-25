# ADR 31c: Konteks dan prompt

Status: **disetujui pemilik 2026-12-22** (31c.0), termasuk ke-10 rekomendasi §7. Dokumen ini tidak memuat kode fitur.
Dibaca dari `main` `a20889a6`. Jalur berkas relatif ke `services/agent/` kecuali ditulis lain. Nomor baris merujuk ke commit itu.
Rencana: [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md) (bagian 31c). Mockup: [mockup-31c-persona-gaya.html](mockup-31c-persona-gaya.html).

## 1. Keadaan sekarang

### 1.1 Riwayat dan jendela model

- Anggaran riwayat tetap 6.000 token (`context_manager.py:10`), bisa diganti env `AI_HISTORY_TOKEN_BUDGET` (dijepit 1.000–30.000, `:14-19`). Model aktif tidak dipakai.
- Paling banyak 40 pesan diambil dari DB (`FETCH_TURNS`, `context_manager.py:8`; `chat_pipeline/stream_response.py:535`). **Menaikkan anggaran saja tidak cukup:** batas 40 pesan tetap memotong.
- Minimal 4 giliran selalu dikirim (`context_manager.py:9`, `:44-66`), walau melewati anggaran. Yang dihitung hanya teks giliran.
- Riwayat berisi peran, teks, waktu, dan id (`side_proposals.py:313-324`). Aktivitas tool dan kartu izin tidak ikut.
- `build_context` dipanggil setelah rute model diketahui (`stream_response.py:491-556`), tetapi modelnya tidak diteruskan.
- Batas jendela per model sudah bisa dibaca: `context_usage.limit_for` (`context_usage.py:87-101`; kapabilitas → `model_registry` → Ollama → tidak diketahui).
- Rantai cadangan 31b: `provider_router.py:270-286` menyetel `fallback_models`; `gemini_client.py` (`RecoveryState`) berpindah model dengan **isi yang sama**, tanpa memangkas ulang. Galat 404/413 dan "request too large" dianggap model tidak cocok (`providers/errors.py:105`, `:167-171`); galat 400 "context length exceeded" tidak dikenali secara khusus.

### 1.2 Ringkasan dan kompaksi

- Setelah setiap jawaban, ringkasan bergulir diperbarui di latar (`stream_response.py:1141-1160`) untuk pesan di luar jendela riwayat (`conversation_summary.py:289-338`). Ringkasan gagal = ringkasan lama dipakai terus.
- Model ringkasan: peran `light`, bawaan `gemini-3.1-flash-lite` (`conversation_summary.py:213`, `learning.py:280-284`). Panjang maksimum 3.500 karakter.
- `/compact` manual: `compaction.compact_conversation` (`compaction.py:103-141`) menyisakan 4 pesan, hanya **menggeser batas** `compact_upto`; pesan tidak dihapus. Gagal = batas tidak bergeser.
- Di dalam satu giliran, `prune_tool_results` (`compaction.py:35`; `gemini_client.py:1488`, `:1662`) memangkas hasil tool lama dan menyisakan 2 putaran terakhir.
- Kompaksi otomatis belum ada. `context_usage.py:39` hanya menampilkan cadangan 20% di ContextCard.
- Kartu izin yang menunggu disimpan terpisah, lengkap dengan `state["contents"]` (`pending_tool_calls.py:180-217`), jadi resume tidak bergantung pada riwayat.

### 1.3 Susunan prompt

`prompt_builder.build_prompt` (`:1925-2159`):

| Urutan | Isi | Bagian cache |
|---|---|---|
| 1 | `BASE_SYSTEM_PROMPT` (identitas + aturan, `:289`) | stabil |
| 2 | SOUL Bot `<bot_soul>` (`:1831`) | stabil |
| 3 | Nama pengguna + preferensi akun | stabil |
| 4 | Ringkasan percakapan, berkas tersimpan, aturan kode | stabil |
| — | `CACHE_BOUNDARY` (dipakai `providers/anthropic.py:118-120`) | — |
| 5 | Instruksi dinamis, konteks rute | berubah |
| 6 | Memori global (L1), catatan Team (L2), memori Bot (L3), masing-masing dikutip sebagai data (`:1857-1924`) | berubah |
| 7 | Konteks berkas, instruksi jawaban, lalu tanggal/jam (`:1348-1361`) | berubah |

Sesudah `build_prompt`, `stream_response.py:611-662` masih **menempel** blok lain di belakang tanggal/jam: wawancara Bot, persona + "about you", goal, mode plan, lingkungan, git, folder kerja, disiplin eksekusi, instruksi proyek, skill, side chat, repair. Akibatnya persona dan instruksi proyek berada di luar awalan yang bisa di-cache.

Lain-lain:

- Persona **sudah ada**: `personal.py` (dokumen `persona` 1.500 karakter dan `about_me` 2.000, berversi, pemindai injeksi; agen hanya boleh menulis `about_me`), dengan editor di `apps/ui/src/components/settings/personal-section.tsx`.
- Zona waktu prompt di-hardcode WIB (`prompt_builder.py:1337`, `:1348-1361`; env `WORKS_UTC_OFFSET_HOURS`). Jadwal sudah memakai `schedule.local_tz()` (`schedule.py:36-43`: `WORKS_TIMEZONE`, selain itu zona OS).
- "Assume the user is a beginner" ada di `BASE_SYSTEM_PROMPT:298-301`; jalur rich sudah menggantinya (`prompt_builder.py:1135-1139`).

### 1.4 Gaya jawaban: tiga mekanisme

1. Preferensi akun `response_length` (`terse|brief|standard|detailed`), UI Settings > Chat "Answer length" (`chat-section.tsx:27-73`), juga dideteksi dari percakapan (`account_memory.py:181-182`). Masuk prompt lewat blok preferensi dan `response_habit.py:103-135`.
2. Mode terse (`terse_style.py`): blok tambahan bila nilainya `terse`.
3. Fase 35: Team `default_style` (`NOT NULL DEFAULT 'balanced'`) dan Bot `style_override` (boleh kosong), `short|balanced|detailed` (`store/migrations/0086_bots_teams.sql:24`, `:84`; resolusi `bot_policy.py:810-816`).

**Temuan:** hasil resolusi Fase 35 (`policy.style`) **tidak pernah dimasukkan ke prompt**. Setelan "Answer style" di Team dan Bot sekarang tersimpan dan tampil, tetapi tidak berefek.

### 1.5 Instruksi proyek dan model penamaan

- `project_instructions.py`: `AGENTS.md`/`CLAUDE.md`, 40.000 byte, 4.000 karakter, 3 folder; berkas yang kena pemindai injeksi ditolak utuh.
- Penamaan chat sudah memakai peran `light` (`chat_pipeline/helpers.py:198-215`), dan Settings > Providers > Roles "Fast tasks" sudah bisa memilih modelnya (`providers-section.tsx:767`).

## 2. Rancangan

### 2.1 Anggaran riwayat (31c.1)

```
dasar     = jepit(10% × jendela_model_utama, 6.000, 48.000)
pagar     = 40% × jendela_terkecil di rantai (utama + cadangan yang diketahui)
anggaran  = min(dasar, pagar)
```

- Jendela model utama tidak diketahui: `dasar` = 6.000 (perilaku lama). Cadangan yang jendelanya tidak diketahui tidak ikut `pagar`.
- `AI_HISTORY_TOKEN_BUDGET` tetap override penuh; batas jepit env naik dari 30.000 ke 48.000.
- Contoh: 1 juta → 48.000; 200 ribu → 20.000; 128 ribu → 12.800; 32 ribu → 6.000; 8 ribu → 3.200. Cadangan 8 ribu di belakang model utama 1 juta → 3.200.
- 31c.1: batas bersumber `estimate` (maksimum arsitektur Ollama, bukan `num_ctx` efektif) dihitung sebagai tidak diketahui.
- Pagar dihitung **sebelum** giliran, jadi perpindahan ke model kecil di tengah giliran tidak perlu memangkas ulang isi di `gemini_client.py`.
- `FETCH_TURNS` naik ke 200 (sama dengan `fetch_limit` ringkasan).
- Ringkasan latar (`conversation_summary.py:307`) harus memakai anggaran yang **sama**, supaya tidak ada pesan yang jatuh di antara ringkasan dan jendela.
- Riwayat satu giliran yang sangat besar (4 giliran minimum) tetap bisa melewati jendela; ditangani 2.2.

Alternatif ditolak: (a) anggaran = jendela terkecil di rantai: satu cadangan kecil memotong riwayat semua giliran normal; rumus di atas hanya terkena bila cadangannya benar-benar sempit. (b) Pangkas ulang saat berpindah model: perlu mengubah loop rotasi 31b, berisiko memisahkan pasangan call/response.

### 2.2 Kompaksi otomatis (31c.2)

Jalan **sebelum** giliran, di `stream_response.py`, memakai `compact_conversation` yang ada.

| Butir | Rancangan |
|---|---|
| Pemicu A (ambang rencana) | perkiraan total (sistem + tool + lampiran + riwayat + ringkasan, seperti `context_usage`) ≥ 80% jendela terkecil di rantai |
| Pemicu B (tambahan, K-3) | ada pesan yang akan jatuh dari jendela riwayat dan **belum** tercakup ringkasan (mis. model baru lebih kecil, atau ringkasan latar gagal) |
| Model | peran `light` (sama dengan `/compact`) |
| Biaya | satu panggilan model kecil (maks. 2 percobaan, keluaran ≤ 3.500 karakter); tercatat sebagai `summary` lewat `record_provider_call`. Giliran yang terpicu menunggu panggilan itu |
| Frekuensi | paling banyak sekali per giliran; tidak diulang pada giliran yang sama walau masih di atas ambang |
| Jendela tidak diketahui | pemicu A mati; B tetap jalan |
| Incognito / ringkasan dimatikan | tidak jalan; riwayat dipotong seperti sekarang |
| Event | "Earlier messages were summarized to fit this model." (hanya jumlah, tanpa isi) + audit seperti `routers/conversations.py:264-285` |

Yang **tidak boleh hilang**:

- Riwayat asli: hanya batas `compact_upto` yang bergeser; tidak ada `DELETE`/`UPDATE` pesan.
- Kartu izin/pertanyaan yang menunggu: isinya tersimpan di `pending_tool_calls`, di luar riwayat. Tambahan: batas tidak boleh melewati pesan yang kartunya masih menunggu; resume tidak memicu kompaksi.
- Hasil tool terakhir: antar-giliran, riwayat memang tidak membawa hasil tool (1.1), jadi kompaksi tidak mengubahnya. Di dalam giliran, `prune_tool_results` tetap menyisakan 2 putaran terakhir.
- Simpan-memori sebelum meringkas (`flush_fn`) dan pemeriksaan retensi ringkasan tetap dipakai.

Terpasang (31c.2): pemicu dan batas waktu di `chat_pipeline/auto_compact.py`; frame SSE `context_compaction` tampil sebagai satu baris di awal jawaban (token label `SteerNote`, hanya selama sesi, bukan toast). Percakapan bermesin CLI tidak memicu. Giliran lanjutan otomatis (`auto_continue`) diperlakukan seperti giliran biasa.

Bila gagal (`busy`, `summary_rejected`, galat model, batas waktu 20 detik): batas tidak digeser, giliran **tetap jalan** dengan pemotongan biasa, event peringatan sekali. Bila provider lalu menolak karena konteks penuh, galatnya ditampilkan apa adanya; pengenalan "context length exceeded" sebagai alasan pindah model lihat K-4.

Alternatif ditolak: kompaksi di latar saja (tidak melindungi giliran pertama setelah pindah ke model kecil); memakai model percakapan untuk meringkas (mahal, dan model kecil bisa tidak muat).

**Ralat 31c.10** ([audit](../status/audit-31c-9.md) A1, A2, A4):

- Pemeriksaan retensi hanya menuntut butir terlindungi terbaru yang muat dalam 2.500 karakter; sisanya dicatat di ringkasan sebagai "N older decisions not listed".
- Ringkasan atau kompaksi otomatis yang gagal tidak dicoba lagi sampai ada 10 pesan atau 1.200 token baru (di memori proses). `/compact` tidak dijeda.
- Pemicu A dilewati bila pesan yang bisa diringkas kurang dari 1.200 token.
- Lebih dari 200 pesan tertunda diringkas bertahap, tertua dulu, satu bagian per panggilan (juga `/compact`). Batas tidak melewati pesan yang belum diringkas. Batas yang terlanjur melompat sebelum perbaikan ini dibiarkan.

### 2.3 Lapisan prompt (31c.3)

| Urutan | Lapisan | Sumber | Cache |
|---|---|---|---|
| 1 | Identitas + aturan | `BASE_SYSTEM_PROMPT` | stabil |
| 2 | Tabel "tool mana untuk tugas apa" | **baru**, dari `tool_registry`, hanya tool yang benar-benar tersedia setelah filter kebijakan | stabil |
| 3 | Persona pemilik | `personal.py` (pindah dari tempelan `stream_response.py:615`) | stabil |
| 4 | SOUL Bot | `<bot_soul>` | stabil |
| 5 | Instruksi proyek | `project_block` | stabil |
| 6 | About you + preferensi akun + profil gaya | `personal.py`, `account_memory.py`, 2.4 | stabil |
| 7 | Ringkasan percakapan, berkas tersimpan | ada | stabil |
| — | `CACHE_BOUNDARY` | | |
| 8 | Instruksi dinamis, rute | ada | berubah |
| 9 | Memori dikutip: global → catatan Team → memori Bot | ada | berubah |
| 10 | Konteks berkas, goal, plan, repair, dll. | ada | berubah |
| 11 | Lingkungan + **zona waktu OS** + tanggal/jam | `schedule.local_tz()` | berubah, terakhir |

- Prioritas bila bertentangan: aturan (1) > permintaan pengguna saat ini > SOUL Bot > persona > profil gaya. SOUL Bot lebih khusus daripada persona, jadi menang untuk nada. Kalimat ini masuk lapisan 1.
- Persona: **tidak** membuat `persona.py` atau `<data>/persona.md`. `personal.py` sudah memenuhi "bisa diedit + API" (K-5).
- Memori tetap berbungkus tag dengan peringatan "data, bukan instruksi" dan batas panjang yang ada; 31c.3 menambah tes, bukan format baru.
- Zona waktu: nama/offset dari `local_tz()`, mis. `Asia/Jakarta (UTC+07:00)`; hapus `WIB` dan `WORKS_UTC_OFFSET_HOURS`.
- Jalur resume (`chat_pipeline/resume_response.py`) harus menghasilkan lapisan yang sama; cek di awal 31c.3.
- Hash: `compute_prompt_target_hash` ikut memuat teks aturan baru dan templat tabel tool; versi dinaikkan. Hash **per prompt terkirim** (`response_telemetry.py:419`) sudah berubah saat persona berubah. Persona tidak dimasukkan ke hash target statis.
- `stream_response.py` ikut disentuh (tidak tertulis di baris 31c.3); tetap berurutan setelah 31c.2.

Alternatif ditolak: memindah semua tempelan `stream_response.py` ke `build_prompt` sekaligus (refaktor besar, di luar cakupan); hanya persona dan instruksi proyek yang dipindah.

### 2.4 Gaya jawaban (31c.4)

Satu resolver, **tanpa setelan baru**:

```
permintaan di pesan ini
  > Bot style_override            (kosong = ikuti)
  > Team default_style            ('balanced' = ikuti; K-7)
  > Settings > Chat "Answer length"
  > Seimbang
```

| Profil | Nilai Fase 35 | Nilai "Answer length" | Isi prompt |
|---|---|---|---|
| Ringkas | `short` | `brief`, `terse` (`terse` menambah blok `terse_style`) | jawaban langsung, tanpa latar tambahan |
| Seimbang | `balanced` | `standard` / belum diisi | jawaban langsung + penjelasan secukupnya |
| Lengkap | `detailed` | `detailed` | perilaku lama: anggap pemula, jawaban berlapis |

- Hasil resolusi diteruskan sebagai `global_style` ke `bot_policy` (sekarang selalu `"balanced"`, `:731`) dan `policy.style` **dipakai** di prompt.
- "Assume the user is a beginner" dan "Short answers are the exception" (`BASE_SYSTEM_PROMPT:298-319`) pindah ke profil Lengkap. Jalur rich sudah mengganti bagian itu, jadi di sana profil hanya mengisi `length_profile`/`reading_level` di `response_profile.py`.
- Peringatan keselamatan, galat, dan isi yang disimpan tidak diringkas di profil mana pun (aturan terse yang sudah ada).
- UI "Answer length" tetap (4 pilihan); 31c.4 hanya memperbarui kalimat penjelasnya. Penataan ulang UI = Fase 36.

Alternatif ditolak: setelan "style profile" baru di samping "Answer length" (dua sumber kebenaran, persis yang dilarang tugas).

### 2.5 Instruksi proyek dan model penamaan (31c.5)

- **CO2 (instruksi proyek):** dua angka bisa diatur: karakter total (bawaan 4.000, maks. 16.000) dan jumlah folder (bawaan 3, maks. 8). `MAX_BYTES` 40.000 dan pemindai injeksi tetap. Disimpan di `ui-settings` yang ada, tanpa skema baru. Per folder tidak dibuat (K-9).
  - **Ralat saat pelaksanaan (31c.5):** angka karakter adalah batas **per berkas** ("Characters per file"), bukan total. Kode lama sudah memotong per berkas (sampai 3 folder x 2 berkas = 24.000); total bawaan 4.000 akan menyusutkan pengguna lama. Supaya total tetap terbatas ada pagar tetap 32.000 karakter untuk semua berkas (tidak bisa diatur, di atas maksimum lama); bila terlampaui, dibagi rata: berkas pendek utuh, sisanya ke berkas panjang, tidak ada berkas yang dibuang.
  - **Ralat 31c.10 (A3):** pagar total = minimum dari 32.000 karakter dan sekitar 25% jendela terkecil rantai model (jendela × 7/8 karakter); jendela tidak diketahui = 32.000. Berkas yang terpotong karena ini dicatat di log; kartu Project instructions dan perkiraan kartu konteks tetap memakai 32.000. Prompt dasar yang terlalu besar untuk jendela kecil belum ditangani.
- **CO1 (model penamaan):** sudah terpenuhi lewat peran `light` + UI "Fast tasks". 31c.5 tidak menambah setelan; cukup tambah "summaries" pada penjelasan peran itu karena ringkasan memakai peran yang sama (K-10).

## 3. Dampak

**Cache prompt.** Persona dan instruksi proyek pindah ke depan `CACHE_BOUNDARY`, jadi ikut di-cache. Tabel tool dan profil gaya jarang berubah. Ringkasan sudah berada di awalan stabil dan sudah membatalkan cache setiap kali diperbarui; itu tidak memburuk. Riwayat lebih panjang = token masukan lebih banyak per giliran: paling banyak 48.000 (8× sekarang), biaya naik sebanding pada model berbayar (K-1).

**Privasi log.** Telemetri prompt hanya jumlah karakter dan hash (`response_telemetry.py:343`, `:419`). Event kompaksi hanya jumlah dan alasan. Isi persona, memori, ringkasan tidak dicatat. Riwayat lebih panjang berarti lebih banyak isi percakapan terkirim ke provider yang sedang dipakai, termasuk provider cadangan.

**Prompt injection.** Persona kini lebih dekat ke depan prompt: hanya pengguna yang bisa menulisnya, pemindai injeksi tetap, dan aturan tetap menang. Memori, SOUL, catatan Team, dan ringkasan tetap berbungkus data. Tabel tool dibangun dari `tool_registry` saja; nama/deskripsi tool MCP pihak ketiga **tidak** dimasukkan ke tabel (tetap hanya di deklarasi tool). Ringkasan otomatis bisa membawa teks tak tepercaya yang pernah muncul di percakapan; bungkus data dan penanda taint yang ada tidak boleh hilang.

## 4. Uji per irisan

Semua tes offline, DB sementara (`WORKS_DATA_DIR`), tanpa panggilan model asli.

| Irisan | Tes |
|---|---|
| 31c.1 | tabel anggaran untuk 8k/32k/128k/200k/1M dan tidak diketahui; rantai dengan cadangan kecil; env override; > 40 pesan benar-benar terambil; ringkasan memakai anggaran sama (tidak ada celah) |
| 31c.2 | pemicu A dan B; di bawah ambang tidak jalan; `summary_rejected`/`busy`/timeout → batas tetap, giliran jalan; sekali per giliran; jumlah baris `messages` tidak berubah; pending card: batas tidak melewatinya dan resume tetap jalan; incognito tidak memicu |
| 31c.3 | snapshot urutan lapisan (chat biasa, Bot, Team); memori "abaikan aturan" tetap di dalam blok; tag palsu di SOUL dinetralkan; zona non-WIB; hash per prompt berubah saat persona berubah; persona muncul tepat sekali (juga di resume); tabel tidak memuat tool yang diblokir kebijakan |
| 31c.4 | tabel resolver (semua tingkat); snapshot prompt per profil; pengguna tanpa setelan = Seimbang; terse tetap; high risk tidak diringkas |
| 31c.5 | batas baru berlaku dan dijepit; berkas berinjeksi tetap ditolak; nilai rusak → bawaan |
| 31c.9 | audit: gerbang backend penuh di CI, cek biaya token sebelum/sesudah pada percakapan panjang, periksa dokumen status |

Nomor 31c.6–31c.8 tidak ada di rencana.

## 5. Risiko

| Risiko | Mitigasi |
|---|---|
| Biaya per giliran naik | jepit 48.000; env override; terlihat di ContextCard dan Stats |
| Perkiraan token (≈3,5 karakter/token) meleset | pagar 40% dan ambang 80% memberi ruang |
| Kompaksi menambah jeda | hanya saat terpicu; batas 20 detik |
| Ringkasan kehilangan detail | riwayat asli utuh; retensi diperiksa; `/compact` sudah memakai jalur sama |
| Perubahan urutan prompt mengubah perilaku jawaban | snapshot per irisan; hash dan versi prompt dinaikkan |
| Pengguna lama merasa jawaban jadi lebih pendek | disetujui di rencana (bawaan Seimbang); bisa pilih Detailed |
| 31c.1–31c.4 berbagi `stream_response.py` | berurutan sesuai rencana |

## 6. Bagian rencana yang usang

| Di rencana / audit | Kenyataan setelah 31b dan 35 | Usul |
|---|---|---|
| 31c.3: `persona.py` baru + `<data>/persona.md` | `personal.py` + editor Settings sudah ada | pakai ulang (K-5) |
| C3 "per Bot di Fase 35" | SOUL, catatan Team, memori Bot sudah berlapis di prompt | tidak dikerjakan ulang |
| C4: "`response_profile.py` sudah ada" + aturan "assume beginner" | jalur rich sudah mengganti aturan itu; hanya jalur legacy | 31c.4 mencakup keduanya |
| 31c.4: "setelan Chat" | "Answer length" sudah ada dan Fase 35 punya style Team/Bot yang belum tersambung | satu resolver, tanpa setelan baru |
| 31c.5: "model penamaan dipilih dari setelan" | peran `light` + UI "Fast tasks" sudah ada | tinggal CO2 |
| Indikator di ContextCard (C2) | sudah dibuat di 31.2a | tinggal sambungkan event kompaksi |
| Mockup: "editor persona + pilihan gaya" | keduanya sudah punya UI | mockup hanya menggambar penyesuaian kecil |

## 7. Keputusan untuk pemilik

| No | Pertanyaan | Rekomendasi | Alternatif |
|---|---|---|---|
| K-1 | Berapa banyak riwayat yang dikirim ke model? | 10% dari daya tampung model, paling sedikit 6.000 dan paling banyak 48.000 token | 15% sampai 100.000 (ingatan lebih panjang, biaya sekitar dua kali) |
| K-2 | Bila model cadangan lebih kecil, apa yang terjadi? | Riwayat dihitung sejak awal supaya cadangan terkecil pun muat | Abaikan cadangan; lebih panjang, tetapi perpindahan bisa gagal |
| K-3 | Selain saat hampir penuh (80%), boleh meringkas otomatis saat pesan lama akan hilang dari ingatan? | Ya | Hanya saat 80% |
| K-4 | Bila penyedia menolak karena percakapan terlalu panjang, pindah ke model cadangan? | Ya, ditambahkan di 31c.1 (satu aturan di `providers/errors.py`) | Tampilkan galat saja |
| K-5 | Editor persona yang sudah ada dipakai, atau buat berkas persona baru? | Pakai yang sudah ada | Berkas `persona.md` di folder data seperti tertulis di rencana |
| K-6 | Satu pengaturan panjang jawaban untuk semua? | Ya: Bot, lalu Team, lalu "Answer length" di Chat | Tambah pengaturan "Style" terpisah |
| K-7 | Team yang masih "Balanced" (bawaan) berarti apa? | "Ikuti pengaturan saya" | Balanced memang dipaksakan untuk Bot di Team itu (pilihan "Terse/Detailed" Anda diabaikan); atau tambah pilihan "Follow my setting" (perlu migrasi database) |
| K-8 | Pilihan "Terse" tetap ada? | Ya, sebagai bentuk Ringkas yang paling pendek (4 tombol tetap) | Sederhanakan jadi 3 tombol; "terse" hanya bisa diminta lewat chat |
| K-9 | Batas instruksi proyek diatur di mana? | Satu pengaturan untuk semua folder, bawaan tetap, ada batas atas | Diatur per folder |
| K-10 | Model penamaan chat perlu pilihan sendiri? | Tidak; sudah ikut "Fast tasks" (juga dipakai meringkas) | Buat peran "Naming" terpisah |
