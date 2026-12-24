# Rencana: banyak akun untuk agen eksternal dan panel kuota (37.9b–37.9g)

Status: **draf, menunggu persetujuan pemilik (2026-12-24)**; belum ada kode dan PLAN belum diubah. Mockup: [mockup-multi-akun-kuota.html](mockup-multi-akun-kuota.html).

## 1. Hasil audit

**Belum diakomodasi.** Diperiksa pada `origin/main` @ `743feeec`.

| Tempat | Keadaan |
|---|---|
| Kode Works | Satu login Claude Code. `cli_engine/claude.py` hanya meneruskan `CLAUDE_CONFIG_DIR` milik pemilik. `conversation_engine_sessions` tidak mencatat akun. `external_agents.py` masih memakai satu token tersimpan (dihapus di 37.9) |
| PLAN 37.9b | Satu baris: "Multi-akun Claude Code/Codex + ganti akun otomatis". Antigravity dan agen lain tidak disebut; belum ada rancangan |
| [adr-cli-di-chat.md](adr-cli-di-chat.md) | Keputusan 1 (2026-12-22): "Tanpa endpoint kuota dan tanpa multi-akun". **Bertentangan dengan 37.9b** |
| Kuota | `GET /api/usage/limits` (31b.5) hanya untuk kunci API, dan belum ada layar yang memakainya. Popover "Usage · all agents" (Fase 35) dan roster 36.5c belum dibuat |

**Orca** (`stablyai/orca` @ `60819e81`, dibaca, tidak dijalankan):

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Pemisah akun | `CLAUDE_CONFIG_DIR` per akun | `CODEX_HOME` per akun | Satu login; Orca menyimpan salinannya dan menukarnya |
| Masuk | `claude auth login` | RPC `account/login/start` atau `codex login` | `agy login` |
| Kuota | Token dibaca untuk endpoint kuota; cadangannya status line CLI | RPC `account/rateLimits/read` di `codex app-server` | `agy usage --output-format json` |
| Riwayat | Folder riwayat ditautkan supaya chat bisa dilanjutkan dari akun lain | Sama | Satu folder |
| Ganti otomatis | Mati bawaan; akun berikut menurut urutan; akun yang dijeda, keluar, atau habis dilewati | Sama | Sama |

## 2. Ketentuan penyedia (dibaca 2026-12-24)

