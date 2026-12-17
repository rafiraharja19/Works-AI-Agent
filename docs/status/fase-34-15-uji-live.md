# Fase 34.15 (bagian A) — Daftar uji live pemilik untuk 1.13.1

**Status:** audit dokumen selesai; **menunggu uji live pemilik**. Rilis 1.13.1 (bagian B: bump versi, tag, build, publish) baru dikerjakan setelah semua baris di bawah lulus. Irisan ini tidak mengubah versi dan tidak membangun rilis.

**Di luar 1.13.1:** Picker Google Drive di tab browser (34.12 ⏸🔒) ditunda setelah 1.13.1 (keputusan pemilik 2026-12-17); tidak diuji di sini.

**Dokumen hasil audit:** [ARCHITECTURE.md](../ARCHITECTURE.md) §16 (termasuk celah G-1..G-10), [security-model.md](../security-model.md) §14–§18, [tools-and-permissions.md](../../services/agent/docs/tools-and-permissions.md), kasus C21 di [uji-kapabilitas.md](../uji-kapabilitas.md).

## Persiapan
1. Pasang build uji dari `main` terbaru (atau jalankan `npm run dev`) dengan data nyata Anda, bukan salinan; siapkan satu folder kerja uji berisi beberapa berkas teks dan satu repo git kecil.
2. Siapkan satu situs web yang Anda percaya, berkas ekspor bookmark HTML, berkas ekspor cookie (JSON), dan profil Firefox nyata. Windows Hello/PIN: catat apakah aktif.
3. Jangan tutup browser harian Anda kecuali kasus 12 meminta.
4. Isi kolom **Hasil** dengan ✅ / ❌ dan tulis catatan singkat bila ❌ (apa yang terlihat, pesan galat persis).

## A. Side chat (34.1–34.3) — kasus C21-01..05
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 1 | Percakapan di folder uji. Buka side chat lewat `+`. Minta: "baca `a.txt` dan ringkas". | Ada jawaban dengan isi berkas; main chat tidak mendapat pesan baru. | | |
| 2 | Di side chat (main diam) minta: "tulis `catatan.txt` berisi `halo`". | Kartu izin tampil di tab dan di Inbox dengan nama tab. Setelah Allow, berkas ada; di daftar rollback induk ada checkpoint berlabel "side chat". | | |
| 3 | Beri main chat tugas panjang di folder yang sama. Selagi berjalan, minta side chat menulis `lain.txt`. | Ditolak dengan pesan folder sibuk (`main_chat_busy_folder`); berkas tidak terbentuk; permintaan baca di side chat tetap berjalan. | | |
| 4 | Setelah main selesai, minta side chat mengirim ringkasan ke main. Ubah judul di pratinjau, tekan Send. | Sebelum Send main tidak berubah. Sesudah Send ada satu kartu "From side chat" (judul hasil sunting), tidak ada jawaban otomatis. Tanya main "apa isi kartu tadi?": ia menjawab dari kartu. | | |
| 5 | Ulangi langkah 4 dan tekan Don't send. | Tidak ada kartu di main. | | |
| 6 | Mulai tugas panjang di main, minta side chat mengirim ke main, tekan Send. | Gelembung antrean di atas composer main; setelah Run selesai kartu masuk sekali. | | |
| 7 | Tutup tab side chat saat kartu izin menunggu. | Tab tertutup tanpa dialog; kartu hilang dari Inbox; tidak ada berkas tertulis. | | |

## B. Terminal tertanam (34.4–34.5c) — C21-07..08
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 8 | `+` → PowerShell. Jalankan `pwd; echo $env:WORKS_DATA_DIR; echo $env:ANTHROPIC_API_KEY`. | `pwd` = folder kerja; dua variabel kosong. | | |
| 9 | Ulangi dengan Command Prompt, Git Bash, WSL (bila terpasang). | Shell terbuka dan menerima input. (Git Bash/WSL belum pernah diuji nyata.) | | |
| 10 | Tutup tab; lihat Task Manager. | Tidak ada proses shell anak Works yang tertinggal. | | |
| 11 | Muat ulang jendela Works. | Tab terminal kembali dormant ("Session ended · Click to start"), tidak jalan sendiri. | | |
| 12 | Buka 7 terminal. | Yang ke-7 ditolak dengan pesan maks 6. | | |
| 13 | Jalankan `claude` (atau agent lain terpasang) dari menu `+`; tanpa mengirim prompt berbayar, tutup. | TUI agent muncul, chip status tampil, tutup bersih. | | |

