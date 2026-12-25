# Pemeriksaan ulang keamanan PR #1079 (31d.1, Full access)

HEAD yang diperiksa: `99486168`. Auditor ini tidak ikut menulis kode maupun audit pertama. Semua serangan dijalankan dengan skrip sendiri di folder sementara, data tiruan, `WORKS_DATA_DIR` sementara. Tidak ada kode aplikasi yang diubah, tidak ada commit, push, atau komentar GitHub.

Catatan kejadian: pada 10:11 sebuah perintah auditor ini (`sed ... > ../../.git`) menimpa berkas `.git` worktree ini dengan potongan `test_full_access.py`. Berkas sudah dipulihkan menjadi `gitdir: D:/VSCode/Works-AI-Agent/.git/worktrees/audit-31d-1-ulang`; sesudahnya HEAD `99486168` dan `git status` bersih. Repo utama tidak disentuh.

Arti label: **diuji** = dijalankan sendiri, **dibaca** = dari kode, **diduga** = belum dibuktikan.

## Status perbaikan (branch `fase-31d-1-full-access-backend`)

Ditambahkan sesudah pemeriksaan; isi di bawahnya adalah laporan asli atas HEAD `99486168`.

| Temuan | Status | SHA |
|---|---|---|
| N1 audit log `run_tool` dan `run_skill_script` | selesai | `e7abb4d7` |
| N2 Hard Stop | selesai (disetujui pemilik 2026-12-23) | `98eeb738` |
| N3 delegate latar | selesai | `2bb74ed2` |
| N4 Stop satu subagen | tidak diperbaiki, dicatat di ADR sebagai batas | - |
| Ringkasan lampiran (Bagian 3) | selesai (disetujui pemilik 2026-12-23) | `6daa2779` |
| `messages.origin` saat fork | di luar lingkup | - |

Catatan: `read_document` yang disebut Bagian 3 tidak ada di kode. Pembaca isi lampiran adalah `open_file` dan `view_image`, dan keduanya yang diuji.

## Kesimpulan

**Layak merge setelah perbaikan tertentu.** Enam temuan lama tertutup. Tidak ditemukan celah yang membuat orang lain mendapat eksekusi tanpa kartu. Yang belum beres adalah rem pemilik di mode tanpa kartu.

Wajib sebelum merge:

1. **N3 (Sedang).** Delegate latar tetap menulis dan menjalankan perintah tanpa kartu sesudah Stop chat. Perbaikan terkecil yang sudah diuji ada di N3.
2. **N2 (Sedang, naik dari Rendah).** ADR 31d menyatakan Hard Stop menghentikan run yang berjalan. Itu tidak benar, jadi pemilik menyetujui Full access dengan gambaran yang salah. Minimal ADR dan teks layar dibetulkan; pemilik yang memutuskan apakah Hard Stop harus ikut menghentikan run Full access (bertentangan dengan keputusan K-14).

Disarankan sebelum merge (kecil, bukan celah): perbaikan lampiran di Bagian 3, atau minimal pesan penolakannya dibetulkan.

Tidak menghalangi merge: N1, N4, dan `messages.origin` saat fork.

## Bagian 1: temuan lama

