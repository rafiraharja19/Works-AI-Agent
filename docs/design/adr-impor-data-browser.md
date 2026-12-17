# ADR: Impor data browser ke Works Browser (revisi E-5)

Status: **diputuskan pemilik 2026-12-16** (jawaban item 169). Irisan implementasi di §7 hanya **USULAN**: bukan sub-fase resmi, tiap dispatch perlu persetujuan pemilik. E-5 di [ARCHITECTURE.md](../ARCHITECTURE.md) §15.1.B sudah direvisi mengikuti keputusan ini. Belum ada kode. Tanggal draf: 2026-12-16.

## 0. Keputusan pemilik (2026-12-16)

| # | Keputusan |
|---|---|
| 1 | Opsi dasar **C** (B + impor langsung dari profil: bookmark, riwayat, cookie Firefox; cookie dari berkas tetap termasuk). **D** (kata sandi) hanya lewat keputusan 4 |
| 2 | Bookmark langsung dari profil Chrome/Edge/Firefox: **ya**, dengan syarat §3.4 dan §3.6 |
| 3 | Cookie langsung dari Firefox: **ya**, irisan opsional setelah cookie dari berkas. Cookie Chrome/Edge langsung **ditolak karena teknis** (`v20` app-bound, §4) |
| 4 | Kata sandi tersimpan: **irisan terpisah, ditunda** sampai vault Works punya UI kelola (bukan ditolak permanen) |
| 5 | Riwayat: **diizinkan**; query string dan fragment dibuang; maks **2.000** entri |
| 6 | Extensions dan Profile: **tetap ditolak** |

Syarat yang berlaku untuk semua impor langsung (dan sebagian untuk berkas):
- **Satu kategori per dialog**; persetujuan eksplisit per kategori, dan per domain untuk cookie (default kosong).
- **Konfirmasi OS** (Windows Hello/UAC) sebelum membaca profil sumber (impor langsung); tidak untuk impor berkas pilihan pemilik.
- **Snapshot lalu hapus**: baca hanya salinan di bawah `WORKS_DATA_DIR`, hapus segera di `finally`, bersihkan sisa saat start berikutnya; profil sumber tidak pernah ditulis.
- **Batas entri**: bookmark 5 MB/5.000 entri (O-2), riwayat 2.000, cookie 5.000 cookie dan 200 domain per impor.
- **Tanpa pratinjau nilai rahasia**; layar persetujuan hanya jenis, jumlah, domain.
- **`audit_log` tanpa nilai**: aksi, kategori, jumlah, hasil; tanpa URL penuh atau nama profil.
- **Agent tidak pernah membaca data impor**; tab agent memakai partisi terpisah (BT-3); tidak ke `works.db`, log, atau renderer.
- **Hapus data impor** per kategori; Clear browsing data (34.7) tetap menghapus semuanya.

## 1. Konteks dan keputusan yang diminta

E-5 sekarang: Clear browsing data aktif (34.7); impor bookmark HTML = 34.10; impor cookie dari **berkas ekspor** = arah disetujui, menunggu ADR ini (34.13) sebelum kode (34.14); impor langsung dari profil Chrome/Edge/Firefox, kata sandi tersimpan, Profile, dan Extensions **ditolak**.

Pemilik melihat dialog Orca "Import from your browser" (pemilih profil Chrome/Edge/Firefox; Saved passwords, Cookies [All sites / Choose], Browsing history, Extensions; tombol Cookie file…) dan bertanya apakah Works boleh punya yang setara. Pemilik menjawab 2026-12-16 "Ya, revisi E-5 lewat ADR terpisah". ADR ini menyajikan pilihan per kategori agar pemilik bisa memutuskan.