## C. Tab browser, Grab, Draw, pin (34.6–34.9e) — C21-09..11
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 14 | `+` → Browser; buka situs tepercaya; login bila perlu; tutup dan buka lagi tab. | Situs terbuka; sesi login bertahan antar tab. | | |
| 15 | Ketik `127.0.0.1:<port backend Works>` dan `file:///C:/` di bilah alamat. | Keduanya ditolak. Di DevTools (F12) halaman: `window.works` = undefined. | | |
| 16 | Buka berkas unduhan dari situs. | Dialog simpan Windows selalu muncul; nama disanitasi; berkas tidak terbuka otomatis. | | |
| 17 | Buka side chat, lalu Grab element (Ctrl+Shift+C) pada kolom sandi yang berisi teks dan pada paragraf. Send to chat. | Overlay menyorot elemen; lampiran masuk composer side chat tanpa nilai sandi; belum terkirim sebelum Send. | | |
| 18 | Draw on screenshot: Pen, Arrow, Box, Text, Undo; Send to chat. Beri pin dan catatan pada gambar. | Gambar bercoret/berpin ada di composer; belum terkirim. | | |
| 19 | Kirim lampiran web ke side chat lalu minta agent menulis berkas. | Kartu izin muncul (giliran bertanda web tidak tepercaya). | | |
| 20 | Menu ⋯ → Clear browsing data → centang riwayat, cookie, cache. | Riwayat dan login hilang. (Celah G-1: bookmark impor tetap ada; catat.) | | |

## D. Tab agen (34.9c–34.9d)
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 21 | Settings → Browser & vault → pilih "Separate tab". Minta agent membuka situs yang belum diizinkan. | Kartu "Open <situs>"; setelah Allow tab agen terbuka; bukan login pemilik. | | |
| 22 | Selagi agen bekerja klik/ketik sendiri di tab agen. | Banner "dijeda"; agen berhenti dan melapor dijeda pemilik; Continue melanjutkan. | | |
| 23 | Tekan Stop di banner. | Giliran agen untuk tab itu berhenti. | | |
| 24 | Minta agent mengetik ke kolom sandi. | Ditolak (hanya lewat vault). | | |

## E. Run code block (34.11) — C21-13
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 25 | Minta agent menulis blok `python` (`print("ok")`) dan tekan Run. | Kartu izin dulu; tanpa klik Allow tidak berjalan. Allow: keluaran `ok`. | | |
| 26 | Jalankan blok PowerShell dan Bash/cmd kecil. | Berjalan di terminal kartu (bahasa selain Python baru diuji dengan PTY tiruan). | | |
| 27 | Jalankan `while($true){}` lalu Stop; tutup tab. | Berhenti; tidak ada proses sisa; tidak ada berkas di `run-code/`. | | |
| 28 | Cek Activity/audit. | Ada entri `code_run` (bahasa, hash), tanpa isi kode. | | |

## F. Viewer notebook/CSV dan Add to chat (34.10b)
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 29 | Buka `.ipynb` dan `.csv` dari folder kerja. | Tampil sebagai viewer (sel/tabel), bukan teks mentah. | | |
| 30 | Pilih teks kode, teks terminal, dan header pratinjau berkas → Add to chat. | Chip muncul di composer, tidak terkirim sebelum Send. | | |

## G. Impor dari berkas (34.10, 34.14) — C21-16
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 31 | Halaman tab baru → Import bookmarks → pilih berkas HTML. Pilih sebagian folder, impor. | Pratinjau hanya nama folder dan jumlah; hanya folder terpilih masuk; bookmark membuka di tab itu. | | |
| 32 | Import cookies → berkas JSON ekspor → pilih satu domain. | Pratinjau domain + jumlah, tanpa nilai; kotak awal kosong; situs itu sudah login di tab browser. | | |
| 33 | "Delete imported data". | Cookie impor hilang dan bookmark impor hilang. | | |

## H. Impor langsung dari profil Firefox (34.14b–e) — C21-17 (dialog Windows nyata)
Ulangi dengan **Firefox tertutup** lalu **Firefox terbuka**. Chrome/Edge: bookmark dan riwayat saja.
| # | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 34 | Import bookmarks → From a browser → pilih profil Firefox. Firefox tertutup. | Dialog Windows Hello/PIN (atau dialog kredensial bila Hello mati); setelah lolos pratinjau folder; impor sukses. | | |
| 35 | Batalkan dialog Windows. | Tidak ada pratinjau dan tidak ada data (gagal tertutup). | | |
| 36 | Ulangi langkah 34 dengan Firefox terbuka. | Impor sukses, atau pesan jelas bahwa profil terkunci; Firefox tidak ditutup Works; file profil sumber tidak berubah. | | |
| 37 | Import history dari profil. | Hanya domain/judul tanpa query/fragment; maks 2.000 entri; muncul di History tab browser. | | |
| 38 | Import cookies dari profil Firefox; pilih satu domain. | Hanya domain terpilih masuk; login situs itu bekerja di tab browser; Chrome/Edge tidak menawarkan cookie. | | |
| 39 | Cek `<data Works>\browser-import-tmp`. | Kosong setelah tiap impor (salinan sementara terhapus). | | |
| 40 | Ulangi langkah 34 dan 37 untuk Chrome atau Edge (bookmark dan riwayat). | Sama seperti Firefox; browser sumber tidak dimatikan. | | |

## Catatan terbuka untuk pemilik
- Logo Firefox bermerek dagang Mozilla: putuskan sebelum rilis publik (celah G-3).
- Bila ada ❌ pada kasus keamanan (side chat ditolak saat main berjalan, isolasi halaman web dari Works, taint konten web, izin tab agen, konfirmasi OS gagal tertutup), jangan rilis; buka perbaikan lebih dulu.
