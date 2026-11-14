# p11-2k-demo-ulang

- **Judul:** 14b 11.2k Demo ulang + daftar uji masukan 11.2
- **Branch:** `fase-14b-p11-2k-demo-ulang`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md))

## Brief

Semua perbaikan masukan demo 11.2 sudah merge:

| Sub-phase | Isi | PR |
|---|---|---|
| 11.2b | kotak jawaban | 477 |
| 11.2g | landing | 478 |
| 11.2d | fondasi kartu Settings | 479 |
| 11.2f | Work+Devices | 481 |
| 11.2e | General+Models+Safety | 482 |
| 11.2c | Code font | 483 |
| 11.2h | sidebar no-drag | 484 |
| 11.2i | folder/terminal | 486 |
| 11.2j | progres update di Settings › Desktop | (isi saat merge) |
| 11.2l | ukuran modal Settings | (isi saat merge) |

Sub-phase ini menyiapkan demo ulang untuk pemilik. **Tidak mengubah kode.**

Kerjakan:
1. Worktree dari `origin/main` terbaru. Jalankan `npm ci` di `apps/desktop` dan `apps/ui`, lalu `node node_modules/electron/install.js` di `apps/desktop`.
2. Tambah bagian **"Masukan 2026-11-14"** di `docs/status/uji-14b/p11-2/daftar-uji.md`. Satu baris per butir di `docs/design/foto-11-2-pemilik/masukan.md` (foto 1–10 + bug sidebar) satu baris P8 progres update, dan satu baris P9 ukuran Settings (11.2l) (11.2j; langkah uji manual dari laporan 11.2j). Kolom: # | Yang diuji | Cara melihat di demo | Hasil yang diharapkan (keputusan P1–P7) | PR | Lulus/Gagal (kosong). Untuk Settings, sebut pane yang perlu dilihat dan contoh benar foto 3.
3. Perbarui baris "11.1–11.3" di `docs/status/perbaikan-pasca-audit-14b.md`: 11.2b–11.2j merge (PR di atas), demo ulang berjalan.
4. Commit, push, buka PR (dokumen saja), lalu periksa commit ada di remote.
5. Jalankan `npm run demo:semua -- --reset` di `apps/desktop` di latar. Data ada di `D:\VSCode\Works-demo-data`. Bila folder itu sedang dipakai proses demo lama, **jangan** tutup proses milik sesi lain: laporkan ke main chat. Tunggu sampai jendela terbuka dan backend siap, lalu periksa log. Jangan tutup jendela demo.
6. Lapor: tautan PR, status demo, dan jumlah baris baru. Lalu akhiri giliran. Demo boleh tetap jalan.

Batas:
- Tidak mengubah kode, seed, atau gerbang.
- Bila demo gagal start, catat galatnya dan lapor.

Aturan:
- DB nyata tidak disentuh.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** demo terbuka + PR daftar uji terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Pemilik menguji demo 11.2 dan mengirim masukan 2026-11-14. Semua perbaikannya (11.2b–11.2j) sudah merge. **Prasyarat:** PR 11.2j dan 11.2l sudah merge; bila belum, berhenti dan lapor. Ini demo ulang untuk uji pemilik. Sesudahnya 11.3 laporan akhir. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
