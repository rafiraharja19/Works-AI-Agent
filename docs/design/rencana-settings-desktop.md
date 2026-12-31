# Rencana 36.0i: perapian Settings › Desktop

Status: **draf, menunggu persetujuan pemilik** (2026-12-31). Mockup: [mockup-settings-desktop.html](mockup-settings-desktop.html).

## 1. Temuan pemilik dan perbaikannya

| # | Sekarang | Perbaikan |
|---|---|---|
| 1 | Kode versi aturan prompt 40 huruf mendorong tombol Preview ke baris baru | 7 huruf di baris; lengkap di tooltip dan di Preview ("Show full IDs") |
| 2 | Kartu Dependencies: tepi 14 px, judul kelompok huruf besar, tanpa garis antarbaris | Dua kartu K1: **External programs** dan **Prompt rules**, masing-masing dengan Check again; status memakai titik dan teks |
| 3 | "Show images from the web in answers" ada di Desktop | Pindah ke Settings › Chat › Messages. Tetap disimpan per komputer dan tetap memuat ulang jendela; keterangannya menyebut keduanya |
| 4 | Advanced di Maintenance hanya membuka satu kalimat privasi | Tombol dan kalimatnya dihapus. Kalimat itu juga tidak tepat bila gambar web dinyalakan |

Ikut dirapikan: catatan "These settings belong to this computer" menjadi keterangan judul; tombol Maintenance menjadi baris berisi penjelasan; kalimat sakelar dipendekkan.

## 2. Yang tidak berubah

Semua fungsi dan pengamannya: isi diff wajib dibaca sampai akhir sebelum Apply update, satu pembaruan pada satu waktu, Update all, Reset (kini "Use built-in"), semua pesan galat, dan nilai bawaan gambar web (mati).

## 3. Irisan

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 36.0i | Perapian halaman Desktop dan pemindahan sakelar gambar web | `desktop-section.tsx`, `dependencies-card.tsx`, `chat-section.tsx`, tes terkait, `udp-manual-interaksi.mjs`, `31-4b-settings-desktop-deps-interaksi.mjs` | Sesuai mockup; pencarian Settings menemukan "images" di Chat; sakelar tidak tampil di web remote | Vitest; Electron terang/gelap, 720/1280 | S-m |

Tidak ada perubahan backend. Boleh dikerjakan kapan saja, tidak bersamaan dengan 36.7b (Desktop) atau irisan yang mengubah `chat-section.tsx`.

## 4. Pemeriksaan mockup

Uji interaksi jsdom 29 dari 29 lulus; dilihat di Chrome, terang dan gelap, 1280 dan 720 px. Belum diperiksa di aplikasi Works.
