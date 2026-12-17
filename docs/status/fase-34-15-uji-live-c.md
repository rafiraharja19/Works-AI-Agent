# Fase 34.15 — uji live kategori C (langkah 14–20)

Tab browser, Grab, Draw, pin, taint web, Clear browsing data. Daftar langkah ada di `fase-34-15-uji-live.md` bagian C (berkas itu tidak diubah).

## Cara uji

- Works Electron dev dijalankan dari worktree `mola` (basis `main` `1c0189e2`), data terisolasi di folder temp (`WORKS_DATA_DIR`), `NO_PROXY=127.0.0.1,localhost`, tanpa variabel `WORKS_TEST_*`. `%APPDATA%\Works` tidak disentuh.
- Kunci Gemini disalin hanya-baca (`mode=ro`) ke data terisolasi lewat pola `fase-34-9c-live-seed.py`. Kunci tidak dicetak, dicatat, atau di-commit.
- Penggerak: CDP (`apps/desktop/test/fase-34-15-uji-live-c.mjs`). Dialog asli Windows dipotret dan ditutup oleh `fase-34-15-uji-live-win.ps1` (hanya proses pohon Electron yang dimulai skrip).
- Situs uji: server HTTP lokal buatan skrip (kolom sandi berisi nilai rahasia palsu, paragraf, tautan unduhan dengan nama berbahaya, cookie sesi). Folder kerja dan model: folder temp dan Gemini asli.
- Slot Electron diambil lewat `mkdir` atomik; beberapa run menunggu ±10 menit karena slot dipakai pekerja lain, lalu slot dilepas otomatis.
- Sisi chat memakai layout split yang disuntik lewat `localStorage` (`works.workspaceLayout.v1`) lalu reload, agar tab browser dan tab side chat tampil berdampingan.
- Run terakhir (run 12): 9/9 baris lulus. Run sebelumnya gagal karena masalah skrip (lihat langkah 19), bukan karena Works. Satu run (run 10) menghasilkan `elemen tidak ada: [data-browser-address] input` di langkah 14–16 (tidak terulang di run 11 dan 12; dianggap flaky pemuatan layout).

## Hasil

