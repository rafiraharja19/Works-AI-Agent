# Status: Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

- Status: 38.1–38.2b2 merge (PR #1245, #1249, #1254, #1261, #1269)

- **Tahap:** 38.1 (#1245), 38.1b (#1249), 38.2a (#1254), dan 38.2b1 (#1261) sudah merge. 38.2b2 di branch `gabungan-perintah` (PR #1269): selesai dan terverifikasi; merge oleh koordinator sesudah `ci-ok` hijau. 38.2c di branch `chip-pesan-terkirim`: selesai, menunggu persetujuan gambar.
- **Rencana:** [rencana-composer-slash-chip.md](../design/rencana-composer-slash-chip.md)
- **Mockup:** [mockup-composer-slash-chip.html](../design/mockup-composer-slash-chip.html)
- **Pemeriksaan mockup:** uji interaksi jsdom 52 lulus, 0 gagal; kontras teks menu dan chip minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.

## 38.2c (chip di pesan terkirim dan baris perubahan setelan)

Tugas `task_b4a23ccf0236`, branch `chip-pesan-terkirim`. Tanpa kolom atau migrasi: skill dari `messages.context_log`, goal dari jangkar `conversation_goals.message_id`, mode dan model dari audit lewat `GET /api/conversations/{id}/setting-changes` (hanya baca; jenis, nilai, waktu).

**Verifikasi:** Vitest terfokus 312 lulus; typecheck lulus; lint 0 galat; `apps/desktop/test/38-2c-transkrip-interaksi.mjs` 36 cek lulus (1280 dan 720, terang dan gelap, Plain dan Bubble, sesudah muat ulang). Gambar: `docs/design/screenshots/transkrip-chip/`.

**Batas:**
- `/bg`, `/compact`, `/learn`, `/btw` tidak membuat gelembung pengguna, jadi tanpa chip. Perintah plugin tetap seperti sebelumnya.
- Chip goal hanya pada pesan mulai milik goal terakhir.
- Chip skill diletakkan di kemunculan utuh pertama namanya; salinan hasil edit-kirim ulang tidak membawa skill sampai dimuat ulang.
- Baris dibuat dari audit: bila audit sudah dipangkas, baris hilang tanpa galat. Perubahan sebelum pesan pertama tidak ditampilkan. Web remote tidak menampilkan baris.

## 38.2b2 (gabungan perintah dan urutan kirim): serah terima

Sesi 3 dari 3 selesai (tugas `task_515affb9cd3d`). Branch `gabungan-perintah`.

**Jalur kirim tersambung:** tiap langkah (mode, model, tugas atau pesan) mengembalikan gagal; langkah berikutnya tidak jalan, isi kolom dan chip kembali, dan toast menyebut yang sudah diterapkan. 10 berkas produksi (batas 10; `chat-landing-state.tsx` hanya tipe prop).

**Tes lama yang diubah** (aturan "mode harus sendirian" dicabut):
1. `composer-chip.test.tsx`: `/plan now` pindah dari daftar teks biasa ke harapan chip.
2. `composer-chip.test.tsx`: tes `/auto now` kini mengharapkan chip (judul ikut diganti).
3. `composer-skill-menu.test.tsx`: tes "Enter dan Tab saat semua baris redup" memakai `/learn /pd`, karena baris mode dan model kini aktif sesudah `/learn`.

**Review keamanan (`securitymaxxing:diff`):** satu temuan sedang, sudah diperbaiki dan diuji. New chat menelan kegagalan `PUT /api/work-mode/settings`, sehingga `/plan teks` bisa terkirim dengan mode terakhir (mungkin Auto). Sekarang pesan tidak dikirim; ini juga berlaku untuk mode dari pemilih mode di New chat. Full access tidak punya perintah. Tempel, jatuhkan, saran Tab, suara, draf artefak, `initialDraft`, dan `prefill` lewat `revealSettings`. Auto pertama kali dan kunci Bot sama dengan pemilih; chat Bot juga ditolak server (409). Diterima: `/auto` yang DIKETIK tanpa spasi lalu Enter sesudah menu ditutup tetap diterapkan.

**Uji mutasi:** tiap langkah kirim dirusak sebentar (22 mutasi: composer, pane, hook, store) dan semuanya membuat tes merah.

**Diperbaiki di sesi 3 (ditemukan di Electron):** perintah yang sudah menjadi chip (`/plan`, `/goal`) menampilkan "Replaces …" terhadap dirinya sendiri. Sekarang redup "Already added" seperti mockup; `/model` tetap bisa dipilih untuk mengganti model. Tes ditulis dulu dan gagal sebelum perbaikan.

**Bukti Electron** (mesin palsu, `WORKS_DATA_DIR` sementara; `apps/desktop/test/38-2b2-gabungan-interaksi.mjs <urutan|gagal|tampilan|gif> [folder]`):
- `urutan` 14 cek, 0 gagal: `PUT` mode, `PUT` model, `PUT` goal lalu stream; `skills` terkirim sebagai field; `/goal clear` hanya `DELETE`; hanya setelan; tempelan berisi `/auto` dan `/model`; New chat.
- `gagal` 20 cek, 0 gagal: mode, model, goal, dan pesan ditolak; New chat.
- `tampilan` 85 cek, 0 gagal: terang (`rgb(255, 255, 255)`) dan gelap (`rgb(10, 10, 10)`), 1280x800 dan 720x600, New chat dan chat lama.
- Skrip 38-1 lulus, 38-2a 115 cek 0 gagal, 38-2b1 285 cek 0 gagal. 38-2b1 semula 26 gagal karena harapan lama: sesudah chip `/learn`, perintah lain kini tampil (menggantikan) dan `learn` redup "Already added". Skripnya diubah (`/learn /pd`).
- Gambar dan GIF: [gabungan-perintah](../design/screenshots/gabungan-perintah/).

**Beda dari mockup:**
- Alasan redup berbunyi "Not available with /x" (mockup: "Not used with …" atau "Remove … first").
- Menu di tengah pesan hanya berisi skill.
- Galat berupa toast; mockup tidak menggambarnya.
- Chip dan baris model memakai `ProviderLogo`.
- Transkrip belum punya baris perubahan mode atau model (38.2c).
- Di New chat menu bisa membuka ke bawah dan menutup pil saran; tinggi baris 30 px (mockup 34) dan radius panel 12 (sejak 38.2b1).

**Batas yang diketahui:**
- Antrean dan "steer" menolak pesan berisi setelan dan skill (hanya teks).
- Skill yang dimatikan antara dipilih dan dikirim kembali sebagai chip atau teks biasa.
- `/goal` di New chat meminta pesan pertama dulu.
- Daftar model memakai kueri yang sama dengan pemilih model, jadi model penyedia yang dimatikan di tes masih tampil.

`rtk vitest` dari `apps/ui`, `--maxWorkers=2`; hasil JSON di `apps/ui/.vitest/json/output.json`.

### Satu toast (tugas `task_0671fd13ebb7`): serah terima, batas 3 kali compact tercapai

Pemilik menyetujui gambar PR #1269 dengan satu perubahan: langkah yang gagal sesudah ada setelan diterapkan memberi **satu** toast, sebab dulu lalu yang sudah diterapkan: `<sebab> (kode). Already applied: <daftar>. Your message was not sent.` Tanpa yang diterapkan, toast tidak berubah. Pemilih mode, pemilih model, dan menu di luar composer tidak berubah.

**Selesai (tugas `task_5c893852f43b`):** pada pohon hasil merge: Vitest `composer`, `chat-pane`, `chat-store` 269 lulus, typecheck lulus, lint 0 galat (100 peringatan), `test_repo_hygiene` 10 OK, Electron `gagal` 20 cek 0 gagal, `tampilan` 85 cek 0 gagal; gambar dan GIF diperbarui.

**Diperbaiki (tes dulu):** batas 4 jawaban berjalan sesudah setelan diterapkan masih memberi dua toast; sekarang satu.

**Catatan:** toast untuk pesan yang ditolak server tidak memuat "Your message was not sent." (sebab, lalu yang diterapkan). Layar awal Bot tidak memasang perintah mode atau model, jadi jalur "sudah diterapkan" tidak terjadi di sana.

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

## 38.2b1 (menu `/` berikon dan skill sebagai chip)

Branch `menu-berikon` (PR #1261, disetujui pemilik), sudah memuat `origin/main` `72021cd92`. **Sisa:** `ci-ok` hijau, gambar disetujui pemilik, lalu merge oleh koordinator.

**Diperbaiki di sesi 2:**
- Menu tidak lagi terpotong di New chat: membuka ke atas atau ke bawah menurut ruang, tinggi daftar dibatasi. Judul grup dan footer rata kiri (sebelumnya ikut rata tengah halaman awal).
- Enter atau Tab saat semua baris redup tidak melakukan apa-apa.
- Baris 40 px di bawah 768 px dipertahankan (target sentuh); 34 px di atasnya.
- Skrip 38-2b1: Delete menggantikan Backspace yang salah hitung; menunggu daftar skill sebelum membaca.
- Skrip 38-1: mengetik dengan tombol sungguhan. `Input.insertText` pertama ke editor yang belum pernah diisi meninggalkan caret di 0; build `main` (38.2a) berperilaku sama, ketukan tombol tidak. Belum diperbaiki di editor (mungkin juga terjadi pada pemilih emoji Windows; belum diuji).

**Kartu ramping (permintaan pemilik 2026-12-30):**
- Baris 30 px (40 px di bawah 768 px), nama 13 px, deskripsi 12 px, ikon 14 px, daftar paling tinggi 264 px.
- Lebar paling banyak 640 px, rata kiri dengan composer; composer yang lebih sempit diikuti penuh. Kecuali bila baris project menempel di bawah composer (New chat): menu selebar composer, ke atas maupun ke bawah (permintaan pemilik 2026-12-30).
- Selama menu membuka ke bawah di New chat, pil saran disembunyikan (`visibility`, tata letak tetap): kartu pendek memotongnya di tengah.
- Layar awal Bot tidak punya baris project: tetap 640 px, dan kartu pendek masih bisa memotong pil di bawahnya (di luar cakupan permintaan). Diukur: tepi kiri menu 0,8 px di dalam tepi composer (garis hairline composer), di dalam garis 2 px.
- Keterangan alasan tidak terpotong (diperiksa juga pada jendela 560 px); deskripsi yang terpotong.
- Banding sebelum dan sesudah: [banding-ramping.png](../design/screenshots/menu-berikon/banding-ramping.png).

**Hasil cek:**
- Uji mutasi (kode dirusak, tes merah, kode dipulihkan): menu tertutup setelah chip, skill tidak dobel, skill redup, `skills` di chat, `/goal`, `/bg`, antrean menolak pesan ber-skill, draf kembali saat ditolak. Pemulihan draf `/bg` semula tidak tertangkap; tes ditambah, lalu merah saat dirusak. `runGoal`/`runBackground` yang mengembalikan false di konten pane belum punya tes khusus.
- Electron: 38-1 4 dari 4; 38-2a 115 cek, 0 gagal; 38-2b1 285 cek, 0 gagal (cek ukuran baru merah dulu: 34 gagal; cek lebar New chat dan pil: 18 gagal). Vitest `composer` 164 dari 164; typecheck dan lint 0 galat.
- Gambar dan GIF: [menu-berikon](../design/screenshots/menu-berikon/).

**Beda dari mockup:**
- Radius panel 12 px (mockup 14), bayangan dan garis tepi dari design system; baris terpilih `bg-accent-soft`.
- Grup "Suggestions" (kalimat pembuka) dan "Works" tidak digambar di mockup.
- Di New chat menu bisa membuka ke bawah (mockup selalu ke atas) dan menutupi pil saran; tepi bilah "Select project" mengintip di celah 8 px.
- Baris 30 px, 40 px di bawah 768 px (mockup 34). Catatan "Replaces …" belum ada (38.2b2). Alat satuan tidak masuk menu (keputusan pemilik, rencana §5).

**Bentuk yang dikirim:** chip skill `/nama` menjadi `nama` polos di teks; nama dikirim di `skills` (tulis di isi PR).

**Batas yang diketahui (untuk isi PR):**
- Antrean dan steer hanya menerima teks: pesan ber-skill ditolak di sana dan draf tetap ada.
- Chip mode atau model meredupkan skill sampai 38.2b2. Skill sebelum perintah awal redup ("Not available before /x").
- Edit pesan terkirim (`edit_of`) tidak memutar ulang skill; perbaikan diagram setelah muat ulang kehilangan skill.
- Web remote menampilkan skill, menyembunyikan perintah lain. Menu mati saat menjawab kartu pertanyaan.
- Grup Works: Add files, Usage, Schedule a task terpasang; "New document" disembunyikan (belum ada fiturnya).
- Judul "Suggestions" untuk kalimat pembuka tidak ada di mockup.

`node_modules` worktree ini junction ke `D:/Works-AI-Agent/fase-34-19b-tampilan-asli/node_modules`; putus bila worktree itu dihapus.
