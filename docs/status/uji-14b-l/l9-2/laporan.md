# L9.2 Sapuan penuh: laporan

Kode: `origin/fase-14b-l8-integrasi` (setelah PR 641, L8.8) + merge ke `fase-14b-l9-2-sapuan-penuh`; UI dibangun ulang (`npm run build`). Electron nyata, data seed sementara, tiap proses folder data dan `userData` sendiri. Maks. 2 Electron bersamaan (izin pemilik via main chat), kembali satu-satu bila ada gejala berat: tidak ada gejala layar berkedip/GPU galat/macet.

`ui-sweep-known.json`: tidak berisi entri kegagalan (hanya dua `kontras-pengecualian` alat L8.2). Tidak ada entri ditambahkan.

| # | Perintah (`apps/desktop`, `node test/ui-sweep.mjs`) | Skenario | Hasil |
|---|---|---|---|
| 1 | `--tier quick --strict-known` | 42 | 0 kegagalan baru; 2 catatan a11y (tidak membuat gagal) |
| 2 | `--tier full --scope smoke,chat-explain,dock,files-open,dock-question,side-chat-open` | 6 | 4 kegagalan `side-chat-open` (lihat bawah), lainnya 0 |
| 2b | `--tier full --scope side-chat-open` (ulang sendiri, tanpa sapuan paralel) | 1 | 0 |
| 3 | `--tier full --scope ask-card` | 10 | 0 |
| 4 | `--tier full --scope widget` | 6 | 0 |
| 5 | `--tier full --scope kontrol-seragam` | 11 | 0 |
| 6 | `--tier full --scope text-size,ui-size,code-size` | 8 | 0 |
| 7 | `--tier full --scope chat-width,reduced-motion,composer-landing,composer-chat,long-300` | 8 | 0 |
| 8 | `--tier kontras` | 7 | 0 kegagalan; temuan kontras = ukuran (sama dengan L8.2) |
| 9 | `--tier full --fullscreen --scope smoke,dock,side-chat-open,chat-width` | 6 | 0 |

Tier `full` = 49 skenario (kelompok 2–7), seluruhnya tercakup; lebar 600–2400 langkah 40, terang + gelap, skala 1 dan 1,25. Log mentah tiap kelompok: `docs/status/komparasi/bukti/l9-2/*.txt`.

## Empat kegagalan di kelompok 2
`side-chat-open`, `panel-composer-hit`, mode `split`: lebar 2120 dan 2160, tema gelap, skala 1,25 (panel kanan dan kiri). Diulang sendiri (kelompok 2b) pada konfigurasi yang sama: lulus. Kelompok 2 berjalan bersamaan dengan sapuan lain; dugaan beban paralel (uji hit bergantung waktu tata letak). Tidak dimasukkan ke known, uji tidak dilonggarkan; tindak lanjut tes goyah diputuskan pemilik setelah L9.2. Tidak muncul lagi di kelompok lain yang berjalan paralel.

## Temuan kontras (ukuran, bukan kegagalan; identik dengan L8.2)
`accent-link` di atas tint `accent/12`: badge angka sidebar/Inbox 4,37 / 4,36:1 (Inbox 3,91 / 3,60), chip "New" Settings 4,37 / 4,36, item terpilih segmented control (Memory, Scheduled, Collapsed) 3,91 / 3,60. Keputusan visual: `docs/status/keputusan-l8/l9-2.md`.