Batas konteks Works yang relevan:
- Partisi tab browser `persist:works-browser` (E-4), tanpa preload dan IPC Works (`apps/desktop/src/browser-tab.mjs:8`).
- Fuse `EnableCookieEncryption` aktif sejak 34.6 (E-7): cookie di partisi Works terenkripsi di disk.
- Rahasia Works hanya di `secret_store` (Fernet, master key di Credential Manager), tidak ke log/DB/backup ([security-model.md](../security-model.md) §1); `audit_log` hanya mencatat nama aksi tanpa nilai (§4).
- Agent di tab browser: aturan BT-3 ([rencana-computer-use-tab-agen.md](rencana-computer-use-tab-agen.md)): ketik ke kolom sandi ditolak (`vault_fill` saja), hasil di situs tak diizinkan diganti penolakan.

## 2. Opsi

| Opsi | Isi | Irisan baru |
|---|---|---|
| **A** | E-5 apa adanya (bookmark HTML saja yang aktif; cookie dari berkas ditunda atau dibatalkan) | tidak ada |
| **B** | A + impor cookie dari **berkas ekspor** (rencana 34.13/34.14) | 34.14 🔒 |
| **C** | B + impor langsung dari profil browser lain: bookmark, riwayat, cookie | lihat §7 |
| **D** | C + kata sandi tersimpan | C + irisan sandi 🔒 |
| **E** | C/D + Extensions | tidak direkomendasikan; §3.5 |

Keputusan per kategori (kolom "Rekomendasi" = usulan penulis ADR; pemilik memutuskan):

| Kategori | Dari berkas | Langsung dari profil browser | Rekomendasi |
|---|---|---|---|
| Bookmark | HTML: sudah disetujui (34.10) | Diizinkan dengan syarat (baca berkas `Bookmarks` JSON / `places.sqlite`, risiko rendah) | Berkas: ya. Langsung: ya dengan syarat, risiko terendah dari semua kategori langsung |
| Riwayat | Tidak ada format standar | Diizinkan dengan syarat (URL bisa memuat token) | Tunda; nilai kecil, risiko privasi nyata |
| Cookie | Diizinkan dengan syarat (arah sudah disetujui) | Diizinkan dengan syarat, **Firefox saja** (§3.1) | Berkas: ya. Langsung Chrome/Edge: tolak. Firefox: pemilik memilih |
| Kata sandi | Ditolak | Ditolak | Tolak (§3.2) |
| Extensions | n/a | Ditolak | Tolak (§3.5) |
| Profile (profil browser lengkap) | n/a | Ditolak | Tolak; salinan profil membawa semua kategori sekaligus |

## 3. Model ancaman per kategori

### 3.1 Cookie dan sesi login
- **Ancaman:** cookie sesi = kunci akun. Bila bocor ke log, `works.db`, konteks agent, atau backup, pihak lain membajak sesi tanpa kata sandi. Risiko kedua: cookie domain yang tidak dipilih ikut terimpor (impor "All sites" membawa seluruh sesi).
- **Kontrol wajib bila diizinkan:** (a) pilih per domain, default kosong, tidak ada "pilih semua" sebagai default; (b) layar persetujuan menampilkan nama domain dan jumlah cookie, **tanpa pratinjau nilai**; (c) nilai hanya melewati memori proses main lalu langsung ditulis ke partisi `persist:works-browser` (terenkripsi disk oleh E-7) dan dibuang; tidak ke `works.db`, tidak ke IPC renderer, tidak ke log; (d) `audit_log` mencatat "impor cookie: N cookie, M domain" tanpa nilai; (e) maks entri (usulan 5.000 cookie, 200 domain per impor, selaras O-2); (f) tombol hapus semua data impor (hapus cookie domain yang diimpor); (g) peringatan bahwa berkas ekspor berisi teks terang dan sebaiknya dihapus aman setelah impor.
- **Agent:** agent tidak pernah menerima isi cookie. Tab agent memakai partisi terpisah (BT-3), sehingga sesi impor tidak terlihat agent kecuali pemilik memberi izin situs lewat kartu.
- **Batas teknis Chromium Windows:** lihat §4. Cookie Chrome/Edge modern memakai app-bound encryption (`v20`) dan tidak bisa didekripsi proses lain tanpa trik yang menyerupai malware; ini alasan teknis kuat menolak impor langsung Chrome/Edge.

