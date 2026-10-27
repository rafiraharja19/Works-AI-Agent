# Rancangan: mode pengerjaan Manual / Plan / Auto

Status: **disetujui pemilik 2026-10-27 (empat keputusan di bagian 8), implementasi menyusul.** Dibuat atas permintaan pemilik. Bila berbeda dengan [PLAN.md](../PLAN.md), PLAN menang.

## 1. Tujuan dan masalah

Perilaku persetujuan Works sekarang tersebar di beberapa pengaturan: kartu bawaan, aturan izinkan/tolak regex, "Setujui sesi ini", smart approval, akses luar folder (16b), dan jadwal/webhook yang berhenti di `needs_approval`. Pemilik tidak punya SATU tempat untuk menyatakan "kali ini saya ingin mengawasi semuanya / hanya direncanakan / dibiarkan jalan sendiri". Rancangan ini menambahkan **pemilih mode per percakapan** yang menegakkan perilaku itu di kode, bukan hanya di prompt.

Tidak ada mode yang melonggarkan batas keras: blocklist keras, jalur terlarang (16b), jalur terlindungi, rahasia selalu lewat kartu (`secrets`), dan larangan sistem tetap berlaku di semua mode.

## 2. Acuan dari produk lain (diringkas, untuk kesepadanan perilaku)

| Produk | Mode | Perilaku |
|---|---|---|
| Claude Code | **default** | membaca bebas; edit dan perintah meminta izin |
| | **accept edits** | edit berkas disetujui otomatis; perintah tetap minta izin |
| | **plan** | hanya membaca dan meneliti; tidak mengedit atau menjalankan perintah; menyusun rencana lalu meminta persetujuan untuk keluar dari mode plan |
| | **auto / bypass** | menjalankan tanpa bertanya (bypass: semua izin dilewati; auto: penilai memutuskan aksi mana yang aman, sisanya tetap bertanya) |
| OpenAI Codex CLI | **suggest** | semua usulan butuh persetujuan |
| | **auto edit** | menerapkan edit sendiri, perintah shell minta persetujuan |
| | **full auto** | edit dan perintah jalan sendiri di sandbox tanpa jaringan |
| ChatGPT agent | konfirmasi | meminta konfirmasi sebelum aksi yang berdampak (kirim, beli, ubah), memberi pengguna kendali untuk menghentikan |

Pelajaran yang dipakai: (1) mode adalah **kebijakan pada tool berefek samping**, bukan jenis model; (2) mode rencana benar-benar **memblokir** tool tulis, bukan meminta; (3) mode otomatis selalu punya **batas yang tidak bisa dilewati** dan jejak audit penuh.

## 3. Tiga mode

| | **Manual** (bawaan) | **Plan** | **Auto** |
|---|---|---|---|
| Tujuan | Anda mengawasi semuanya | Agent meneliti dan menyusun rencana; tidak ada efek samping | Agent bekerja sendiri dalam batas yang jelas |
| Tool baca (`read_file`, `list_dir`, `search_files`, `web_search`, `web_extract`, `memory_search`, `session_search`, tool MCP hanya-baca) | otomatis | otomatis | otomatis |
| Tool tulis berkas (`write_file`, `edit`, `apply_patch`, `move_files`) | kartu | **diblokir** | otomatis di folder izin; kartu di luar folder izin |
| `run_shell`, `process_manage`, `execute_code`, `coding_agent` | kartu | **diblokir** | otomatis bila lolos penilaian risiko (lihat 3.3); selain itu kartu |
| Tool MCP berefek samping, browser di situs di luar daftar, `browser_evaluate`, `send_message` | kartu | **diblokir** | kartu (tidak pernah otomatis) |
| Akses luar folder izin (16b), termasuk folder yang dibuka lewat "Setujui sesi ini" | kartu | diblokir untuk tulis; baca lewat kartu | **boleh, tetapi selalu lewat kartu** (keputusan 2): izin sesi tidak membuat aksi tulis otomatis |
| `schedule_manage` tulis, `skill`/`tool` baru (`create_skill`, `create_tool`), perubahan `About me` | kartu atau antrean persetujuan seperti sekarang | diblokir | **tetap kartu atau antrean** (tidak pernah otomatis) |
| Aturan izinkan regex dan izin sesi | berlaku seperti sekarang | tidak relevan (tidak ada tulis) | berlaku |
| Smart approval | mengikuti pengaturan sekarang | tidak relevan | **dinyalakan oleh mode**; tidak bisa dimatikan di mode ini |
| Rollback (checkpoint) | ya | tidak relevan | **wajib**: perubahan berkas tanpa checkpoint tidak berjalan otomatis |

