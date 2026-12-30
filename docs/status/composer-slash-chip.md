# Status: Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

- **Tahap:** 38.1 (#1245), 38.1b (#1249), 38.2a (#1254), dan 38.2b1 (#1261) sudah merge. 38.2b2 di branch `gabungan-perintah`: **belum selesai, jangan di-PR** (lihat serah terima di bawah). Berikutnya 38.2c.
- **Rencana:** [rencana-composer-slash-chip.md](../design/rencana-composer-slash-chip.md)
- **Mockup:** [mockup-composer-slash-chip.html](../design/mockup-composer-slash-chip.html)
- **Pemeriksaan mockup:** uji interaksi jsdom 52 lulus, 0 gagal; kontras teks menu dan chip minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.

## 38.2b2 (gabungan perintah dan urutan kirim): serah terima

Berhenti di batas 3 kali compact (tugas `task_887448ffbc7c`). Branch `gabungan-perintah` dari `origin/main` `33e13b02f`.

**Commit:** `9be912e6a` tes merah (`composer-combine.test.tsx`, `chat-store-background.test.ts`); commit WIP sesudahnya berisi produksi yang sudah ditulis.

**Sudah ditulis (6 berkas produksi):** `composer-commands.ts` (tabel gabungan, `splitSettings`, `revealSettings`, `composerChips`, `menuItems`, `applyCommand`, `modelItems`, `emptyArg`), `composer-editor.tsx` (tempel, placeholder argumen, logo di chip), `composer-slash-menu.tsx` (daftar model, "Replaces"), `chat-mode-picker.tsx` (`AutoModeConfirm`), `chat-composer.tsx` (urutan kirim, pemulihan, konfirmasi Auto, kunci Bot, antrean), `styles.css`.

**WIP tidak aman dipakai:** pane belum mengembalikan `false` saat gagal, jadi composer menganggap gagal = berhasil. `/model` di New chat masih galat, tetapi pesannya tetap terkirim.

**Sisa produksi (3 berkas, total 9, batas 10):**

1. `lib/chat-store.ts`: opsi `applied?: string` di `sendChatMessage`, diteruskan ke loop kirim. Catat `gotFrame`. Bila gagal (galat apa pun, bukan abort), `applied` ada, dan belum ada frame: batalkan seperti `rollbackRejectedUpload`, pesan `<galat bertipe atau "Your message was not sent."> Already applied: <applied>.` Bila `ensureConversation` gagal dan `applied` ada: isi `prefill` dengan `draft` dan beri tahu.
2. `lib/use-works-chat.ts` `send`: `skills: skills?.names.length ? skills.names : undefined`, teruskan `applied: skills?.applied`.
3. `components/chat-pane-content.tsx`: `runModel`, `runMode`, `runLearn`, `runCompact` mengembalikan `false` saat gagal (juga tipe prop `onModel`/`onMode`/`onLearn`/`onCompact`). New chat: `runModel` memilih dari `GET /api/models` lalu `setRuntimePendingModel` (atau `setPendingModel` tanpa `runtimeKey`); `runMode` memakai `setRuntimePendingMode(runtimeKey)`, selain itu `setLastMode`. `runMode` menu header dibiarkan.

**Tes:**
- Sebelum implementasi: 30 gagal, 12 lulus. Sesudah implementasi **belum dijalankan**; lint belum; typecheck 1 galat yang diharapkan (`applied` belum ada di opsi `sendChatMessage`).
- Usang karena aturan "mode harus sendirian" dicabut: `composer-chip.test.tsx` (`/plan now` di daftar teks biasa; tes `/auto now`). Periksa harapan redup mode/model di `composer-skill-menu.test.tsx`.
- `rtk vitest` dari `apps/ui`, `--maxWorkers=2`; hasil JSON di `apps/ui/.vitest/json/output.json`.

**Sisa bukti:** skrip Electron mesin palsu (urutan HTTP, kegagalan model dan pesan, New chat dan chat lama, terang/gelap, 1280x800 dan 720x600), gambar dan GIF di `docs/design/screenshots/gabungan-perintah/`, `securitymaxxing:diff` butir 5 (tempel, suara, draf, Tab, konfirmasi Auto, kunci Bot), rencana dan `works-design.md`, PR, `ci-ok`. Jangan merge.

**Beda dari mockup (sejauh kode):** alasan redup "Not available with /x"; menu di tengah pesan hanya skill; galat berupa toast (mockup tidak menggambarnya); chip model memakai `ProviderLogo`.

**Usul pemecahan:** sesi 1 = tiga berkas sisa, tes hijau, typecheck, lint, `securitymaxxing:diff`; sesi 2 = Electron, gambar, dokumen, PR.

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
