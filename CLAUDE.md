# Works

Agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Satu pengguna, tanpa login.

- Mulai dari [docs/PLAN.md](docs/PLAN.md): status, aturan kerja, dan tugas per fase. Alasan keputusan: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Jangan memakai `docs/history/` sebagai instruksi.
- Papan kerja aktif: hook SessionStart menjalankan `scripts/status-kerja.sh` (berkas `docs/status/*.md` dari semua branch). Bila keluarannya tidak terlihat di awal sesi, jalankan `bash scripts/status-kerja.sh` sendiri sebelum bekerja.
- Kerjakan satu fase per branch `fase-N-slug`; baca hanya dokumen di baris **Baca** fase itu.
- Test backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal).
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Push/merge hanya sesuai aturan kerja di `docs/PLAN.md` (izin tetap D2 berlaku setelah PR 13.2 di-merge; sebelum itu hanya dengan izin pemilik). Jangan push ke `main` langsung, jangan force push.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).
- UI dan desain: ikuti [docs/design/apple-design.md](docs/design/apple-design.md) (Apple HIG desktop sebagai sumber kebenaran). Berlaku juga untuk `apps/desktop` (menu, jendela, tray).
- File Python memakai newline LF.

## Kerja tahan putus (kuota, sesi, akun bisa berganti kapan saja)
- Satu sesi = satu alur = satu worktree di luar checkout utama (`D:\VSCode\Works-<slug>`). Checkout utama hanya untuk membaca. Stage dengan path eksplisit; jangan `git add -A`.
- Hasil kerja (rencana yang disetujui, laporan, temuan, keluaran subagen, foto rujukan pemilik) langsung ditulis ke repo di branch alur, lalu di-commit dan di-push. Scratchpad, Temp, transkrip, dan folder `~/.claude/plans` bukan penyimpanan.
- Rencana yang disetujui pemilik disalin ke `docs/design/rencana-<slug>.md` di commit pertama branch.
- Perbarui `docs/status/<slug>.md` (konvensi: [docs/status/README.md](docs/status/README.md)) di setiap batas fase/sub-fase, sebelum menunggu pemilik, dan begitu pemilik menyebut kuota hampir habis. Commit dan push saat itu juga.
- Melanjutkan pekerjaan: mulai dari papan kerja, lalu berkas status alurnya, lalu rencana dan bahan yang ditunjuk. Bila berkas status bertentangan dengan git (branch/commit), percayai git dan perbaiki berkas status.
- Memori Claude hanya untuk preferensi dan aturan kerja pemilik. Status kerja tidak ditaruh di memori.
