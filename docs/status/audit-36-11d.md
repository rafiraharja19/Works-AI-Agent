# Audit penutup sidebar (36.11d)

Basis: `origin/main` `7c037457f`. Hanya baca: tidak ada kode yang diubah. Tes dan skrip Electron sementara dihapus setelah dipakai.

## Ringkasan

Tidak ada temuan tingkat tinggi. Tidak ada kombinasi pilihan yang membuat halaman, Team, atau Settings tak bisa dibuka. Dua temuan sedang menyangkut "permintaan izin selalu terlihat" dan Undo; sisanya rendah.

| # | Tingkat | Temuan |
|---|---|---|
| F1 | Sedang (keputusan pemilik) | "Show counts" mati menghilangkan angka menunggu di Inbox |
| F2 | Sedang | Batas 5/20 chat membuang chat yang menunggu izin dari Recents |
| F3 | Sedang | Undo di Settings › Sidebar membatalkan juga perubahan sesudahnya |
| F4 | Rendah | Tombol Resources tidak terdaftar sebagai item sidebar |
| F5 | Rendah | Memunculkan bagian lagi dari More tanpa toast, Undo, atau pengumuman |
| F6 | Rendah | Data dari versi lebih baru dibaca sebagai bawaan lalu ditimpa |
| F7 | Rendah | Memindah dengan seret tidak diumumkan ke pembaca layar |

## Penutupan (2026-12-26, cabang `fase-36-11-temuan`)

| # | Status |
|---|---|
| F1 | Ditutup, keputusan pemilik: angka Inbox tetap mengikuti "Show counts" (SB-14). Kode tidak diubah |
| F2 | Diperbaiki: chat `awaiting_input` di luar batas 5/20 |
| F3 | Diperbaiki: Undo membaca ulang tata letak dan hanya memulihkan kunci yang diubah aksi itu |
| F4 | Selesai lewat permintaan baru pemilik (SB-15): Usage dan Resources di menu ⋯ bila ada item tersembunyi. Resources tetap bukan item yang bisa disembunyikan atau dipindah |
| F5 | Diperbaiki: toast "… shown again" dengan Undo |
| F6 | Dicatat saja |
| F7 | Diperbaiki: posisi baru diumumkan sesudah diseret |

Bukti: tes Vitest tiap butir, `apps/desktop/test/36-11-temuan-sidebar-interaksi.mjs`, `docs/design/screenshots/36-11-temuan/`. Bagian di bawah adalah laporan asli.

## Temuan

### F1. "Show counts" mati menghilangkan angka Inbox (sedang)
- Tempat: `apps/ui/src/components/app-sidebar.tsx:287`.
- Ulang: matikan "Show counts", sembunyikan Teams dan Recents, lalu biarkan satu permintaan izin menunggu. Baris Inbox (penuh dan ikon) tidak punya label "1 waiting"; dengan "Show counts" hidup, label itu ada di kedua bentuk (tes jsdom, `pending=1`).
- Akibat: baris Inbox yang menunggu tampak sama dengan yang kosong. Yang tersisa hanya pemberitahuan sesaat.
- Catatan: perilaku ini sama dengan mockup (angka Inbox juga hilang), tetapi bertentangan dengan syarat audit bahwa permintaan yang menunggu selalu terlihat.
- Usul terkecil: angka Inbox tetap tampil walau `counts` mati (kecualikan `inbox` di baris 287).

### F2. Batas jumlah chat membuang chat yang menunggu (sedang)
- Tempat: `apps/ui/src/lib/sidebar-layout.ts:150-157`.
- Ulang: "Latest 5"; lima chat lebih baru, satu chat lebih lama berstatus `awaiting_input`. `arrangeRecents` hanya mengembalikan lima yang baru.
- Akibat: kartu izin chat itu tidak terlihat di Recents. Masih terhitung di Inbox dan pada tanda Team (dibaca dari kode), kecuali F1 berlaku.
- Usul terkecil: baris `ai_status === "awaiting_input"` dikecualikan dari batas, seperti yang berbintang.

### F3. Undo di Settings memulihkan seluruh keadaan lama (sedang)
- Tempat: `apps/ui/src/components/settings/sidebar-section.tsx:52-55`.
- Ulang: pilih preset Compact, ubah satu hal lain (tes: `chatGroup: "none"`, seperti dari jendela lain), lalu klik Undo pada toast Compact. `chatGroup` ikut hilang.
- Akibat: perubahan sesudahnya, termasuk dari jendela lain, hilang diam-diam. Undo dari menu klik kanan sudah benar (hanya memulihkan item yang disembunyikan).
- Usul terkecil: saat Undo, baca ulang tata letak dan pulihkan hanya kunci yang diubah aksi itu.

