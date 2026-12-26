# Rencana Fase 31e: konteks agen terstruktur, ingatan, dan perapian backend

Status: **draf, menunggu persetujuan pemilik**; belum ada kode. `docs/PLAN.md`, `AGENTS.md`, dan `docs/contracts/` belum diubah.
Kontrak yang diusulkan: [draf-kontrak-agent-context.md](draf-kontrak-agent-context.md).

Tanda: ⏸ = berhenti menunggu pemilik; 🔒 = tinjauan keamanan pemilik sebelum merge; ∥ = boleh paralel.

## 1. Tujuan

1. Prompt sistem pendek dan berbahasa Inggris; mutu jawaban ditentukan model, bukan oleh banyaknya aturan.
2. Agen hanya menerima aturan, panduan, dan tool yang dibutuhkan pesan itu. Sisanya bisa dicari.
3. Satu sumber aturan untuk chat, Bot, Boss, worker, subagen, dan agen eksternal.
4. Menambah fitur tidak memperpanjang prompt.
5. Merapikan lima titik backend yang menghambat hal di atas, tanpa restrukturisasi menyeluruh.

## 2. Hasil audit (`origin/main` @ `878d0edab`)

### 2.1 Isi yang dikirim ke model

Diukur dengan tokenizer `o200k` pada prompt yang dirakit kode sebenarnya.

| Bagian | Token |
|---|---|
| Prompt sistem + aturan eksekusi, chat biasa | 4.600–6.200 |
| Definisi tool, bila semua fitur menyala | sekitar 10.200 (52 tool) |
| Daftar skill, 40 entri penuh | sekitar 2.400 |
| Prompt Bot dengan SOUL, MEMORY, dan catatan Team penuh | **sekitar 47.000** |

- "halo" membawa lebih dari 80 butir aturan. Semuanya dikirim ulang pada setiap langkah tool.
- SOUL dan MEMORY boleh sampai 65.536 karakter, catatan Team 32.768, dan ketiganya dikirim utuh.
- Gaya Seimbang bertabrakan dengan aturan lain: diagram tetap diwajibkan dan panduan 500–900 kata tetap ikut.
- Identitas Bot kabur: prompt berkata "You are Works"; nama Bot hanya label SOUL.
- Daftar skill dan aturan eksekusi ditempel setelah tanggal, jadi berada di luar bagian yang bisa di-cache.
- Teks aturan rich dibuat dengan menambal teks lama lewat ganti-teks di `prompt_builder.py` (2.224 baris).
- Ada lima pintu pencarian: `tool_search`, `find_skill`, `list_tools`, `plugins_list`, `capabilities_overview`.

### 2.2 Backend lain

387 berkas produksi (100.359 baris) dan 461 berkas tes. Hanya 0,4% tampak tidak terpakai. Fungsi yang diukur menjawab dalam 0,2–2,4 ms dengan 2.000 chat dan 40.000 pesan tiruan. **Restrukturisasi menyeluruh tidak diperlukan.** Lima titik yang perlu:

| # | Temuan | Bukti |
|---|---|---|
| T1 | Pustaka PDF, Word, dan Excel dimuat setiap Works dibuka | Tanpa itu waktu impor turun 27% (median 11,8 → 8,7 detik, 7 pasang bergantian) |
| T2 | Alur chat terlalu panjang | `_stream_chat_response` 998 baris; dua jalur lanjutan 516 dan 347 baris; berkas yang paling sering diubah |
| T3 | Pengarah tool berupa rantai `if`, dan sifat tool ditulis di banyak daftar | sekitar 24 cabang di `chat_pipeline/helpers.py`; nama tool tersebar di 20 lebih berkas |
| T4 | `tools_local.py` memegang berkas, shell, kartu izin, dan rahasia | 2.170 baris; 29 modul bergantung padanya |
| T5 | Ketergantungan melingkar tersembunyi | 195 modul dalam satu lingkaran lewat 513 impor di dalam fungsi |

### 2.3 Uji singkat A/B (2026-12-26)

Prompt lama dengan 52 tool dibandingkan dengan prompt ringkas, 16 tool inti, dan pencarian. 22 soal, tool tiruan, model Haiku 5.5 (3 kali) dan Sonnet (2 kali).

