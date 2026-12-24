# Audit keamanan PR #1101 (34.18a: baca dan pantau berkas dari disk)

- PR: https://github.com/rafiraharja19/Works-AI-Agent/pull/1101
- SHA yang diaudit: `59d5142bf31498648e016a5baff14431ad5cc50a` (OPEN, MERGEABLE; CI 8 lolos, 0 gagal)
- Auditor bukan penulis PR. Tidak ada kode produk yang diubah dan tidak ada commit.

## Kesimpulan

**Layak merge sesudah** T1 ditulis jujur di `docs/security-model.md` §22 (atau pemilik menerimanya secara eksplisit).

Saya tidak menemukan cara membaca berkas di luar izin atau berkas rahasia bernama lewat permainan jalur, tautan, penukaran berkas, atau pemanggil IPC yang salah. Yang tidak terpenuhi adalah janji PB-3 terhadap UI yang sudah disusupi: UI bisa memperluas sendiri folder akarnya tanpa dialog. Kemampuan itu sudah ada sebelum PR ini, tetapi PR ini menambah jalur baca langsung di atasnya, dan dokumen barunya memberi kesan jalur itu tertutup.

Arti tanda: **diuji** = dijalankan dengan skrip terhadap kode asli PR; **dibaca** = dari membaca kode; **diduga** = dugaan yang belum dibuktikan.

## Temuan

| # | Tingkat | Temuan | Bukti | Perbaikan terkecil | Tanda |
|---|---|---|---|---|---|
| T1 | Sedang | Skrip di UI bisa memperluas folder akar tanpa dialog, lalu membaca berkas di luar izin semula | `preload.cjs:18`, `conversations.py:249`, `chat_data.py:90-102`, `admin.py:94`, `security-model.md:255` | Koreksi §22 | diuji |
| T2 | Rendah | Hardlink berkas rahasia dengan nama lain terbaca | `permissions.py:140`, `:300`; `file-preview-ipc.mjs:113-116` | Tidak perlu di PR ini | diuji |
| T3 | Rendah | `file-preview-grants.json` bukan jalur terproteksi | `permissions.py:73`, `:88`; `file-preview-ipc.mjs:75-92` | Folder data masuk `is_protected` | diuji |
| T4 | Rendah | `validatePath` kini menolak berkas sah seperti `aux.txt` atau `con.md` | `path-ipc.mjs:16`, `:19-22`, `:33`, `:76` | Persempit aturan di `validatePath` | diuji |
| T5 | Info | Jendela tukar-berkas teoretis pada pemeriksaan identitas | `file-preview-ipc.mjs:129-137` | Tidak perlu | diuji + diduga |
| T6 | Info | Izin berkas pilihan tidak kedaluwarsa dan tidak ada tombol cabut | `file-preview-ipc.mjs:75-92` | Tombol cabut saat UI-nya dibuat | dibaca |

### T1. PB-3 tidak berlaku terhadap UI yang disusupi (Sedang)

**Skenario.** Skrip jahat berjalan di UI Works. Ia memegang `window.works.token` (`preload.cjs:18`) dan `window.works.desktop.files`.