- **OpenAI**, [Terms of Use](https://openai.com/policies/row-terms-of-use/): dilarang "circumvent any rate limits or restrictions". Ganti akun otomatis saat kuota habis berisiko dianggap melanggar.
- **Anthropic**, [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance): pengembang "may not collect, store, or intermediate Claude.ai credentials or session tokens"; masuk akun harus lewat alur Anthropic sendiri. Batas paket "assume ordinary, individual usage".
- **Antigravity**, [Terms](https://antigravity.google/terms): dilarang memakai token OAuth-nya langsung di perangkat lunak lain, dan dilarang "sharing, pooling, or reselling individual entitlements across multiple users". Menjalankan `agy` asli lewat ACP atau CLI diizinkan.

Ini bacaan perencana, bukan nasihat hukum.

## 3. Keputusan yang diusulkan

| # | Usulan |
|---|---|
| MA-1 | Satu folder konfigurasi per akun (Claude Code, Codex), di folder data Works. Login yang sudah ada tetap menjadi "System default" dan tidak pernah diubah |
| MA-2 | Masuk akun dijalankan CLI resmi di tab terminal Works, dengan folder akun itu. **K-4 tetap:** Works tidak membaca, menyalin, atau menyimpan token |
| MA-3 | Kuota hanya dari jalur tanpa token: RPC Codex, `agy usage`, dan laporan Claude Code saat berjalan. Akibatnya, akun Claude yang sedang tidak dipakai menampilkan angka terakhir beserta waktunya |
| MA-4 | **Antigravity satu akun.** Ganti akun berarti masuk ulang lewat `agy login`. Menukar token seperti Orca tidak ditiru karena melanggar K-4 dan ketentuan di atas |
| MA-5 | Ganti akun manual selalu tersedia. **Ganti otomatis mati bawaan**, hanya Claude Code dan Codex, dengan peringatan ketentuan di tombolnya |
| MA-6 | Chat memakai akun yang dipilih saat dimulai. Mengganti akun bawaan hanya berlaku untuk chat baru; akun satu chat bisa diganti dari composer |
| MA-7 | Agen lain (Fase 40) mendapat banyak akun bila katalog 37.6c mencatat folder konfigurasi yang terpisah (`account_home_env`). Tanpa itu, satu akun |
| MA-8 | Hanya akun milik pemilik sendiri. Dialog tambah akun menyebutkannya |

MA-1, MA-2, dan MA-3 mengganti butir 2 dan 6 pada rancangan keputusan 1 di ADR. Butir lain tetap.

## 4. Perilaku

- **Panel kuota** dibuka dari tombol di kaki sidebar. Titik peringatan muncul mulai 80% (bisa diubah) dan berwarna merah saat habis.
- Tiap agen: akun aktif, batas 5 jam dan mingguan, waktu pulih, dan waktu pembacaan. Daftar akun dibuka di tempat; satu klik mengganti akun.
- Kunci API tampil di bagian terpisah. Penyedia yang tidak melaporkan batas ditulis "Not reported", bukan 0%.
- **Settings › Usage & budget** memuat panel yang sama secara utuh, pilihan "% used" atau "% left", dan ambang peringatan. Kartu biaya, anggaran, dan tool tidak berubah.
- **Settings › Agents › (agen)**: tambah, masuk ulang, ganti nama, urutan, jeda, hapus. "System default" tidak bisa dihapus.
- **Kuota habis di chat:** kartu menawarkan akun lain yang masih punya kuota atau melanjutkan saat pulih (memakai 31b.6). Ganti otomatis menunggu giliran selesai dan mencoba tiap akun paling banyak satu kali.
- **Lanjut di akun lain:** riwayat dibagi antarfolder akun seperti Orca. Bila gagal, dipakai paket serah-terima 37.8.
- **Hapus akun:** tautan riwayat dilepas satu per satu sebelum folder dihapus, supaya riwayat asli tidak ikut terhapus.

## 5. Irisan

Urutan: `37.3 → 37.9b ⏸ → 37.9c 🔒 → 37.9d → 37.9f`, `37.9e` setelah 37.11c, lalu `37.9g ⏸🔒`. Bagian Codex menunggu 37.6, bagian Antigravity menunggu 37.6b.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 37.9b ⏸ | **Spike dan revisi ADR.** Dengan dua akun pemilik: folder terpisah, masuk, lanjut chat antarakun, isi laporan kuota tiap CLI, dan apa yang perlu dibagi (setelan, MCP, skill) | Bagian 6 terjawab dan pemilik menyetujui ADR |
| 37.9c 🔒 | **Akun (backend).** Tabel `cli_accounts` (tanpa token), kolom akun di sesi percakapan, folder akun, API tambah/pilih/urut/jeda/hapus, peluncuran di chat, terminal, dan `coding_agent` | Dua akun berjalan bersamaan tanpa tertukar; tidak ada nilai token di basis data, log, atau respons |
| 37.9d | **Pembaca kuota.** Tabel `cli_account_limits`; `GET /api/usage/limits` ditambah bagian agen; penyegaran berjeda | Angka per akun benar; yang tidak diketahui bukan 0% |
| 37.9e | **UI akun.** Settings › Agents dan pemilih akun di composer | Sesuai mockup; gelap, terang, 1280 dan 720 px |
| 37.9f | **UI panel kuota.** Popover sidebar dan kartu di Usage & budget. Menggantikan popover "Usage · all agents" Fase 35 dan bagian roster pemakaian 36.5c | Sesuai mockup |
| 37.9g ⏸🔒 | **Kartu kuota habis dan ganti otomatis.** Tombol otomatis hanya dibuat bila pemilik menyetujui MA-5 | Tidak berputar antarakun; berhenti saat semua akun habis |

- 37.7 membaca akun dari sesi; kuncinya menjadi (percakapan, mesin, akun).
- Variabel lingkungan yang diteruskan ke agen (S21), dulu di 37.9b, masuk ke 37.11 yang sudah memuat allowlist env shell.
- 40.1b dan 40.1c menambah `account_home_env` per agen.
- Audit 37.12 memeriksa kebocoran token dan penghapusan folder.

## 6. Belum terverifikasi (dijawab 37.9b)

1. Apakah laporan Claude Code di chat selalu memuat persentase. SDK menyediakan kolomnya, tetapi kolom itu boleh kosong dan event hanya dikirim saat status berubah. Bila kosong, chat hanya menampilkan status dan waktu pulih; persentase datang dari status line di tab terminal.
2. Apakah riwayat Claude dan Codex bisa dilanjutkan dari akun lain di Windows.
3. Apakah `agy usage` tidak memakai kuota pada versi terpasang (1.6.4). Bantuannya hanya menyebut "Show account quota usage".
4. Apakah pemeriksaan kuota Codex aman saat sesi lain berjalan.

## 7. Verifikasi

- **Mockup:** uji interaksi jsdom 52 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** CLI palsu per akun, uji kebocoran token, uji hapus folder dengan tautan, Vitest, Electron terang dan gelap, uji live pemilik dengan dua akun.