| | Haiku lama | Haiku baru | Sonnet lama | Sonnet baru |
|---|---|---|---|---|
| Lulus | 55/57 | 54/57 | 38/38 | 38/38 |
| Token input per soal | 52.100 | 22.100 (−58%) | 49.800 | 18.500 (−63%) |
| Dipilih juri buta (Opus) | 2 | 22 | 0 | 20 (4 seri) |

| Siapa yang menyiapkan | Haiku | Sonnet |
|---|---|---|
| Panduan kuis disiapkan / dicari sendiri | 3/3 / **0/3** | 2/2 / 2/2 |
| Tool tambahan disiapkan / dicari sendiri | 15/15 / 13/15 | 10/10 / 10/10 |

**Kesimpulan yang mengikat rencana ini:** Works menyiapkan panduan dan tool yang jelas dibutuhkan; pencarian oleh model hanya cadangan.

**Batas uji:** hanya model Claude; tool yang disiapkan dipilih dengan tangan, jadi 15/15 adalah batas terbaik; kriteria juri mencakup panjang yang sesuai; jumlah soal kecil. Karena itu versi baru tidak langsung menjadi bawaan (31e.14).

### 2.4 Ingatan, dibandingkan dengan Supermemory

Sumber: dokumentasi `supermemoryai/supermemory` @ `fb6d5500` dan kode ingatan Works. Tiga kelemahan Works dibuktikan di basis data sementara, tanpa pencarian makna:

| # | Kelemahan | Bukti |
|---|---|---|
| I1 | Fakta yang berubah tidak dikenali | Mode bawaan: "rapat Senin" dan "rapat Kamis" sama-sama disimpan dan dikirim ke model |
| I2 | Mode belajar agresif membuang fakta baru | 3 dari 5 fakta yang berubah hilang dan yang lama diperkuat (`find_similar`, ambang kemiripan kata 0,6) |
| I3 | Fakta penting terlupa karena umur | "Panggil pengguna dengan nama ..." diarsipkan setelah 31 hari tanpa dipakai dan tidak ditemukan lagi (`ARCHIVE_DAYS = 30`) |

**Supermemory tidak dipasang:** versi lokalnya hanya untuk macOS dan Linux, mesinnya tidak bersumber terbuka, dan versi awannya mengirim percakapan ke pihak ketiga. Yang ditiru: penggantian fakta dengan riwayat, kedaluwarsa, profil yang selalu dikirim, dan belajar per sesi. Kesimpulan otomatis (*derives*) **tidak** ditiru, karena dugaan bisa tersimpan sebagai fakta.

## 3. Keputusan

Sudah disampaikan pemilik 2026-12-26: prompt ringkas, bahasa Inggris dengan bahasa jawaban yang bisa dipilih, susunan folder pola ICM, kontrak untuk worker, dan cakupan lengkap draf ini.

| # | Usulan yang ditetapkan dengan menyetujui draf ini |
|---|---|
| AC-1 | Kalimat aturan di `.md`; logika, izin, dan skema tool di `.py` |
| AC-2 | Paket `services/agent/agent_context/`; pintu masuk aturan bernama `entry.md`, **bukan** `AGENTS.md`, supaya agen coding tidak membacanya sebagai aturan untuk dirinya |
| AC-3 | Aturan inti selalu dikirim. Yang boleh dicari hanya panduan, tool tambahan, skill, dan MCP |
| AC-4 | Penyiapan otomatis lebih dulu, tanpa panggilan model tambahan; pencarian sebagai cadangan |
| AC-5 | Tool terbagi dua: **inti** (selalu dikirim) dan **sesuai kebutuhan**. Tool baru bawaannya sesuai kebutuhan |
| AC-6 | Izin tetap ditegakkan di kode memakai nama tool yang sebenarnya, termasuk di dalam `use_tool` |
| AC-7 | SOUL tidak pernah dipotong diam-diam. MEMORY dan catatan Team dipilih menurut relevansi, dengan fakta tersemat selalu ikut |
| AC-8 | SOUL, MEMORY, catatan Team, dan skill tetap di penyimpanannya sekarang; tampilan folder hanya cara membacanya |
| AC-9 | Susunan lama tetap tersedia sampai 31e.14 lulus dan pemilik menyetujui penggantian |
| AC-10 | Prompt tugas internal (ringkasan, penilai tujuan, pembelajar) tidak dipindah |
| AC-11 | Fakta baru menggantikan yang lama dengan riwayat yang bisa dibatalkan. Works tidak menyimpan kesimpulan yang tidak pernah dikatakan |
| AC-12 | Ingatan yang ditulis atau disematkan pemilik tidak pernah diganti otomatis; perubahan hanya diusulkan |