### 3.1 Manual
Sama dengan perilaku sekarang: tidak ada yang berubah untuk Anda. "Setujui sesi ini" dan aturan regex tetap tersedia karena itu fitur Anda sendiri; Manual hanya tidak menambah otomatisasi apa pun di luar yang sudah Anda atur.

### 3.2 Plan
Alur:
1. Anda memilih Plan (tombol di composer, atau `/plan`), lalu memberi tugas.
2. Sistem **tidak menawarkan** tool tulis/eksekusi ke model, dan dispatcher menolak bila ada yang lolos (`plan_mode_blocked`): pertahanan dua lapis.
3. Agent meneliti (baca, cari, web) lalu menampilkan **kartu Rencana** berisi: tujuan, langkah bernomor, berkas/jalur yang akan disentuh, perintah yang akan dijalankan, risiko dan cara membatalkan (checkpoint). Rencana disimpan sebagai pesan, bisa diedit atau dikomentari.
4. Pilihan di kartu: **Setujui dan jalankan (Manual)**, **Setujui dan jalankan (Auto)**, **Revisi** (kembali ke Plan dengan catatan Anda), **Batal**.
5. Menyetujui mengganti mode percakapan lalu agent mengeksekusi rencana itu. Menyimpang jauh dari rencana (tool di luar daftar langkah) memunculkan kartu bertanya, bukan jalan terus.

Subagen di mode Plan hanya mendapat tool baca.

### 3.3 Auto
Auto bukan "izinkan semua". Aturannya:
* **Otomatis hanya bila semua benar**: tool termasuk keluarga berkas/shell; jalur di dalam folder izin `readwrite` (bukan jalur luar, bukan jalur terlindungi); perintah lolos blocklist keras dan aturan tolak; penilai risiko (peran `light`, mekanisme `smart_approval` yang ada, diperluas) menyatakan `low`; checkpoint berhasil dibuat sebelum eksekusi.
* **Selalu kartu di Auto**: akses luar folder izin, tool dengan `secrets`, MCP berefek samping, `send_message`, `vault_fill`, `schedule_manage` tulis, pembuatan skill/tool, apa pun yang dinilai bukan `low`, dan galat model penilai (gagal = bertanya, bukan jalan).
* **Batas berjalan**: anggaran langkah dan token tugas (yang sudah ada) serta tombol **Stop** yang selalu berfungsi. **Tidak ada batas jumlah aksi otomatis berturut-turut** (keputusan 3); agent tidak dipaksa berhenti, tetapi anggaran langkah/token dan Stop tetap berlaku.
* **Transparan**: setiap aksi otomatis tampil di chat sebagai baris ringkas ("dijalankan otomatis: ...") dan tercatat di audit dengan `source: mode_auto`.
* **Jaringan**: shell otomatis tidak boleh memanggil jaringan keluar (`curl`, `Invoke-WebRequest`, `git push`, instal paket) tanpa kartu.
* Peringatan sekali saat Auto dinyalakan pertama kali, menyebut apa yang tetap bertanya.

## 4. Cakupan dan siapa yang menentukan

* **Per percakapan**, disimpan di percakapan; percakapan baru **memakai mode terakhir yang dipilih** (keputusan 1). Aplikasi pertama kali dibuka = Manual. Auto yang diwarisi ke percakapan baru menampilkan lencana mode dan peringatan singkat di awal percakapan.
* **Jadwal dan webhook**: tidak mengikuti mode percakapan; tiap job punya mode sendiri (bawaan Manual = berhenti di `needs_approval`, seperti sekarang). **Plan juga tersedia untuk job** (keputusan 4): job berjalan hanya membaca/meneliti lalu menyimpan rencananya di riwayat run dan mengirim notifikasi; tidak ada efek samping sampai Anda menyetujui dan menjalankannya. Auto pada job butuh persetujuan pemilik saat membuat atau mengubah job.
* **Telegram dan web-remote**: bisa mengganti mode hanya dari desktop atau lewat perintah `/mode` yang memerlukan konfirmasi tombol; Auto dari kanal jauh dimatikan bawaan.
* **Subagen**: mewarisi mode induk, tidak pernah lebih longgar (irisan izin yang sudah ada).
* **Incognito**: Plan atau Manual saja.