### 3.2 Kata sandi tersimpan (risiko tertinggi)
- **Ancaman:** dekripsi massal kredensial di proses main memindahkan seluruh brankas browser lain ke Works; satu kebocoran (log, crash dump, renderer, konteks agent, backup) mengekspos semua akun. Bertentangan dengan kebijakan Works: rahasia tidak masuk log/DB/konteks agent ([security-model.md](../security-model.md) §1, §4).
- **Pilihan penyimpanan bila tetap diizinkan:** (i) vault Works (`secret_store`, Fernet) dengan pengisian form lewat `vault_fill` saja; atau (ii) tidak disimpan, hanya diisi sekali. Opsi (ii) tidak praktis. Opsi (i) menjadikan Works pengelola kata sandi, menambah permukaan serang dan kewajiban (UI vault, ekspor, pemulihan) di luar cakupan Works sekarang.
- **Kebocoran yang harus ditutup:** teks terang hanya di memori main, tidak melewati IPC ke renderer, tidak ke `audit_log`/log galat (hanya jumlah), tidak ke `works.db`, tidak ke konteks agent; konfirmasi ulang OS sebelum baca. Orca menempuh jalur ini (§4) dan itu perlu modul vault tambahan.
- **Rekomendasi:** tolak. Bila pemilik tetap ingin, jadikan irisan terpisah 🔒 setelah vault Works punya UI kelola, satu kategori per dialog, tanpa kata sandi `v20`.

### 3.3 Riwayat
- **Ancaman:** privasi (seluruh kebiasaan browsing); URL berisi token/magic link/parameter rahasia; bila masuk "Suggested Web" (34.7) URL itu bisa muncul di UI dan konteks tautan.
- **Kontrol:** buang query string dan fragment saat impor, atau tolak URL dengan parameter mencurigakan; batas entri (usulan 2.000); simpan hanya di penyimpanan riwayat tab browser, bukan `works.db` percakapan; hapus lewat Clear browsing data.
- **Rekomendasi:** tunda; manfaat rendah.

### 3.4 Bookmark
- Risiko rendah: URL dan judul. Syarat: batas 5 MB/5.000 entri (O-2), pilih per folder (V-9..V-11), tidak ada eksekusi `javascript:` URL (tolak skema selain `http(s)`). Langsung dari profil menambah risiko hanya pada akses berkas (§3.6).

### 3.5 Extensions
- Works Browser memakai `WebContentsView` Electron. Dukungan ekstensi Chrome di Electron parsial dan menjalankan kode pihak ketiga dengan izin luas di tab Works. Works juga tidak punya UI Web Store atau kebijakan izin ekstensi. **Pernyataan:** Extensions tidak didukung di Works Browser; impor Extensions tidak punya tujuan. Rekomendasi: tolak (opsi E tidak direkomendasikan). Bila pemilik menginginkannya, itu proyek terpisah.

### 3.6 Akses baca ke profil browser yang sedang berjalan
- Berkas `Cookies`/`Login Data`/`History` dikunci SQLite saat browser berjalan; baca langsung bisa gagal atau merusak bila ditulis. Kontrol: baca **hanya salinan** (snapshot ke folder sementara milik Works, termasuk `-wal` dan `-shm`), mode baca-saja, hapus salinan segera (di `finally`), tidak pernah menulis ke profil sumber. Orca melakukan pola ini (§4).
- Salinan sementara berisi data terenkripsi/terang di disk: folder sementara harus di bawah `WORKS_DATA_DIR`, izin pengguna saja, dihapus pada keluar paksa saat start berikutnya.
- Pemilik profil: Works hanya membaca profil milik akun Windows yang sama; tolak jalur di luar daftar profil yang dideteksi.