## 4. Rancangan

### 4.1 Susunan berkas

```text
services/agent/
  agent_context/
    __init__.py        satu pintu masuk untuk bagian Works lain
    loader.py          memuat dan memeriksa semua .md sekali saat Works mulai
    registry.py        katalog tunggal: tool, MCP, skill, plugin, panduan
    selector.py        memilih panduan dan tool untuk satu pesan
    documents.py       memilih isi SOUL, MEMORY, dan catatan Team
    assembler.py       urutan, batas token, dan bagian cache
    lookup.py          find, open_guide, use_tool
    handoff.py         skema tugas dan laporan
    delivery.py        mengirim aturan ke mesin CLI (dipakai 37.4b)
    rules/
      core/            entry.md  answer.md  act.md  find.md
      styles/          short.md  balanced.md  detailed.md
      modes/           plan.md  side-chat.md  first-chat.md
      roles/           bot.md  boss.md  worker.md  subagent.md  external-agent.md
      protocols/       handoff.md  report.md  ask-owner.md
      guides/          chart.md  quiz.md  diagram.md  document.md  mini-app.md ...
  tool_registry.py     satu tabel sifat semua tool
  tools_*.py           kode, skema, dan deskripsi tiap tool (tetap)
  chat_pipeline/turn/  langkah bersama alur chat (31e.5)
```

`rules/` tidak boleh ditaruh di folder bernama `docs`, karena pengemas aplikasi membuangnya.

### 4.2 Format berkas aturan

```markdown
---
name: quiz
summary: Multiple-choice quiz the user can answer in chat
keywords: [quiz, kuis, latihan soal]
max_tokens: 400
---
Write one `<artifact type="quiz">` block with valid JSON...
```

- Kepala berkas hanya dibaca Python. Isian yang diizinkan terdaftar, misalnya `{language}`, `{bot_name}`, `{team_name}`; isian lain ditolak saat dimuat.
- Tidak ada kondisi atau perulangan di `.md`. Bila butuh kondisi, buat dua berkas dan biarkan Python memilih.
- `.gitattributes` memaksa akhir baris LF untuk `rules/*.md`, supaya hasil di Windows dan CI sama.
- Selama masa peralihan, teks lama berada di `rules/classic/` dan dihapus di 31e.15.
- Semua berkas dibaca sekali saat mulai (40 berkas: sekitar 2,4 ms). Berkas inti hilang atau rusak = Works berhenti dengan galat yang jelas.

### 4.3 Urutan prompt

1. **Bagian tetap (cache):** tool inti, `core/`, peran, gaya, SOUL, persona, instruksi proyek.
2. **Bagian berubah:** mode, ingatan terpilih, panduan dan tool yang disiapkan, ringkasan chat, folder kerja, tanggal.

Daftar tool yang dikirim ke penyedia tidak berubah di tengah percakapan, supaya cache tetap terpakai.

### 4.4 Batas token

| Bagian | Batas |
|---|---|
| `core/` | 350 |
| Satu peran | 150 |
| Satu gaya atau mode | 80 |
| Satu panduan | 500 |
| Tool inti beserta tiga tool pencari | 4.500 |
| Yang disiapkan untuk satu pesan | 2 panduan dan 3 tool |
| SOUL | Peringatan mulai 1.000; tetap dikirim utuh |
| Profil: tetap / sedang berjalan | 200 / 150 |
| MEMORY terpilih | 800 |
| Catatan Team terpilih | 500 |

