# p11-2u-demo-ketiga

- **Judul:** 14b 11.2u Demo ulang ketiga (P10–P21)
- **Branch:** `fase-14b-p11-2u-demo-ketiga`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, penutup masukan demo ulang

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Semua perbaikan masukan demo ulang sudah merge:

| Sub-phase | Isi | Keputusan | PR |
|---|---|---|---|
| 11.2o | Terminal tetap terbuka | – | 496 |
| 11.2s | Toggle sidebar dihapus ≥900 px | P16 | 497 |
| 11.2p | Kolom chat bergeser seperlunya saat rail terbuka | P11 | 498 |
| 11.2q | Semua tombol Settings `sm` | P14 | 500 |
| 11.2n | Teks kosong kartu Sources | P10 | 501 |
| 11.2r | Tombol jendela ikut redup | P15 | 502 |
| 11.2v | Settings Big 8 px di bawah strip tombol jendela | P17 | 505 |
| 11.2w | Favicon Sources lewat backend lokal | P18 | 506 |
| 11.2t0 | Fondasi halaman Tasks/Knowledge + Reminders | P12, P13, P19, P20, P21 | 508 |
| 11.2t2 | Tab Knowledge | sama | 510 |
| 11.2t1 | Tab Tasks | sama | 511 |

Sub-phase ini menyiapkan demo ketiga untuk pemilik. **Tidak mengubah kode aplikasi.**

Kerjakan:
1. Worktree dari `origin/main` terbaru. `npm ci` di `apps/desktop` dan `apps/ui`, lalu `node node_modules/electron/install.js` di `apps/desktop`.
2. Tambah bagian **"Masukan demo ulang (P10–P21)"** di `docs/status/uji-14b/p11-2/daftar-uji.md`. Satu baris per keputusan/butir, kolom: # | Yang diuji | Cara melihat di demo | Hasil yang diharapkan (keputusan) | PR | Lulus/Gagal (kosong). Sumber keputusan: `docs/design/rencana-p11-2-perbaikan.md` (P10–P21), masukan `docs/design/foto-11-2-pemilik-b/masukan.md` dan `foto-11-2-pemilik-c/masukan.md`. Wajib ada:
   - P15 di semua lapisan redup, termasuk **layar penuh diagram** dan **pratinjau berkas** (belum pernah difoto; tulis langkah persis untuk memicunya di data demo, atau tandai "tidak bisa dipicu dengan data demo" dengan alasannya);
   - P17 di Big, Medium, Small;
   - P18 dengan dan tanpa jaringan;
   - Tasks: setiap tab (Scheduled, Reminders, Workflows, Activity, Notifications, Audit log) dan Knowledge: setiap tab (Memory, Skills, Catalog, Search), dengan cek skala P12, tombol 30/13 (P19), input 32/14 (P20), judul di luar kartu (P21), Settings tidak berubah.
   - Tandai baris yang hanya bisa dicek dengan keadaan berisi yang tidak ada di seed (Activity/Notifications/Audit berisi, Tools, Catalog Installed, diff skill: lihat laporan `docs/status/uji-14b/p11-2t1/laporan.md` dan `p11-2t2/laporan.md`).
3. Perbarui baris "11.1–11.3" di `docs/status/perbaikan-pasca-audit-14b.md`: 11.2n–11.2w merge (PR di atas), demo ketiga berjalan.
4. Commit, push, buka PR (dokumen saja), periksa commit ada di remote.
5. Jalankan `npm run demo:semua -- --reset` di `apps/desktop` di latar (data `D:\VSCode\Works-demo-data`). Bila folder dipakai proses demo lain, **jangan** tutup proses milik pemilik/sesi lain: lapor ke main chat. Tunggu jendela terbuka dan backend siap, periksa log. Jangan tutup jendela demo.
6. Lapor: tautan PR, status demo, jumlah baris baru, dan daftar baris yang tidak bisa dipicu data demo. Lalu akhiri giliran; demo boleh tetap jalan.

Batas: tidak mengubah kode aplikasi, seed, atau gerbang. Bila demo gagal start, catat galatnya dan lapor.

Aturan:
- DB nyata tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** demo terbuka + PR daftar uji terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Semua perbaikan masukan demo ulang (P10–P21: Sources, terminal, kolom rail, Tasks/Knowledge bergaya Settings, tombol Settings, tombol jendela redup, toggle sidebar, Settings Big, favicon) sudah merge (PR 496–511). Sub-phase ini menyiapkan daftar uji dan membuka demo untuk pemilik; masukan pemilik menentukan apakah ada putaran lagi atau lanjut ke 11.3 laporan akhir. Main chat (Opus) memeriksa PR dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