### F4. Tombol Resources di luar daftar item (rendah)
- Tempat: `apps/ui/src/components/app-sidebar.tsx:398`; rencana §4 dan SB-2.
- Ulang: buka Settings › Sidebar. Tombol Resources (36.10c, #1152) tidak bisa disembunyikan atau dipindah, dan tidak tercatat sebagai selisih di `docs/status/fase-36-10c-panel.md`.
- Usul terkecil: catat selisihnya, atau daftarkan pada irisan lanjutan.

### F5. Bagian dimunculkan lagi tanpa umpan balik (rendah)
- Tempat: `apps/ui/src/components/app-sidebar.tsx:253-260`, `apps/ui/src/lib/sidebar-layout.ts:195-199`.
- Ulang: sembunyikan Teams, lalu pilih Teams di menu More. Mockup `mockup-sidebar-kustom.html` menampilkan toast "… shown again" dengan Undo; aplikasi tidak menampilkan apa pun. Selisih ini belum tercatat.
- Usul terkecil: panggil `notify.undo` yang sama dengan jalur sembunyikan.

### F6. Data versi lebih baru ditimpa (rendah)
- Tempat: `apps/ui/src/lib/sidebar-layout.ts:61` dan `:186-193`.
- Ulang: simpan `{"version":2,...,"vis":{"tasks":"hide"}}`, muat, lalu simpan sekali. Hasilnya `version: 1` dengan `vis: {}`.
- Akibat: hanya terjadi bila aplikasi diturunkan versinya. Sesuai rencana §3 (data tak dikenal diabaikan); dicatat saja.
- Usul terkecil: tidak perlu sampai ada versi 2.

### F7. Seret tidak diumumkan (rendah)
- Tempat: `apps/ui/src/components/sidebar-arrange.tsx:62` (bandingkan `:80`).
- Ulang: seret satu baris ke posisi lain; tidak ada `role="status"`. Move up/Move down di menu mengumumkan posisi baru.
- Usul terkecil: `setAnnounce` yang sama sesudah `move`.

## Dicoba dan tahan

| Yang dicoba | Cara | Hasil |
|---|---|---|
| Semua 288 kombinasi tampil/sembunyi, penuh dan ikon (576 render; tiga urutan, logo dan Settings bergiliran) | jsdom | 0 item tak terjangkau (baris atau More); Settings selalu ada bila diizinkan. Recents di bentuk ikon tidak dihitung (perilaku lama) |
| Semua tampil, semua tersembunyi, bagian di atas; baris 40; 1280x800 dan 1280x600 (penuh, ikon), 720x800 dan 720x600 (overlay) | Electron nyata, data sementara | Semua baris, More, dan Settings bisa diklik; tanpa gulir mendatar; tanpa galat konsol |
| Data rusak, bukan objek, id asing, `__proto__`, `new`/`inbox` disembunyikan paksa | jsdom | Sidebar tidak pernah kosong; New chat dan Inbox tidak bisa disembunyikan |
| Semua pasangan pindah urutan | jsdom | Tidak ada item ganda atau hilang; mendarat di posisi sasaran |
| Team sepi disembunyikan, tetapi punya bot "needs you", pertanyaan, atau persetujuan | baca kode (`cross-team-signals.ts`, `team-list.tsx:303-315`) | Team tetap tampil |
| Dua jendela | baca kode (event `storage`, `useSidebarLayout`) | Jendela lain mengikuti; penulis terakhir menang. Pengecualian: F3 |
| Keyboard | baca kode dan tes yang ada | Shift+F10/tombol Menu membuka menu; Move up/down diumumkan; Settings punya urutan lewat keyboard |
| Tampilan bawaan vs sebelum 36.11 | baca kode (`730e6bfcd^`) | Baris dan bagian sama; beda hanya kaki (Resources, More) dan tinggi minimum Recents yang sudah tercatat |
| Kinerja: 30 Team, 200 baris chat, sekali ukur di jsdom | jsdom | Render 739 ms (2304 simpul DOM), render ulang saat tata letak berubah 148 ms, susun 100 kali 18 ms. Sidebar asli hanya memuat 30 chat |

## Catatan (bukan temuan 36.11)

- Sidebar tersembunyi di jendela lebar tidak punya tombol untuk memunculkannya dan tidak punya tanda menunggu. Jalan kembali: Ctrl+B (tertulis di pratinjau Settings) atau Ctrl+, untuk Settings. Sejak 36.11b keadaan ini juga bisa dipilih dengan tetikus di Settings, jadi layak dipertimbangkan pemilik.
- Pratinjau Settings memakai data contoh tetap dan tidak meniru bagian yang dilipat, tombol "New team", atau judul "Unpinned".

## Tidak diperiksa

- Pembaca layar nyata (NVDA/Narrator), seret dengan tetikus nyata, dan dua jendela Electron nyata bersamaan.
- Tema gelap dan perbandingan piksel dengan mockup (sudah dicakup uji 36.11a–c; tidak diulang).
- Kinerja di Electron nyata dan di mesin lambat.
- Jendela lebih pendek dari 600 px.
- Akses remote (`showSettings` mati) di Electron; hanya jsdom.
