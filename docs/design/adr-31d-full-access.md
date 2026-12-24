# ADR 31d: mode Full access

Status: **disetujui pemilik** (2026-12-22), dengan keputusan 2 yang lebih ketat daripada saran. Backend (31d.1) sudah dibuat; kode UI (31d.2) sudah dibuat di branch `fase-31d-2-full-access-ui`, menunggu pemeriksaan Electron, screenshot, dan PR. Mockup: [mockup-31d-full-access.html](mockup-31d-full-access.html).

Tanda bukti: **[KODE]** = dibaca di kode pada `main` 01c97da8, belum dijalankan. **[DUGA]** = kesimpulan yang belum diverifikasi.

## Yang sudah terkunci

- Mode keempat di atas Auto, tanpa kartu izin, dinyalakan hanya dari desktop, tanpa dialog konfirmasi ([audit bagian F](audit-orca-menyeluruh-2026-12-15.md)).
- Draf, templat, dan usulan Bot tidak pernah menyetel Full access (TB-10).
- Chat CLI bawaannya tanpa kartu; tool milik Works dan subagen tetap memakai kartu sampai 31d selesai.
- Pekerjaan CLI yang dipicu orang lain lewat kanal selalu hanya bisa membaca.

Butir ketiga dan keempat berasal dari keputusan 12–15 `adr-cli-di-chat.md` di PR #1074 (belum masuk `main` saat ADR ini ditulis).

## Keadaan kode sebelum 31d.1

- `work_mode.MODES` hanya `manual`, `plan`, `auto`; `routers/work_mode.py` juga. Chat biasa belum bisa Full access. [KODE]
- Bot dan Team **sudah bisa** bernilai `full_access` lewat API desktop. Jalurnya `tools_local.request_approval` (baris 755). Settings (35.7) tidak menawarkannya. [KODE]
- Jalur Bot itu masih menampilkan kartu untuk giliran tercemar, subagen, argumen `secrets`, hook yang meminta konfirmasi, dan shell WhatsApp. [KODE]
- Sebaliknya, kartu aksi browser, tulisan Google, `send_message`, `vault_fill`, dan `schedule_manage` dari Bot ber-Full access sudah lolos tanpa kartu lewat baris yang sama. [KODE, dari urutan cabang]

### Celah yang ditemukan saat ADR ditulis

G1 ditutup oleh PR #1076. G2 dan G4 ditutup 31d.1. G3 diterima (keputusan 6).

| # | Celah | Bukti | Usul |
|---|---|---|---|
| G1 | `webhook` tidak ada di `REMOTE_CHANNELS` (`work_mode.py`, `bot_policy.py`). Hook yang terikat ke Bot/Team ber-`full_access` menjalankan isi permintaan luar tanpa kartu, dan giliran tidak ditandai tercemar (`webhooks.py` tidak mengirim `tainted_by`). | [KODE] | Perbaiki sebagai `fix-` terpisah, tanpa menunggu 31d.1. |
| G2 | Mode dibekukan saat giliran mulai (`run_context.bot_policy` untuk Bot, `run_context.work_mode` untuk jadwal dan kanal). Menurunkan mode tidak menghentikan izin pada giliran yang sedang berjalan. | [KODE] | 31d.1: baca mode hidup di setiap panggilan tool. |
| G3 | `run_shell` hanya membatasi folder kerja (`permissions.resolve_cwd`). Isi perintah bisa membaca dan menulis di mana pun akun Windows bisa, termasuk `works.db` dan berkas Works di luar `PROTECTED_RELATIVE`. | [KODE] | Tidak bisa ditutup tanpa sandbox. Nyatakan terus terang (keputusan 6). |
| G4 | Gagal menulis `audit_log` hanya dicatat di log aplikasi; aksi tetap jalan (`tools_local.audit_event`). Tanpa kartu, audit adalah satu-satunya jejak. | [KODE] | Keputusan 9. |

## Rancangan

### Satu pertanyaan, satu tempat

`work_mode.full_access_active()` menjawab "apakah aksi ini boleh tanpa kartu". Syarat, semuanya harus benar:

