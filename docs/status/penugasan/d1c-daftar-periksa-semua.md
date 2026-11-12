# D1c: daftar periksa semua perubahan 14b yang sudah merge

- Nama sesi: `d1c-daftar-periksa-semua`
- Id sesi: `local_b1b8edd8-7020-4e41-bae5-0ae7c3ba280a`
- Dimulai: 2026-11-06T06:58:22.738Z
- Cara mulai: own_initiative
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `claude/beautiful-poitras-00b1e0`
- PR: [#284](https://github.com/rafiraharja19/Works-AI-Agent/pull/284) (MERGED)
- Aktivitas terakhir: 2026-11-06T07:03:04.656Z
- Diarsipkan: tidak

## Brief

Tugas D1c: tulis `docs/status/demo-semua.md`, daftar periksa untuk pemilik saat membuka demo hidup Works (`npm run demo:semua`, dibuat job lain). Cabang baru dari `origin/main` (`8346ffe` atau lebih baru), PR ke `main`, berhenti di PR, JANGAN merge. Hanya dokumen; jangan ubah kode.

Isi: satu baris untuk setiap sub-fase/irisan Fase 14b yang sudah merge ke `main`. Sumber: `git log --merges --first-parent origin/main` (PR #199 sampai #282), tabel urutan di `docs/design/rencana-14b.md` §3.6 dan §5, `docs/status/fase-14b.md`, `docs/status/komparasi/*.md`, `docs/design/rencana-gerbang-3-6.md`.

Kolom tabel: `Sub-fase / PR` | `Apa yang berubah` (satu kalimat) | `Di mana dilihat` (layar dan langkah klik, mis. "Sidebar → klik logo W") | `Butuh data` (data contoh yang harus ada, mis. "percakapan asal WhatsApp"; tulis "butuh kanal nyata" untuk status koneksi WhatsApp/Telegram) | `Terlihat / tertinggal` (kosong, diisi pemilik).
Kelompokkan per area: Sidebar, Chat dan composer, Activity stream, Side chat dan chapters, Session rail/Inspector (Output, Changes, dll.), Settings, Menu Electron, lainnya. PR yang hanya dokumen/CI dicantumkan singkat di bagian akhir, tanpa langkah lihat.

Di kepala dokumen: cara membuka demo (`cd apps/desktop && npm run demo:semua`; `-- --reset` untuk mengisi ulang; data di `D:\VSCode\Works-demo-data`, terpisah dari DB nyata; tanpa model palsu — chat baru tidak dijawab kecuali pemilik memasukkan kunci API sendiri).

Tulis dalam Bahasa Indonesia, kalimat pendek. Jangan menebak: bila sebuah PR tidak jelas dilihat di mana, tulis "perlu dicek" dan sebut berkas utamanya. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit. Juga daftarkan kebutuhan data dari kolom `Butuh data` sebagai daftar ringkas di akhir dokumen (dipakai job D1b pengisi data).

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI). Aplikasi terpasang pemilik masih v1.9.8, sementara main sudah 300+ commit Fase 14b di depan. Pemilik ingin satu demo hidup berisi semua perubahan yang sudah merge, plus daftar periksa untuk menandai mana yang sudah terlihat dan mana yang tertinggal. Job ini salah satu dari enam job paralel; hanya menulis dokumen. Merge hanya oleh main chat dengan izin pemilik.