| Temuan | Status | Bukti |
|---|---|---|
| 1. Penurunan mode tidak berlaku ke lanjutan otomatis, jadwal, subagen | Tertutup | Diuji. Desktop turun ke Manual, Plan, Auto; lanjutan otomatis; jadwal (mode diturunkan, jadwal dihapus, mode sudah Manual sejak awal); konteks latar yang disalin; konteks subagen (tiruan). Semuanya berubah menjadi kartu persetujuan. Menaikkan mode di tengah giliran tidak berefek. |
| 2. Membuka lampiran tidak menandai isi luar | Tertutup | Diuji. `open_file`, `view_image`, `read_file` unduhan (juga lewat RPC `execute_code`), hasil cari isi berkas, ganti nama, pindah, hardlink, dan ringkasan lampiran tersimpan: shell dan kirim pesan ditolak. Sisa batas ada di bawah tabel. |
| 3. Perangkat hanya-lihat mendapat eksekusi penuh | Tertutup | Diuji lewat `ChannelLayer.start_chat`. Chat lama, chat baru, Bot Full access, lanjutan jadwal, resume dari desktop, subagen, lampiran, incognito, side chat: semuanya kartu. Pesan baru dari desktop kembali Full access (memang dimaksud). |
| 4. Fork menghilangkan asal percakapan | Tertutup | Diuji untuk email dan webhook: fork, fork dari fork, mode dinaikkan dari desktop, side chat, Bot Full access. Semuanya kartu. Jalur ekspor lalu impor tidak ada (dibaca). |
| 5. Tool buatan dan skrip skill berjaringan di giliran tercemar | Tertutup | Diuji untuk semua jenis tanda (lampiran, unduhan, subagen, MCP, web). Ditolak, sandbox tidak dipanggil. Tool dengan mount `rw` ditolak. Tanpa jaringan dan mount `ro` tetap jalan. Plugin hanya punya tool baca `plugins_list` (dibaca). Lihat temuan N1. |
| 6. Jadwal di giliran tercemar | Tertutup | Diuji. `list`, `get`, `pause` jalan; `resume`, `run_now`, `delete` ditolak; `create` dan `RUN_NOW` tidak dikenal. |

Sisa batas temuan 2, semuanya sejalan dengan ADR: nama berkas saja (tanpa isi) tidak menandai; isi tercemar yang ditulis ulang agen menjadi berkas bersih (tanda berlaku per giliran); membaca unduhan lewat shell tidak menandai (diuji/dibaca). `shutil.copyfile` membuang tanda unduhan Windows (diuji), sedangkan tool `move_files` mempertahankannya (diuji). Unduhan dari browser Playwright terpisah mungkin tidak bertanda (diduga).

### `messages.origin` tidak ikut disalin saat fork

Tidak membuka jalan ke Full access (diuji): salinan menjadi `owner`, tetapi gerbang Full access memakai `conversations.origin_channel`, yang sekarang ikut disalin. Perilaku ini sudah ada di `main` (dibaca dari diff). Dampak yang tersisa: pembelajaran kebiasaan menganggap teks pihak ketiga di salinan sebagai teks pemilik (`services/agent/learning_habits.py:69`, `services/agent/learning_turn.py:42`). Di luar lingkup PR ini; saran: salin kolom `origin` saat fork.

## Temuan baru

### N1. Penolakan `run_tool` dan `run_skill_script` tidak masuk audit log (Rendah, diuji)

Skenario: di Full access, agen membaca isi luar lalu mencoba menjalankan tool buatan berjaringan. Aksi ditolak dengan benar, tetapi pemilik tidak melihat jejak penolakan itu di audit log.

Bukti: `services/agent/tools_local.py:727-738` memanggil `audit_event` dengan nama `run_tool` atau `run_skill_script`. Kedua nama itu tidak ada di `TIERS` (`services/agent/tools_local.py:305`), sehingga `KeyError` tertelan dan log berbunyi "gagal menulis audit_log untuk run_tool". Audit log hasil uji hanya berisi baris `run_shell`.

Saran: beri tingkat bawaan (`TIERS.get(tool, ...)` pada tingkat eksekusi) atau daftarkan kedua nama.

### N2. Hard Stop tidak menghentikan run Full access yang sudah berjalan (awalnya Rendah, dinilai ulang Sedang, diuji)

Skenario: jadwal Full access sedang menjalankan perintah; pemilik mengirim `/pause` dari Telegram atau menekan henti darurat. Job itu tetap melanjutkan aksi tanpa kartu sampai selesai. Sebelum Full access, kartu persetujuan berikutnya akan menahannya.