1. Mode giliran **dan** mode hidup di DB sama-sama `full_access`. Menurunkan berlaku pada aksi berikutnya; menaikkan berlaku pada giliran berikutnya.
2. Kanal termasuk daftar **boleh**: `desktop`, `scheduler`, `telegram`, `whatsapp`, `web-remote`. Daftar boleh, bukan daftar tolak, supaya kanal baru tertutup secara bawaan (ini juga menutup G1).
3. Pemicunya pemilik, bukan orang lain (keputusan 1).

`approval_policy.evaluate` mengembalikan verdict baru `full_access` **setelah** blocklist keras, aturan deny, dan cek jalur. `request_approval` menangani verdict itu **sebelum** semua penurunan ke `ask` yang ada sekarang. Menaruhnya di `evaluate` saja tidak cukup: `request_approval` menurunkan `allow` menjadi `ask` sesudahnya.

Kasus yang tidak boleh lolos **ditolak dengan alasan**, bukan diberi kartu. Dengan begitu "tanpa kartu" tetap benar dan batasnya tetap ada.

Pembuat kartu di luar `request_approval` yang harus diputuskan satu per satu: `tools_connect.py` (hubungkan MCP), `tools_plan.py` (kartu rencana, hanya mode Plan, tidak berubah), `tools_secret.py` (isian rahasia oleh pemilik, tetap ada karena bukan izin). `outside_access` lewat `request_approval`, jadi **wajib** dikecualikan; bila tidak, batas folder bocor.

### Tabel per permukaan

| Permukaan | Berubah di Full access | Tidak berubah |
|---|---|---|
| Chat desktop | Tidak ada kartu untuk tool Works, MCP, browser, tulisan Google, kirim pesan (kecuali keputusan 12) | Blocklist, aturan deny, folder, berkas terproteksi, batas browser |
| Side chat | Tidak ada: side chat selalu memakai kartu | Taint ikut terbawa ke chat utama (`tools_side_chat.py`) |
| Jadwal dan otomasi | Job menyimpan modenya; jalan tanpa kartu dan tanpa amplop | Anggaran, Hard Stop, job buatan agent tidak pernah Full access |
| Kanal (pesan pemilik) | Telegram, WhatsApp, Web Remote jalan tanpa kartu; pesan kanal diawali `Full access` | Menyalakan dari kanal ditolak; shell Telegram/Email yang dimatikan tetap mati |
| Kanal (dipicu orang lain), webhook, email | Tidak berubah (keputusan 1) | Kartu seperti sekarang; CLI hanya baca |
| Subagen | Subagen latar depan mewarisi mode induk, tanpa kartu | Delegate latar (`background: true`) tidak mewarisi mode giliran: aksinya memakai kartu. Tidak bisa mendelegasikan lagi; tool yang dilarang tetap dilarang |
| Bot | Team/Bot boleh disetel Full access dari desktop | Bot tidak melebihi Team; kebijakan tool, skill, MCP, folder, anggaran Bot tetap; Bot tidak memutuskan kartu (KO-8/T-2) |
| Chat CLI | Flag lewati izin (37.11c), ditampilkan di Settings > Agents | Dipicu orang lain: hanya baca. Di luar kendali Works untuk tool bawaan CLI |

`cli_engine/` di PR #1074 menolak mode `full` hari ini. Membukanya adalah pekerjaan 37.11c, bukan 31d.1.

### Batas yang tetap berlaku

