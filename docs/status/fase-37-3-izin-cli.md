# 37.3 izin satu pintu mesin CLI (2026-12-24)

- Status: empat temuan audit akhir ditutup (bagian paling bawah); PR [#1115](https://github.com/rafiraharja19/Works-AI-Agent/pull/1115) belum di-merge. Telegram, WhatsApp, dan email (sesi 2b-2) memakai PR terpisah.
- Cabang: `fase-37-3-izin-cli`
- Rencana: [rencana](../design/rencana-fase-37-3-izin-cli.md). Keputusan: [ADR CLI](../design/adr-cli-di-chat.md). Aturan dan batas yang berlaku: [security-model.md bagian 21](../security-model.md).
- Panggilan model nyata: 7 dari 8
- Mesin tetap mati bawaan dan tidak didaftarkan di aplikasi: perilaku untuk pemilik belum berubah.

## Temuan audit #1115 dan perbaikannya

| Temuan | Perbaikan | Commit |
|---|---|---|
| K1/F1 | command dan skill mati | `b4e9d756` |
| K2/T1 | lampiran `@` dan tugas latar mati, Hard Stop menutup sesi Full access | `47b38c13` |
| K2b/F4 | impor `@` memori ke berkas rahasia atau terlarang | `55a8d256` |
| S1/R1 | ejaan blocklist Git Bash dan `cmd` | `ccb884b1` |
| F2/F6 | dialog menampilkan nilai `env`, peringatan, rahasia tersamar | `7ca08696` |
| F3 | folder yang tidak tampil utuh tidak bisa dipercaya | `40568eab` |
| F7 | karakter tersembunyi tampil sebagai kode | `145e62cc` |
| F5 | dialog menyebut skrip tidak ikut diperiksa | `2b05f1af` |
| F9 | cabut percaya mematikan sesi CLI | `fd5185e4` |
| Batas tampil | 100.000 karakter | `db3dcca7` |

Keputusan yang perlu dilihat auditor:

- Nilai rahasia (atau userinfo URL) yang terulang di luar `env` disamarkan DAN folder jadi tidak bisa dipercaya.
- `*_TOKENS` bernilai angka tampil; rahasia di bawah 4 karakter tidak dicari ulang di luar `env`.
- `live_cards.claim()` tanpa pemeriksaan `conversation_id` diterima (id kartu uuid4).

## Bukti

- Sesudah merge `origin/main` `6d5ed7cd`: 372 tes backend (12 suite wajib) lulus, `test_cli_real` 7/7 (CLI asli, API tiruan, dilewati di CI), Vitest folder-trust, chat-pane-content, text-sweep 33/33, typecheck, ESLint 0 error (4 peringatan `react-refresh`).
- Electron dengan mesin tiruan `8fd74dce`: 90/90 (`apps/desktop/test/fase-37-3-percaya-folder-interaksi.mjs`), screenshot di `docs/design/screenshots/fase-37-3-izin-cli/`.
- CLI asli dengan model (haiku, 3 panggilan): Write disetujui dan ditolak lewat kartu, `Bash echo` lewat kartu.

## Belum diuji

- Aplikasi dan UI dengan mesin asli (tidak didaftarkan), Stop, resume, Auto, dan Full access dengan CLI asli.
- `permissions.allow` proyek di folder terpercaya.
- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup (UI mengandalkan `reattachLiveTask`).
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.

## Sisa

- Auditor memeriksa ulang; merge menunggu persetujuan pemilik.
- Sesi 2b-2 (di bawah). `_find_cli` hanya mencari di PATH: selesaikan sebelum mesin didaftarkan (ADR).

## Yang perlu diketahui pemilik

- Bawaan tanpa kartu untuk chat CLI (keputusan 11 ADR) belum dibangun: chat CLI memakai mode kerja percakapan.
- Auto tidak pernah menulis berkas tanpa kartu lewat mesin CLI: CLI menulis sendiri, jadi tidak ada salinan Roll back.
- Kanal tanpa kartu hanya bisa membaca di folder yang lolos; Auto, aturan izinkan, dan Full access juga ditolak di sana sampai 2b-2.
- Unduhan dianggap isi luar kuat di jalur CLI, lebih ketat daripada tanda `ext:` milik tool Works.
- Perintah, jalur, atau pola yang diredaksi atau dipotong `session_manager._clean` ditolak.
- Kartu CLI masih bisa membawa penanda `tainted_by: cli_engine` (UI tidak diubah).
- Gladi uji nyata pertama (gagal masuk) menulis tiga folder `C--Users-user-AppData-Local-Temp-w373-real-4r7jqmvw-*` di `~/.claude/projects`. Tidak dihapus.

## Batas di luar security-model.md

- Giliran hanya-baca: `session_manager` menolak sebelum penangan, tanpa baris audit.
- `ai_status` sidebar tidak menjadi menunggu input untuk kartu hidup.
- Jawaban di luar opsi kartu = tolak dan hentikan (bukan 422 seperti kartu biasa).
- Menu "Folder trust…" tidak ada di layar awal; "Stop trusting" baru tercapai sesudah pesan pertama.
- Pemilih mesin (fase nanti) harus membuat percakapan sebelum kirim pertama, supaya dialog percaya bisa muncul.
- Web Remote: baris pemberitahuan butuh rute baru di `remote_access.ALLOWED`; koordinator memutuskan tidak memperluasnya di 37.3.
- Hanya Claude yang punya adapter nyata; Codex dan ACP baru tiruan.

## Untuk sesi 2b-2

Sudah dikerjakan: lihat "Sesi 2b-2" di bawah.

- Tambahkan kanal ke `live_cards.CHANNELS` hanya sesudah jalur jawabnya membaca registri hidup: `ChannelLayer.pending_approval` dan `answer_approval`.
- `_follow` di `telegram_gateway.py` dan `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- 31d.2 menambah awalan `[Full access]` di Telegram dan WhatsApp (`channel_progress.full_access_prefix`).

## Catatan kerja

- Suite lewat `unittest` langsung butuh env milik `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`); tanpa itu tes API gagal 403.
- `claude_agent_sdk` tidak ada di venv worktree (junction ke main; jangan dipasang di sana). Pasang `claude-agent-sdk==0.2.190` ke folder sementara (`uv pip install --target`) lalu pakai `PYTHONPATH`.
- Jalankan `test_approval_policy` sebelum `test_auto_mode` (urutan abjad); urutan sebaliknya menggagalkan satu tes (bocoran urutan yang sudah ada).
- Menampilkan dialog percaya di Electron: folder kerja berisi `.claude/settings.json` berhook; `sitecustomize.py` sementara (jangan di-commit) yang mendaftarkan `cli_engine.testing.fake_engine.FakeEngine` dan membuat `registry.is_enabled` menerima `fake`; jalankan dengan `WORKS_DATA_DIR`, `NO_PROXY`, `PYTHONPATH`; lalu `PUT /api/conversations/{id}/engine` berbadan `{"engine":"fake"}`.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).

## Serah terima: cara Orca (25 Desember 2026)

Bagian ini menggantikan uraian di atas tentang pemindaian impor `@`. Sesi berhenti pada compact pertama, sebelum langkah 8 (aturan tugas `task_f60bb0934b11`).

**Keputusan pemilik (24 Desember 2026):** folder yang dipercaya dimuat Claude Code tanpa pemeriksaan isi. Pemilik tahu petunjuk proyek di folder tepercaya bisa memuat `.env` lewat `@` tanpa kartu.

**Selesai dan ter-push:**
- `39d56cb5` (langkah 1 dan 4): keberadaan berkas petunjuk di folder kerja atau induknya memicu pertanyaan percaya; pengurai impor `@` dan tesnya dihapus; API `project-trust` menambah `instructions: string[]`. Perilaku langkah 3 (sidik hanya berkas settings; berkas petunjuk baru memicu pertanyaan, isi berubah tidak) sudah teruji di commit ini.
- `2b49119d` (langkah 2): folder belum dipercaya memakai `setting_sources=["user"]` dan `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`.

**Bukti:**
- Tes langkah 1 merah dulu (32 tes: 16 gagal, 1 error), lalu `test_project_trust` 32/32.
- `test_claude_engine` 55/55, `test_cli_cards` 22/22, `test_engine_api` 6/6, `test_engine_sessions` 7/7, `test_engine_turn` 11/11.
- CLI asli lawan API tiruan (`WORKS_REAL_CLI=1`, `test_cli_real`) 9/9, tanpa panggilan model nyata. Kasus N1 sampai N4 **sudah hijau sebelum** env ditambahkan (`setting_sources=["user"]` saja sudah tidak memuat berkas proyek); yang merah lebih dulu hanya tes unit `build_options`. Uji tidak kosong: folder dipercaya sementara membuat kelima kasus bocor (5 gagal), lalu dikembalikan. Tes CLI asli dilewati di CI.

**Belum dikerjakan:**
- Langkah 5, dialog (`apps/ui/src/components/folder-trust.tsx`): tambah `instructions` ke `ProjectTrust` (`lib/folder-trust.ts`) dan ke mock di `folder-trust.test.tsx` serta `chat-pane-content.test.tsx`; daftar "Instruction files" (lewat `visible()`); kalimat "Its instruction files can load other files in this folder, including secrets like .env, without asking."; `broken` harus mengecualikan temuan `instructions: `; kalimat tentang perintah hanya bila ada perintah; periksa baris "Works asks again if these settings change…" dan teks pemberitahuan untuk folder yang hanya berisi petunjuk. "View settings files" tetap. **Saat ini UI menampilkan folder "hanya petunjuk" sebagai berkas rusak dan memakai kalimat tentang perintah.**
- Langkah 6: N6 (`project_hooks._is_secret`: jangan samarkan nilai `env` berisi spasi atau `| ; & < > $` atau backtick, kecuali nama HEADERS, COOKIE, BEARER, AUTH) dan N7 (`$USERPROFILE`, `${USERPROFILE}`, dan `..` di blocklist `approval_policy`), tes dulu.
- Langkah 7: slash command, `@berkas` di pesan, dan tugas latar tidak diubah (masih mati); tinggal dipastikan di akhir.
- Langkah 8: merge `origin/main`; Electron skrip percaya folder plus kasus "hanya petunjuk"; perbarui `percaya-gelap.png` dan `percaya-terang.png`; `security-model.md` bagian 21, ADR keputusan 16, `services/agent/docs/api-endpoints.md` (`instructions`, buang uraian pemindaian impor), status; gerbang; badan PR; `ci-ok` hijau. Jangan merge.

Laporan audit dan screenshot: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/` (`audit-1115-c.md`).

**Perlu diketahui pemilik:**
- Di komputer pemilik ada `C:\Users\user\AGENTS.md`, jadi setiap folder di bawah `C:\Users\user`, termasuk `engine-workspace` bawaan (dipakai bila tanpa folder kerja), sekarang meminta percaya.
- Folder yang belum dipercaya juga tidak memuat `~/.claude/CLAUDE.md` pribadi.
- Bila agen sendiri membuat `CLAUDE.md` di folder bersih, giliran berhenti pada tool berikutnya.
- Tes yang membangun folder sementara wajib memakai `isolate_instructions` (`test_cli_permissions.py`), karena `AGENTS.md` pemilik berada di atas `%TEMP%`.

## Penutup cara Orca (25 Desember 2026)

Bagian ini menutup daftar "Belum dikerjakan" pada serah terima di atas. Pemeriksaan impor `@` (baris K2b/F4) sudah tidak ada.

**Aturan yang berlaku:** keberadaan berkas petunjuk di folder kerja atau induknya memicu pertanyaan percaya. Yang tepat di folder profil pengguna atau di atasnya milik pemilik dan tidak dihitung, kecuali folder kerjanya folder profil itu. Rincian: [security-model.md bagian 21](../security-model.md).

**Risiko yang diterima pemilik:**
- Folder yang dipercaya dimuat Claude Code tanpa pemeriksaan isi. Petunjuk di folder tepercaya bisa memuat `.env` lewat `@` tanpa kartu.
- Isi petunjuk yang berubah, atau berkas petunjuk baru di folder tepercaya, tidak ditanya lagi.

**Ditambahkan:**
- `6be47349`: berkas milik pemilik di folder profil dan di atasnya tidak memicu; `engine-workspace` jalan tanpa pertanyaan.
- `8ff3e0a3`: dialog menampilkan "Instruction files" dan peringatan `.env`; folder hanya petunjuk tidak tampil rusak.
- `ede5c3a8`: N6 (nilai `env` mirip perintah tampil) dan N7 (`$USERPROFILE` dan `..` di blocklist).
- `32a97538`: tes slash command, `@berkas`, dan tugas latar tetap mati di folder tepercaya maupun tidak.
- Sesudah merge `origin/main`: klik "Review folder" tidak lagi hilang saat kursor di composer (ditemukan skrip Electron; composer yang kehilangan fokus menyempitkan baris sehingga tombol bergeser di tengah klik).

**Perlu diketahui pemilik:**
- `C:\Users\user\AGENTS.md` tidak lagi membuat folder di bawahnya meminta percaya.
- Folder yang belum dipercaya juga tidak memuat `~/.claude/CLAUDE.md` pribadi.
- Bila agen sendiri membuat `CLAUDE.md` di folder bersih, giliran berhenti pada tool berikutnya.
- Akibat N6: nilai rahasia yang memuat spasi atau `| ; & < > $` atau backtick di tengah (misalnya kata sandi) tampil di dialog percaya. Nama berisi `HEADERS`, `COOKIE`, `BEARER`, atau `AUTH` selalu disamarkan.

## Serah terima: berhenti pada compact kedua (25 Desember 2026)

Status dan bukti di bagian atas dokumen ini belum memuat hasil putaran ini. Pakai yang di bawah.

**Sudah lulus sesudah merge `origin/main`:**
- Backend: 314 tes, 14 suite: `test_approval_policy` 26, `test_auto_mode` 18, `test_claude_engine` 56, `test_cli_cards` 22, `test_cli_engine` 33, `test_cli_permissions` 61, `test_engine_api` 6, `test_engine_sessions` 7, `test_engine_turn` 11, `test_project_trust` 37, `test_route_inventory` 3, `test_docs_sync` 4, `test_repo_hygiene` 10, `test_browser_attack` 20. Daftar "12 suite wajib" (372 tes) tidak disebut namanya, jadi 14 suite ini belum tentu mencakup semuanya.
- `test_cli_real` 10/10 (`WORKS_REAL_CLI=1`, API tiruan, tanpa panggilan model nyata).
- Electron skrip percaya folder 108/108 (mesin tiruan).

**Sisa pekerjaan:**
1. Vitest `folder-trust`, `chat-pane-content`, `text-sweep`; typecheck; ESLint; build UI. (Sesudah perbaikan klik, baru `folder-trust` 24/24 dan build UI yang dijalankan ulang.)
2. Perbarui badan PR #1115 (draf belum dikirim).
3. Kawal `ci-ok` sampai hijau pada SHA terakhir. Jangan merge; auditor memeriksa sesudahnya.

## Empat temuan audit akhir (25 Desember 2026)

Bagian ini yang berlaku bila bertentangan dengan bagian di atas. Sumber: `audit-1115-d.md` di folder chat-scratch di atas.

| Butir | Perbaikan | Commit |
|---|---|---|
| 1. Sidik tidak mengikat folder | sidik mencakup jalur kanonik folder; `PUT` dengan sidik folder lain 409 | `14bbce7c` |
| 2. Perintah tersembunyi di nilai `env` | spasi putih apa pun dan metakarakter shell menampilkan nilai (kecuali nama header/cookie/auth, lihat "Dua temuan audit ulang"); nilai tersamar yang disebut setelan lain membuat folder tidak bisa dipercaya | `49e1778a` |
| 3. Sesi lama sesudah percaya dicabut | id sesi yang memuat isi tepercaya ditandai `\|trusted` (tanpa ubah skema) dan dilupakan saat percaya hilang atau folder diganti | `044b9f11` |
| 4. Dialog | catatan kaki selalu lengkap; `.claude/rules/` per berkas, maks 20 | `28d3745a` |

- Tidak ada pola catatan sistem di chat, jadi hilangnya konteks CLI hanya ditulis di [security-model.md bagian 21](../security-model.md).
- Cabut lalu percaya lagi sebelum ada giliran tetap meneruskan sesi lama (pelupaan terjadi saat sesi berikutnya dimulai).
- Sesudah merge `origin/main` (`d00cec62`, hash kontrak rute dihitung ulang): `test_project_trust` 44, `test_claude_engine` 56, `test_cli_engine` 33, `test_cli_permissions` 61, `test_cli_cards` 22, `test_engine_turn` 11, `test_engine_sessions` 7, `test_engine_api` 6, `test_approval_policy` 26, `test_auto_mode` 18, `test_repo_hygiene` 10, `test_route_inventory` 3, `test_docs_sync` 4 lulus; `test_cli_real` 11/11 (CLI asli, API tiruan).
- UI: Vitest `folder-trust`, `chat-pane-content`, `text-sweep` 35/35; typecheck; ESLint 0 error (92 peringatan se-workspace); build.
- Panggilan model nyata di putaran ini: 0.

## Serah terima kedua: berhenti pada compact kedua sesi audit akhir (25 Desember 2026)

Empat butir di atas selesai, lulus gerbang lokal, dan sudah di-push. `ci-ok` hijau pada `4780b69b` (8/8). Yang belum selesai:

1. **Skrip Electron percaya folder GAGAL (0/1, timeout CDP `Runtime.evaluate`).** Screenshot TIDAK diperbarui: `percaya-gelap.png`, `percaya-terang.png`, dan gambar di `docs/design/screenshots/fase-37-3-izin-cli/` masih memperlihatkan catatan kaki lama.
2. **Badan PR #1115 belum diperbarui.** Perlu: sidik mengikat jalur folder; empat butir dan commit-nya; risiko "Akibat N6" direvisi (spasi putih dan metakarakter shell menampilkan nilai, termasuk nama yang selalu disamarkan); hilang percaya = konteks CLI hilang tanpa catatan di chat; hasil uji di atas apa adanya.
3. Jangan merge; auditor memeriksa ulang.

**Temuan debug Electron** (penyebab belum diketahui):
- Backend dijalankan sendiri dengan env yang sama: `POST /api/conversations` 201 seketika.
- Di dalam Electron: renderer hidup dan UI tampil; `fetch` dari Node ke `/health` 200; semua permintaan renderer ke `http://127.0.0.1:<port>` (termasuk preflight) menggantung dan tidak pernah sampai ke log backend. Permintaan proses utama sampai.
- Dugaan belum terbukti: lapisan jaringan Chromium (izin akses jaringan lokal untuk asal `app://`), bukan perubahan branch ini. `git diff c45e270f..HEAD` di `apps/desktop/src` tidak menyentuh jaringan. Pembanding murah: jalankan skrip Electron lain yang memanggil backend di mesin ini sekarang.
- Skrip sekarang meniadakan konfirmasi folder Windows (#1124) lewat `sitecustomize`, karena folder kerja sementara butuh konfirmasi itu. Belum terbukti lulus, dan bukan penyebab gantungnya.
- Sesudah gagal, skrip bisa meninggalkan proses Electron dan Python sendiri yang memegang `.tmp-works-data` (EPERM pada putaran berikutnya). Hentikan hanya PID worktree ini.

## Penutup serah terima kedua (25 Desember 2026)

Bagian ini menutup ketiga butir di atas. Kode dan skrip tidak diubah (HEAD kode `6bf7023a`).

**Gantungnya skrip percaya folder: tidak terulang, penyebab tidak ditemukan.**

- `konfirmasi-folder-interaksi.mjs` (pembanding, worktree ini): baris cek yang terlihat semuanya OK, permintaan renderer sampai ke backend. Skrip berakhir dengan `EPERM` saat menghapus folder sementaranya, jadi ringkasan akhir tidak tercetak.
- `fase-37-3-percaya-folder-interaksi.mjs` tanpa perubahan: 108/108, dua kali berturut-turut. Pembanding di `main` tidak dijalankan karena keduanya lulus di sini.
- Jadi bukan cacat tetap pada skrip, mesin, atau produk. Gangguan sesaat di mesin paling mungkin, tetapi tidak terbukti: log putaran yang gagal sudah terhapus oleh putaran berikutnya.
- Dugaan izin jaringan lokal lemah: proses anak Electron berjalan dengan `LocalNetworkAccessChecks` sudah dimatikan.
- Saat diperiksa tidak ada proses Electron/Python sisa sebelum uji, tidak ada `LockApp`/`LogonUI`, dan service worker hanya didaftarkan oleh Web Push. Log Windows 05.30 sampai 07.00 tidak memuat peristiwa daya atau crash Electron/Python.
- Bila terulang: salin `.tmp-works-data/desktop/logs/` sebelum menjalankan ulang.

Screenshot di `docs/design/screenshots/fase-37-3-izin-cli/` (28 berkas) serta `percaya-gelap.png` dan `percaya-terang.png` di folder chat-scratch sudah diperbarui dari putaran kedua: catatan kaki baru dan `.claude/rules/style.md` per berkas terlihat. Badan PR #1115 sudah diperbarui.

## Dua temuan audit ulang (25 Desember 2026)

Sumber: `audit-1115-e.md` di folder chat-scratch di atas. Tes ditulis lebih dulu dan gagal tanpa perbaikan.

| Temuan | Perbaikan | Commit |
|---|---|---|
| 1. Token header dan cookie tampil utuh di dialog | nama `HEADERS`, `COOKIE`, `BEARER`, `AUTH` selalu disamarkan; nama rahasia lain dipangkas sebelum dicek mirip perintah; salinan tanpa spasi ujung ikut disamarkan | `0610047f` |
| 2. Daftar rules menggantung pada junction berulang | berhenti di 1000 folder, dan folder asli yang sama tidak ditelusuri ulang (dengan batas saja masih 75 detik di mesin ini) | `5313deaf` |

- Temuan 3 dan 4 diterima dan dicatat di [security-model.md bagian 21](../security-model.md).
- Sesudah merge `origin/main` (`dd0f9163`): `test_project_trust` 47, `test_claude_engine` 56, `test_cli_cards` 22, `test_route_inventory` 3, `test_docs_sync` 4, `test_repo_hygiene` 10, `test_cli_real` 11 (CLI asli, API tiruan) lulus.
- UI tidak diubah oleh kedua perbaikan, jadi typecheck, Vitest, dan skrip Electron tidak diulang.

## Sesi 2b-2: kartu CLI lewat Telegram dan WhatsApp (25 Desember 2026)

- Cabang: `fase-37-3-kanal`. Mesin tetap mati dan tidak didaftarkan. Tanpa UI, tanpa pesan sungguhan, tanpa model.
- Aturan yang berlaku: [security-model.md bagian 21](../security-model.md). Tes: `services/agent/test_cli_channel_cards.py`.
- Email tidak bisa menjawab kartu (diikuti yang lebih ketat); kode `email_gateway.py` tidak diubah.
- **Ditutup sekalian, cacat 2b-1:** kartu hidup akses luar folder bisa disetujui desktop dan Web Remote tanpa dialog Windows.
- **Ditutup sekalian:** perintah yang menyebut berkas rahasia melompati `WORKS_TELEGRAM_EXEC`.

Batas yang diketahui:

- `/stop` di Telegram dan WhatsApp tidak menghentikan run yang menunggu di kartu; jawab "Deny" atau Stop dari desktop.
- Pesan baru saat kartu menunggu memulai giliran baru, sementara sesi mesin masih sibuk.
- Kartu yang dijawab di desktop tidak mengirim lanjutannya ke chat asal; tombol di chat menjadi "no longer open".
- Kartu biasa (bukan CLI, baris database) di kanal masih dipotong bila terlalu panjang (perilaku lama, di luar cakupan).
- Tombol Telegram: audit kini ditulis sesudah jawaban diterima, dengan keputusan `denied` untuk Deny.

### Serah terima (sesi berhenti: batas 2 kali compact)

Kode, tes, dan dokumen 2b-2 sudah di-commit dan di-push di `fase-37-3-kanal`. PR **belum** dibuka.

Sudah lulus (lokal, dengan env tes): `test_cli_channel_cards` (17), `test_cli_cards`, `test_cli_permissions`, `test_telegram_gateway`, `test_telegram_progress`, `test_whatsapp`, `test_whatsapp_progress`, `test_team_runtime_channels`, `test_email_gateway`, `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene`. Satu run gabungan `test_cli_*` hanya gagal di dua tes lama soal daftar kanal; keduanya diperbarui dan diulang hijau.

Sisa pekerjaan:

1. Tes terfokus yang belum dijalankan: `test_approval_policy` (sebelum `test_auto_mode`), `test_auto_mode`, `test_claude_engine`, `test_cli_engine`, `test_engine_turn`, `test_engine_api`, `test_engine_sessions`, `test_project_trust`, `test_fase_34_1_side_chat_tools`, dan tes Web Remote.
2. Buka PR 🔒 ke `main`, kawal `ci-ok` hijau pada SHA terakhir. Jangan merge.
3. Kirim `worker_done`.

Env tes (dalam satu panggilan shell, dari `services/agent`): `WORKS_DATA_DIR=<worktree>/.tmp-works-data WORKS_DISABLE_LOCAL_ACCESS=1 WORKS_DB_PATH=:memory: NO_PROXY=127.0.0.1,localhost`.


## Tinjauan akhir 2b-2 (25 Desember 2026)

| Temuan | Perbaikan |
|---|---|
| WhatsApp: tiga backtick di teks agen membongkar blok mentah, `*_~` di perintah hilang dari tampilan | teks itu dikirim terpisah dari kartu |
| Jawaban sesudah tunggu kartu dibatalkan (kedaluwarsa, Stop) dilaporkan diterima | 409 |
| Tes kanal hanya hijau lewat `unittest` langsung; `run_offline_tests.py` mematikan `AI_CONVERSATION_TREE`, 3 gagal | tes menyalakan pohon |