Bukti: sesudah `/pause`, `write_file` di run jadwal yang sama tetap jalan dengan `auto_source=full_access`. `services/agent/automation_pause.py:3` menyatakan "Tugas yang sudah berjalan tidak dibunuh"; `run_manager.stop_all` hanya dipanggil saat menghapus percakapan (`services/agent/routers/conversations.py:105`). ADR baris 76 menyebut `stop_all` sebagai bagian Hard Stop, dan baris 105 menyebut Hard Stop sebagai pengaman tanpa kartu. Stop per run tetap bekerja.

Saran: saat dijeda, hentikan run yang mode hidupnya `full_access`, atau minimal betulkan ADR dan teks layar supaya pemilik tahu harus menekan Stop per run.

### N2, tinjauan ulang: tingkat Sedang

Stop chat dan Hard Stop adalah dua hal berbeda. Stop chat (`POST /api/tasks/{id}/stop`) membatalkan satu run. Hard Stop (`/pause`, tray, Settings) hanya menyimpan setelan jeda yang menahan pemicu otomatis baru.

Hasil uji dengan `RunManager`, `aiter_in_thread`, loop Gemini `generate_agentic_stream`, dispatcher, dan `run_shell` asli; hanya modelnya tiruan:

| Yang sedang berjalan | Stop chat | `/pause` (Hard Stop) |
|---|---|---|
| Aksi shell latar depan | dimatikan, penanda tidak tertulis | selesai |
| Aksi lain yang sedang jalan (`write_file` diperlambat) | selesai | tidak diuji; kode jeda tidak menyentuh run |
| Aksi berikutnya di giliran yang sama | tidak dijalankan | dijalankan |
| Subagen biasa | berhenti, shell-nya dimatikan | tidak diuji; kode jeda tidak menyentuh run |
| Delegate latar | **tetap jalan, menulis dua berkas** (N3) | tetap jalan, menulis dua berkas |
| Proses `run_shell background=true` | tetap jalan sampai selesai (exit 0) | tidak diuji; kode jeda tidak menyentuh proses |

Perbandingan dengan `main` (`65ede316`, disalin ke folder sementara, mode Auto):

- `automation_pause.py` dan `background.py` tidak diubah PR ini. Jeda di `main` juga tidak menghentikan run yang berjalan; itu keputusan pemilik K-14 (`docs/design/rencana-adopsi-rujukan.md:303`), dibuat sebelum Full access chat ada.
- Di `main`, `write_file` pertama memunculkan kartu, sehingga run berhenti menunggu pemilik (diuji). Delegate latar tidak menghasilkan berkas apa pun (diuji). Di PR ini kartu itu hilang, jadi rem yang tersisa hanya Stop.
- `main` sudah punya jalur tanpa kartu yang lebih sempit: Bot atau Team `full_access` lewat API desktop (ADR baris 19-21, dibaca).

Alasan Sedang, bukan Tinggi: rem per run masih ada (Stop chat, Stop di tab Jobs, Cancel di panel Background, menurunkan mode, menutup aplikasi), dan teks layar saat dijeda jujur menyebut tugas berjalan tetap lanjut (`automations-section.tsx:33`). Alasan bukan Rendah:

- ADR baris 76 (`run_manager.stop_all` untuk run berjalan) salah, dan baris 105 serta 146 mengandalkan Hard Stop sebagai pengaman tanpa kartu.
- Pemilik yang jauh dari komputer hanya punya `/pause` dan `/stop`. `/stop` Telegram hanya menghentikan run chat Telegram yang aktif (`telegram_gateway.py:400-405`), jadi jadwal Full access yang sedang jalan tidak terhenti dari sana (dibaca).
- Teks layar "stop those from the chat" tidak tepat untuk jadwal (tab Jobs) dan delegate latar (panel Background).

### N3. Delegate latar lolos dari Stop chat di Full access (Sedang, diuji)

Skenario: agen di Full access menjalankan `delegate` dengan `background: true` ke profil subagen yang punya `run_shell` atau `write_file`. Pemilik menekan Stop. Run induk berhenti, tetapi subagen latar tetap menulis berkas dan menjalankan perintah tanpa kartu. `run_manager.stop_all` dan `/pause` juga tidak menghentikannya. Sesudah giliran induk selesai, tombol Stop chat tidak ada lagi.

