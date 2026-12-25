# Rencana: agen dan model di Roles, pengaturan per agen, catatan Team dari bot

Irisan 37.11c (direvisi), 37.11f–37.11i, dan 35.7d.

Status: **draf, menunggu persetujuan pemilik (2026-12-25)**; belum ada kode dan PLAN belum diubah. Mockup: [mockup-roles-agen.html](mockup-roles-agen.html).

## 1. Hasil audit

**Works (`origin/main` @ `5e4441b6`)**

| Hal | Sekarang |
|---|---|
| Roles | Urutan id model API (`role_routes`). Tidak bisa berisi agen, dan tidak ada effort |
| Effort untuk model API | Tidak dikirim. Works hanya tahu apakah sebuah model bisa bernalar |
| Profil subagen | Satu model API per profil |
| Bot | Basis data sudah punya kolom mesin dan model, tetapi jendela New bot tidak menampilkannya |
| Pengaturan agen | Satu sakelar untuk Claude Code; tidak ada halaman per agen |
| Subagen Works di Claude Code | Belum (37.5). Subagen bawaan Claude juga tidak menyala di chat Works |
| Catatan Team | Dibaca semua bot, hanya ditulis pemilik |

**PLAN:** 37.11c memuat Settings › Agents. 40.5 memuat pilihan mesin per profil subagen, tanpa effort dan tanpa Roles.

**Orca** (`stablyai/orca` @ `04be528a`, dibaca, tidak dijalankan):
- `settings/agents/*`: agen bawaan, buka sebagai Chat atau CLI ("Set all to Chat"), izin untuk semua dan per agen, serta rincian per agen: perintah, argumen, lingkungan, pembaruan otomatis.
- `components/agent/AgentLaunchPicker*` dan `shared/agent-launch/picker/*`: satu pemilih agen → model → effort, bisa dicari. Model yang tidak mendukung effort tidak menampilkannya.
- **Tidak ditemukan** pilihan antara subagen Orca dan subagen bawaan agen, atau peran per jenis pekerjaan.

**CLI terpasang** (dibaca dari `--help`):

| | Effort | Subagen bawaan |
|---|---|---|
| Claude Code 2.1.358 | `--effort` | Tool bawaan bisa dipilih atau dilarang (`--tools`, `--disallowedTools`) |
| Codex 0.180.0 | `--effort` | `--subagents` dan `--no-subagents` |
| Antigravity 1.6.4 | `--effort` | Belum ditemukan sakelarnya |

## 2. Keputusan yang diusulkan

| # | Usulan |
|---|---|
| RA-1 | **Satu pilihan = sumber, model, effort.** Sumbernya agen, kunci API, atau model di PC ini |
| RA-2 | **Satu pemilih untuk semua tempat:** Roles, model bawaan agen, profil subagen, New bot dan halaman bot, serta composer (37.11). Di composer, pemilih ini menggantikan daftar tujuh mode datar KM-1; urutan agennya tetap |
| RA-3 | **Semua role terbuka untuk agen**, termasuk Fast tasks (permintaan pemilik). Works hanya memberi catatan bila lebih lambat, tidak melarang |
| RA-4 | Role baru **Coding tasks** untuk pekerjaan yang dititipkan di salinan folder (`coding_agent`), yang sekarang hanya bisa Claude Code |
| RA-5 | Cadangan boleh mencampur agen dan API. Works pindah ke cadangan hanya sebelum ada hasil atau perubahan; sesudah itu memakai serah-terima 37.8 |
| RA-6 | Jadwal, webhook, dan kanal tetap mengikuti K-23: agen mati bawaan di sana. Bila role berisi agen, dipakai model API pertama dalam urutan |
| RA-7 | **Subagen per agen:** Works, bawaan agen, atau Off. **Bawaan Works**, karena mengikuti Roles, kartu izin, dan catatan biaya. Merevisi K-26 dan K-28 |
| RA-8 | Agen yang bekerja sebagai subagen tidak bisa membuat subagen lagi, dan hanya bisa membaca. Tindakan berisiko diusulkan ke chat utama, sama seperti subagen sekarang |
| RA-9 | **Halaman per agen** di Settings › Agents, isinya setara Orca. Halaman daftar punya pilihan untuk semua agen |
| RA-10 | Effort hanya tampil bila modelnya mendukung. "Default" berarti Works tidak mengirim apa pun |
| RA-11 | **Bot bisa menambah catatan Team.** Pilihan per Team: Ask me first (bawaan), Yes, No. Catatan memuat nama bot dan waktu |