| Batas | Penegakan | Celah atau catatan |
|---|---|---|
| Folder | `permissions.resolve_path`, `bot_policy.allows_path`, diperiksa lagi di `tools_local._execute_approved` | G3: shell tidak terkurung |
| Berkas terproteksi | `permissions.PROTECTED_RELATIVE`, `is_protected` | `approval_policy.py`, `work_mode.py`, `bot_policy.py`, dan `tools_local.py` tidak terdaftar; 31d.1 menambahkannya. Tetap tidak menahan shell. |
| Blocklist keras dan aturan deny | `approval_policy.restrictions`, di evaluasi dan di eksekusi | Heuristik teks, bisa diakali [DUGA] |
| Rahasia tidak ke model | env shell tanpa `WORKS_*` dan kunci penyedia (security-model §15), redaksi keluaran, `vault_fill` | Perintah bisa mengirim rahasia ke luar tanpa lewat model |
| `untrusted` | `untrusted.mark`, `run_context.mark_tainted`, `tools_local._full_access_refusal` | Di Full access tanda ini menentukan apa yang ditolak (keputusan 2) |
| `audit_log` | `tools_local.audit_event` | Ditulis sebelum aksi jalan, dengan `source=full_access`, `mode`, `channel`, `tainted_by`. Gagal menulis = aksi dibatalkan |
| Aksi browser | `browser_control.plan` (deny), `admit` (100 aksi, 5 tab), situs yang diblokir | Kartu "buka situs baru" dan "submit/unduh" hilang; batas angka tetap |
| Hard Stop dan Stop | Hard Stop (`automation_pause.set_paused`: tray, Settings, `/pause`) menahan pemicu otomatis lewat `budget_guard.block_reason` dan menghentikan setiap run yang mode hidupnya Full access (`run_manager.stop_full_access`), termasuk subagen latar depan dan shell latar depan. Stop per run lewat `cancel_event` | Run Manual, Plan, dan Auto tidak dihentikan (K-14). Proses lepas (`run_shell` `background=true`, run `coding_agent`) yang dimulai saat Full access ikut dihentikan (keputusan 2026-12-24). Yang sudah dikerjakan tidak dibatalkan mundur; Resume tidak menjalankan ulang run yang dihentikan |

## Giliran yang sudah membaca isi luar (keputusan 2)

Berlaku hanya di Full access. Sesudah giliran membaca web, hasil browser, lampiran, berkas unduhan (`Zone.Identifier`), atau hasil tool luar (MCP, skill, tool plugin, agent coding), aksi berikut **ditolak sampai giliran selesai**, tanpa kartu:

- `send_message`, `run_shell`, `execute_code`, `coding_agent`, `vault_fill`;
- `mcp_call` yang bukan baca-saja, termasuk tulisan Google. Bendera baca-saja tidak ada atau tidak dikenal dianggap bukan baca-saja;
- `browser_manage` (semua aksi tulis), karena `allow_site`, `enable`, dan `set_mode` melonggarkan batas browser secara permanen.

Pekerjaan lain (baca, tulis dan ubah berkas lokal, aksi di halaman browser) tetap jalan. Penolakan menyebut sebabnya kepada model dan menyarankan pemilik mengirim pesan baru. Tanda ini bertahan saat giliran dijeda lalu dilanjutkan, saat model dipindah, dan turun serta naik lewat subagen; model tidak bisa menghapusnya. Berkas lokal biasa dan keluaran shell sendiri tidak menandai giliran.

### Mesin CLI (37.3, disetujui koordinator 2026-12-23, belum dikerjakan)

