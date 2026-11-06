# Runner CI self-hosted (setup-python gagal)
- Status: selesai
- Diperbarui: 2026-11-06 (sesi ci-runner, Sonnet)
- Branch / worktree: ci-runner-python (hanya dokumen)
- Langkah terakhir selesai: tool cache Python 3.14.6 dipasang manual di kedua runner; CI PR 281 dijalankan ulang.
- Langkah berikutnya: tidak ada
- Menunggu: tidak ada

## Catatan
- Gejala (run 42169425670): `actions/setup-python@v5` gagal, `'python-3.14.10-amd64.exe' is not recognized` lalu `Error happened during Python installation` (`setup.ps1:131`).
- Akar: `setup.ps1` bawaan setup-python dijalankan PowerShell TANPA `-NoProfile` ("PROFILE LOADED" di log), jadi profile pengguna ikut dimuat di runner lokal. Pemasang lalu gagal di `cmd /c "cd <D:\...\x64> && call python-...exe"` (setup.ps1:129). Runner GitHub-hosted tidak punya profile, sehingga tidak kena. Profile tidak diubah.
- Perbaikan: salin Python 3.14.6 yang sudah terpasang di mesin (`%LOCALAPPDATA%\Python\pythoncore-3.14-64`, tanpa `Doc` dan tanpa site-packages global kecuali pip) ke `D:\actions-runner\_work\_tool\Python\3.14.6\x64` dan `D:\actions-runner-2\...` + berkas `x64.complete`. Versi `3.14` kini terpenuhi dari cache, setup-python tidak mengunduh/memasang lagi. Partial `3.14.10` yang rusak dihapus.
- Jebakan: bila runner menghapus `_work\_tool` atau minor Python baru (3.15) dipakai di ci.yml, setup-python akan memasang lagi dan gagal sama; ulangi salinan di atas.
- Temuan 2 (run 42169425670, PR 281): setelah setup-python beres, `backend` lulus (22 menit) tetapi `ui-desktop` berstatus cancelled dua kali. Semua langkah tes sukses ("SEMUA SUITE LULUS" 06:37); job mulai 06:29 lalu langkah post `Cache node_modules` (simpan tar) memakan ~13 menit di runner lokal, dan `Post setup-node` (tar npm cache) terpotong batas `timeout-minutes: 25`. Perbaikan: `timeout-minutes` 25 jadi 45 di `ci.yml` (kedua job). PR 281 harus menarik main (merge main ke cabangnya) agar memakai batas baru; rerun biasa memakai ci.yml lama.

## C1: runner lokal tanpa cache (PR 283)
- Perubahan di `ci.yml` untuk `CI_RUNNER == 'self'`: lewati `actions/cache` (venv, node_modules), matikan cache npm bawaan `setup-node`, `checkout` dengan `clean: false`, lalu langkah `git clean -ffdx -e node_modules -e services/agent/.venv` (buang sisa run/cabang lain seperti `__pycache__`, `dist`; venv dan node_modules + penanda `.lock-hash` tetap). Runner GitHub-hosted tidak berubah.
- Akar macet: bukan tes. Langkah cache (unduh gagal lalu simpan ulang ±176 MB) dan tar npm di `Post setup-node` memakan belasan menit di disk/jaringan lokal; keduanya kini tidak jalan. Post step kini ±5 detik.
- Durasi (sebelum): `backend` ±22 menit, `ui-desktop` cancelled (>25 menit; tes 3 menit + Post Cache ±13 menit + Post setup-node macet). Lihat Temuan 2.
- Durasi (sesudah, run PR 42193097273 / dispatch 42205983210 pada commit f8090ef):
  - `ui-desktop`: 7m 7s (run pertama tanpa clean, venv/node_modules sudah ada) / 3m 29s (PR) / 3m 34s (dispatch). `Siapkan node_modules` 2–3 detik ("kunci sama, dipakai ulang"); tes 2m 49s–2m 50s.
  - `backend`: 15m 35s (venv dibangun 2m 19s) / 10m 53s (PR, venv dibangun 2m 3s) / 10m 22s (dispatch, `Siapkan venv` 1 detik, "kunci sama, dipakai ulang"); tes ±9–10 menit.
  - Run kedua berurutan memakai ulang node_modules dan venv tanpa instal ulang; kedua job `success`.
- Bukti clean selektif: log `Bersihkan sisa run lama` menghapus `services/agent/**/__pycache__/` sisa run sebelumnya; venv/node_modules tidak disentuh. `apps/ui/dist` tidak muncul di log karena job ui run itu jatuh ke runner lain (workdir berbeda) tanpa sisa dist; belum dibuktikan langsung.
- Pro/kontra: tanpa upload/unduh cache job lebih cepat dan tidak macet; sisa berkas ditutup `git clean` selektif; kontra: node_modules/venv rusak harus dihapus manual di `_work\<repo>\<repo>` runner (hapus folder, run berikut membangun ulang). Perubahan `package-lock.json`/`requirements.lock` mengubah hash di `.lock-hash` sehingga instal ulang otomatis (logika `ci_prepare.py` tidak diubah; belum diuji di CI).
- Risiko: "The self-hosted runner lost communication with the server" (PR 283 run 1 dan PR 285) saat beberapa sesi Electron berat jalan bersamaan di mesin yang sama (kelaparan CPU/memori) dan saat jaringan putus (`github.com` tidak terjangkau: checkout gagal). Saran: satu runner saja atau batasi paralel; tidak diubah di C1.
- Runner kedua (`D:\actions-runner-2`): penghentian diminta main chat tetapi tidak dilakukan sesi ini (ditolak pengklasifikasi izin). Menyalakan lagi bila dimatikan: `D:\actions-runner-2\bin\Runner.Listener.exe run` (atau `run.cmd`); konfigurasi tidak dihapus.
