# ADR 31d: mode Full access

Status: **draf, menunggu pemilik** (2026-12-22). Belum ada kode fitur. Mockup: [mockup-31d-full-access.html](mockup-31d-full-access.html).

Tanda bukti: **[KODE]** = dibaca di kode pada `main` 01c97da8, belum dijalankan. **[DUGA]** = kesimpulan yang belum diverifikasi.

## Yang sudah terkunci

- Mode keempat di atas Auto, tanpa kartu izin, dinyalakan hanya dari desktop, tanpa dialog konfirmasi ([audit bagian F](audit-orca-menyeluruh-2026-12-15.md)).
- Draf, templat, dan usulan Bot tidak pernah menyetel Full access (TB-10).
- Chat CLI bawaannya tanpa kartu; tool milik Works dan subagen tetap memakai kartu sampai 31d selesai.
- Pekerjaan CLI yang dipicu orang lain lewat kanal selalu hanya bisa membaca.

Butir ketiga dan keempat berasal dari keputusan 12–15 `adr-cli-di-chat.md` di PR #1074 (belum masuk `main` saat ADR ini ditulis).

## Keadaan kode sekarang

- `work_mode.MODES` hanya `manual`, `plan`, `auto`; `routers/work_mode.py` juga. Chat biasa belum bisa Full access. [KODE]
- Bot dan Team **sudah bisa** bernilai `full_access` lewat API desktop. Jalurnya `tools_local.request_approval` (baris 755). Settings (35.7) tidak menawarkannya. [KODE]
- Jalur Bot itu masih menampilkan kartu untuk giliran tercemar, subagen, argumen `secrets`, hook yang meminta konfirmasi, dan shell WhatsApp. [KODE]
- Sebaliknya, kartu aksi browser, tulisan Google, `send_message`, `vault_fill`, dan `schedule_manage` dari Bot ber-Full access sudah lolos tanpa kartu lewat baris yang sama. [KODE, dari urutan cabang]

### Celah yang ada sekarang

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
| Chat desktop | Tidak ada kartu untuk tool Works, MCP, browser, tulisan Google, kirim pesan | Blocklist, aturan deny, folder, berkas terproteksi, batas browser |
| Side chat | Sama dengan chat induk bila side chat sendiri disetel Full access; tidak diwarisi otomatis | Taint ikut terbawa ke chat utama (`tools_side_chat.py`) |
| Jadwal dan otomasi | Job menyimpan modenya; jalan tanpa kartu dan tanpa amplop | Anggaran, Hard Stop, job buatan agent tidak pernah Full access |
| Kanal (pesan pemilik) | Telegram, WhatsApp, Web Remote jalan tanpa kartu; pesan kanal diawali `Full access` | Menyalakan dari kanal ditolak; shell Telegram/Email yang dimatikan tetap mati |
| Kanal (dipicu orang lain), webhook, email | Tidak berubah (keputusan 1) | Kartu seperti sekarang; CLI hanya baca |
| Subagen | Mewarisi mode induk, tanpa kartu | Tidak bisa mendelegasikan lagi; tool yang dilarang tetap dilarang |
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
| `untrusted` | `untrusted.mark`, `run_context.mark_tainted` | Hanya menandai; tanpa kartu, tanda ini tidak menahan apa pun kecuali aturan penolakan di bawah |
| `audit_log` | `tools_local.audit_event` | G4. 31d.1 mencatat `source=full_access`, `channel`, `tainted_by` |
| Aksi browser | `browser_control.plan` (deny), `admit` (100 aksi, 5 tab), situs yang diblokir | Kartu "buka situs baru" dan "submit/unduh" hilang; batas angka tetap |
| Hard Stop dan Stop | `automation_pause` lewat `budget_guard.block_reason` untuk pemicu otomatis; `cancel_event` dan `run_manager.stop_all` untuk run berjalan | Perintah yang sudah jalan tidak dibatalkan mundur |

## Prompt injection tanpa kartu

