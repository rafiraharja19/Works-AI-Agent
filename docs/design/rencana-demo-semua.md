# Rencana D1: demo hidup semua perubahan 14b (disetujui pemilik 2026-11-06)

## Context
Works terpasang masih v1.9.8, sementara `main` sudah lebih dari 300 commit di depannya. Uji Electron per worktree hanya memotret skenario yang disuntikkan, memakai DB uji kosong, dan bercabang dari titik yang berbeda-beda. Akibatnya pemilik tidak bisa melihat dalam satu tempat bagian mana yang sudah terpasang dan mana yang masih tertinggal. D1 dijalankan **sesudah G4b merge**.

## Bentuk
`npm run demo:semua` di `apps/desktop` membuka satu jendela Works dari `main` terbaru, berisi data contoh. Jendela dibiarkan terbuka (Ctrl+C menutupnya), dan pemilik bebas berpindah ke Sidebar, Chat, Settings, Inbox, Knowledge, Tasks, dan bagian lain.

## Isi
1. **Kode terbaru:** skrip menjalankan `npm run build` di `apps/ui` lebih dulu, supaya tidak ada build usang. Commit `main` yang dipakai dicatat di log.
2. **Data contoh:** disimpan di folder demo tetap `D:\VSCode\Works-demo-data` (`WORKS_DATA_DIR`), di luar repo dan terpisah dari DB nyata. **Folder tidak dihapus** setelah jendela ditutup (saran pemilik 2026-11-06): riwayat chat, side chat, berkas, dan data lain tetap ada, sehingga perubahan bisa dilihat lagi tanpa membuat jawaban baru. Run berikutnya memakai ulang folder itu dan hanya menambah data contoh yang belum ada (idempoten); migrasi skema dari `main` baru berlaku ke folder demo saja. `npm run demo:semua -- --reset` mengosongkan dan mengisi ulang. Sebelum mengisi, skrip menolak jalan bila `WORKS_DATA_DIR` menunjuk ke folder data aplikasi nyata. Data diisi lewat API backend, bukan SQL langsung. Isinya:
   - percakapan biasa, berbintang, diarsipkan, dan berasal dari WhatsApp/Telegram;
   - side chat bertab, chapters, dan goal;
   - berkas buatan agen (kartu Output dan Changes);
   - memori/knowledge, tasks, inbox, dan skills.
3. **Percakapan "Galeri activity":** berisi riwayat aktivitas tersimpan untuk semua keadaan G3/G4a/G4b. Bila backend belum menyimpan riwayat aktivitas dalam bentuk yang bisa dirender ulang, sesi **berhenti dan bertanya**, tanpa mengubah backend sendiri.
4. **Daftar periksa** `docs/status/demo-semua.md`: satu baris untuk setiap sub-fase dan PR 14b yang sudah merge. Kolomnya: apa yang berubah, di mana dilihat (layar dan langkah), dan "terlihat / tertinggal" yang diisi pemilik.

## Batas
- Tidak ada model palsu, jadi chat baru tidak dijawab. Pemilik boleh memasukkan kunci API sendiri di Settings jendela demo. Agen tidak memasukkan kunci apa pun.
- Aplikasi terpasang v1.9.8 dan DB nyata tidak disentuh.
- Fitur yang butuh kanal sungguhan (status koneksi WhatsApp/Telegram) cukup ditandai "butuh kanal nyata" di daftar periksa.

## Gerbang selesai
- Skrip berhasil jalan dari nol (`--reset`), lalu jalan kedua memakai ulang data tanpa duplikat.
- Jalur `WORKS_DATA_DIR` tercatat sebagai bukti DB nyata tidak tersentuh.
- Setiap baris daftar periksa punya langkah lihat.
- Ada screenshot terang dan gelap untuk tiap layar utama.
- PR dibuka, lalu sesi berhenti tanpa merge.

## Sesi
Sonnet high, satu worktree, bercabang dari `main` sesudah G4b merge.

## Pemecahan job paralel (pemilik 2026-11-06: kerja dipecah kecil dan dijalankan paralel)
Semua job bercabang dari `main` sesudah PR 281 merge. Setiap job berdiri di cabang dan PR sendiri. Job-job ini tidak menyentuh berkas yang sama.

| Job | Isi | Berkas | Model |
|---|---|---|---|
| D1a Skrip dan pengaman | `npm run demo:semua`: build `apps/ui`, folder demo tetap, `--reset`, menolak folder data nyata, jendela dibiarkan terbuka, mencatat commit | `apps/desktop/test/demo-semua.mjs` (baru), `apps/desktop/package.json` | Sonnet medium |
| D1b Data contoh | Modul pengisi data lewat API backend yang idempoten (lihat Isi butir 2–3); diekspor sebagai `seedDemo(baseUrl)` | `apps/desktop/test/demo-data.mjs` (baru) | Sonnet high |
| D1c Daftar periksa | `docs/status/demo-semua.md`: satu baris untuk setiap sub-fase dan PR 14b yang sudah merge (dari `git log` dan `docs/status/komparasi/`), dengan langkah lihatnya | `docs/status/demo-semua.md` (baru) | Haiku medium |
| U1 Galeri `--only` | Flag `--only <skenario,...>` di `galeri-aktivitas.mjs`, supaya iterasi tidak perlu memotret ulang galeri penuh | `apps/desktop/test/galeri-aktivitas.mjs` | Haiku medium |

D1a memanggil `seedDemo` dari D1b; antarmukanya ditetapkan di atas supaya keduanya bisa jalan bersamaan. Penggabungan dan uji jalan dua kali dilakukan sesudah D1a dan D1b merge (job D1d kecil). G4c berjalan paralel dengan semua job ini karena berkasnya backend dan activity.