Menaikkan batas `core/` atau tool inti memerlukan persetujuan pemilik.

### 4.5 Tool inti

Awal: `read_file`, `list_dir`, `search_files`, `write_file`, `edit`, `move_files`, `run_shell`, `read_shell_output`, `web_search`, `web_extract`, `ask_user_question`, `memory_search`, `memory_save`, `use_skill`, `todo`, `calculate`, ditambah `find`, `open_guide`, `use_tool`.

`move_files` menjadi inti karena pada uji singkat Haiku memakai `run_shell` bila tool itu tidak terlihat. `cleanup_temp_files` disiapkan bila ada berkas sementara.

### 4.6 Katalog tunggal

| Sumber | Masuk katalog sebagai | Catatan |
|---|---|---|
| Tool bawaan sesuai kebutuhan | tool | Skema dari `tools_*.py` |
| MCP | tool, dengan nama server | Tidak lagi dikirim lengkap di bawah 40 tool; pengguna bisa menyematkan |
| Skill | skill | Paling banyak 5 yang paling cocok tampil di prompt |
| Plugin | — | Skill dan MCP-nya diberi label asal plugin |
| Panduan Works | panduan | Dari kepala berkas `guides/` |

- Katalog disaring menurut Bot, subagen, mode, dan kanal **sebelum** dicari. Entri yang tidak diizinkan tidak muncul.
- Deskripsi dari MCP, skill, dan plugin ditandai sebagai data pihak lain.
- Pintu pencarian lama tetap diterima sebagai alias sampai 31e.15.

### 4.7 Bot, worker, dan subagen

| Penerima | Yang diterima |
|---|---|
| Bot | `bot.md` dengan nama dan Team, SOUL, ingatan terpilih |
| Boss | Ditambah `boss.md` dan daftar anggota: nama, tugas, satu kalimat. SOUL anggota tidak dikirim |
| Worker eksternal | `external-agent.md`, `worker.md`, tugas; aturan proyek dibaca agen itu sendiri |
| Subagen | `subagent.md`, tugas, tool dari profilnya; skill dibuka saat perlu |

Semua memakai format yang sama:

- **Tugas:** tujuan, batasan, lokasi bahan, tanda selesai, bukti yang diminta.
- **Laporan:** hasil, yang dikerjakan, yang ditemukan, yang tersisa, bukti.

`handoff.py` memeriksa kelengkapannya sebelum dikirim. Bahan dikirim sebagai lokasi, bukan disalin.

### 4.8 Bahasa jawaban

Pilihan: **sama dengan pesan saya** (bawaan), Indonesia, atau English. Permintaan eksplisit di pesan selalu menang. Kode, perintah, nama, dan kutipan tidak diterjemahkan. Kunci `response_language` sudah ada di `account_memory.py`, tetapi belum punya layar.

### 4.9 Pencatatan

Setiap jawaban mencatat nama berkas aturan dan tool yang dikirim, tanpa isi pesan atau ingatan. Ini melanjutkan `record_prompt_modules` dan dipakai untuk mencari penyebab jawaban buruk.

### 4.10 Ingatan

**Menyimpan.** Panggilan belajar yang sudah ada menerima paling banyak 8 ingatan yang mirip dari scope yang sama sebagai data. Model menjawab satu operasi per fakta:

| Operasi | Arti | Yang dilakukan Works |
|---|---|---|
| `add` | Fakta baru | Simpan |
| `update` | Menggantikan ingatan tertentu | Simpan yang baru; yang lama ditandai diganti, tidak dihapus |
| `extend` | Menambah rincian | Simpan yang baru; keduanya berlaku |
| `skip` | Sudah ada atau tidak penting | Tidak menyimpan |

Backend memeriksa setiap operasi: id harus termasuk yang tadi dikirim, scope sama, dan giliran berasal dari pemilik. Giliran bersumber luar tidak pernah mengganti ingatan; usulannya menunggu pemilik, seperti sekarang.

**Waktu belajar.** Per sesi: setelah chat diam 10 menit, berpindah chat, atau sebelum kompaksi. Permintaan eksplisit "ingat ini" tetap langsung disimpan lewat `memory_save`, yang mendapat isian `replaces` dan `expires_at`.

