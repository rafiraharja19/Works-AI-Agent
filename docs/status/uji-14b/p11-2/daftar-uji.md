# 11.2 Daftar uji demo (pemilik)

Demo: `npm run demo:semua -- --reset` di `apps/desktop` (data `D:\VSCode\Works-demo-data`), dari main `4e9b167c` (sesudah PR 469).
Kolom "Lulus/Gagal" diisi pemilik. Sumber: [rencana-perbaikan-pasca-audit-14b.md](../../../design/rencana-perbaikan-pasca-audit-14b.md), [perbaikan-pasca-audit-14b.md](../../perbaikan-pasca-audit-14b.md), [p11-1k/laporan.md](../p11-1k/laporan.md), [p11-1m/laporan.md](../p11-1m/laporan.md), [p11-1o/laporan.md](../p11-1o/laporan.md).

| # | Yang diuji | Cara melihat di demo | Hasil yang diharapkan (mockup/keputusan) | Lulus/Gagal |
|---|---|---|---|---|
| R1 | Revisi 1: rail melayang dan side chat (sub-phase 5.8) | Buka satu chat. Buka dan tutup rail. Buka side chat (menu ⋯ atau `Ctrl ;`). Ulangi di lebar jendela 1280, 1488, 1712, 1920, terang dan gelap | Kartu rail mengambang 258px di kanan tanpa latar/garis kiri. Kolom chat bergeser mulus, jawaban maks 620px di tengah. Side chat melebar 380px dan tidak menimpa rail. Tidak crash di 1488–1712 (#185) | |
| R2 | Revisi 2: toolbar chat (5.6) | Lihat toolbar atas halaman chat. Klik Globe, Folder, Terminal, ⋯, toggle rail | Tidak ada tombol Side chat luar dan tidak ada tombol sidebar kiri judul. Kiri: judul + badge Mode. Kanan: Globe, Folder, Terminal, ⋯, toggle rail. Folder/Terminal nonaktif bila tanpa folder kerja | |
| R3 | Revisi 3: chip lanjutan dan Reading mode dihapus (2.1, 2.2) | Selesaikan giliran chat. Lihat bawah jawaban dan menu ⋯ | Tidak ada chip lanjutan (statis maupun topik LLM). Tidak ada tombol/menu Reading mode | |
| R4 | Revisi 4 (2.1): sumber hanya menyebut "Revisi 3, 4" pada judul 2.1 | Lihat judul 2.1 di rencana | perlu konfirmasi pemilik: apa isi Revisi 4 selain penghapusan chip/Reading mode | |
| R5 | Revisi 5: ikon ↵ composer dihapus (2.3) | Lihat composer utama dan side chat | Tidak ada ikon ↵ di dalam kolom input | |
| R6 | Revisi 6: Mode (2.4) | Lihat kartu Environment. Ganti mode di composer | Tidak ada baris Mode di Environment. Mode tampil sebagai badge di toolbar dan di composer, berubah langsung di semua tempat | |
| R7 | Revisi 7: sidebar lipat ke rail (5.1) | Klik tombol lipat sidebar. Tekan `Ctrl+\` berulang | Sidebar penuh ↔ rail 56px (ikon, badge di pojok), lebar beranimasi, kolom chat tidak melompat. `Ctrl+\` bersiklus expanded → rail → hidden. Catatan: sidebar penuh kini 280px (lihat U6) | |
| R8 | Revisi 8: ruang kosong di bawah jawaban terakhir (2.5) | Kirim pesan, tunggu jawaban selesai, gulir ke bawah | Tidak ada ruang kosong berlebih di bawah jawaban terakhir. Tidak ada lompatan scroll saat jawaban selesai | |
| R9 | Revisi 9: kartu Files (6.4) | Buka kartu Files di rail | Baris 24px: ikon tipe 14px, nama ber-ellipsis, ukuran di kanan. Tanpa tile lama. Klik baris = buka/preview, klik kanan = menu | |
| R10 | Revisi 10: filter kanal (5.4) | Lihat bilah filter kanal di sidebar. Ganti filter | Satu baris tanpa wrap, label ellipsis bila sempit. Filter berfungsi | |
| R11 | Revisi 11: baris riwayat terpilih dan titik status (5.5) | Pilih satu riwayat. Lihat percakapan generating/waiting/unread | Terpilih: latar rata, tanpa bilah/aksen. Titik 8px di kanan judul: generating biru, waiting oranye (tanpa kedip), unread abu | |
| T1 | Temuan pemilik: Context rencana butir 1, "banyak fitur mockup belum terpasang" | Bandingkan Works dengan `docs/design/mockup-14b.html` (12 seksi) | Sesuai mockup, kecuali beda tersisa yang tercatat di bagian lain daftar ini | |
| T2 | Temuan pemilik: Context butir 2, kartu pertanyaan dan izin terlalu besar, tanpa separator, hierarki kurang | Picu kartu pertanyaan (Choice/Confirm) dan kartu izin di chat dan Inbox | Kartu ringkas dengan separator, header Approval 13px abu-abu, "Allow for this chat", kode seperti editor (0.2, 7.2, 7.3) | |
| T3 | Temuan pemilik: Context butir 3, "PR dan rencana di luar Plan belum dikerjakan" | Periksa PR 208, 211, 42, 21.7, 20.3, 127 di tabel status | Semua sub-phase terkait berstatus ☑ di tabel | |
| T4 | Temuan pemilik ke-4 | - | perlu konfirmasi pemilik: sumber hanya memuat 3 butir temuan (Context), jumlah "4" tidak dirinci | |
| U1 | Settings › Diagnostics dan Developer: kartu tambahan di Works (T2/T3 11.1k) | Buka Settings › Diagnostics dan Developer | Keputusan 2026-11-13: pertahankan; mockup sudah ditambah (11.1n, PR 466). Cocokkan dengan mockup | |
| U2 | Inbox: judul kartu pertanyaan/skill (N3) dan "Add to job permissions" | Buka Inbox | Judul "Chat is waiting for you: …" dan "Supervisor suggests a new skill: …" (11.1m). Judul izin job, "MCP server" vs "New tool waiting", dan tombol "Add to job permissions" tidak diubah (seed job tanpa amplop): perlu konfirmasi pemilik | |
| U3 | Sidebar: warna label nav (SB5) dan rail: baris folder/Git di Environment tertutup (SB3) | Lihat sidebar. Buka kartu Environment di rail | Label nav hitam, ikon abu (ikut `sidebar-kanal`). Nama folder tidak terpotong jadi "d…". Kartu Environment tertutup bawaan, isi muncul saat dibuka | |
| U4 | Rail: ringkasan model Environment dan kartu Changes/Background tasks (SR4) | Lihat rail pada chat dengan perubahan berkas dan tugas latar | Header Environment memuat ringkasan model. Kartu Changes dan Background tasks tampil bila ada data (seed gerbang tanpa data) | |
| U5 | Settings: toast "Saved" (T1) dan latar modal (ST6) | Ubah satu pengaturan di Settings. Buka modal Settings | Toast pil di bawah-tengah dengan ikon centang. Modal dan kartu berlatar putih (gelap = latar), bukan abu | |
| U6 | Keputusan sengaja, konfirmasi ulang: sidebar 280px (mencabut 240) | Lihat lebar sidebar | 280px | |
| U7 | Keputusan sengaja: lencana mode "Manual" (bukan "Ask") | Lihat badge mode | "Manual" | |
| U8 | Keputusan sengaja: "Approve and run" primer hitam | Picu kartu izin | Tombol primer hitam | |
| U9 | Keputusan sengaja: diff chat dalam kartu "Edited 1 file" (K3) | Lihat giliran dengan edit berkas | Diff berada di dalam kartu "Edited 1 file" | |
| U10 | Keputusan sengaja: baris ringkas saat stream, grup+kartu sesudah selesai | Kirim pesan yang memakai tool, amati sebelum dan sesudah selesai | Baris ringkas saat stream, lalu grup dan kartu | |
| U11 | Keputusan sengaja: tombol tutup sidebar + "Ctrl K" | Lihat header sidebar | Tombol tutup dan petunjuk "Ctrl K" | |
| U12 | Keputusan sengaja: rail ikut `sources` (kartu tertutup) padahal mockup `side-chat` membuka Environment | Buka rail | Kartu tertutup. Konfirmasi: pertahankan atau buka Environment | |
| U13 | Keputusan sengaja: "Not now" Inbox hanya lokal (localStorage) | Klik "Not now" di item Inbox, muat ulang | Hanya tersimpan lokal di perangkat ini | |
| M1 | Kartu Browser activity (`browser-kontrol`, `browser-jejak-kosong`) dan "Moved turn" (`bg-b2-sesudah`) | Jalankan tugas browser, pindahkan giliran ke latar | Kartu dan "Moved turn" tampil sesuai mockup (tidak bisa difoto gerbang) | |
| M2 | Strip "Reconnecting…" dan transisi stream → selesai | Putus koneksi backend sebentar saat stream | Strip "Reconnecting…" muncul. Transisi stream → selesai halus | |
| M3 | Explain: hover/klik catatan | Hover dan klik catatan Explain pada jawaban | Perilaku sesuai mockup | |
| M4 | Resize jendela hidup dan DPI berbeda (crash #185) | Seret ubah lebar jendela 1200–1900px, ubah skala DPI Windows | Tanpa crash, tata letak mulus | |
| M5 | Footer "Changed N files · View changes · Roll back" dan tag "Revision N" | Giliran nyata yang mengubah berkas | Footer dan tag tampil. Catatan: backend tanpa nomor revisi (7.6c): perlu konfirmasi pemilik apakah "Revision N" masih diharapkan | |
| M6 | Artefak stream tiruan gerbang (kartu izin redup, item menu nonaktif pada `run`/`wait`/`rec`/`bg-b1-menu`) | Pakai fitur sungguhan, bukan foto gerbang | Kartu izin dan menu normal (tidak redup/nonaktif) | |
| M7 | Toast `notif-tersimpan` dan popover tema kode di jendela nyata | Ubah pengaturan Notifications. Buka popover tema kode | Sesuai mockup, panel putih | |
| P1 | 11.1m (PR 467): beda kecil T1, T5, ST6, SB5, SR4, N3, SB3 | Lihat U2–U5 | Lihat baris U2–U5 | |
| P2 | 11.1n (PR 466): mockup Settings kartu tambahan Diagnostics/Developer | Settings › Diagnostics, Developer. Bandingkan dengan mockup | Mockup memuat kartu Backend status, Capabilities, MCP server, Tools. Info build `v1.9.8` | |
| P3 | 11.1o (PR 469): token MCP 4 karakter akhir | Settings › Developer: nyalakan Developer mode, Create token | Baris Token `••••••••` + 4 karakter terakhir token baru. Tanpa token: `••••••••` | |
