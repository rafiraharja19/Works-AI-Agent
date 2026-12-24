# Rencana: penanda pesan pengguna di tepi kanan chat (38.2h)

Status: **disetujui pemilik 2026-12-24**; belum ada kode. Mockup: [mockup-penanda-pesan.html](mockup-penanda-pesan.html).

## 1. Tujuan

Deretan garis kecil di tepi kanan chat mewakili pesan yang dikirim pengguna. Pengguna bisa melihat pratinjau, mencari, dan melompat ke pesan mana pun tanpa menggulir jauh. Perilaku mengikuti Orca.

## 2. Hasil audit

- **Works (`origin/main` @ `80fd06d9`):** belum ada. Yang bisa dipakai ulang: anchor `msg-<id>`, `highlightMessage` (`lib/highlight-message.ts`), `scrollElementWithinContainer` (`lib/scroll-within.ts`), dan `--insw` (lebar Session rail). Pesan di luar layar pada percakapan di atas 40 pesan dilepas dari DOM, tetapi penampungnya tetap memakai `id` yang sama, sehingga lompatan tetap menemukan tempatnya.
- **PLAN:** 38.2d memuat "Message rail (O1)" bersama antrean, tombol angka, link preview, dan toggle inline visuals. Irisan itu menunggu 37.11 dan 38.2c.
- **Orca (`stablyai/orca` @ `76b7cb6f`):** `src/renderer/src/components/native-chat/viewport/rail/*`.

## 3. Perilaku (dari kode Orca)

| Hal | Perilaku |
|---|---|
| Garis | Paling banyak 20, jarak 11 px, tinggi paling banyak 70% area chat. Percakapan lebih panjang diwakili merata; pesan pertama, terakhir, dan yang sedang dibaca selalu ada |
| Pesan yang dihitung | Pesan yang diketik pengguna. Pesan dari side chat, otomatisasi, dan catatan sistem tidak dihitung sebagai pesan pengguna |
| Pesan yang sedang dibaca | Garisnya lebih terang, dihitung 120 ms setelah gulir berhenti |
| Kursor di atas garis | Garis melebar seperti roda; pratinjau memuat tiga pesan sebelum dan sesudah, pesan terpilih dua baris tebal, dan dua baris awal jawabannya. Angka di atas dan bawah = jumlah pesan sebelum dan sesudah |
| Roda mouse, `↑` `↓` | Berpindah satu pesan selagi pratinjau terbuka, juga saat kursor teks di composer. Panah tidak diambil bila menu `/` atau `@` terbuka |
| Klik | Pesan digulir ke atas area chat dan disorot sebentar |
| Kaca pembesar | Panel "Filter your messages": saring 200 huruf pertama tiap pesan, kata cocok ditandai, nomor asli `n/total`, tombol sebelum/sesudah, `Enter` melompat, `Esc` menghapus kata lalu menutup |
| Waktu | Diam di pesan terpilih menampilkan umur pesan ("2h 5m ago") |
| Pesan tanpa teks | "Image attachment" |
| Papan ketik | Satu tab stop; panah, `Home`, `End`; `Alt+↓` membuka pencarian |
| Panel sempit | Disembunyikan bila area chat di bawah 512 px |
| Gerak dikurangi | Tanpa animasi |

Berbeda dari Orca:

- **Posisi:** bila Session rail terbuka dan menempel, penanda berada di sebelah kirinya (`right: calc(var(--insw) + 14px)`). Penanda dipusatkan di area atas composer supaya tidak menutupinya.
- **Kontras:** garis pesan yang sedang dibaca dan baris pratinjau terluar dibuat lebih terang daripada di Orca, supaya teks minimal 4,5:1.
- **Fokus papan ketik:** Works tidak memakai cincin fokus; garis yang fokus melebar dan membuka pratinjau.

## 4. Keputusan

| # | Keputusan | Status |
|---|---|---|
| PP-1 | Mengikuti perilaku Orca di §3 | Disetujui 2026-12-24 |
| PP-2 | Dipisah dari 38.2d menjadi 38.2h dan boleh dikerjakan sekarang. Tidak bergantung pada 37.11 atau composer. Sisa 38.2d tidak berubah | Disetujui 2026-12-24 |
| PP-3 | Selalu tampil mulai dari satu pesan, tanpa saklar di Settings (sama dengan Orca) | Disetujui 2026-12-24 |
| PP-4 | Berlaku di chat utama dan setiap pane split. Side chat menyusul bila lebarnya cukup, memakai komponen yang sama | Disetujui 2026-12-24 |

## 5. Irisan

| Irisan | Isi | Berkas utama | Selesai bila | Ukuran |
|---|---|---|---|---|
| 38.2h | **Penanda pesan pengguna.** Data dan pemilihan garis, garis + pratinjau, pencarian, lompatan, papan ketik | `lib/message-rail.ts` *(baru)*, `components/chat-message-rail.tsx` *(baru)*, `chat-pane-content.tsx`, `works-design.md` | Sesuai mockup dan §3 | S-h |

Tanpa pustaka baru, tanpa perubahan backend. Teks UI masuk katalog bahasa bila 36.0b sudah merge.

Koordinasi: `chat-pane-content.tsx` juga dipakai 37.x dan 38.2, jadi jangan dikerjakan bersamaan dengan irisan yang mengubah berkas itu.

## 6. Risiko untuk worker

- **Lompatan jauh:** pesan yang dipasang ulang bisa berubah tinggi, sehingga tujuan bergeser. Setelah gulir selesai, posisi diperiksa dan disejajarkan lagi (Orca memakai sampai 12 frame).
- **Jawaban sedang mengalir:** lompatan tidak boleh ditarik kembali ke bawah.
- **Performa:** gulir dan teks yang mengalir tidak boleh me-render ulang seluruh daftar pesan.
- **Elemen lain di tepi kanan:** daftar Chapters di kanan atas dan kartu penjelasan margin (30.8b). Pratinjau tampil di atas keduanya; garis tidak boleh menutup tombolnya.
- **Belum diperiksa:** cara membedakan pesan dari otomatisasi atau kanal di data pesan Works; ditentukan di awal irisan.

## 7. Verifikasi (oleh worker)

- **Vitest:** pemilihan garis (1, 20, 21, 200 pesan), pesan aktif, penyaringan, potongan teks, papan ketik.
- **Electron:** terang dan gelap, 1280 dan 720, split, Session rail buka/tutup, percakapan di atas 40 pesan, saat jawaban mengalir, gerak dikurangi.

## 8. Tidak termasuk

Penanda untuk jawaban agen, pencarian di isi jawaban (sudah ada Search), dan perangkat remote berlayar sempit.