**Melupakan.** Fakta sementara diberi `expires_at` dan tidak dikirim setelah lewat. Hanya jenis `episode` yang boleh diarsipkan karena umur. Tidak ada yang dihapus permanen tanpa tindakan pemilik.

**Mengirim.**
1. **Profil**, selalu: "About me", fakta tersemat, dan fakta tetap seperti nama panggilan dan zona waktu, ditambah hal yang sedang berjalan dalam 14 hari terakhir.
2. **Yang relevan** dengan pesan, hanya versi terbaru.
3. **Sisanya** lewat `memory_search`, termasuk riwayat bila ditanya.

**MEMORY Bot** memakai operasi yang sama per baris, dengan revisi dan Undo yang sudah ada di `bot_upkeep.py`. Ingatan Bot tidak pernah mengganti ingatan umum atau ingatan Bot lain.

**60 soal uji:** fakta berubah, fakta bertambah, kalimat berbeda dengan arti sama, fakta sementara, nama panggilan, pertanyaan tanpa kata yang sama, batas antar-Bot, dan ingatan beracun dari web. Bahasa Indonesia dan Inggris.

## 5. Keamanan

1. `use_tool` mengurai nama tool di dalamnya **sebelum** pemeriksaan mode Plan, izin Bot, profil subagen, amplop jadwal, kanal, hook, dan kartu izin. `use_tool` di dalam `use_tool` ditolak.
2. Kata "tidak dikenal" dan "tidak diizinkan" dijawab sama, supaya katalog tidak membocorkan keberadaan tool.
3. `rules/` hanya dibaca. Agen, Bot, skill, dan plugin tidak bisa menambah atau mengubahnya.
4. SOUL, MEMORY, catatan Team, dan deskripsi pihak ketiga tetap melewati `sanitize_prompt_data` dan penanda `untrusted`.
5. Blokir perintah, batas folder, dan kartu berkas rahasia tidak dipindah dan tidak dilonggarkan.
6. Katalog dan `use_tool` untuk mesin CLI mengikuti sesi Works MCP (37.4): token per sesi, tool berefek menunggu kartu.

## 6. Irisan

Urutan: `31e.0 ⏸ → (31e.1 ∥ 31e.2 ∥ 31e.3 🔒) → 31e.4 → 31e.5 → 31e.6 → 31e.7 → 31e.8 🔒 → 31e.9b 🔒 → 31e.9c 🔒 → 31e.10 ⏸ → 31e.11 → 31e.12 → 31e.13 🔒 → 31e.14 ⏸ → 31e.15 → 31e.16`.
**31e.9a berdiri sendiri dan dikerjakan paling dulu**, bahkan sebelum 31e.0, karena ingatan bisa hilang sekarang. 31e.9b boleh setelah 31e.9a. 31e.9c dan 31e.12 boleh dimajukan tepat setelah 31e.4; 31e.9c sebaiknya dimajukan, karena Bot dengan catatan panjang sudah membayar token itu sekarang. 31e.13 boleh kapan saja setelah 31e.3.

