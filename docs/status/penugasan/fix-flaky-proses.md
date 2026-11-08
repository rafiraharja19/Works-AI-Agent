# Stabilkan tes flaky test_oauth_admin_proses_21_6_11

- Nama sesi: `fix-flaky-proses`
- Id sesi: `local_6f25cde8-e036-4a31-b98a-ca726ddb9dcb`
- Dimulai: 2026-11-05T04:28:14.442Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fix-flaky-proses-21-6-11-6d97fb`
- PR: [#262](https://github.com/rafiraharja19/Works-AI-Agent/pull/262) (MERGED)
- Aktivitas terakhir: 2026-11-05T04:58:48.970Z
- Diarsipkan: tidak

## Brief

Stabilkan tes `test_a_process_whose_descendant_holds_the_pipe_still_finishes`. Cabang `fix-flaky-proses-21-6-11`, dari `origin/main`.

1. Baca `BackgroundCase` (cara `self.work` dibuat dan dibersihkan) dan tes itu. Pastikan dugaan akar benar.
2. Perbaikan terkecil yang menjaga maksud tes (H-42: status tetap selesai walau cucu memegang pipe). Usulan:
   - Proses cucu diberi `cwd` di luar `self.work`, misalnya `tempfile.gettempdir()`.
   - Cucu dimatikan di cleanup. Misalnya cucu mencetak PID-nya ke stderr atau berkas, lalu `addCleanup` membunuhnya. Atau `sleep` dibuat lebih pendek bila itu cukup.
   - Pilih yang paling kecil dan benar. Jangan menambah retry pada `rmtree` bila akar bisa diperbaiki.
3. Hanya ubah berkas tes. Jangan ubah kode produksi kecuali akar ternyata ada di sana; bila begitu, berhenti dan laporkan dulu.
4. Bukti:
   - Jalankan tes itu 20 kali berturut-turut di Windows lokal, dengan `WORKS_DATA_DIR` sementara (`cd services/agent && WORKS_DATA_DIR="$(mktemp -d)" .venv/Scripts/python.exe run_offline_tests.py -k test_oauth_admin_proses_21_6_11`, diulang). Hasilnya harus 20/20 lulus. Bila venv belum ada: `python scripts/ci_prepare.py venv`.
   - Jalankan juga suite penuh: 0 gagal.
5. Commit dengan `git -c user.name="RAFI RAHARJA" commit`. Newline LF untuk Python. Push.
6. Buka PR ke main (`--body-file`), tunggu CI (`gh pr checks --watch`), laporkan, lalu berhenti. Jangan merge.

Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal). CI backend di GitHub `windows-latest` sesekali merah, tidak terkait perubahan kode. Sudah terjadi dua kali, di PR 255 dan di run cabang `fase-14b-r5-konten`.

Galat: `ERROR: test_a_process_whose_descendant_holds_the_pipe_still_finishes (test_oauth_admin_proses_21_6_11.ProcessTests...)` lalu `PermissionError: [WinError 32] The process cannot access the file because it is being used by another process: '...\Temp\tmp_xxx\kerja'`, saat `TemporaryDirectory` dibersihkan.

Dugaan akar (dari pembacaan kode main chat, belum dibuktikan): tes di `services/agent/test_oauth_admin_proses_21_6_11.py` sekitar baris 134-138 menjalankan proses cucu `time.sleep(30)`. Cucu itu mewarisi cwd = `self.work` (folder kerja temp dari `BackgroundCase`), sehingga folder itu terkunci saat dibersihkan. Proses cucu juga tidak pernah dimatikan.

Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