1. `file:read` ke berkas di luar folder izin: ditolak (`denied`).
2. `PUT /api/conversations/{id}/work-folder` dengan `{"path":"C:\\"}`: dijawab 200, `work_folder` menjadi `C:\`.
3. `file:read` ke berkas yang sama dengan `conversation_id` itu: **terbaca, tanpa dialog**.

`POST /api/permissions/folders` (`admin.py:94`) memberi hasil yang sama, bahkan tanpa `conversation_id`. `_check_work_folder` (`chat_data.py:90-102`) menerima akar drive, sedangkan `add_folder` menolaknya. `conversation_id` dipilih oleh renderer, jadi folder kerja percakapan mana pun bisa dipakai (percakapan tanpa folder kerja ditolak).

**Batas dampak (diuji).** `.env` di luar tetap ditolak. Semua yang masuk `forbidden_reason` dan nama rahasia tetap ditolak. Yang terbuka: berkas teks lain di drive itu. Isi biner ditahan.

**Konteks.** Token renderer sudah bisa menambah folder dan menyuruh agen membaca sebelum PR ini. Jadi ini bukan kuasa baru yang dibuat PR, melainkan janji PB-3 dan §6 baris 1 ("UI yang disusupi meminta path sembarang") yang tidak tercapai.

**Perbaikan terkecil (PR ini).** Di §22, perjelas "tidak bisa diisi dari UI": berkas izin memang tidak bisa diisi lewat IPC, tetapi folder izin dan folder kerja bisa ditambah oleh UI lewat API. Tambahkan ke "Batas yang diketahui".

**Lanjutan (keputusan pemilik, di luar irisan ini).** Perluasan akar dikonfirmasi di proses utama. Menolak akar drive di `_check_work_folder` hanya pengetatan kecil, bukan perbaikan penuh, karena subfolder tetap bisa ditambahkan.

### T2. Hardlink tidak dikenali (Rendah)

**Skenario (diuji).** Di folder izin, `hard.txt` adalah hardlink ke `.env`. `file:read` mengembalikan isinya. Hardlink ke berkas di luar folder izin juga terbaca.

**Penilaian.** Rendah. Membuat hardlink butuh proses lokal yang sudah bisa membaca berkas sumbernya. Jalur lain di Works lebih longgar: `resolve_path` (`permissions.py:255`) pada cabang folder izin tidak memanggil `forbidden_reason` sama sekali, sehingga agen boleh membaca `.env` di folder izin **langsung dengan namanya** (diuji pada `resolve_path`). Ini celah lama, bukan dari PR ini, dan layak dibuatkan tugas terpisah.

**Perbaikan.** Tidak perlu di PR ini; sudah tercatat di §22. Menolak `nlink > 1` akan merusak repo yang memakai hardlink (misalnya pnpm).

### T3. Catatan izin bisa ditulis alat lain (Rendah)

**Skenario (diuji).** `is_protected(<data>/desktop/file-preview-grants.json)` = `False`. Bila pemilik pernah memberi izin tulis pada folder yang memuat folder data, `write_file` agen hanya meminta persetujuan biasa untuk menulis berkas itu. Tanpa folder seperti itu, folder data ditolak sebagai awalan terlarang (dibaca). Shell atau terminal juga bisa menulisnya (dibaca).

**Batas dampak (dibaca).** Berkas hanya dimuat sekali per proses (cache di memori), jadi pemalsuan sesudah muatan pertama baru berlaku setelah Works dimulai ulang. `forbidden_reason` dan `protectedRoots` tetap berlaku pada entri palsu. `works.db` sudah bisa ditulis dengan cara yang sama, jadi penyerang di posisi ini tidak mendapat banyak tambahan.

**Perbaikan terkecil (lanjutan).** Masukkan folder data (atau `desktop/`) ke `is_protected`.

### T4. Regresi `rejectDevicePath` (Rendah)

**Skenario (diuji).** Berkas nyata `aux.txt` di Windows 11: `validatePath` menolaknya. Akibatnya `desktop:open-file` (`path-ipc.mjs:76`) menolak berkas seperti `aux.txt`, `con.md`, atau `aux.ts` yang sebelumnya bisa dibuka. `validatePath` juga dipakai untuk folder, terminal (`terminal-pty.mjs:261`, jatuh ke folder home), dan `defaultPath` dialog.

Perluasan `validatePath` memang diminta rencana (baris 68). Yang terlalu luas hanya aturan "nama sebelum titik pertama".

**Perbaikan terkecil.** Di `validatePath`, tolak hanya komponen yang seluruh namanya nama perangkat (`CON`, `NUL`). Aturan berekstensi tetap boleh dipakai pratinjau. Tidak menghalangi merge.

### T5. Penukaran berkas (Info)

**Diuji.** 60 detik, 1.164 pembacaan sambil proses lain menukar folder asli dengan junction ke luar: 0 isi luar terbaca (226 isi sah, 551 `unavailable`, 171 `not_found`, 150 `unreadable`, 63 `denied`, 3 `changed`).

**Diduga.** Secara teori masih ada celah bila junction terpasang saat `open` dan `lstat`, lalu dipulihkan tepat sebelum `realpath`. Butuh pertukaran yang pas waktunya oleh proses lokal yang sudah bisa membaca targetnya. Menutupnya penuh butuh jalur akhir dari handle, yang tidak tersedia di Node.

## Hasil serangan per butir

### 1. Membaca di luar folder izin

| Serangan | Hasil | Tanda |
|---|---|---|
| `..`, `/` campur `\` | ditolak (satu kasus campuran memakai nama `secret.txt`, jadi ditolak sebagai `forbidden`, bukan `denied`) | diuji |
| Junction, junction berantai, berkas hilang lewat junction | `denied` | diuji |
| `junction\..\note.txt` | membaca `note.txt` yang sah (jalur diringkas secara teks) | diuji |
| Huruf besar semua | terbaca hanya untuk berkas yang memang sah | diuji |
| Titik atau spasi di akhir | `not_found` | diuji |
| `::$DATA`, `:aliran`, `::$INDEX_ALLOCATION` | `invalid_path` | diuji |
| `CON`, `NUL`, `com1.txt`, `NUL .txt` | `invalid_path` | diuji |
| `\\?\`, `\\.\`, `\??\`, UNC, `//host`, `C:note.txt`, `\Windows\win.ini` | `invalid_path` | diuji |
| Nama 8.3 dari `server-private.key` | `forbidden` | diuji |
| Drive `subst` | diselesaikan ke jalur nyata; luar `denied`, `.env` `forbidden`, berkas sah terbaca | diuji |
| Target tautan berupa UNC | `invalid_path`, backend tidak dipanggil (target disuntikkan; tes penulis untuk ini **dilewati** di mesin ini) | diuji dengan suntikan |
| Drive jaringan terpetakan | **tidak diuji**; menurut kode ditolak sesudah `realpath` menghasilkan UNC, jadi share sempat disentuh | dibaca |