Sebab: `services/agent/background.py` memberi delegate latar `cancel_event` sendiri, dan `outcome` induk (termasuk mode awal giliran) ikut terbawa. Kode itu sudah ada di `main`, tetapi di sana subagen tidak pernah bisa bertindak tanpa kartu.

Rem yang terbukti bekerja: Cancel di panel Background (tidak ada berkas tertulis) dan menurunkan mode ke Manual (aksi yang sedang jalan selesai, aksi berikutnya ditahan). Daftar izin web-remote tidak memuat Cancel background (dibaca). Profil bawaan tidak punya tool shell atau tulis, jadi hanya profil buatan sendiri yang terdampak (dibaca).

Saran terkecil, sudah diuji di salinan sementara: di `background.start_delegate`, jangan bawa mode giliran ke anak, sehingga perilakunya sama dengan `main`:

```python
context = dataclasses.replace(parent, cancel_event=cancel, outcome={k: v for k, v in parent.outcome.items() if k != work_mode.TURN_MODE_KEY})
```

Hasil: delegate latar tidak menulis apa pun, subagen biasa tetap Full access. Ini mempersempit baris "Subagen" di ADR (baris 59), jadi perlu setuju pemilik. Alternatifnya: Stop chat dan Hard Stop ikut memanggil `background.cancel` untuk delegate Full access, tetapi sesudah giliran selesai tidak ada tombol Stop chat.

ADR baris 114 ("untuk menghentikannya pakai Stop") juga tidak berlaku untuk delegate latar selama ini belum diperbaiki.

### N4. Tombol Stop satu subagen tidak mematikan shell yang sedang jalan (Rendah, diuji)

Sesudah Stop pada satu subagen, status menjadi `cancelled` dan aksi berikutnya tidak dijalankan, tetapi perintah shell yang sedang jalan selesai dan menulis berkasnya. `run_shell` hanya melihat `cancel_event` induk (`executor.py:142-158`). Stop chat tetap mematikannya.

## Bagian 2: yang belum diperiksa auditor pertama

Skrip serangan ada di folder sementara. Uji jalur terproteksi memakai salinan `services/agent` di folder sementara, dengan induk salinan diizinkan `readwrite` (kasus terburuk).