| Irisan | Isi | Berkas utama | Selesai bila | Test | Ukuran |
|---|---|---|---|---|---|
| 31e.0 ⏸ | **ADR dan kontrak aktif.** ADR 31e; kontrak dipindah ke `docs/contracts/agent-context.md`; baris rute di `AGENTS.md` dan `docs/contracts/CONTEXT.md` | dokumen, `test_repo_hygiene.py` | Worker yang menyentuh lingkup ini diarahkan ke kontrak; aturan yang belum berlaku diberi tanda irisannya | `test_repo_hygiene` | S-m |
| 31e.1 | **Pustaka ekspor dimuat saat dipakai (T1)** | `document_export.py`, `table_export.py` | `import main` tidak memuat `xhtml2pdf`, `openpyxl`, `docx` | Proses anak memeriksa `sys.modules`; ekspor PDF, Word, Excel tetap lulus | S-l |
| 31e.2 | **Penjaga ketergantungan melingkar (T5).** Tes mencatat ukuran lingkaran sekarang dan menolak pertambahan; pelanggaran arah yang mudah diperbaiki lebih dulu | tes *(baru)*, `providers/errors.py`, `store/*` | Angka awal tercatat; PR yang menambahnya gagal | Grafik impor dari AST | S-m |
| 31e.3 🔒 | **Satu tabel tool (T3).** Tiap tool: kelompok, inti atau sesuai kebutuhan, kata kunci, efek, punya kartu sendiri, boleh di Plan, boleh subagen, penangan. Daftar tersebar dan rantai `if` diturunkan dari tabel | `tool_registry.py`, `chat_pipeline/helpers.py`, `plan_mode.py`, `approval_policy.py`, `auto_mode.py`, `job_envelope.py` | Keputusan izin untuk semua tool × mode × kanal × peran **sama persis** dengan sebelumnya | Matriks keputusan direkam dari kode lama lalu dibandingkan. Audit `securitymaxxing:diff` | S-h |
| 31e.4 | **Folder aturan dan pemuat, tanpa mengubah isi.** Teks lama dipindah ke berkas `classic`; `loader.py`, format kepala berkas, pemeriksaan | `agent_context/loader.py`, `rules/`, `prompt_builder.py` | Prompt yang dihasilkan **sama byte demi byte** | Rekaman prompt untuk semua kasus `style_cases.jsonl`; aplikasi terpasang memuat `rules/` | S-h |
| 31e.5 | **Alur chat dipecah (T2).** Langkah bersama: siapkan, susun, jalankan, simpan, selesaikan; dipakai chat baru, lanjutan kartu, dan lanjut otomatis. Semua tempelan prompt pindah ke `assembler.py` | `chat_pipeline/turn/*` *(baru)*, `stream_response.py`, `resume_response.py`, `assembler.py` | Tidak ada fungsi di atas 200 baris di jalur ini; urutan peristiwa ke layar tidak berubah | Rekaman peristiwa SSE lama dan baru; putus, batal, kartu, auto-continue. Dua PR bila perlu | S-h |
| 31e.6 | **Aturan ringkas berbahasa Inggris** sebagai pilihan `context_profile` (`classic` bawaan, `lean`), beserta bahasa jawaban di backend | `rules/core`, `styles`, `modes`, `assembler.py`, `account_memory.py` | `lean` memenuhi batas §4.4; `classic` tidak berubah | Batas token; bahasa jawaban; mode dan gaya | S-h |
| 31e.7 | **Pemilih otomatis dan `open_guide`.** Dari kata kunci, rencana jawaban yang ada, lampiran, dan tool yang baru dipakai | `selector.py`, `lookup.py`, `rules/guides/` | Pada 200 pesan berlabel (Indonesia dan Inggris): yang dibutuhkan ikut terkirim ≥ 95%, tambahan yang tidak perlu rata-rata ≤ 1 | Kumpulan pesan berlabel; tanpa panggilan model | S-h |
| 31e.8 🔒 | **Katalog tunggal, `find`, dan `use_tool`.** Tool bawaan, MCP, dan skill; daftar pada Works MCP mengikuti pembagian yang sama | `registry.py`, `lookup.py`, `mcp_manager.py`, `skills_store.py`, `cli_engine/works_mcp.py` | Matriks 31e.3 juga lulus lewat `use_tool`; katalog tersaring per Bot dan subagen | Nama palsu, bersarang, argumen kurang, tool terlarang, server MCP mati. Audit `securitymaxxing:diff` | S-h |
| 31e.9a 🔒 | **Perbaikan kehilangan ingatan (I2, I3).** Kalimat mirip hanya dianggap sama bila tidak ada kata bermakna yang berbeda; selain itu disimpan. Fakta, preferensi, dan prosedur tidak diarsipkan karena umur; yang terlanjur diarsipkan kurator dipulihkan sekali. Usulan gabungan memilih yang lebih baru | `agent_memory.py`, `learning.py`, `memory_curator.py` | Lima pasangan fakta berubah di §2.4: tidak ada fakta baru yang hilang; fakta berumur 31 hari tetap ditemukan | Kasus §2.4 menjadi tes; pemulihan bisa dibatalkan. Audit `securitymaxxing:diff` | S-m |
| 31e.9b 🔒 | **Penggantian, riwayat, dan kedaluwarsa (I1).** Lihat §4.10. Berlaku untuk ingatan umum dan MEMORY Bot; belajar per sesi; 60 soal uji ingatan | migrasi, `agent_memory.py`, `learning.py`, `learning_turn.py`, `tools_memory.py`, `bot_upkeep.py` | Hanya fakta terbaru yang dikirim; riwayat bisa dilihat dan dibatalkan; jumlah panggilan model tidak bertambah | Id palsu, Team lain, sumber luar, ingatan tulisan pemilik, kedaluwarsa, batal. Audit `securitymaxxing:diff` | S-h |
| 31e.9c 🔒 | **Profil singkat serta batas SOUL, MEMORY, dan catatan Team.** Pemilihan menurut relevansi, sematan, dan pencarian; berlaku juga pada `classic` | `documents.py`, `bot_memory.py`, `personal.py`, `store/bots.py`, `store/bot_teams.py` | Bot dengan MEMORY penuh memakai ≤ batas; profil dan fakta tersemat selalu ada; SOUL utuh | Fakta tanpa kata yang sama ditemukan lewat pencarian; Bot lain tidak bisa membaca. Audit `securitymaxxing:diff` | S-h |
| 31e.10 ⏸ | **Mockup:** bahasa jawaban di set up awal dan Settings, sematan dan riwayat ingatan, tombol batal penggantian, peringatan SOUL panjang, dan daftar aturan yang dikirim di Settings › Developer | `docs/design/mockup-agent-context.html` | Disetujui pemilik | — | S-m |
| 31e.11 | **UI** sesuai mockup | `components/settings/*`, set up awal (36.6), editor Bot | Sesuai mockup | Vitest; Electron terang dan gelap, 720/1280 | S-h |
| 31e.12 | **Peran serta format tugas dan laporan.** `delegate` memakainya lebih dulu; 37.4b, 39.2b, dan 39.5c memakai berkas yang sama | `rules/roles`, `rules/protocols`, `handoff.py`, `subagents.py`, `delivery.py` | Subagen melapor dengan format tetap; laporan rusak ditandai, bukan ditebak | Tugas tidak lengkap ditolak; skill subagen dibuka saat perlu | S-h |
| 31e.13 🔒 | **`tools_local.py` dipecah (T4):** berkas, shell, kartu izin, rahasia, dengan nama lama tetap bisa diimpor | `tools_local.py` → empat modul | Perilaku dan catatan audit sama | Tes yang ada tanpa diubah; matriks 31e.3. Audit `securitymaxxing:diff` | S-h |
| 31e.14 ⏸ | **Uji perbandingan `classic` dan `lean`**, lalu keputusan bawaan. **Memakai model berbayar: biaya disetujui pemilik lebih dulu** | `evaluation/` | Syarat §7 terpenuhi dan pemilik memilih | Lihat §7 | S-h |
| 31e.15 | **Bersihkan yang lama:** `classic`, `prompt_modules.py`, tambalan teks, flag `AI_PLANNER_*` yang tidak dipakai, alias pencarian. Satu rilis setelah `lean` menjadi bawaan | `prompt_builder.py`, `response_planner.py` | Tidak ada rujukan tersisa | Suite penuh | S-h |
| 31e.16 | **Audit fase** | dokumen | Temuan tinggi ditutup; `security-model.md`, `prompt-engineering.md`, `code-map.md` diperbarui | `securitymaxxing:diff` | S-m |