### 2. Rahasia di dalam folder izin

`.env`, `.ENV`, `.env.`, `.env `, kunci di subfolder, junction ke `works.db`, dan `works.db` langsung: `forbidden`. Memilih `.env` atau `works.db` lewat dialog: `forbidden` (diuji). Hardlink: lihat T2. Profil browser: dibaca saja (`permissions.py:115`); Chrome Beta, Opera, Vivaldi, dan Chromium tidak terdaftar, dan `.npmrc`, `.git-credentials`, `.netrc` tidak dianggap nama rahasia (celah lama di `permissions.py`, bukan dari PR ini).

### 3. Menukar berkas

Lihat T5.

### 4. Izin tanpa dialog

`pick` tidak menerima jalur dari renderer (dibaca). Pemalsuan `grantsFile`: T3. Perluasan akar: T1.

### 5. Pemanggil IPC

Diuji di Electron asli (harness kecil yang memakai `preload.cjs` dan `file-preview-ipc.mjs` asli; `authorize` dipalsukan):

- Jendela utama: terbaca.
- Jendela kedua dengan preload yang sama (mewakili popout): `read` dan `watch` ditolak, 0 pemantau.
- Iframe biasa dan `sandbox="allow-scripts"`: tidak punya `window.works`.
- Sesudah navigasi ke `data:`: `read` dan `pick` ditolak, pemantau 0.
- Navigasi hash: pemantau tetap; reload dan `destroy`: pemantau 0.

Pengirim palsu (webContents lain, subframe, `data:`, frame null) juga ditolak, termasuk untuk `unwatch` (diuji dengan event tiruan). Tab browser tidak punya preload (dibaca).

Catatan untuk 34.18b: iframe **se-asal** bisa menjangkau objek `parent.works` (diuji aksesnya, pemanggilannya tidak). Iframe konten tak tepercaya di UI saat ini memakai `sandbox` tanpa `allow-same-origin` (dibaca). Pratinjau HTML dari disk harus mengikuti aturan yang sama.

### 6. `POST /api/permissions/file-access`

- Tanpa token atau token salah: 401 (diuji).
- Web Remote: tidak ada di daftar `ALLOWED` `remote_access.py` (dibaca, dan tes penulis lulus).
- `conversation_id` percakapan lain: memberi folder kerja percakapan itu (lihat T1).
- Kebocoran keberadaan: berkas luar yang ada dan yang tidak ada dijawab sama (diuji). Di dalam folder izin keduanya `inside: true`, lewat junction keduanya `canonical: false` (diuji).
- Jalur yang `realpath`-nya gagal selain `ENOENT`/`ENOTDIR` menghasilkan `unreadable` sebelum izin diperiksa; mungkin membedakan keberadaan pada folder ber-ACL ketat (diduga, sangat rendah).

### 7. Pemantau

50 permintaan serentak: 32 diterima, 18 `limit`; `releaseAll` menjadi 0 (diuji). Izin dicabut saat memantau: sinyal "berubah" (hanya id) masih terkirim, tetapi `read` berikutnya `denied` (diuji; dapat diterima). Ada `MaxListenersExceededWarning` bila banyak pemantau pada berkas sama (kosmetik). Batas 50 MB dan baca sebatas ukuran awal: dibaca.

### 8. `rejectDevicePath` pada pemakai `validatePath`

Lihat T4.

## Verifikasi yang dijalankan

| Perintah | Hasil |
|---|---|
| `node --test apps/desktop/test/file-preview.test.mjs` | 17 lolos, 0 gagal, **1 dilewati** (tautan jaringan, butuh Developer Mode) |
| `python -m unittest test_file_preview_access` (dengan `WORKS_DATA_DIR` sementara) | 9 lolos |
| `rtk gh pr checks 1101` | 8 lolos, 0 gagal |
| `git status --short` | bersih |

Catatan: `origin/main` sudah maju dua commit (#1100, #1097); PR masih MERGEABLE.

## Belum diperiksa

- Drive jaringan terpetakan asli (butuh share admin).
- Penukaran berkas yang dibidik tepat ke jendela T5 (hanya uji acak 60 detik).
- Pemalsuan `grantsFile` diikuti start ulang secara nyata (perilaku muat dibaca dari kode).
- Works utuh dengan `main.mjs` asli; Electron diuji dengan harness kecil, popout diwakili jendela kedua.
- Skrip uji Electron milik penulis (`34-18a-baca-berkas-interaksi.mjs`) tidak dijalankan.
- Suite penuh (diserahkan ke CI), macOS/Linux, folder peka huruf besar-kecil (`key()` menurunkan huruf; diduga sangat rendah).