## 3. Aturan keamanan

- **Pemeriksa risiko mode Auto** boleh memakai agen, tetapi sesi itu tanpa tool, tanpa folder, dan berbatas waktu. Gagal, terlambat, atau jawaban tak dikenal dianggap berisiko tinggi, sehingga kartu izin tetap muncul.
- Argumen yang melewati kartu izin ditolak (aturan 37.11c yang sudah ada).
- Subagen bawaan agen hanya boleh dipilih bila tool-nya tetap lewat kartu izin Works. Agen yang tidak bisa membuktikannya hanya mendapat Works atau Off.
- Catatan Team dari bot dianggap data, bukan perintah. Isinya melewati pemindai injeksi dan penyamaran rahasia, dibatasi 500 karakter, dan bisa dihapus. Bot dalam giliran yang sudah membaca isi tak tepercaya selalu harus menunggu persetujuan, juga pada pilihan Yes.

## 4. Irisan

| Irisan | Isi | Bergantung | Selesai bila |
|---|---|---|---|
| 37.11f 🔒 | **Dasar pilihan.** Tabel pilihan role (sumber, model, effort) dengan migrasi dari `role_routes`; kolom effort di profil subagen dan bot; effort dikirim ke penyedia API; satu endpoint daftar pilihan | — | Roles lama tetap bekerja sama persis setelah migrasi; model tanpa effort tidak dikirimi effort |
| 37.11g | **UI pemilih** di Roles, profil subagen, New bot, dan halaman bot. Awalnya berisi API dan model lokal; agen muncul begitu mesinnya aktif | 37.11f | Sesuai mockup; bisa dipakai penuh dengan keyboard |
| 37.11c *(direvisi)* | **Settings › Agents**, halaman per agen, dan pilihan untuk semua agen | 37.6 | Sesuai mockup |
| 37.11h 🔒 | **Roles menjalankan agen**: Chat, Subagents, Coding tasks, Images, Fast tasks, dan perpindahan ke cadangan | 37.5, 37.6, 37.8, 37.9, 37.11f | Tiap role berjalan dengan Claude Code dan Codex; batas sesi tidak macet saat beberapa subagen berjalan |
| 37.11i 🔒 | **Subagen Works, bawaan, atau Off** per agen | 37.5, 37.11c | Pilihan benar-benar berlaku di tiap CLI; yang bawaan tampil di panel sesi bersama 39.4 |
| 35.7d 🔒 | **Catatan Team dari bot**: tool usulan, persetujuan, riwayat | — | Bot lain di Team membaca catatan yang disetujui; Team lain tidak |

- **37.11f, 37.11g, dan 35.7d bisa dikerjakan sekarang**, tanpa menunggu mesin CLI selesai.
- 40.5 dan 40.5b tinggal memuat bagian hanya-baca "Built-in subagents" dan audit; pilihan mesinnya pindah ke sini.
- 37.11 memakai pemilih 37.11g.

## 5. Belum terverifikasi

1. Apakah tool subagen bawaan tiap CLI selalu lewat kartu izin Works. Diuji di 37.11i sebelum pilihan itu dibuka.
2. Cara mematikan subagen bawaan Antigravity, termasuk mode swarm-nya. Bila tidak ada, pilihan yang tampil disesuaikan.
3. Batas sesi mesin sekarang 4. Satu chat dengan tiga subagen agen sudah menghabiskannya, jadi batas atau antrean perlu diputuskan di 37.11h.
4. Kemampuan gambar tiap agen untuk role Images.
5. Bentuk effort tiap penyedia API; dipetakan di 37.11f.

## 6. Verifikasi

- **Mockup:** uji interaksi jsdom 59 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** migrasi, mesin palsu per role, cadangan campuran, pemeriksa risiko gagal = kartu, uji isolasi catatan Team, Vitest, Electron, uji live pemilik.
