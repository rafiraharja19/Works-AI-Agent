# D1d: sambungkan demo:semua dengan data contoh

- Nama sesi: `d1d-sambung-demo`
- Id sesi: `local_926cd0d8-dc34-46f5-9690-870e85d8f53b`
- Dimulai: 2026-11-06T11:16:48.370Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/zealous-archimedes-88f566`
- PR: [#290](https://github.com/rafiraharja19/Works-AI-Agent/pull/290) (MERGED)
- Aktivitas terakhir: 2026-11-06T11:48:08.820Z
- Diarsipkan: tidak

## Brief

Tugas D1d: sambungkan `apps/desktop/test/demo-semua.mjs` (PR 286) dengan pengisi data dari `apps/desktop/test/demo-data.mjs` dan `services/agent/scripts/manual/seed_ui_audit.py --demo` (PR 288). Cabang baru dari `origin/main` (`d7478c9` atau lebih baru), PR ke `main`, berhenti di PR, JANGAN merge.

Urutan yang diinginkan di `demo-semua.mjs`:
1. Build `apps/ui` (sudah ada).
2. Pengaman folder data (sudah ada; folder tetap `D:\VSCode\Works-demo-data`, `--reset` untuk mengosongkan). Pengaman menolak folder data aplikasi nyata dan folder di dalam repo.
3. SEBELUM backend menyala: panggil `runSeedScript(dataDir, { log })` dari `demo-data.mjs` (menjalankan `seed_ui_audit.py --demo` dengan `WORKS_DATA_DIR=dataDir`). Baca nama dan tanda tangan ekspor yang sebenarnya di kode; bila berbeda dari ini, ikuti kode dan catat di PR.
4. Nyalakan backend + Electron (sudah ada). Setelah backend siap, panggil `seedDemo(baseUrl, { log, token })` dengan token sesi backend (header `Authorization: Bearer <token>`).
5. Cetak ringkasan `{ created, skipped, unsupported }` ke terminal; jendela dibiarkan terbuka.

Gerbang:
- Jalankan dua kali di folder demo sementara (set `WORKS_DEMO_DIR` ke folder di scratch/Temp, bukan `D:\VSCode\Works-demo-data`, saat menguji): run pertama `--reset` mengisi data, run kedua `created: 0` (tanpa duplikat).
- Buka jendela demo dan pastikan lewat CDP/screenshot: ada percakapan "[Demo] …" di sidebar, percakapan "Galeri activity" menampilkan aktivitas tool (termasuk baris "Allowed once" dari data `approval` G4c bila didukung seed), side chat bertab, berbintang/arsip, dan percakapan asal WhatsApp/Telegram. Screenshot terang dan gelap ke `docs/status/uji-14b/demo/`.
- Perbarui `docs/status/demo-semua.md` (PR 284): kolom `Butuh data` → tandai mana yang sudah diisi demo dan mana yang `unsupported`/butuh kanal nyata.
- Tidak ada proses yatim setelah jendela ditutup. Jangan sentuh DB nyata. Jangan memasukkan kunci API apa pun.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit. Python LF.
- CI: kini ada 3 runner lokal; tunggu `backend` dan `ui-desktop` `success` lalu laporkan.

Bila sebuah bagian tidak bisa disambungkan tanpa mengubah backend aplikasi, BERHENTI dan laporkan pilihan untuk pemilik.

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Pemilik ingin satu perintah `npm run demo:semua` yang membuka Works dari main terbaru dengan data contoh tersimpan di folder demo tetap, supaya bisa menavigasi semua perubahan Fase 14b dan menandai mana yang tertinggal (daftar periksa `docs/status/demo-semua.md`). PR 286 (skrip peluncur), 288 (pengisi data via seed_ui_audit.py, pilihan pemilik), 284 (daftar periksa), dan 287 (jawaban izin tersimpan) sudah merge; tes penuh main lulus. D1d adalah langkah penyambung terakhir. Merge hanya oleh main chat dengan izin pemilik.
