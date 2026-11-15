# Skrip bantu main chat 14b

Disalin dari scratchpad main chat (2026-11-11) supaya akun baru bisa memakainya. Jalankan dari checkout mana pun yang punya `gh` login.

| Berkas | Guna | Cara pakai |
|---|---|---|
| `waitmerge.sh` | Tunggu CI satu atau beberapa PR lalu merge bila OPEN + MERGEABLE + tanpa `fail`/`cancel` (aturan K15) | `bash waitmerge.sh 412 413` sebagai perintah latar (`run_in_background`). PR diproses berurutan. |
| `brief6.py` | Fungsi `doc()` dan `rules()` untuk menulis brief sesi ke `docs/status/penugasan/<nama>.md` | Jangan dijalankan langsung (bagian bawahnya menulis brief lama). Skrip brief baru meng-`exec` bagian sebelum `b90 = `. |
| `brief17.py` | Contoh skrip brief terbaru (9.6 dan 10.5b): tulis brief, sisip baris indeks, naikkan hitungan `## Penugasan (N)` | Salin, ganti isi, jalankan: `python briefNN.py "<root worktree>" <path>/brief6.py`. Hitungan indeks sekarang **153**. |
| `watch.sh` (2026-11-14) | Pengganti `waitmerge.sh`: per PR, merge bila `OPEN CLEAN SUCCESS,SUCCESS`, lapor `GAGAL` bila FAILURE/CANCELLED/DIRTY, sisanya ditunggu (maks. 40 menit) | `bash watch.sh 497 498` sebagai perintah latar. **Hanya setelah pemilik mengizinkan merge PR itu.** Untuk menunggu tanpa merge: `gh pr checks N --watch --interval 30` |
| `idx-penugasan.py` (2026-11-14) | Sisip baris indeks brief ke `docs/status/penugasan/README.md` dan naikkan `## Penugasan (N)` | Ganti `p` (path README), daftar `rows`, dan slug acuan di `"[p11-2s-toggle-sidebar]("`, lalu jalankan dengan Python venv `services/agent/.venv`. Brief sendiri ditulis langsung dengan Write. Hitungan indeks sekarang **209** |
| `automerge.sh` (2026-11-15, dipakai sekarang) | Pengganti `watch.sh`: tiap 120 dtk, merge PR yang OPEN + MERGEABLE + tanpa cek pending. Sejak CI-1 (PR 568) hanya membaca job `ci-ok` bila ada (job `skipped` dari path filter bukan gagal). Gagal/cancel: rerun sekali per PR (`gh run rerun --failed`), gagal kedua = keluar kode 3. CONFLICTING = keluar kode 2 | Jalankan dari checkout repo: `bash automerge.sh 559 560` sebagai perintah latar. **Hanya setelah pemilik mengizinkan merge PR itu.** Jangan ubah berkas saat watcher berjalan (bash membaca skrip bertahap): hentikan dulu, ubah, jalankan ulang. Caveat: PR tanpa cek ("no checks reported", PR dokumen) langsung di-merge, jadi PR dokumen jangan dimasukkan sebelum pemilik OK |
| `buka-works.mjs` | Buka Electron Works dengan data seed sementara (DB nyata tidak disentuh) untuk screenshot manual pemilik | Ganti `wt` ke worktree yang mau dibuka; `node buka-works.mjs`. Folder data sementara di Temp tidak dihapus otomatis (hapus di C: butuh izin pemilik). |

Catatan `waitmerge.sh`:
- `gh pr checks` keluar dengan kode 1 bila ada check gagal. Karena itu loop memakai `grep` atas keluaran, bukan kode keluar.
- PR yang menyentuh berkas sama: merge satu, `gh pr update-branch N` untuk yang lain, lalu tunggu CI lagi.
- PR dokumen saja tidak memicu CI ("no checks reported"). Skrip menganggapnya pending terus, jadi PR dokumen di-merge manual setelah OK pemilik.
- Bila CI gagal dengan "The runner has received a shutdown signal", itu runner mati, bukan tes. Jalankan ulang dengan `gh run rerun <run> --failed` setelah runner hidup.