Sumber: halaman web, isi berkas, hasil MCP, email, pesan grup, payload webhook. Dengan Full access, instruksi tersembunyi bisa menjalankan shell, menghapus berkas, mengirim pesan, atau membawa data keluar. Tidak ada pengaman teknis yang menutup ini sepenuhnya.

Pengaman yang tetap bekerja tanpa kartu:

1. Kanal yang membawa isi orang lain tidak pernah Full access (keputusan 1).
2. Giliran tercemar tidak boleh memakai rahasia (`run_shell` dengan `secrets`): ditolak (keputusan 3).
3. Aturan deny dan blocklist keras mutlak.
4. Batas angka browser, anggaran, batas langkah dan waktu per run.
5. Lencana selalu terlihat, Stop, dan Hard Stop.
6. `audit_log` mencatat `tainted_by`, sehingga pemilik bisa menelusuri sesudahnya.

## Pewarisan global, Team, dan Bot

- **Tidak ada sakelar Full access global.** Disetel per percakapan, per job, per Team, atau per Bot.
- Percakapan baru **tidak** mewarisi Full access dari `last_work_mode` (keputusan 4).
- Bot tidak melebihi Team. Team boleh melebihi batas global hanya untuk Full access dari desktop (rencana Tim Bot). Pemanggil `bot_policy.resolve` saat ini tidak mengirim `global_work_mode`, jadi batas global praktis tidak ada. [KODE]
- Job terjadwal milik Bot: mode job dan mode Bot diambil yang lebih rendah.
- Menurunkan mode saat pekerjaan berjalan: berlaku pada panggilan tool berikutnya. Aksi yang sedang jalan selesai; untuk menghentikannya pakai Stop. Subagen ikut turun.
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
| Injection menjalankan shell | Berkas terhapus, data keluar | Keputusan 1 dan 6; tidak tertutup penuh |
| Shell mengubah `works.db` atau kode Works, termasuk mode dan aturan deny | Batas lain ikut hilang | Dicatat di `security-model.md`; tidak tertutup |
| Lupa mematikan | Jadwal terus jalan tanpa kartu | Lencana, daftar di Settings, Hard Stop |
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

## Keputusan untuk pemilik

1. **Pesan dari orang lain.** Saran: di mesin Works juga, pekerjaan yang dipicu orang lain (grup, email, webhook) tidak pernah Full access. Alternatif: Full access berlaku untuk semua pesan kanal, sesuai catatan audit lama.
2. **Sesudah membaca web atau berkas.** Saran: tetap tanpa kartu, seperti keputusan Anda; jejaknya dicatat. Alternatif: kirim pesan dan shell ditolak di giliran yang sudah membaca isi luar.
3. **Perintah yang memakai rahasia.** Saran: jalan tanpa kartu di giliran biasa, ditolak bila giliran sudah membaca isi luar. Alternatif: selalu tanpa kartu.
4. **Chat baru.** Saran: chat baru tidak otomatis Full access. Alternatif: mengikuti pilihan terakhir seperti mode lain.
5. **Di luar folder yang diizinkan.** Saran: ditolak dengan pesan, tanpa kartu. Alternatif: diizinkan juga, sehingga batas folder tidak berlaku di mode ini.
6. **Shell tidak terkurung folder.** Saran: terima, dan tulis terus terang di teks pilihan mode. Alternatif: perintah shell yang menyebut jalur di luar folder ditolak (mudah diakali).
7. **Hook buatan Anda yang meminta konfirmasi.** Saran: aksi ditolak dengan alasan. Alternatif: tetap tampil kartu.
8. **Menghubungkan server MCP baru.** Saran: tetap pakai kartu, karena itu menambah kemampuan, bukan menjalankan tugas. Alternatif: tanpa kartu.
9. **Catatan audit gagal ditulis.** Saran: di Full access, aksinya dibatalkan. Alternatif: tetap jalan seperti sekarang.
10. **Celah webhook (G1).** Saran: perbaiki sekarang sebagai perbaikan kecil terpisah. Alternatif: tunggu 31d.1.
11. **Menunggu 31c.** Saran: 31d.1 boleh mulai sekarang. Alternatif: menunggu 31c.2 selesai.