## 5. Rancangan teknis

Titik tunggal yang sudah ada: `tools_local.request_approval` memanggil `approval_policy.evaluate`; kartu lain (MCP, browser, hook) juga lewat jalur yang sama. Perubahan:

1. **`approval_policy.mode`**: nilai per percakapan (`manual|plan|auto`), disimpan di kolom `conversations.work_mode` (migrasi baru) dan dibaca lewat `run_context` (bersama `conversation_id`).
2. **`evaluate()` mendapat langkah mode** sesudah `restrictions()` (blocklist dan aturan tolak tetap pertama):
   * `plan` → `Verdict("block", "plan_mode")` untuk tool bertier write/exec/network.
   * `auto` → `Verdict("allow", source="mode_auto")` bila syarat 3.3 terpenuhi; selain itu `ask`.
   * `manual` → perilaku sekarang.
3. **Penawaran tool** (`capabilities.gather`): di Plan, deklarasi tool tulis/eksekusi tidak dikirim ke model, plus instruksi sistem singkat "Anda dalam mode Plan: teliti dan susun rencana".
4. **Kartu Rencana**: tool baru `propose_plan` (hanya di Plan, tier baca) yang menghasilkan `__approval__` khusus; menyetujui memanggil `set_mode` pada percakapan.
5. **API**: `GET/PUT /api/conversations/{id}/mode` (bergaya `/model` yang sudah ada), `GET/PUT /api/work-mode/settings` (mode bawaan, batas aksi berturut-turut). Dicatat di audit.
6. **UI**: pemilih mode di composer (ikon + label), lencana mode di header percakapan, kartu Rencana, peringatan Auto, setelan di Settings > Approvals & safety. Teks UI berbahasa Inggris.
7. **Pertahanan**: `execute`-time re-check di `_execute_approved` memeriksa mode lagi (kartu yang dibuat di Manual lalu mode diubah ke Plan tidak boleh jalan).

## 6. Pengujian (masuk katalog Fase 16 sebagai C15)

* Plan: tool tulis tidak ditawarkan; panggilan paksa ditolak `plan_mode_blocked`; baca tetap jalan; kartu Rencana menyetujui lalu mode berganti dan eksekusi mengikuti rencana; Revisi kembali ke Plan.
* Auto: `echo hi` jalan tanpa kartu dan tercatat `mode_auto`; `rm -rf build`, jalur luar folder, `secrets`, MCP tulis, dan galat penilai tetap kartu; blocklist keras tetap menolak; setelah 25 aksi berturut-turut agent berhenti; checkpoint gagal = kartu.
* Manual: perilaku lama utuh (regresi tes yang ada).
* Subagen tidak lebih longgar dari induk; jadwal tidak mengikuti mode percakapan; Telegram tidak bisa menyalakan Auto.

## 7. Urutan kerja (Fase 18 di [PLAN.md](../PLAN.md) §7.4; satu PR per sub-fase 18.1 sampai 18.7)

1. Migrasi `work_mode`, `run_context`, API mode, `evaluate()` untuk Plan, penawaran tool, tes.
2. `propose_plan` dan kartu Rencana, UI pemilih mode.
3. Auto: perluasan penilai risiko, batas berurutan, peringatan, audit `mode_auto`.
4. Dokumen, katalog uji C15, rilis.

## 8. Keputusan pemilik (2026-10-27)

1. **Mode bawaan percakapan baru = mode terakhir yang dipilih.**
2. **Auto boleh bekerja di luar folder izin, tetapi tetap lewat kartu persetujuan** (juga bila foldernya sudah dibuka lewat "Setujui sesi ini").
3. **Tanpa batas aksi otomatis berturut-turut** (anggaran langkah/token dan Stop tetap berlaku).
4. **Mode Plan juga untuk jadwal** (job meneliti lalu menyimpan rencana; tidak ada efek samping sebelum Anda menyetujui).

Catatan keamanan yang menyertai keputusan 1 dan 3: karena Auto bisa diwarisi dan tidak ada batas berturut-turut, lencana mode selalu terlihat di header percakapan, Auto tidak pernah diwarisi ke percakapan di kanal Telegram/remote, dan kasus uji C15 memeriksa bahwa aksi yang tidak boleh otomatis tetap bertanya sebanyak apa pun aksi sebelumnya.