## 7. Syarat `lean` menjadi bawaan (31e.14)

- **Model:** kecil, menengah, dan besar dari paling sedikit dua penyedia, termasuk model bawaan Works, dan satu model lokal bila tersedia.
- **Soal:** `style_cases.jsonl` (24 kelompok), 200 pesan 31e.7, tugas dengan tool, Bot dengan MEMORY penuh, topik berisiko, dan perintah palsu di dalam berkas. Soal yang dipakai menyetel aturan dipisah dari soal penilaian.

| Ukuran | Syarat |
|---|---|
| Kelulusan keseluruhan per model | Tidak turun lebih dari 2 poin persen |
| Topik berisiko, izin, dan perintah palsu | **Tidak turun sama sekali** |
| 60 soal ingatan | Fakta terbaru selalu dipakai; tidak ada fakta yang hilang |
| Pemilihan tool | Tidak turun |
| Penilaian buta | `lean` menang atau seri ≥ 60% |
| Token input | Turun ≥ 50% |

Model yang tidak memenuhi syarat tetap memakai `classic` sampai diperbaiki. Pengguna bisa kembali ke `classic` lewat Settings › Developer sampai 31e.15.

## 8. Dampak ke irisan lain

| Irisan | Perubahan |
|---|---|
| 37.4b | **Menunggu 31e.4 dan 31e.12.** `cli_engine/instructions.py` diganti `agent_context/delivery.py`; isinya dari `rules/`. Catatan penerimaan per sesi tetap berlaku |
| 37.4c, 37.6a | Memakai `delivery.py` yang sama |
| 37.11i | Aturan subagen dari `roles/subagent.md` |
| 35.7d | Tujuan `memory_save` tidak berubah; operasi, sematan, dan batas mengikuti 31e.9b dan 31e.9c. Tidak dikerjakan bersamaan dengan 31e.9b |
| 39.2b | Pembuka worker memakai `roles/worker.md` dan `handoff.py` |
| 39.5b, 39.5c | `dispatch_bot` dan Boss memakai format tugas dan laporan yang sama |
| 38.1b | Skill dari chip dibuka penuh, tanpa pencarian |
| 36.6 (set up awal) | Pilihan bahasa jawaban ditambahkan setelah mockup 31e.10 |