Teks mesin CLI menandai giliran `cli_engine`, sehingga tanpa pengecualian semua shell ditolak sesudah teks pertama. Di pemeriksaan isi luar jalur CLI saja, sumber `cli_engine` diabaikan. Taint sebelum giliran tetap berlaku. Hanya alat lokal di daftar yang dikenal aman yang tidak menandai; alat lain, termasuk yang tidak dikenal, adalah isi luar. Tanda dipasang saat alat diminta, tidak bisa dihapus sampai giliran selesai, dan alat luar di subagen CLI menandai giliran induk. Rincian: [rencana 37.3](rencana-fase-37-3-izin-cli.md#benturan-self-taint-mesin-dan-full-access).

### Celah yang diketahui

- `curl` dan sejenisnya lewat shell tidak menandai giliran: isi yang diambil lewat shell tidak dikenali sebagai isi luar.
- URL `web_search` dan `web_extract` bisa membawa data keluar, juga di giliran tercemar. Hal yang sama berlaku untuk argumen tool MCP baca-saja dari server `trust=read`.
- Aksi browser tidak dilarang: halaman yang menyuntik instruksi bisa membuat agen mengirim formulir atau mengunggah berkas.
- Tanda hanya berlaku per giliran. Isi luar tetap ada di riwayat (juga di berkas atau memori yang ditulis agen), jadi giliran berikutnya, sesudah pemilik mengirim pesan baru, boleh menjalankan perintah.
- Daftar berkas tersimpan di prompt tidak memuat ringkasan selama Full access, jadi lampiran lama tidak menandai giliran. Nama berkas (maksimal 120 karakter) tetap masuk prompt tanpa tanda.

## Prompt injection tanpa kartu

Sumber: halaman web, isi berkas, hasil MCP, email, pesan grup, payload webhook. Dengan Full access, instruksi tersembunyi bisa menjalankan shell, menghapus berkas, mengirim pesan, atau membawa data keluar. Tidak ada pengaman teknis yang menutup ini sepenuhnya.

Pengaman yang tetap bekerja tanpa kartu:

1. Kanal yang membawa isi orang lain tidak pernah Full access (keputusan 1).
2. Giliran tercemar tidak boleh menjalankan perintah (dengan atau tanpa rahasia) atau mengirim data keluar (keputusan 2 dan 3).
3. Aturan deny dan blocklist keras mutlak.
4. Batas angka browser, anggaran, batas langkah dan waktu per run.
5. Lencana selalu terlihat, Stop, dan Hard Stop (juga menghentikan run Full access yang sedang berjalan).
6. `audit_log` mencatat `tainted_by`, sehingga pemilik bisa menelusuri sesudahnya.

## Pewarisan global, Team, dan Bot

- **Tidak ada sakelar Full access global.** Disetel per percakapan, per job, per Team, atau per Bot.
- Percakapan baru **tidak** mewarisi Full access dari `last_work_mode` (keputusan 4).
- Bot tidak melebihi Team. Team boleh melebihi batas global hanya untuk Full access dari desktop (rencana Tim Bot). Pemanggil `bot_policy.resolve` saat ini tidak mengirim `global_work_mode`, jadi batas global praktis tidak ada. [KODE]
- Job terjadwal milik Bot: mode job dan mode Bot diambil yang lebih rendah.
- Menurunkan mode saat pekerjaan berjalan: berlaku pada panggilan tool berikutnya. Aksi yang sedang jalan selesai; untuk menghentikannya pakai Stop. Subagen latar depan ikut turun. Delegate latar tidak memakai mode Full access dan dihentikan lewat Cancel di panel Background.
- Dari kanal boleh **menurunkan** (`/mode manual`), tidak pernah menaikkan.

## Kontrol UI

- **Pemilih mode** (`chat-mode-picker.tsx`): pilihan keempat "Full access", ikon peringatan, teks "Never asks before acting. Shell commands can reach anything your Windows account can." Tanpa dialog konfirmasi.
- **Lencana**: chip "Full access" warna peringatan di header chat dan di composer, tanda yang sama di daftar Recents, dan awalan `[Full access]` pada pesan kanal. Lencana tidak bisa disembunyikan.
- **Settings > Team** dan **Settings > Bot**: opsi "Full access" pada Permission mode, dengan baris keterangan. Bot yang Team-nya lebih rendah: opsi nonaktif dengan alasan.
- **Web Remote**: opsi tampil nonaktif, "Turn on from the desktop app".

## Rencana yang sudah usang

- `PLAN.md` dan `rencana-fase-31b-31d.md`: "31d setelah PR 34.1 merge" sudah terpenuhi.
- `PLAN.md`: "31d bergantung pada 31c". **31d.1 tidak perlu menunggu irisan 31c mana pun**: berkasnya tidak bertemu 31c.1 (`context_manager.py`, `provider_router.py`), dan tidak perlu menyentuh `stream_response.py` (dipakai 31c.2). Bila ternyata perlu, urutkan sesudah 31c.2.
- Baris 31d.1 kurang berkas: `tools_local.py`, `mcp_manager.py`, `bot_policy.py`, `tools_connect.py`, `routers/work_mode.py`, `permissions.py`.
- Baris 31d.1 "`approval_policy.evaluate` mengizinkan" kurang cukup (lihat Rancangan).
- Audit bagian F "berlaku di semua kanal remote" dipersempit oleh keputusan CLI 14 untuk CLI; mesin Works menunggu keputusan 1.
- Larangan opsi di 37.11c dicabut oleh PR #1074.

## Alternatif yang ditolak

- **Memakai mode Auto dengan aturan allow luas.** Tetap memunculkan kartu untuk tool di luar `AUTO_TOOLS`; tidak memenuhi permintaan.
- **Memasang Full access hanya di `evaluate`.** Lima penurunan ke `ask` di `request_approval` membatalkannya.
- **Sakelar global.** Satu klik melepas jadwal dan kanal sekaligus; terlalu luas.
- **Sandbox shell (akun Windows terpisah atau kontainer).** Satu-satunya cara menutup G3, tetapi proyek sendiri dan di luar 31d.

## Risiko

| Risiko | Dampak | Penanganan |
|---|---|---|
| Injection menjalankan shell atau mengirim data | Berkas terhapus, data keluar | Keputusan 1 dan 2; celah yang diketahui di atas tetap ada |
| Shell mengubah `works.db` atau kode Works, termasuk mode dan aturan deny | Batas lain ikut hilang | Dicatat di `security-model.md`; tidak tertutup |
| Lupa mematikan | Jadwal terus jalan tanpa kartu | Lencana, daftar di Settings, Hard Stop (menghentikan run Full access yang sedang berjalan dan menahan pemicu baru) |
| Pembuat kartu baru lupa memeriksa mode | Kartu muncul di Full access (gagal tertutup) | Uji matriks per tool |

## Uji per irisan

**31d.1 (backend, 🔒)**

- Matriks tool × kanal × mode: di Full access tidak ada baris `pending_actions` baru.
- Tetap ditolak: luar folder, berkas terproteksi, blocklist, deny, Plan, kebijakan Bot.
- Tetap ditolak: menyalakan dari Telegram, WhatsApp, Web Remote; webhook dan email tidak pernah Full access; job buatan agent dan draf Bot tidak bisa Full access.
- Turunkan mode di tengah run (chat, jadwal, Bot, subagen): aksi berikutnya minta kartu lagi.
- Rahasia tidak muncul di konteks model; `audit_log` memuat `source=full_access`; gagal audit menolak aksi (bila keputusan 9 disetujui).
- Percakapan baru tidak mewarisi Full access.

**31d.2 (UI)**

- Vitest: empat pilihan, tanpa dialog, lencana tampil di header, composer, Recents; opsi nonaktif di Web Remote dan Bot di bawah Team.
- Tes `channel_progress.py`: awalan `[Full access]`.
- Screenshot terang dan gelap, 1280 dan 720 px, untuk persetujuan pemilik.

**31d.9 (audit)**

- `securitymaxxing:diff` atas 31d.1 dan 31d.2; perbarui `security-model.md`; uji nyata dengan data uji (`WORKS_DATA_DIR`) untuk G1 sampai G4.

## Keputusan pemilik (2026-12-22)

1. **Pesan dari orang lain.** Pekerjaan yang dipicu orang lain (grup, email, webhook) tidak pernah Full access, juga setelah dilanjutkan dari kartu di desktop.
2. **Sesudah membaca web atau berkas.** **Lebih ketat daripada saran.** Di giliran yang sudah membaca isi luar, kirim pesan atau data dan perintah shell ditolak; pekerjaan lain tetap jalan. Rinciannya di bagian "Giliran yang sudah membaca isi luar".
3. **Perintah yang memakai rahasia.** Perintah dengan rahasia jalan tanpa kartu di giliran biasa, ditolak di giliran tercemar.
4. **Chat baru.** Chat baru tidak otomatis Full access.
5. **Di luar folder yang diizinkan.** Di luar folder yang diizinkan ditolak tanpa kartu.
6. **Shell tidak terkurung folder.** Shell tidak terkurung folder; dinyatakan terus terang di teks pilihan mode.
7. **Hook buatan Anda yang meminta konfirmasi.** Hook yang meminta konfirmasi membuat aksi ditolak.
8. **Menghubungkan server MCP baru.** Menghubungkan server MCP baru tetap memakai kartu.
9. **Catatan audit gagal ditulis.** Catatan audit gagal ditulis berarti aksi dibatalkan.
10. **Celah webhook (G1).** Celah webhook diperbaiki terpisah (PR #1076).
11. **Menunggu 31c.** 31d.1 tidak menunggu 31c.
12. **Menambah kemampuan browser yang menetap.** `browser_manage` `allow_site`, `enable`, dan `set_mode` selalu memakai kartu di Full access, sama seperti menghubungkan server MCP baru (keputusan 8). Di giliran tercemar tetap ditolak. Di jadwal atau kanal, kartu menunggu seperti biasa; aksinya tidak jalan sendiri. `disable` dan `forget_site` hanya mengurangi akses, jadi tidak berubah. `browser_manage` tidak punya aksi impor data.

## Penyimpangan dari rancangan saat implementasi (31d.1)

- Side chat selalu memakai kartu, juga bila percakapan induknya Full access (rancangan awal mengizinkannya bila disetel sendiri).
- Subagen ternyata tidak mewarisi Bot induk sama sekali (tool, skill, folder, mode). Diperbaiki lebih dulu sebagai commit sendiri.
- Tanda tercemar mentah juga disimpan di checkpoint tool (`chat_pipeline/finalize.py`), bukan hanya di kartu dan auto-continue.
- `browser_manage` ikut ditolak di giliran tercemar. Tabel rancangan tidak menyebutnya; keputusan 12 menutup giliran bersih.
- Situs yang dibuka tanpa kartu di Full access tetap diizinkan untuk percakapan itu sampai aplikasi ditutup, juga sesudah mode diturunkan.

## Perbaikan sesudah audit (`docs/status/audit-31d-1.md`)

- Mode jadwal dibaca hidup dari job, juga pada lanjutan otomatis. Job yang dihapus berarti Manual.
- Lampiran yang dibaca ulang (`open_file`, `view_image`) menandai giliran. Aturan untuk ringkasan berkas tersimpan diganti sesudah pemeriksaan ulang (di bawah).
- Perangkat web-remote hanya-lihat tidak pernah Full access. Pengirim terakhir disimpan per percakapan di `app_settings` (tanpa migrasi), supaya lanjutan otomatis dan lanjutan kartu ikut tertutup.
- Fork membawa `origin_channel`, `team_id`, `bot_id`. Ini berlaku di semua mode.
- Giliran tercemar juga menolak tool buatan yang berjaringan atau bisa menulis folder, skrip skill berjaringan, dan `schedule_manage` selain `pause`.

## Perbaikan sesudah pemeriksaan ulang (`docs/status/audit-31d-1-ulang.md`)

Perubahan Hard Stop dan lampiran disetujui pemilik pada 2026-12-23.

- **Delegate latar tidak mewarisi mode Full access.** Ia lolos dari Stop chat, jadi aksinya memakai kartu. Tanda isi luar tetap ikut. Subagen latar depan tidak berubah.
- **Penolakan `run_tool` dan `run_skill_script` tercatat di audit log.**
- **Hard Stop menghentikan run yang sedang Full access** (chat, jadwal, pemicu lain, beserta subagen dan shell latar depan), lewat satu fungsi yang dipakai tray, Settings, dan `/pause`. Ini pengecualian dari K-14; Manual, Plan, dan Auto tetap berjalan. Jeda tetap tersimpan walau satu run gagal dihentikan, dan kegagalannya dicatat di log. Resume tidak menjalankan ulang run yang dihentikan.
- **Ringkasan lampiran tidak masuk prompt selama Full access.** Daftar berkas tersimpan hanya memuat id, nama, ukuran, dan tanggal, tanpa tanda `ext:attachment`; tanda dipasang saat isi benar-benar dibaca (`open_file`, `view_image`). Lampiran yang dikirim pada giliran itu tetap menandainya. Bila ringkasan sudah ada di prompt sebelum mode dinaikkan ke Full access, giliran itu tetap tercemar. Manual, Plan, dan Auto tidak berubah.

## Perbaikan sesudah audit akhir (`docs/status/audit-31d-9.md`)

- **F3, rantai workflow.** Semua langkah satu workflow run berbagi satu percakapan, jadi isi luar yang dibaca satu langkah sampai ke langkah sesudahnya lewat riwayat, dirujuk `{{steps.X.output}}` atau tidak. Aturannya: sekali satu giliran di run itu membaca isi luar, semua langkah sesudahnya mulai tercemar (`ext:workflow`). Langkah persetujuan, kartu, jeda, dan aplikasi yang dimulai ulang tidak membersihkannya; hanya run baru (percakapan baru) yang mulai bersih. Tandanya disimpan di JSON `workflow_runs.results` (`tainted`), tanpa migrasi. Jawaban kartu dan pesan di percakapan itu selagi run dijeda juga dihitung.
- **Akibatnya:** workflow Full access yang membaca web lebih dulu tidak bisa menjalankan shell atau mengirim data di langkah berikutnya. Letakkan langkah shell sebelum langkah yang membaca isi luar.
- **Langkah yang terputus** (aplikasi ditutup selagi berjalan) dijalankan ulang dalam keadaan tercemar, karena tidak diketahui apa yang sudah dibacanya.
- `{{input}}` hanya diisi pemilik dari desktop; tidak ada pemicu luar yang memulai workflow.
- Manual, Plan, dan Auto tidak berubah: tanda `ext:` hanya dilihat gerbang Full access.
- **F1 dan F2, mode chat Bot.** `GET` mode dan baris percakapan (`effective_work_mode`) mengembalikan mode yang berlaku menurut kebijakan Tim/Bot, diturunkan ke Manual untuk percakapan orang lain atau perangkat jauh yang tidak boleh menyetujui. `PUT` mode di chat Bot ditolak `409 mode_set_on_bot`, dan pemilih mode terkunci di semua tingkat. Web Remote membaca baris percakapan saja; tidak ada rute Bot atau `…/mode` yang dibuka.

### Batas yang diketahui

- Proses `run_shell` `background=true` dan run `coding_agent` yang sudah dilepas tidak dihentikan Stop chat. Hard Stop menghentikan yang dimulai saat Full access; sisanya lewat `process_manage` atau `coding_agent` `stop`.
- Tombol Stop pada satu subagen tidak mematikan shell yang sedang dijalankannya: `run_shell` hanya melihat `cancel_event` induk. Perintah itu selesai; aksi berikutnya tidak dijalankan. Stop chat dan Hard Stop mematikannya.

## Keputusan pemilik sebelum rilis (2026-12-24)

- **Hard Stop ikut menghentikan program latar belakang yang dimulai saat Full access**, beserta pohon anaknya, juga sesudah gilirannya selesai atau modenya diturunkan. Run `coding_agent` menjadi dibatalkan; worktree dan perubahannya tidak dihapus. Yang dimulai di Manual, Plan, atau Auto lanjut (K-14). Penanda dicatat di `process_manager.start` dari `work_mode.full_access_active()`.
- **Dua batas diterima untuk rilis pertama:** Stop pada satu subagen tidak memutus shell yang sedang jalan, dan tanda isi luar hanya berlaku per giliran.
- **F4 diperbaiki:** `POST /api/conversations` memakai kanal permintaan, jadi percakapan dari Web Remote mulai sebagai Manual.
- **Batas jangkauan:** program yang dipisahkan sendiri oleh perintah latar depan atau lewat layanan lain (Task Scheduler, WMI) tidak terjangkau. Sisa proses dari sesi backend sebelumnya mati bersama backend (Job Object `KILL_ON_JOB_CLOSE`) atau dibunuh `reap_orphans` saat mulai; yang gagal dibunuh di sana dicoba lagi pada start berikutnya dan tidak dijangkau Hard Stop.