### 3.7 UI persetujuan, audit, dan penghapusan
- Dialog satu kategori per langkah, menampilkan *apa yang akan dibaca* (jenis, jumlah, domain), tidak pernah nilai rahasia. Persetujuan eksplisit per kategori dan per domain (cookie). Pembatalan tidak meninggalkan data parsial.
- `audit_log`: aksi, kategori, jumlah, hasil; tanpa nilai, URL penuh, atau nama profil.
- Penghapusan: tombol "Hapus data impor" per kategori; Clear browsing data (34.7) tetap menghapus semuanya.

## 4. Referensi implementasi Orca (`stablyai/orca`)

Clone dangkal `154d728b`, dihapus setelah dibaca. **Lisensi: MIT** (`LICENSE`, Lovecast Inc.): boleh dipelajari; menyalin kode memerlukan atribusi, dan rencana Works adalah menulis ulang sendiri. Tidak ada kode Orca yang dijalankan.

| Topik | Lokasi | Catatan |
|---|---|---|
| Dialog impor, tombol "Cookie file…" | `src/renderer/src/components/browser-pane/import/BrowserDataImportDialog.tsx:355` | UI sumber |
| Pemilih profil/deteksi | `src/main/browser/cookies/sources/browser-cookie-detection.ts:161` | deteksi `Login Data`, `Login Data For Account` per profil |
| Snapshot DB sumber | `src/main/browser/cookies/chromium/chromium-cookie-snapshot.ts:4,23,70` | `copyFileWithWindowsRetry`; salin DB + `-wal` + `-shm` ke folder sementara agar SQLite menemukan WAL; bersihkan dengan retry |
| Kunci Chromium Windows | `src/main/windows-dpapi/chromium-local-state-key.ts:4,17,26-31` | baca `Local State` → `os_crypt.encrypted_key`, buang prefiks `DPAPI` |
| DPAPI | `src/main/windows-dpapi/current-user-unprotect.ts:1` dan `src/main/browser/cookies/sources/browser-cookie-key.ts:140-158` | `unprotectWindowsDpapiCurrentUser` lewat addon native `windows-security-addon` (CryptUnprotectData akun saat ini) |
| Dekripsi nilai | `src/main/browser/cookies/sources/browser-cookie-decryption.ts:126,168` | hanya `v10`/`v11` (AES-GCM dengan kunci DPAPI) |
| App-bound (`v20`) | `src/main/browser/cookies/chromium/scan-source-rows.ts:63`, `browser-cookie-decryption.ts:69` | `v20` tidak didekripsi; dihitung sebagai gagal `app-bound-encryption` |
| Firefox | `src/main/browser/cookies/sources/browser-cookie-firefox-import.ts:102-116` | `SELECT ... FROM moz_cookies` (tanpa enkripsi) |
| Tulis ke sesi | `src/main/browser/cookies/browser-cookie-import-write.ts:47,255` | CDP `Network.setCookies`, lalu verifikasi di jar karena batch mengembalikan `{}` meski ditolak |
| Kata sandi | `src/main/browser-passwords/browser-password-chromium-import.ts:21,130-141` | baca `Login Data`; `v20` tidak dicoba; hasil disimpan ke vault Orca via `safeStorage.encryptString` (`browser-password-vault-file.ts:100`) |

