# R1 Ruang kosong di bawah viewport

- Branch: `fase-14b-r1-ruang-bawah` (dari `origin/main` 2cc99f7f)
- Status: **audit selesai, BERHENTI menunggu keputusan pemilik** (tidak ada pita kosong yang terukur; lihat Temuan)
- Rencana: `docs/design/rencana-r1-ruang-bawah.md` (di branch `fase-14b-g5a-catatan`)
- Alat audit: `apps/desktop/test/r1-ruang-bawah-interaksi.mjs` (`R1_AUDIT=1` hanya mencetak angka; `R1_FAST=1` hanya Chat dan Setup)

## Metode
Electron nyata, data seed sementara, DPR 1.25, area kerja layar 816px (CSS). Jendela diatur lewat Win32 (normal, maksimal, resize 1280x800 dan 1712x900), terang dan gelap.
Diukur: `innerHeight`, tinggi klien Win32 (PowerShell tidak sadar-DPI, jadi sudah dalam px CSS), `getBoundingClientRect` shell (`#root > div`), sidebar, baris Settings.

## Angka (px CSS; Chat dan Setup identik)
| Keadaan | klien jendela | innerHeight | bawah shell | selisih klien-shell | Settings ke tepi bawah sidebar |
|---|---|---|---|---|---|
| normal | 816 | 816 | 816 | 0 | 10 |
| maksimal | 816 | 815-816 | 815.2-816 | 0-0.8 | 10 |
| resize 1280x800 | 792 | 794 | 793.6 | -1.6 (shell lebih tinggi) | 10 |
| resize 1712x900 | 892 | 894 | 893.6 | -1.6 | 10 |

Terang dan gelap sama. `html`, `body`, `#root`, shell, sidebar berakhir di nilai yang sama; `scrollHeight` dokumen = `innerHeight` (tidak ada gulir halaman).
Maksimal: tinggi luar jendela 830 vs area kerja 816 (lazim Windows: bingkai tak terlihat 7px menjorok keluar layar), tinggi klien = area kerja.
Catatan: pengukuran sesudah resize kadang tertinggal satu frame (innerHeight lama); angka di atas dari pembacaan yang sudah stabil. Sisa -1.6 hingga +0.8 adalah pembulatan piksel fisik pada DPR 1.25.
Halaman Settings, Inbox, Tasks, Knowledge: sama (lihat `r1-medidas.json` saat dijalankan penuh; Chat/Setup diaudit di semua keadaan).

## Temuan
1. **Lapisan web tidak menyisakan pita bawah.** Root `h-dvh` (`__root.tsx:83`) = `innerHeight` = area isi jendela. Hipotesis `h-dvh` ditolak.
2. **Jendela Electron tidak menyisakan pita**: klien Win32 = area isi; `titleBarStyle: hidden` tidak menambah ruang bawah. Hipotesis jendela ditolak (tidak ada akar di Electron/Windows).
3. **Jarak bawah Settings 10px** (`py-2.5` di `app-sidebar.tsx:163`), mockup `sidebar-kanal` (`.sb{padding:12px 8px}`, Settings baris terakhir) **12px**. Beda 2px; mockup lebih BESAR, jadi menyamakan dengan mockup menambah ruang, bukan menguranginya.
4. Kesan "ruang kosong" di foto: pusat teks Settings ke tepi bawah ~35px = setengah tinggi baris (17px `min-h-[34px]`) + padding 10px + pembulatan; tidak ada elemen kosong terpisah. Tepi bawah foto bergerigi (potongan tangkapan layar), jadi pita di luar tepi itu tidak bisa dinilai dari foto.
