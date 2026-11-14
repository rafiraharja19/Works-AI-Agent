# p11-2o-terminal

- **Judul:** 14b 11.2o Tombol terminal tetap terbuka
- **Branch:** `fase-14b-p11-2o-terminal`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ulang, gelombang 1

## Brief
Tombol terminal di toolbar chat (11.2i) membuka PowerShell yang langsung menutup sendiri 1–3 detik kemudian. Akar dari audit 11.2m (`docs/status/uji-14b/p11-2m/laporan.md` butir 2): `apps/desktop/src/path-ipc.mjs:57-64` memanggil `spawn(..., stdio: "ignore")`, sehingga stdin PowerShell = NUL. Dengan `-NoExit`, PowerShell tetap membaca stdin dan keluar saat EOF. Tes `apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs:121-128` hanya memeriksa proses muncul, bukan tetap hidup.

Kerjakan:
- Ganti opsi `spawn` agar PowerShell tetap hidup. Varian yang terbukti di audit:
  - C: `stdio: ["pipe","ignore","ignore"]`;
  - D: `cmd /c start "" powershell.exe -NoExit …` dengan `windowsHide: true`.

  Pilih yang paling sederhana dan mandiri dari proses Works. Folder kerja tetap lewat opsi `cwd` / env `WORKS_CWD`, tidak disisipkan ke string perintah (cegah injeksi).
- Perbaiki komentar `path-ipc.mjs:55-56`.
- Tes unit untuk opsi `spawn` (berkas tes `path-ipc` yang ada).
- Tes Electron `p11-2i-folder-terminal-interaksi.mjs`: proses PowerShell ber-`WORKS_CWD` **masih hidup ≥8 detik** setelah klik, dan jendela host terminal muncul. Bersihkan proses uji setelahnya.
- Tombol Folder tidak diubah.

Selesai bila:
- klik OS nyata di demo (jendela Works terlihat, `npm run demo:semua` dengan `WORKS_DEMO_DIR` sendiri) membuka terminal yang bertahan di folder home (tanpa environment) dan di folder kerja percakapan (dengan environment);
- tes unit + Electron hijau;
- laporan singkat di `docs/status/uji-14b/p11-2o/laporan.md`;
- PR terbuka. **Jangan merge.**

Batas: hanya `apps/desktop/src/path-ipc.mjs`, tesnya, dan tes Electron itu. **Jangan sentuh `main.mjs`, `preload.cjs`, `theme.mjs`** (dipakai 11.2r).

Baca: `CLAUDE.md`, laporan 11.2m butir 2, laporan 11.2i, `docs/design/rencana-p11-2-perbaikan.md` (P6, P7).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Demo ulang 11.2k memunculkan 7 masukan; audit 11.2m (PR 494) menemukan akar tiap butir. Pemilik sudah memutuskan semua pilihan (P10–P16 di `docs/design/rencana-p11-2-perbaikan.md`). Balas bahasa Indonesia, ringkas.