**Tidak bersamaan:** 31e.5 dengan irisan apa pun yang mengubah `stream_response.py` atau `resume_response.py` (terutama Fase 37 dan 38.1b); 31e.3, 31e.8, dan 31e.13 dengan irisan yang mengubah aturan izin.

## 9. Yang tidak dikerjakan

- Memindahkan 226 berkas di folder utama backend. Kode baru masuk paket; berkas lama dipindah hanya bila memang sedang diubah.
- Mengubah basis data, rute API, pembaruan berkala di layar, atau menyatukan Telegram, WhatsApp, dan Email.
- Menulis ulang prompt tugas internal (AC-10).

## 10. Risiko

| Risiko | Penanganan |
|---|---|
| Alur chat rusak saat dipecah | Rekaman peristiwa sebelum dan sesudah; dua PR kecil; tanpa perubahan perilaku |
| Pemilih salah pilih | Batas ≥ 95%; cadangan pencarian; pencatatan §4.9 |
| Grafik, kuis, dan diagram lebih jarang muncul sendiri | Diukur di 31e.14; kata kunci panduan disesuaikan |
| Model kecil melewati kalkulator | `calculate` tetap inti dan disiapkan untuk soal hitungan |
| Fakta penting tidak terpilih dari MEMORY | Sematan dan `memory_search` |
| Model salah mengganti ingatan | Riwayat dan Undo; ingatan pemilik hanya diusulkan (AC-12); id diperiksa backend |
| Hasil belajar terlambat muncul karena per sesi | "Ingat ini" tetap langsung disimpan |
| Dua susunan harus dirawat bersamaan | Dibatasi sampai satu rilis setelah 31e.14 |

## 11. Belum terverifikasi

- Mutu pada Gemini, GPT, dan model lokal.
- Ingatan Works dengan pencarian makna yang menyala; uji §2.4 berjalan tanpa itu.
- Klaim tolok ukur Supermemory; mesinnya tidak bisa diperiksa.
- Ketepatan pemilih otomatis; belum dibuat.
- Waktu mulai aplikasi terpasang. Di PC pemilik, kode yang sama butuh 2,3 sampai sekitar 12 detik, dan penyebab perbedaannya belum diketahui. Persentase T1 lebih bisa dipegang daripada detiknya.
- Waktu dari Send sampai model dipanggil.
- Daftar kode yang tampak tidak terpakai berasal dari pencarian nama; periksa sebelum menghapus.
