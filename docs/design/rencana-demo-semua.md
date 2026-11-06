# Rencana D1: demo hidup semua perubahan 14b (disetujui pemilik 2026-11-06)

## Context
Works terpasang masih v1.9.8, sementara `main` sudah lebih dari 300 commit di depannya. Uji Electron per worktree hanya memotret skenario yang disuntikkan, memakai DB uji kosong, dan bercabang dari titik yang berbeda-beda. Akibatnya pemilik tidak bisa melihat dalam satu tempat bagian mana yang sudah terpasang dan mana yang masih tertinggal. D1 dijalankan **sesudah G4b merge**.

## Bentuk
`npm run demo:semua` di `apps/desktop` membuka satu jendela Works dari `main` terbaru, berisi data contoh. Jendela dibiarkan terbuka (Ctrl+C menutupnya), dan pemilik bebas berpindah ke Sidebar, Chat, Settings, Inbox, Knowledge, Tasks, dan bagian lain.

## Isi
1. **Kode terbaru:** skrip menjalankan `npm run build` di `apps/ui` lebih dulu, supaya tidak ada build usang. Commit `main` yang dipakai dicatat di log.
2. **Data contoh:** disimpan di `WORKS_DATA_DIR` sementara, terpisah dari DB nyata. Data diisi lewat API backend, bukan SQL langsung. Isinya:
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
- Skrip berhasil jalan dari nol dua kali.
- Jalur `WORKS_DATA_DIR` tercatat sebagai bukti DB nyata tidak tersentuh.
- Setiap baris daftar periksa punya langkah lihat.
- Ada screenshot terang dan gelap untuk tiap layar utama.
- PR dibuka, lalu sesi berhenti tanpa merge.

## Sesi
Sonnet high, satu worktree, bercabang dari `main` sesudah G4b merge.
