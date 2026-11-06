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