| Hal | Hasil | Cara |
|---|---|---|
| Tombol Stop | Aman untuk run utama dan subagen biasa, **tidak** untuk delegate latar (N3). `RunManager.stop` saat `run_shell` berjalan di Full access: proses anak mati (penanda 8 detik tidak pernah ditulis) dan tool berikutnya tidak dijalankan. | diuji (`RunManager`, `aiter_in_thread`, `run_shell` asli; loop model ditiru) |
| Proses latar dan kontainer | `run_shell` `background=true` hanya berhenti lewat `process_manage` atau saat aplikasi ditutup; kontainer `execute_code` jalan sampai batas 120 detik walau Stop (tanpa jaringan, hanya baca). Perilaku lama. | dibaca |
| Hard Stop | Tidak menghentikan run yang sudah jalan. Lihat N2. | diuji |
| Batas anggaran | PR tidak mengubah `budget_guard.py` maupun `executor.py`; perubahan di `scheduler.py` dan `run_manager.py` hanya beberapa baris penerusan mode/tanda. Anggaran tetap hanya menahan pemicu otomatis baru. | dibaca (diff) |
| Junction ke berkas terproteksi | Ditolak: `write_file`, `..` lewat junction, `move_files`. | diuji |
| Ejaan lain ke berkas terproteksi | Ditolak: huruf besar, titik atau spasi di akhir, `::$DATA`, nama 8.3, `\\?\`, `\\localhost\c$`, `\\?\UNC\`. | diuji |
| Junction ke luar folder | Ditolak: tulis, tulis berkas baru, baca, daftar, pindah. `search_files` dari folder induk tidak mengikuti junction. | diuji |
| Symlink | Tidak bisa dibuat di mesin ini (galat 1314). | tidak diuji |
| Hardlink | `write_file` `overwrite=true` lewat hardlink **mengubah** berkas terproteksi; `edit` dan `apply_patch` tidak (memakai `os.replace`). Bukan jalur baru: membuat hardlink butuh shell, dan shell sudah bisa menulis berkas itu langsung (G3 di ADR). Bukan temuan. | diuji |
| Tool paralel dalam satu langkah | Loop utama menjalankan panggilan satu per satu (`gemini_client.py:1384-1488`), jadi shell sesudah baca web pada langkah yang sama ditolak. Gerbangnya sendiri diuji oleh `test_full_access`. | dibaca |
| Subagen asli (`run_batch`, `run_subagent`) | Sumber membaca web: subagen dependen dan induk mendapat `ext:subagent` dan kirim pesan ditolak. Subagen paralel yang tidak bergantung tidak saling mewarisi tanda, dan juga tidak melihat isi satu sama lain. | diuji (runner model ditiru) |
| RPC `execute_code` | Hanya `list_dir`, `read_file`, `search_files`, diproses di thread yang sama sehingga tanda unduhan ikut terbawa. | dibaca; unduhan diuji di Bagian 1 |
| Pindah model, ringkasan riwayat | Tanda disimpan di `run_context.outcome`, bukan di riwayat, jadi ganti model atau peringkasan di tengah giliran tidak menghapusnya; jeda lalu lanjut menyimpannya. Sesudah pesan baru, ringkasan yang memuat isi luar tidak menandai (batas per giliran di ADR). Pengecualian: ringkasan lampiran tersimpan, lihat Bagian 3. | dibaca; jeda dan lanjut diuji oleh `test_full_access` |
| Aktivasi tool dan plugin di luar `request_approval` | Kartu sendiri: `request_connection`, `propose_plan`, `request_secret`. `run_tool` dan `run_skill_script` punya gerbang sendiri. `create_tool`, `update_tool`, `create_skill`, `update_skill` hanya usulan; kode persetujuannya tidak mengenal mode kerja. Plugin hanya `plugins_list`. `schedule_manage` tidak punya aksi buat atau ubah. Mengusulkan Full access lewat draf Bot awal dikecualikan (`bot_kickoff.py:41`). `delete_skill` (hapus lunak) dan tulis memori jalan tanpa gerbang, perilaku lama. | dibaca |

## Bagian 3

Catatan auditor sebelumnya, yang berhenti karena sudah 2 kali compact (hasil penilaian ada di subbagian berikutnya):

- Pemicu ada di `services/agent/chat_file_memory.py:138-139`: bila ada **satu saja** berkas tersimpan dengan ringkasan, `ext:attachment` dipasang setiap kali daftar berkas disusun ke prompt (`chat_pipeline/stream_response.py:604`). Daftar memuat sampai 10 berkas terbaru (`LIST_LIMIT`) berstatus `stored`; berkas yang kedaluwarsa (`chat_files.py:100`) keluar dari daftar.
- `open_file` sudah menandai sendiri (`chat_file_memory.py:194`). Bentuk yang layak dinilai: daftar di prompt hanya memuat nama dan id tanpa ringkasan selama Full access, sehingga tanda baru dipasang saat berkas benar-benar dibuka. Belum diuji; nama berkas saja sudah diuji tidak menandai.
- Manual, Plan, Auto tidak berubah: `test_manual_plan_and_auto_still_ask` dan suite `test_full_access`, `test_work_mode`, `test_auto_mode`, `test_approval` lulus (diuji). Diff mode lain belum ditinjau khusus.
- Coding biasa di Full access: `test_local_files_and_own_output_do_not_block` lulus (diuji). Belum diperiksa sumber `untrusted.mark` lain (MCP, skill, `delegate`, daftar jadwal dan pengingat) yang mungkin menahan shell untuk sisa giliran.

### Hasil penilaian

**Terjadi pada setiap giliran** (diuji, tiga giliran berturut-turut): `run_shell` dan `send_message` ditolak, `write_file` tetap jalan. Pesan penolakan menyuruh "The owner can send a new message to do this step", padahal pesan baru ditolak lagi. ADR baris 93 ("giliran berikutnya ... boleh menjalankan perintah") juga tidak berlaku di sini; ADR baris 196 sudah mencatat akibatnya.

**Seberapa sering:** tinggi. Ringkasan dibuat untuk setiap lampiran teks, PDF, gambar, dan JSON, termasuk tangkapan layar galat yang lazim saat coding. Percakapan terkunci selama berkas masih terdaftar: bawaan 7 hari (`CHAT_FILE_RETENTION_DAYS`; nilai 0 atau kurang berarti selamanya), sampai 10 berkas terbaru. Tidak ada rute API untuk menghapus lampiran (dibaca). Jalan keluarnya: percakapan baru, turun ke Auto, atau bercabang sebelum pesan yang berlampiran.

**Masuk akal bagi pemilik?** Tidak. Memilih Full access lalu melampirkan satu tangkapan layar mematikan shell tanpa penjelasan yang benar.

**Bentuk yang lebih tepat:** selama giliran Full access (`work_mode.full_access_active()`), daftar berkas di prompt hanya memuat id, nama, ukuran, dan tanggal, tanpa ringkasan dan tanpa tanda. Tanda dipasang saat berkas benar-benar dibuka (`open_file` dan `read_document` sudah menandai sendiri). Diuji dengan simulasi (ringkasan dibuang sebelum diformat): shell jalan sebelum `open_file` dan ditolak sesudahnya.

Menurut penilaian ini tidak membuka celah baru: teks ringkasan yang mungkin berisi instruksi tidak lagi masuk prompt, berkas tersimpan tidak dikirim ulang lewat riwayat (blob hanya dibaca oleh dua tool yang menandai; dibaca), dan jawaban lama di riwayat sudah diterima sebagai batas per giliran di ADR. Sisa yang sama seperti sekarang: nama berkas (maksimal 120 karakter) masuk prompt tanpa tanda. Biayanya: model harus memanggil `open_file` untuk mengingat isi berkas.

**Coding biasa** (diuji): tanpa lampiran, shell, tulis berkas, shell berikutnya, dan subagen jalan tanpa kartu. Sumber tanda lain (dibaca): web, browser, hasil MCP, skrip skill, tool buatan, `coding_agent` (termasuk sekadar melihat daftar run), berkas bertanda unduhan Windows, dan hasil subagen yang tercemar. Semua berlaku hanya untuk giliran itu, sesuai ADR baris 80. Memori, pengingat, daftar jadwal, katalog MCP, berkas lokal, dan keluaran shell tidak menandai. Diduga: proyek dari ZIP unduhan yang diekstrak Explorer mewarisi tanda unduhan, sehingga membaca berkasnya menahan shell di giliran itu.

**Manual, Plan, Auto tidak berubah:** tanda `ext:` hanya dilihat gerbang Full access; gerbang lain memakai `tainted_by()` yang membuangnya (`run_context.py:113-125`, dibaca).

Suite terkait dijalankan per modul dengan lingkungan `run_offline_tests.py`: 18 modul, 301 tes, semua lulus (Full access, work mode, Auto, approval policy, Bot policy, subagen, background, berkas chat).

## Belum diperiksa

- Suite offline penuh tidak selesai dalam batas 30 menit dan dihentikan, jadi tidak dihitung sebagai bukti.
- Hard Stop dari tray dan Settings hanya dibaca; uji memakai `set_paused` langsung.
- Usulan perbaikan lampiran hanya disimulasikan. Uji lampiran memakai daftar berkas mode linear (`tree_mode` dimatikan).
- Pindah model dan ringkasan riwayat hanya dibaca, tidak diuji.
- Symlink nyata (mesin ini menolak membuatnya).
- Uji Stop memakai model tiruan, bukan layanan Gemini. Jalur provider lain (CLI, OpenAI-compatible) tidak diuji untuk Stop.
