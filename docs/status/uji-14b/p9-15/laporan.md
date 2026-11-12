# 14b 9.15 — Uji manual Electron: notifikasi dan Appearance akhir

Basis: `origin/main` aad791c3 (PR 430). Electron 44.9.2 nyata (`npm run build` di `apps/ui`, `npm ci`), `WORKS_DATA_DIR` sementara di `%TEMP%`, seed demo, satu Electron per uji. DB nyata tidak disentuh. Tanpa perubahan kode aplikasi; hanya skrip uji dan bukti di folder ini.

## Ringkasan

- **Notifikasi: 23 dari 23 pemeriksaan hijau** (`uji.mjs`, bukti `hasil.json` dan `notifikasi.jsonl`).
- **Appearance: 11 dari 11 hijau**, terang + gelap (`uji-appearance.mjs`, `hasil-appearance.json`, 6 foto jendela).
- **Tidak ada bug ditemukan.** Dua catatan perilaku dan tiga hal yang hanya bisa dinilai pemilik (bagian "Untuk pemilik").
- Toast Windows yang tampil di layar **tidak dinilai** sesi ini: foto layar penuh memuat isi desktop pemilik (tab, daftar sesi) sehingga dibuang, dan Electron mode pengembangan (tanpa pemasang) tidak menjamin toast tampil. Yang terbukti: jalur `osNotify` dijalankan untuk tiap kategori (dicatat `WORKS_TEST_NOTIFY_LOG`).

## Notifikasi (`uji.mjs`)

| Kategori / keadaan | Cara | Hasil |
|---|---|---|
| Kontrol: jendela fokus | `desktop:notify(response_done)` saat jendela terlihat | ditahan (`notifyOnlyUnfocused`) |
| Jendela ke tray | `CloseMainWindow` (setara klik X), `visibilityState=hidden` | petunjuk tray tampil sekali |
| Jawaban selesai (`response_done`) saat di tray | IPC `desktop:notify` | tampil (tercatat) |
| Menunggu jawaban (`needs_answer`) | idem | tampil |
| Izin menunggu (`needs_approval`) | idem | tampil |
| Latar selesai (`background_done`) | idem | tampil |
| Kategori non-renderer (`inbox`), rute di luar daftar putih (`...&x=1`, `https://evil.example`) | idem | ditolak (promise reject) |
| Rute `#/chat?c=…`, `#/inbox`, `#/tasks?tab=notifications`, `#/settings?section=notifications` | idem | diterima |
| Job terjadwal | `POST /api/schedule/jobs` + `run-now`, kanal `desktop` | notifikasi OS tampil (event `failed`: tidak ada penyedia AI di data sementara) |
| Saklar Telegram menyala (bawaan) | job dengan kanal `history,desktop,telegram` | 1 baris kanal `telegram` di `/api/notifications` |
| **Saklar Telegram mati** | `PUT /api/ui-settings {notify_telegram:false}` lalu job yang sama | **tidak ada baris `telegram`**; `desktop` + `history` tetap |
| Jam tenang aktif (rentang memuat jam sekarang) | `setSettings({quietHours})` | `desktop:notify` ditahan; job: 0 notifikasi OS, 2 baris tetap masuk Inbox (`history` + `desktop`) |
| Jam tenang rentang melewati tengah malam, jam sekarang di luar | rentang terbalik | notifikasi tampil |
| Jam tenang dimatikan | `enabled:false` | tampil lagi |
| Kategori dimatikan, notifikasi global dimatikan | `notifyEvents.background_done=false`, `notifications=false` | ditahan |
| Rute klik (setara `showWindow(hash)`) | `location.hash` ke `#/inbox` dan `#/settings?section=notifications` | Inbox dan pane Notifications (dialog + "Quiet hours") terbuka |

Catatan jalur: kategori chat diminta renderer lewat IPC `desktop:notify` (`apps/desktop/src/main.mjs:606`), jalur job lewat stream backend (`main.mjs:367-382`, cek `isQuietNow`). Keduanya diuji.

## Appearance akhir (`uji-appearance.mjs`)

Percakapan seed dengan blok kode Python 14 baris (`seed_kode_panjang.py`), jendela 1602x1020.

| Pemeriksaan | Terang | Gelap |
|---|---|---|
| Tema kode bawaan terpasang dan tersorot | `claude-light` | `claude-dark` |
| Nomor baris bawaan menyala | 14/14 baris bernomor | 14/14 |
| Ganti tema kode | `github-light` (warna token berubah) | `dracula` (warna token berubah) |
| Code font size 16 | `16px` terpasang | `16px` |
| Show line numbers mati | 0 nomor | 0 nomor |
| Pane Appearance (foto) | `appearance-light-pane.png` | `appearance-dark-pane.png` |

Foto: `appearance-{light,dark}-{bawaan,ubah,pane}.png`.

## Catatan perilaku (bukan bug)

1. **Nomor baris hanya untuk blok ≥ 10 baris** (`LINE_NUMBER_MIN_LINES = 10`, `apps/ui/src/lib/code-block-meta.ts:421`). Saklar Show line numbers tidak mengubah blok kode pendek di chat (blok seed 6 baris tanpa nomor walau saklar menyala). Sesuai kode; bila pemilik mengira saklar berlaku untuk semua blok, perlu penjelasan di deskripsi saklar atau keputusan baru.
2. Bila tidak ada penyedia AI, job `run-now` berakhir `failed`; kategori `completed` tidak dilatih di sini (jalur penulisan baris sama).

## Untuk pemilik (hanya bisa dinilai di layar)

Jalankan Works dari `main` (instal biasa atau `npm start` di `apps/desktop`), pakai penyedia AI nyata.

1. **Toast tampil**: Settings > Desktop (atau Notifications) > tombol uji notifikasi. Toast "Notifications are working." harus muncul di pojok kanan bawah. Bila tidak muncul pada build pengembangan, coba pada versi terpasang (toast Windows butuh pintasan Start dengan AppUserModelID `com.works.desktop`).
2. **Jawaban selesai saat di tray**: kirim pesan panjang, klik X (jendela ke tray), tunggu jawaban. Toast "Works" dengan potongan jawaban harus muncul. **Klik toast**: jendela terbuka di percakapan itu (`#/chat?c=…`).
3. **Izin menunggu**: minta aksi yang butuh izin (mode Manual) lalu sembunyikan jendela; toast "Works needs your approval"; klik membuka chat itu.
4. **Job terjadwal**: buat job 1 menit lagi dengan notifikasi Desktop; toast muncul; klik membuka `#/tasks?tab=notifications`.
5. **Jam tenang**: Settings > Notifications > Quiet hours, rentang yang memuat jam sekarang; ulangi 2 dan 4: **tidak ada toast**, tetapi Inbox bertambah.
6. **Do-not-disturb Windows** (Pengaturan > Sistem > Notifikasi > Jangan ganggu / Fokus): nyalakan lalu ulangi 2; toast tidak muncul di layar, tetapi masuk Pusat Notifikasi/Inbox. Matikan, toast muncul lagi. Ini perilaku OS, bukan aplikasi.
7. **Saklar Telegram**: matikan di Notifications > Channels, jalankan job yang memilih Telegram; tidak ada pesan Telegram masuk.

## Berkas

`uji.mjs`, `uji-appearance.mjs`, `seed_kode_panjang.py` (skrip uji, dapat dijalankan ulang: `node docs/status/uji-14b/p9-15/uji.mjs`), `hasil.json`, `hasil-appearance.json`, `notifikasi.jsonl`, 6 foto Appearance.