Pelajaran:
1. Dari disk dibaca: `Local State`, `Cookies`/`Login Data` (salinan), `moz_cookies`. Dekripsi di proses main Electron akun yang sama (DPAPI tanpa elevasi).
2. Pada Chrome/Edge Windows modern cookie berprefiks `v20` (app-bound) **tidak bisa** didekripsi dengan cara ini; Orca menyerah dan melaporkan hitungan gagal. Jalan keluar lain (menjalankan Chrome dengan debug port, injeksi, elevasi layanan) menyerupai teknik pencuri kredensial dan **tidak diusulkan**.
3. Akibatnya impor langsung Chrome/Edge di Windows bernilai terbatas (cookie `v20` gagal, sandi `v10` masih bisa). Firefox tidak terenkripsi sehingga mudah, dan karena itu tidak ada penghalang teknis bagi malware lain juga.
4. Yang **sengaja tidak dibaca**: isi database pengujian, kode macOS/Linux (keychain, KWallet), kode CLI, dan semua profil atau data peramban nyata di komputer ini.

## 5. Ketergantungan

- **E-7:** cookie yang diimpor berakhir di partisi Works yang terenkripsi disk (fuse aktif sejak 34.6); impor tidak boleh menyimpan salinan teks terang di luar snapshot sementara §3.6.
- **E-4:** satu partisi persisten bersama; impor menulis ke partisi itu. Konsekuensi: cookie impor terlihat semua tab pengguna di Works. Tab agent memakai partisi terpisah (BT-3), sehingga tidak otomatis terlihat agent.
- **Vault Works / `secret_store`:** hanya relevan untuk opsi D.
- **security-model.md:** §1 (rahasia tidak ke SQLite/log/backup), §4 (redaksi log, `audit_log` tanpa nilai). Pelanggaran salah satu pasal berarti desain ditolak.

## 6. Rekomendasi tertulis

1. **Pilih opsi B sebagai dasar**: impor cookie dari berkas ekspor ("Cookie file…") adalah jalur paling aman: pemilik memilih berkas secara sadar, tidak ada dekripsi OS, tidak ada akses ke profil hidup, domain dipilih sebelum ditulis. Syarat: §3.1 (a)–(g).
2. **Tambah bookmark langsung dari profil** hanya bila pemilik mau; risiko rendah, dengan syarat §3.4 dan §3.6.
3. **Cookie langsung Firefox**: boleh sebagai langkah opsional setelah B; **Chrome/Edge langsung ditolak** karena `v20` dan karena pendekatan penggantinya meniru perilaku pencuri kredensial.
4. **Kata sandi, Extensions, Profile, riwayat: tolak atau tunda.**
5. Bila pemilik tetap memilih impor langsung (C/D): satu kategori per dialog, konfirmasi OS (Windows Hello/UAC) sebelum membaca, snapshot saja dan dihapus segera, nilai hapus dari memori setelah ditulis, tanpa kata sandi, dan tinjauan keamanan 🔒.

## 7. Irisan implementasi (USULAN, urut kerja)

Nomor resmi (pemilik, 2026-12-17): U-1 = 34.14b, U-2 = 34.14c, U-3 = 34.14d, U-4 = 34.14, U-5 = 34.14e (semuanya 🔒, setelah 34.14 dan sebelum 34.15); U-6 tetap ditunda. Pemilik tetap menyetujui tiap dispatch. Berkas utama berada di `apps/desktop/src/` (modul baru `browser-import/`), `main.mjs`, `preload.cjs`, `apps/ui/src/` (`api.ts`, dialog di halaman tab baru).

