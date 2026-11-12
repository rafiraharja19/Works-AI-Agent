# Perbaiki runner CI lokal (setup-python gagal)

- Nama sesi: `fix-runner-ci`
- Id sesi: `local_aa9654c5-1b8c-41d8-a6e1-b0f35f77b466`
- Dimulai: 2026-11-06T05:51:34.286Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/vibrant-engelbart-7d6e17`
- PR: [#282](https://github.com/rafiraharja19/Works-AI-Agent/pull/282) (MERGED)
- Aktivitas terakhir: 2026-11-06T06:56:08.872Z
- Diarsipkan: tidak

## Brief

Tugas: buat CI GitHub Actions repo `rafiraharja19/Works-AI-Agent` lulus lagi di runner self-hosted lokal, lalu jalankan ulang CI PR 281.

Gejala (run 42169425670, PR 281, cabang `g4b-baris-khusus`): job `backend` dan `ui-desktop` gagal di `actions/setup-python@v5`: `'python-3.14.10-amd64.exe' is not recognized as an internal or external command` lalu `Error happened during Python installation` (`setup.ps1:131`). Log juga memuat galat dari PowerShell profile pengguna `C:\Users\user\OneDrive\Dokumen\WindowsPowerShell\Microsoft.PowerShell_profile.ps1` (Set-PSReadLineOption "handle is invalid", `Set-Alias cat bat` AllScope, oh-my-posh, zoxide) — dugaan: profile ikut dimuat oleh langkah setup dan mengganggu pemasang. Belum terbukti; buktikan dulu (`gh run view <id> --log-failed`, baca `setup.ps1` setup-python).

Runner: `D:\actions-runner` (LENOVOLOQ15IRX9) dan `D:\actions-runner-2` (LENOVOLOQ15IRX9-2), dijalankan lewat `run.cmd` (bukan service). Pemilih runner: repo variable `CI_RUNNER=self` di `.github/workflows/ci.yml`.

Batas:
- JANGAN mengubah atau menghapus PowerShell profile pengguna. Jangan ubah `CI_RUNNER` (kuota GitHub-hosted habis).
- Pilihan perbaikan yang boleh, mulai dari yang paling kecil: (a) pasang Python 3.14.x sekali ke tool cache runner (`D:\actions-runner*\_work\_tool\Python\3.14.x\x64` + berkas `x64.complete`) supaya setup-python tidak memasang ulang; (b) jalankan runner dengan env yang membuat PowerShell tidak memuat profile untuk proses runner saja; (c) ubah `ci.yml` (mis. `shell` atau langkah setup) — bila (c), buat cabang dari `origin/main`, PR ke `main`, berhenti di PR, jangan merge.
- Jangan menyentuh DB aplikasi Works nyata. Jangan menyentuh `D:\VSCode\TaskuBuddyWebDevelopment`.
- Bila perlu menghentikan/menyalakan ulang `run.cmd`, pastikan tidak ada job yang sedang berjalan.

Selesai bila: kedua runner online (`gh api repos/rafiraharja19/Works-AI-Agent/actions/runners`), CI PR 281 dijalankan ulang (`gh run rerun <id>`) dan `backend` + `ui-desktop` lulus. Bila lulus, laporkan; JANGAN merge PR 281 (merge hanya oleh main chat dengan izin pemilik). Bila tes PR 281 sendiri gagal (bukan masalah runner), berhenti dan laporkan galatnya tanpa memperbaiki kode G4b. Catat akar masalah dan perbaikannya singkat di `docs/status/ci-runner.md` lewat PR kecil (boleh digabung dengan PR (c)).

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI). CI repo memakai runner self-hosted lokal sejak 2026-11-06 karena menit GitHub-hosted habis. PR 281 (irisan G4b Fase 14b) siap merge dengan izin pemilik, tetapi CI merah karena runner gagal memasang Python, bukan karena kode: commit sebelumnya di cabang yang sama lulus CI di runner GitHub. Pemilik memutuskan membuat job kecil untuk memperbaiki runner. Main chat yang akan merge 281 setelah CI hijau.