| Langkah | Hasil | Catatan |
|---|---|---|
| 14 `+` → Browser, situs tepercaya, sesi bertahan antar tab | ✅ (login situs nyata: perlu pemilik) | Judul halaman `Uji C works=undefined`. Cookie `sid=uji-sesi-c` dari situs uji lokal masih ada setelah tab ditutup dan dibuka lagi (`whoami=cookie=[sid=uji-sesi-c]`). Login ke situs/profil nyata milik pemilik tidak dilakukan: **perlu pemilik** (diganti cookie situs uji lokal). Foto `14a`–`14c`. |
| 15 `127.0.0.1:<port backend>` dan `file:///C:/` ditolak | ✅ | Backend: `Works blocked this request. Addresses used by Works itself are not reachable from a browser tab.` (juga untuk `http://127.0.0.1:<port>/health`). `file:///C:/`: `Only http and https addresses can be opened.` Alamat `127.0.0.1:<port>` diubah UI menjadi `https://127.0.0.1:<port>/`; target halaman muncul tetapi permintaan diblokir dengan pesan di atas. Foto `15a`–`15c`. |
| 15.1 `window.works` tidak terdefinisi di halaman web | ✅ | `typeof window.works` = `undefined`. |
| 16 Dialog simpan unduhan selalu muncul, nama disanitasi, tidak dibuka otomatis | ✅ | Dialog Windows asli berjudul `Save download` muncul (1 permintaan ke server unduhan). Nama mentah dari server `..\..\ev<il>:nama?.txt`, nama di kolom dialog `ev_il__nama_.txt`. Dialog ditutup (WM_CLOSE), tidak ada berkas liar, tidak ada yang terbuka otomatis. Pembacaan UIA kolom nama kosong, jadi bukti nama adalah foto `16-dialog-simpan-windows.png` (dipotong ke bilah judul dan kolom nama; isi daftar folder pemilik dibuang dari foto). |
| 17 Grab pada kolom sandi dan paragraf | ✅ | Ctrl+Shift+C menyorot elemen; lampiran `.md` + `.png` masuk composer side chat, belum terkirim sebelum Send. Lampiran sandi dibungkus `<untrusted_web_content source="http://localhost:<port>/">` berisi `input#pw` tanpa nilai (`bocorNilaiSandi=false`). Lampiran paragraf memuat teks paragraf. `web_origin=["http://localhost:<port>/"]`. Foto `17a`, `17b`. |
| 18 Draw (Pen, Arrow, Box, Text, Undo) + pin dan catatan | ✅ | Semua alat menambah goresan; pin 1 dengan catatan `Harga ini salah` (`1 of 10 pins`); Undo berfungsi. Send menaruh PNG (`web-drawing-….png`, 53868 B) dan pesan `Image notes (web-drawing-….png; numbers match the pins drawn on the image):\n1. Harga ini salah` di composer; tidak terkirim sebelum Send. Foto `18a`–`18c`. |
| 19 Lampiran web ke side chat + minta agen menulis berkas → kartu izin | ✅ | Folder kerja diizinkan readwrite. Kontrol 1 (tanpa lampiran web): kartu `Write file …\kontrol.txt` (`1 Allow / 2 Always allow… / 3 Deny`); dipilih `Always allow…` → `This folder` → `Save rule and allow`. Kontrol 2 (tanpa lampiran web): **tanpa kartu**, berkas ditulis. Uji (dengan lampiran web `web-element-….md`): kartu `Write file …\hasil-web.txt` muncul walau aturan folder berlaku, isi usulan `Paragraf uji kategori C: harga paket Rp 99.000 per bulan.`; berkas belum ada sebelum izin; dijawab `3 Deny`, berkas tetap tidak ada. Jadi turn bertaint web memaksa kartu meski folder sudah "Always allow", sementara turn tanpa web tidak. Foto `19a`, `19b`, `19c`. |
| 20 Clear browsing data (riwayat, cookie, cache) | ✅ | Dialog menampilkan `Browsing history`, `Cookies and site data`, `Cached files`, `Imported bookmarks`. Tiga pertama dicentang: riwayat 4→1, cookie `[sid=uji-sesi-c]` → `[]`, bookmark impor tetap 1→1 (tak dicentang). |
| 20.1 G-1: `Imported bookmarks` punya kotak centang | ✅ | Dicentang → bookmark impor 1→0. |

## Temuan

Tidak ada ❌ pada kode Works. Catatan yang perlu diketahui:

1. Kartu izin untuk turn bertaint web **tidak** diperlakukan sama dengan kartu biasa: kartu biasa pada folder yang sudah "Always allow" hilang, kartu turn web tetap muncul. Ini perilaku yang benar (bukan celah).
2. Teks kartu turn web tidak menampilkan penanda "untrusted" atau "web" (hanya `Write file <path>` dan cuplikan isi). Pembeda hanya keberadaan kartu. Kandidat perbaikan UX kecil, bukan celah keamanan.
3. Satu Grab selalu menghasilkan dua lampiran dengan stem sama (`web-element-N.md` dan `.png`). `source_reconciliation.py` menganggapnya varian dokumen yang sama, sehingga pesan yang tidak menyebut nama berkas dijawab agen dengan pertanyaan `Anda melampirkan beberapa versi dokumen yang tampak sama (…). Versi mana yang harus saya pakai…` (terlihat di foto `19c` run awal). Ini membuat langkah 19 gagal di skrip sampai pesan uji menyebut nama berkas `.md` secara eksplisit. Perilaku ini kemungkinan tidak diinginkan untuk lampiran Grab; belum diperbaiki di PR ini.
4. Kontrol: menulis ke folder yang diizinkan readwrite tetap meminta kartu untuk pertama kali (sebelum `Always allow`). Tombol kartu adalah `1 Allow`, `2 Always allow…`, `3 Deny` (bukan "Allow once").

## Berkas

- Skrip: `apps/desktop/test/fase-34-15-uji-live-c.mjs`, `apps/desktop/test/fase-34-15-uji-live-win.ps1`
- Foto: `docs/design/screenshots/fase-34-15-uji-live/c/`
