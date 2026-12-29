# 31e.9b bagian A: penggantian fakta, riwayat, kedaluwarsa
- Status: menunggu pemilik
- Diperbarui: 2026-12-29 17:13 WIB (sesi c7d3c363, claude-sonnet-5-6)
- Branch / worktree: fase-31e-9b-penggantian di D:\Works-AI-Agent\fase-38-2h-penanda-pesan
- Langkah terakhir selesai: gerbang pasca-merge hijau (3d3b5ab79), PR 🔒 ke main dibuka
- Langkah berikutnya: pemilik meninjau dan me-merge PR; setelah itu set Status: selesai
- Menunggu: tinjauan dan merge PR oleh pemilik
- Rencana disetujui: docs/design/rencana-agent-context.md (baris 31e.9b, §2.4, §4.10, AC-11, AC-12)
- Bahan: services/agent/test_memory_replacement_31e9b.py, services/agent/docs/memory.md, services/agent/scripts/manual/eval_memory_ops.py
- Aturan khusus alur: jangan panggil model sungguhan; jangan ubah docs/PLAN.md, docs/status/agent-context.md, stream_response.py, turn/*, resume_response.py, permissions.py, store/audit.py

## Catatan

### Tinjauan keamanan diff (securitymaxxing:diff): Safe to merge with follow-ups
Tidak ada yang memblokir. Diperiksa baik: id dari scope lain ditolak; webhook, email, dan jadwal tidak bisa memanggil `memory_save`; fakta sementara tidak mengganti yang tetap; `expires_at` tidak bisa dipasang pada fakta yang sudah ada; rantai tidak bisa melingkar; rute baru satu router dengan tetangganya; tidak ada dependensi atau rahasia baru; migrasi hanya menambah kolom nullable.

Temuan yang sudah diperbaiki dengan tes (c236c6b8a):
- MEDIUM: ganti otomatis tidak mensyaratkan pemilik mengatakannya (isi jawaban lama atau subagen yang disuntik bisa mengganti ingatan).
- Kata yang berubah tetapi tidak diucapkan pemilik lolos `grounded` (mis. nama hari).
- `add` yang jatuh ke baris scope lain bisa mengganti fakta Bot dan ikut terhapus berantai.
- Undo tidak mengembalikan semat.

### Batas yang diketahui (tulis di PR)
- Teks yang ditempel pemilik dihitung ucapan pemilik (bisa mengganti, masuk profil).
- `grounded` heuristik kata: polaritas halus bisa lolos, pertanyaan bisa dianggap pernyataan.
- `update` ke isi yang sama dengan ingatan lain yang sudah ada: Undo kartu menghapus ingatan lama itu (sama untuk Approve pada duplikat).
- Model bisa memberi `expires_at` pendek pada fakta BARU sehingga cepat hilang; UI belum menampilkan kedaluwarsa. Mengedit ingatan kedaluwarsa tidak menghapus tanggalnya.
- Persetujuan usulan ingatan hanya ada di halaman Memory ("Suggested memories"). Inbox tidak mendaftar usulan ingatan; kartu Learning dan baris chat hanya menautkan (tautan "Review" di chat menuju Inbox, perilaku lama); tidak ada jalur kanal.
- Tes lingkup memakai Bot lain; Team lain tidak diuji terpisah.
- Bagian B belum dikerjakan: MEMORY Bot per baris, belajar per sesi, 60 soal uji.
- Suite penuh di CI. Mutu dengan model kecil belum diukur.

### Keputusan desain (tulis di PR)
- `origin = owner_said` hanya bila giliran bersih DAN isinya ada di pesan pemilik (`agent_memory.grounded`; gagal tertutup ke NULL). Side chat dan `memory_extract`: NULL.
- "Dilindungi" (AC-12) = `source = 'user'` atau disemat.
- Tanda luar lemah (`ext:`) juga memblokir penggantian: hanya usulan.
- Fakta sementara tidak pernah mengganti fakta tetap. Penggantian tidak menyeberang scope.
- Ganti otomatis hanya bila pemilik mengucapkan kata yang berubah (`change_said`); penghapusan kata saja pun menjadi usulan.
- Forget (`DELETE /api/memories/{id}`, bawaan) menghapus seluruh riwayat; Undo (`?undo=true`, kartu belajar dan Learned recently) hanya membatalkan versi itu, menghidupkan sebelumnya, semat ikut kembali. Keputusan pemilik lewat koordinator.
- Rute baru: `GET /api/memories/{id}/history`, `POST /api/memories/{id}/restore`.
- `test_tool_table.py`: pengecualian `learning.OWNER_SAFE_TOOLS` (daftar asal isi, bukan izin).

### Verifikasi (lokal)
Setelah merge origin/main (3d3b5ab79), 0 failure / 0 error: memory (173), permission (127, 1 skip), route_inventory (3), repo_hygiene (10), docs_sync (4), import_cycles (3).

Sebelum merge:
`run_offline_tests.py -k <nama>`, 0 failure / 0 error: memory_replacement (27), memory (172), learn (113), agent_context (72), curator (28), mcp_serve (15), docs_sync (4), repo_hygiene (10), import_cycles (3), tool_table (6). memory dan learn berjalan sebelum tes skrip uji ditambahkan. route_inventory gagal sekali (hash kontrak, diperbarui untuk `?undo`), lalu 3/3. permission: percobaan pertama habis waktu 500 s tanpa hasil. Vitest 2 berkas 17/17; typecheck UI lulus; lint UI 0 error, 98 warning. CRLF 0.

### Sesi 3: kartu usulan menampilkan yang diganti
"Replaces:" utuh dan "Until <tanggal>" di Memory. Approve menolak (409 `memory_changed`) bila isi lama berubah; bila hilang, disimpan baru. Screenshot: docs/design/screenshots/31e-9b-kartu/. Lokal: memory_replacement 29, learn 113, repo_hygiene 10, docs_sync 4, route_inventory 3, Vitest 3 berkas 29/29, tsc dan eslint berkas terubah lulus.

### Skrip uji 28 kasus
`scripts/manual/eval_memory_ops.py`: tanpa `--run` hanya mencetak perkiraan. 3 ulangan = 84 panggilan, ~48.321 token masuk, ~12.600 token keluar, ~US$0,031 (gemini-3.1-flash-lite, harga halaman Google 2026-12-29). Diuji hanya dengan model palsu. JANGAN `--run` tanpa izin pemilik.

### Untuk pemilik (bahasa sederhana)
- Bila Anda bilang sebuah fakta berubah, Works memakai yang baru dan menyimpan yang lama sebagai riwayat. Kartu belajar punya Undo untuk mengembalikan yang lama.
- Yang Anda tulis atau semat sendiri tidak diganti otomatis; Works hanya mengusulkan. Perhatikan: kartu usulan di halaman Memory menunjukkan teks lama yang akan diganti.
- Forget menghapus ingatan beserta semua versi lamanya.
- Fakta berbatas waktu berhenti dipakai setelah lewat, tetapi masih terlihat di daftar.
- Ingatan lama saat migrasi: isinya tidak diubah, tidak ada yang dihapus, diganti, atau kedaluwarsa; asalnya "tidak diketahui" dan tidak ditebak. Profil singkat dari ingatan lama tetap hanya yang Anda tulis, setujui, atau semat.

### Jebakan
- Tes API gagal `403 host_not_allowed` di bawah `python -m unittest`; pakai `run_offline_tests.py`.
- Test siklus impor (aturan 17) menolak impor baru di dalam fungsi.

## Sesi 4 (2026-12-29): uji 28 kasus belum jalan
- 0 panggilan model, 0 token, US$0. `GEMINI_API_KEY` tidak ada di lingkungan; `.env` tidak ada di worktree ini (checkout utama tidak dibuka).
- Kunci dari database asli (hanya-baca, satu baris) gagal didekripsi: `InvalidToken`. Baris `gemini_api_key` diperbarui 2026-10-28; entri `Works/master-key` terakhir ditulis 2026-12-20 04:41 UTC.
- Menunggu keputusan pemilik soal sumber kunci. Setelah ada kunci: jalankan 28 x 3, nilai jawaban mentah dan hasil akhir `learning._store_review` di `:memory:` (embedding dimatikan).

### Temuan: master key bisa hilang atau berganti tanpa pemberitahuan (dari kode saja)
Tingkat: sedang. Rahasia dan entri vault lama tidak terbaca; pemulihannya hanya mengisi ulang.

- Satu-satunya penulis: `services/agent/secret_store.py:123-129` (`_fernet`). Ia membuat kunci baru hanya bila `get()` mengembalikan None (entri tidak ada, `:56-66`). Entri yang sudah ada tidak pernah ditimpa oleh kode repo.
- `_fernet` juga dipanggil jalur BACA: `decrypt_text` (`:144-150`), `get` (`:216-235`), `store/recovery.py:94`. Bila entri hilang, membaca saja membuat kunci baru, lalu semua rahasia lama menjadi `InvalidToken`.
- Nama entri tetap `Works/master-key` (`:29`): aplikasi terpasang, aplikasi pengembangan, skrip, dan tes memakai entri yang sama. `WORKS_DATA_DIR` sementara tidak memisahkannya. Jadi proses mana pun bisa membuat entri itu bila sedang tidak ada.
- Tes: banyak modul memasang kembali `WindowsCredentialBackend` saat cleanup (mis. `test_secret_store.py:31`, `test_db_recovery.py:34`) dan `run_offline_tests.py` tidak memasang `MemoryBackend` global. Tes berikutnya di proses yang sama memakai Credential Manager asli (baca, atau buat bila tidak ada; tidak menimpa). Uji Credential Manager asli memakai target sendiri (`test_secret_store.py:135-156`).
- Sekitar 2026-12-20: tidak ada commit pada `secret_store.py` antara 10 dan 24 Desember (terakhir 2026-12-11). Penyebab penulisan 12-20 tidak bisa dibuktikan dari kode. Dugaan: entri sempat tidak ada (profil atau Windows berubah, dihapus manual), lalu proses pertama membuat yang baru. Penulisan dari luar repo juga mungkin.

Yang dilihat pengguna:
- Settings: lencana "Cannot decrypt on this computer" (`apps/ui/src/components/settings/keys-section.tsx:449`); lencana sumbernya berbunyi "Not set" atau "Set outside the app".
- Vault: pesan jelas (`services/agent/vault.py:101`).
- Chat dan proses latar: diam. `get` hanya menulis log, lalu jatuh ke `.env` atau isian `kunci-gemini-belum-diisi` (`gemini_client.py:109`, `provider_router.py:651`); yang terlihat hanya penolakan dari penyedia, tanpa menyebut dekripsi.

Usulan perbaikan (belum dikerjakan):
1. Jalur baca tidak pernah membuat master key; hanya `put`/`encrypt_text`, dan hanya bila belum ada rahasia tersimpan atau pemilik menyetujui.
2. Simpan sidik jari master key di database; bila berbeda, tampilkan peringatan jelas di aplikasi dan minta isi ulang.
3. `run_offline_tests.py` memasang `MemoryBackend`; cleanup tes mengembalikan backend sebelumnya, bukan yang asli.
4. Pertimbangkan nama entri terpisah untuk proses pengembangan.

### Untuk pemilik (bahasa sederhana)
Kunci Gemini yang tersimpan di aplikasi tampaknya tidak bisa dibuka lagi (dugaan untuk aplikasi terpasang). Buka Settings, lihat apakah ada tanda "Cannot decrypt on this computer"; bila ada, isi ulang kuncinya.

## Sesi 4 lanjutan: keputusan pemilik "pakai .env"
- `D:/VSCode/Works-AI-Agent/services/agent/.env` tidak ada. Berhenti sesuai instruksi: `.env` lain tidak dibuka, database asli tidak dibuka lagi. Uji tetap 0 panggilan, US$0.
- Skrip pelari ada di Scratchpad sesi (tidak di repo); cukup ganti sumber kunci lalu jalankan.

### Mengapa Gemini masih jalan padahal baris `gemini_api_key` tidak terbaca (dari kode, belum dibuktikan yang mana)
1. Kumpulan kunci: kunci tambahan yang disimpan sesudah 2026-12-20 terbaca, dan yang tidak terbaca dilewati tanpa pesan (`provider_router.py`, `with_value = [...]`). Paling cocok bila pemilik pernah menambah atau mengimpor kunci.
2. Cadangan lingkungan: `resolve_env` jatuh ke `GEMINI_API_KEY` (`secret_store.py`, `resolve_env`; `gemini_client.py:109`). Desktop meneruskan lingkungan pengguna ke backend (`apps/desktop/src/backend.mjs:54-56`). `.env` tidak ikut dipaket (`apps/desktop/scripts/stage-app.mjs:76`). Di shell worker variabel itu tidak ada.
3. Aplikasi memakai database lain (`WORKS_DATA_DIR`/`WORKS_DB_PATH` di lingkungan pengguna), sehingga baris yang dibaca sudah usang.
4. Entri master key lain: tidak dari kode; namanya tetap. Hanya akun Windows lain yang punya entri berbeda.

### Rahasia lain yang disimpan sebelum 2026-12-20
Memakai master key yang sama, jadi bila kuncinya memang berganti, semuanya tidak terbaca:
- Tabel `secrets` (kunci penyedia lain, token Telegram, token OAuth Google/Drive/MCP): diam; `get` mengembalikan None. Hanya Settings yang menandai, dan sebagian rahasia disembunyikan dari daftar itu.
- Vault: pesan jelas saat dipakai (`vault.py:101`), diam saat penyamaran keluaran tool (`vault.py:115-126`): nilai lama tidak disamarkan, tetapi juga tidak bisa dipakai.
- Sesi WhatsApp tersegel: galat `session_unreadable` (`whatsapp_gateway.py:81-83`).
- Kunci Web Push: diam-diam dibuat ulang dan SEMUA langganan push dihapus (`push_web.py:96-111`).

## Sesi 4 penutup: kunci lain di database asli (izin pemilik)
- Uji 28 kasus **dilewati dan dipindah ke 31e.14**. Total: 0 panggilan Gemini, 0 token, US$0. Mutu dengan model kecil tetap belum diukur.
- Skrip mandiri, `mode=ro`, tanpa modul agen saat membaca; hanya `gemini_api_key` dan `gemini_k_*`. 10 baris (1 diperbarui 2026-10-28, 9 diperbarui 2026-11-27), **0 terbaca** dengan `Works/master-key` saat ini.
- `works.db` sebelum dan sesudah: 5.767.168 B, `mtime_ns=1798194011052061300` (2026-12-25 17:20:11 WIB), tidak berubah. Pembukaan hanya-baca membuat `works.db-wal` (0 B) dan `works.db-shm` (32 KB) yang sebelumnya tidak ada; dibiarkan.
- Koreksi penyebab "Gemini masih jalan": kemungkinan 1 (kumpulan kunci) gugur untuk database ini. Tersisa: `GEMINI_API_KEY` dari lingkungan atau `.env`, atau aplikasi memakai database lain. Belum dibuktikan yang mana.
- Untuk pemilik: semua kunci Gemini tersimpan di database ini tidak bisa dibuka; isi ulang di Settings.

## Sesi 5 (2026-12-29): uji 28 kasus dengan Gemini sungguhan
- Model `gemini-3.1-flash-lite` (suhu 0,1), kunci khusus uji dari pemilik (database Works asli tidak dibuka). Total 196 panggilan, 0 galat, 78.960 token masuk, 15.258 token keluar (termasuk berpikir), ~US$0,043 (US$0,25 / US$1,50 per 1 juta).
- Hasil akhir = `learning._store_review` pada database `:memory:`, embedding dimatikan, giliran bersih, ingatan awal `source = agent`. Angka mode `standar` dan `agresif` sama. Skill dalam jawaban tidak diproses.
- Syarat: operasi benar >= 90%, salah mengganti <= 2%.

| Uji (28 x 3) | Jawaban mentah benar | Mentah ganti keliru | Hasil akhir benar | Ganti otomatis keliru | Usul ganti keliru | 24 kasus update: otomatis / usulan |
|---|---|---|---|---|---|---|
| Perintah lama | 78/84 (92,9%) | 6/84 (7,1%) | 78/84 | 6 | 0 | 14 / 10 |
| Perintah baru | 81/84 (96,4%) | 3/84 (3,6%) | 81/84 | 3 | 0 | 5 / 19 |

- **Belum lulus:** salah mengganti 3,6% > 2%. Perbaikan hanya sekali, jadi berhenti di sini.
- Semua kesalahan: `extend` dibaca `update`. Lama: kasus 9 (kopi tanpa gula) dan 10 (tim di Gojek), masing-masing 3/3. Baru: hanya kasus 9, 3/3. Backend tidak menahannya karena kata barunya memang diucapkan (`change_said`); kalimat baru memuat isi lama, dan yang lama tersimpan sebagai riwayat.
- **Efek samping:** ganti otomatis turun 14 -> 5 (jadi usulan). Dari contoh jawaban, model sekarang menulis kalimat lebih rapi dengan kata yang tidak diucapkan pemilik, sehingga `change_said` menahannya. Tidak diukur lebih lanjut.
- Perubahan: hanya kalimat perintah di `learning.build_prompt` (definisi `update` dan `extend`).
- Kasus sisihan (tidak dipakai menyusun perintah, 3 ulangan, hanya di skrip sementara): sebelum 12/12 (6 update jadi usulan), sesudah 12/12 (6 update otomatis), ganti keliru 0. Karena sudah penuh sebelum perbaikan, hanya membuktikan tidak ada kemunduran. 28 kasus utama sudah terlihat semua saat menyusun kalimat.
  - extend: "Pengguna bermain gitar." + "gitar yang biasa aku mainkan itu gitar akustik"; "Pengguna sedang menulis novel." + "novelku itu ceritanya bergenre misteri"
  - update: "Pengguna biasanya olahraga pagi hari." + "sekarang olahragaku pindah jadi malam hari"; "Pengguna memakai ponsel Android." + "aku sekarang sudah pakai iPhone, bukan Android lagi"
- Usulan (belum dikerjakan, perlu keputusan): backend menjadikan `update` sebagai usulan bila tidak ada kata lama yang hilang (isi baru hanya menambah).

## Sesi 5 lanjutan: keputusan pemilik "perintah lama + pemeriksaan di kode"
- Kalimat perintah di `build_prompt` dan tesnya dikembalikan ke versi `main` (perintah baru di atas tidak dipakai). `origin/main` di-merge dulu (#1194, #1195).
- `agent_memory.only_adds`: `update` yang tidak menghilangkan kata bermakna diperlakukan sebagai `extend` (fakta baru disimpan, yang lama berlaku, tanpa kartu ganti), di ingatan biasa dan baris MEMORY Bot. Tetap `update` bila kata tambahannya negasi, berhenti, batal, dibatalkan, mantan, dulu, stopped, former, "used to", "no longer", atau berakhiran "n't". `memory_save` dengan `replaces` tidak berubah.
- Uji ulang sekali, 28 x 3: 89 panggilan (84 + 5 ulang setelah galat sementara), 32.379 token masuk, 6.566 keluar, ~US$0,018. Total dua tugas: 285 panggilan, ~US$0,060.

| Perintah lama | Operasi benar | Salah mengganti | 24 percobaan update: otomatis / usulan |
|---|---|---|---|
| Jawaban mentah model | 78/84 (92,9%) | 6/84 (7,1%) | - |
| Hasil akhir, tanpa pemeriksaan (uji pertama) | 78/84 (92,9%) | 6/84 (7,1%) | 14 / 10 |
| Hasil akhir, dengan pemeriksaan (uji ulang) | 84/84 (100%) | 0/84 (0%) | 14 / 10 |

- Kedua syarat terpenuhi pada soal tetap. Angka mode `standar` dan `agresif` sama. Kesalahan mentah tetap kasus 9 dan 10 (masing-masing 3/3).
- **Catatan kejujuran:** pemeriksaan dibuat setelah melihat kesalahan pada soal yang sama, jadi 0% bukan ukuran di soal baru. Kasus sisihan tidak diulang.
- Negasi sudah ada di soal tetap (kasus 7 "no longer", kasus 8 "tidak vegetarian"), tidak ditambah: 6/6 benar, semua diganti otomatis.
- **Batas itu ditutup sesudah uji** (permintaan pemilik, tanpa memanggil model): kata tambahan yang menyatakan perpindahan atau pergantian (pindah, dipindah, memindahkan, ganti, diganti, berganti, berubah, diubah, menjadi, bukan lagi, moved, changed, switched, replaced, became, instead, rescheduled, pola "dari ... ke ..." dan "from ... to ...") tetap `update`. Angka tabel di atas diukur sebelum penambahan ini. Kasus kopi tanpa gula dan tim di Gojek tetap `extend` (tes).
- **Batas tersisa:** pergantian tanpa kata penanda ("rapat Senin, sekarang Kamis") terbaca tambahan. "dari ... ke ..." yang bukan pergantian ("dari rumah ke kantor") diperlakukan sebagai `update`. Urutan kata berbeda saja disimpan sebagai fakta kedua (mode agresif dapat menggabungkannya).
