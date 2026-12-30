# Status: Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

- **Tahap:** 38.1 (#1245), 38.1b (#1249), dan 38.2a (#1254) sudah merge. 38.2b1 di branch `menu-berikon`: **belum selesai**, belum ada PR (lihat serah terima di bawah). Berikutnya 38.2b2 lalu 38.2c.
- **Rencana:** [rencana-composer-slash-chip.md](../design/rencana-composer-slash-chip.md)
- **Mockup:** [mockup-composer-slash-chip.html](../design/mockup-composer-slash-chip.html)
- **Pemeriksaan mockup:** uji interaksi jsdom 52 lulus, 0 gagal; kontras teks menu dan chip minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.

## 38.1 (daftar perintah)

- `apps/ui/src/lib/composer-commands.ts`: daftar, `availableCommands`, `filterCommands`, `tokenizeComposer`, `combineCommand` (§3). Parser `parse*Command` tidak diubah.
- Kotak menu kosong hilang (§1 no. 3); path seperti `/home/x` tidak membuka menu. Menu masih hanya di awal pesan; membuka setelah spasi/chip dikerjakan 38.2.
- Web remote: semua perintah `/` dan perintah plugin kini disembunyikan dari menu (rutenya tidak ada di `remote_access.ALLOWED`); sebelumnya tampil. Mengetiknya manual tetap diperlakukan seperti sebelumnya.
- Item KB-6 ada di daftar tetapi belum tampil: penangannya dipasang di 38.2. `tokenizeComposer` dan `combineCommand` belum dipakai UI.
- Sudah ada sebelumnya, tidak diubah: baris perintah tampil `//goal` (awalan `/` + nama).
- Bukti: [38-1-menu-perintah](../design/screenshots/38-1-menu-perintah/) lewat `apps/desktop/test/38-1-menu-perintah.mjs`; baris dan tinggi menu sama sebelum dan sesudah.

## 38.1b (skill pilihan dikirim sebagai data): serah terima

Berhenti di batas 3 kali compact. Branch `skill-pilihan`, commit kode `72a71e9b3`, sudah di-push.

**Sisa pekerjaan:** kawal `ci-ok` pada SHA terakhir; merge oleh koordinator.

**Terverifikasi pada `72a71e9b3`:** `test_skill_choice` (27), `test_docs_sync`, `test_import_cycles`, `test_route_inventory`, `test_repo_hygiene`: 47 lulus, 0 gagal.

**Review keamanan (`securitymaxxing:diff`):** satu temuan rendah (Bot tanpa `use_skill` lolos) sudah diperbaiki dan diuji. Tidak ada temuan lain.

**Perilaku:**
- Logika di `services/agent/tools_skills.py` (bukan modul baru, supaya siklus impor tidak tumbuh); dokumen di `docs/skills.md` dan `docs/api-endpoints.md`.
- Nama skill tersimpan di `context_log.skills` pada pesan pemilik, tanpa migrasi. 38.2 membaca ini untuk chip.
- Tambahan token: sekitar 60 untuk kepala blok ditambah isi skill; lima skill penuh (20.000 karakter) sekitar 100.000 karakter, kira-kira 25.000 token (perkiraan, bukan hitungan tokenizer).
- Mesin CLI: isi skill disisipkan ke pesan giliran mesin.

**Batas yang diketahui:**
- Giliran yang dirutekan ke pembuatan gambar mengabaikan `skills`.
- Sesi mesin CLI menyimpan isi skill di riwayatnya sendiri.
- Berkas pendukung skill `disable-model-invocation` tidak bisa dibaca model.
- Regenerate dengan daftar skill lain tidak memperbarui catatan pesan induk.
- Skill goal dipakai oleh giliran pemilik pertama di percakapan itu.

## 38.2a (chip di editor)

- `composerChip` (`lib/composer-commands.ts`): chip hanya untuk perintah di awal pesan yang diikuti spasi; mode harus sendirian; `/btw` tidak (tanpa parser); tanpa chip saat menjawab pertanyaan, tanpa penangan, dan di web remote. Draf tetap teks.
- `composer-editor.tsx`: chip `contenteditable="false"`; hapus, panah, pilih, klik, salin, potong, seret memakai teks sumbernya.
- Untuk 38.2b: menu `/` masih terbuka setelah `/goal ` (perilaku lama, sengaja tidak diubah); mode dari menu kini menyisipkan `/plan ` (berspasi).
- Batas yang diterima: chip tanpa argumen tepat sebelum baris baru kembali jadi teks bila diketik menempel di belakangnya (nilainya memang `/goalx`).
- Radius chip 8 px (`--radius-control`), bukan 7 px mockup: tes token melarang radius piksel mentah.
- Tinggi chip 20 px (permintaan pemilik 2026-12-30, dari 24 px), ikon 13 px, huruf `--text-body`; banding di `banding-24-vs-20-2x.png`.
- Bukti: [chip-editor](../design/screenshots/chip-editor/) lewat `apps/desktop/test/38-2a-chip-interaksi.mjs` (119 cek, 0 gagal; terang dan gelap; 1280x800, 720x800, 720x600), termasuk GIF `chip-ketik-hapus.gif`. IME diuji lewat CDP, bukan IME Windows; salin, potong, tempel lewat event sintetis (clipboard pemilik tidak disentuh); seret hanya diuji di Vitest.

## 38.2b1 (menu `/` berikon dan skill sebagai chip): serah terima

Berhenti di batas 3 kali compact (2026-12-30). Branch `menu-berikon` dari `origin/main` `5d5510db7`.

**Sudah di-commit dan di-push:**
- `8f06e3ca6`: menu berkelompok dan berikon (`components/composer-slash-menu.tsx`), beberapa chip di editor, skill sebagai chip.
- `b7af04b58`: nama skill dikirim lewat `skills` di chat, `/goal`, `/bg`; penolakan server mengembalikan draf beserta chip dan menampilkan galat.

**Hasil cek pada `b7af04b58`:**
- Vitest berkas composer dan lib (31 berkas): 233 dari 233 lulus. Run sekitar 553 detik, jadi `timeout` 580 memberi exit 124 walau laporan lengkap.
- Vitest berkas terdampak lain (inbox, question-card, route chat, bot, goal bar, landing, side chat, dock): 156 lulus, 1 gagal; tes itu diperbaiki, `inbox-background` 8 dari 8 lulus.
- Typecheck exit 0; lint 0 galat, 99 peringatan; build exit 0.
- Tes baru ditulis sebelum implementasi, tetapi **tidak pernah dijalankan merah** (memori terbatas).
- `apps/desktop/test/38-2b1-menu-interaksi.mjs`: **181 cek, 30 gagal**. Cek kirim lulus (isi skill sampai ke model, teks tanpa sintaks chip, `/goal` membawa skill, penolakan memulihkan draf); tema terang dan gelap benar berganti.
- Skrip Electron 38.1 dan 38.2a belum dijalankan ulang.

**Penyebab 30 gagal:**
1. Menu terpotong di atas pada New chat (bug nyata). Atas panel -36 px (1280x800), -48 px (720x800), -148 px (720x600), batas potong 48 px. Chat lama tidak terpotong. Cek "skill redup" di 720x600 gagal karena ini juga. Batasi tinggi daftar sesuai ruang di atas komposer, atau buka ke bawah bila ruang di bawah lebih besar.
2. Baris 40 px, bukan 34 px, di lebar 720. Sebab: `apps/ui/src/styles.css` `@media (max-width: 767px)`, `[data-chat-page] button` minimal 40 px (target sentuh). **Perlu keputusan:** pertahankan 40 px di layar sempit (saran; ubah harapan tes) atau kecualikan baris menu agar 34 px seperti mockup.
3. Enter saat semua baris redup mengirim `/learn /` dan mengosongkan kolom. Perbaikan: `preventDefault` selama menu terbuka, sama dengan keydown mockup; tambah tes Vitest yang merah dulu.
4. Backspace pada chip skill (1280): kesalahan skrip tes. Cukup satu panah kiri, bukan dua, karena ada spasi di belakang chip.

**Sisa pekerjaan:** perbaiki 1 sampai 4; build ulang; jalankan Electron 38-2b1, 38-1, 38-2a satu per satu; GIF dengan ffmpeg; lihat gambar dan GIF; bandingkan dengan mockup dan tulis bedanya; `works-design.md` hanya bila ada aturan baru; typecheck, lint, Vitest; PR ke `main` sampai `ci-ok` hijau; **jangan merge** sebelum pemilik menyetujui gambar.

Jalankan: `node apps/desktop/test/38-2b1-menu-interaksi.mjs docs/design/screenshots/menu-berikon <folder-frame-GIF>`. Gambar dari run yang gagal ada di worktree tetapi sengaja tidak di-commit.

**Bentuk yang dikirim:** chip skill `/nama` menjadi `nama` polos di teks; nama dikirim di `skills` (tulis di isi PR).

**Batas yang diketahui (untuk isi PR):**
- Antrean dan steer hanya menerima teks: pesan ber-skill ditolak di sana dan draf tetap ada.
- Chip mode atau model meredupkan skill sampai 38.2b2. Skill sebelum perintah awal redup ("Not available before /x").
- Edit pesan terkirim (`edit_of`) tidak memutar ulang skill; perbaikan diagram setelah muat ulang kehilangan skill.
- Web remote menampilkan skill, menyembunyikan perintah lain. Menu mati saat menjawab kartu pertanyaan.
- Grup Works: Add files, Usage, Schedule a task terpasang; "New document" disembunyikan (belum ada fiturnya).
- Judul "Suggestions" untuk kalimat pembuka tidak ada di mockup.

`node_modules` worktree ini junction ke `D:/Works-AI-Agent/fase-34-19b-tampilan-asli/node_modules`; putus bila worktree itu dihapus.