| Usulan | Isi | Berkas utama | 🔒 | Prasyarat |
|---|---|---|---|---|
| U-1 = 34.14b | Pemindai profil + snapshot: deteksi profil Chrome/Edge/Firefox milik akun ini, salin DB + `-wal`/`-shm` ke folder sementara, hapus di `finally`, konfirmasi OS, `audit_log` | `browser-import/profiles.mjs`, `snapshot.mjs`, `main.mjs`, `preload.cjs` | ya | ADR ini disetujui; tanpa UI bookmark |
| U-2 = 34.14c | Bookmark langsung (JSON Chromium `Bookmarks`, `places.sqlite` Firefox), pilih per folder, batas O-2, hanya skema `http(s)` | `browser-import/bookmarks.mjs`, dialog UI | ya | U-1; 34.10 (penyimpanan bookmark) |
| U-3 = 34.14d | Riwayat: query/fragment dibuang, maks 2.000, simpan di riwayat tab browser (bukan `works.db`) | `browser-import/history.mjs`, UI | ya | U-1 |
| U-4 = 34.14 | Cookie dari berkas ekspor (= 34.14 pada rencana): format Netscape/JSON, seleksi domain, peringatan hapus berkas teks terang, tulis ke `persist:works-browser`, verifikasi jar | `browser-import/cookie-file.mjs`, UI | ya | ADR ini; E-7 aktif |
| U-5 = 34.14e | Cookie Firefox langsung (`moz_cookies`, tanpa dekripsi) dengan seleksi domain; Chrome/Edge tidak | `browser-import/cookie-firefox.mjs`, UI | ya | U-1, U-4 (pemilih domain dan penulis cookie bersama) |
| U-6 | Kata sandi tersimpan (`v10`/`v11`, tanpa `v20`), simpan hanya di vault Works, isi form lewat `vault_fill`, tanpa renderer/log/agent | `services/agent` (vault), `apps/desktop`, UI | ya, tinjauan keamanan terpisah | **Vault Works punya UI kelola**; U-1; keputusan pemilik ulang saat dispatch |

Opsi lain: A membatalkan semuanya; E (Extensions) tidak direncanakan.

Kerangka dialog dan spesifikasi UI ada di §7.1.

### 7.1 Spesifikasi UI dialog impor (belum dibangun)

Kerangka mirip dialog Orca "Import from your browser", tetapi **per kategori** dan sesuai syarat §0. Berada di halaman tab baru (selaras V-9..V-11), bukan sheet.

1. **Langkah 1, Sumber:** daftar profil terdeteksi (Chrome, Edge, Firefox; ikon browser + nama tampilan profil, tidak disimpan/dicatat) dan tombol "Berkas…" untuk impor dari berkas (Cookie file, bookmark HTML).
2. **Langkah 2, Kategori (satu pilihan, radio):** Bookmark, Riwayat, Cookie (Firefox atau berkas). Kata sandi tampil nonaktif berlabel "menunggu vault"; Extensions dan Profile tidak ada.
3. **Langkah 3, Cakupan:** bookmark pilih per folder; cookie pilih per domain (daftar domain + jumlah, kosong secara default, tanpa "pilih semua" otomatis); riwayat menampilkan jumlah (maks 2.000) dan catatan "query dan fragment dibuang".
4. **Langkah 4, Persetujuan:** ringkasan "Works akan membaca: [kategori], [N entri], [domain]"; tanpa nilai rahasia; tombol "Lanjut" memicu konfirmasi OS untuk impor langsung.
5. **Langkah 5, Hasil:** kartu ringkas jumlah terimpor/dilewati/gagal (mis. cookie `v20`), tombol "Hapus data impor ini". Pembatalan di langkah mana pun tidak meninggalkan data parsial.
6. Aksesibilitas dan token UI mengikuti `docs/contracts/ui-design.md`; semua teks lewat i18n.

## 8. Pertanyaan terbuka

Semua lima pertanyaan awal sudah dijawab pemilik (§0). Nomor resmi U-1..U-5 sudah ditetapkan (lihat §7); tersisa saat dispatch: keputusan ulang U-6 setelah vault punya UI kelola.

## 9. Yang tidak dapat diverifikasi

- Perilaku `v20` pada versi Chrome/Edge terbaru, dan jalur Firefox terkini, hanya dari kode Orca `154d728b`; tidak diuji pada profil nyata (dilarang di tugas ini).
- Kemampuan ekstensi di versi Electron yang dipakai Works tidak diuji.
- Angka batas (5.000 cookie, 200 domain, 2.000 riwayat) adalah usulan, bukan hasil pengukuran.
