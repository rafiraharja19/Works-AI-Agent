# L9.3 Uji manual Electron: daftar gabungan (tahap A)

- Status: selesai (sebelumnya: tahap B selesai; triase L9.3b: dari 43 gagal, 41 lulus setelah skrip diperbarui/dijalankan ulang, 1 cek tersisa = cacat C1, 1 usang tidak diperbarui ([keputusan-l8/l9-3b.md](keputusan-l8/l9-3b.md)); uji tangan (H) ditunda ke pemilik.; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-16 (sesi l9-3-uji-manual, Sonnet 5.5)
- Branch: `fase-14b-l9-3-uji-manual` (base `origin/fase-14b-l8-integrasi` @ 3c961b9a)
- Rencana: [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md) §L9.3; sumber butir "uji manual Electron" tiap sub-fase: [rencana-14b.md](../design/rencana-14b.md) §3.2 butir 5
- Langkah berikutnya: tahap B (merge base, jalankan per kelompok kecil, Electron maks 2 jendela, `WORKS_DATA_DIR` ke Temp, bukti ke `docs/status/komparasi/bukti/l9-3/`)

## Cara membaca
- **U** = skrip Electron nyata via CDP (`apps/desktop/test/*.mjs`, jalankan `node test/<berkas>`). Tiap sub-phase sudah menulis langkahnya di docblock (baris asal); kolom Langkah memuat kalimat pertamanya. Keadaan: T+G = skrip menguji terang dan gelap; angka = lebar px yang disebut skrip; "skala" = skrip menyentuh skala/zoom. Seluruh daftar dikumpulkan dari berkas skrip, jadi uji yang hanya ada di deskripsi PR lama tercakup lewat baris H.
- **H** = uji tangan atau di luar skrip (pemilik, layar fisik, akun kanal).
- **Sapuan L9.2**: bila terisi, skenario itu sudah dicakup `ui-sweep --scope all` (bukti di `docs/status/komparasi/bukti/`); cukup rujuk. Skrip tetap dijalankan hanya bila memuat interaksi di luar sapuan; tahap B memutuskan per baris. `—` = tidak ada padanan.
- Kolom **Hasil** kosong; diisi di tahap B: LULUS / GAGAL (+tautan) / TINDAK LANJUT. Area baris diklasifikasi dari nama berkas dan boleh dikoreksi di tahap B.

## Ringkasan jumlah

| Area | Skrip (U) | Tangan (H) |
|---|---|---|
| Shell/sidebar | 24 | 1 |
| Chat | 39 | 10 |
| Composer | 3 | 1 |
| Dock/pane | 13 | 1 |
| Settings | 33 | 2 |
| Files | 5 | 0 |
| Tasks | 4 | 0 |
| Activity | 9 | 0 |
| Desktop/tray/menu/update | 9 | 6 |
| **Total** | **139** | **21** |

## 1. Shell/sidebar (24 skrip, 1 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U1-01 | apps/desktop/test/g1-sidebar-interaksi.mjs:2 | Uji interaksi G1 (N14b-24 sidebar sesuai mockup, N14b-25 ikon kanal, N14b-36 panah scrollbar) di Electron nyata lewat CDP. | T+G; 1280/900; skala | — | LULUS (28/28 OK) |
| U1-02 | apps/desktop/test/l4-1-landing-interaksi.mjs:2 | Uji landing L4.1 di Electron nyata lewat CDP (data seed SEMENTARA): terang/gelap x motion normal/reduced. | T+G; 900 | — | LULUS (12/12 lulus) |
| U1-03 | apps/desktop/test/l4-2-setup-banner-interaksi.mjs:2 | Uji 14b-L L4.2 di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS (10/10 lulus) |
| U1-04 | apps/desktop/test/l4-3-pair-kosong-interaksi.mjs:2 | Uji #/pair kosong (L4.3) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1100x760. | T+G; 900 | — | LULUS (6/6 lulus) |
| U1-05 | apps/desktop/test/l6-1-notfound-interaksi.mjs:2 | Uji 14b-L L6.1 di Electron nyata lewat CDP, terang dan gelap, 1280: rute acak -> NotFound (tombol Go to Chat kembali ke chat); | T+G; 1280 | — | LULUS (16/16 lulus) |
| U1-06 | apps/desktop/test/l6-2-skeleton-interaksi.mjs:2 | Uji interaksi L6.2 di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA (bukan DB nyata). | T+G; 1280 | — | LULUS (18/18 lulus) |
| U1-07 | apps/desktop/test/l7-2-motion-interaksi.mjs:2 | Uji interaksi L7.2 (sapuan motion: token durasi/kurva, reduced motion) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA. | T+G; 1280 | reduced-motion:* | LULUS (8/8 lulus) |
| U1-08 | apps/desktop/test/l8-3-tautan-interaksi.mjs:2 | L8.3: ukur kontras tautan markdown chat dari warna yang dirender di Electron nyata (terang + gelap, 1280). | T+G; 1280/900 | kontras-render:* | LULUS |
| U1-09 | apps/desktop/test/p11-2h-sidebar-no-drag-interaksi.mjs:2 | Uji 11.2h: tombol lipat sidebar harus bisa diklik MOUSE NYATA. Tes lama memakai .click()/CDP yang melewati hit-test OS, sehingga wilayah | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-10 | apps/desktop/test/p11-2w-favicon-interaksi.mjs:2 | Uji 11.2w (favicon kartu Sources lewat backend lokal) di Electron nyata dengan JARINGAN NYATA lewat CDP, terang dan gelap. | T+G; 900/1280 | — | LULUS (12/12 lolos) |
| U1-11 | apps/desktop/test/p2-5-scroll-sidebar-interaksi.mjs:2 | Uji interaksi 2.5 (scroll jawaban terakhir) dan 2.6 (lebar sidebar 280) di Electron nyata lewat CDP, terang dan gelap. | T+G; 900/1280/1488/1712 | — | LULUS (30/30 lulus) |
| U1-12 | apps/desktop/test/p4-1-token-interaksi.mjs:2 | Uji interaksi 4.1 (token global) di Electron nyata lewat CDP, terang dan gelap: cincin fokus hanya keyboard, tombol mengecil saat ditekan, | T+G; 900; skala | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-13 | apps/desktop/test/p4-2-icon-button-interaksi.mjs:2 | Uji interaksi 4.2 (IconButton) di Electron nyata lewat CDP, terang dan gelap: ukuran/radius/warna tombol ikon halaman chat, hover, pressed. | T+G; 900 | — | LULUS (6/6 lulus) |
| U1-14 | apps/desktop/test/p4-6-kartu-rail-interaksi.mjs:2 | Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar, | T+G; 900/1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-15 | apps/desktop/test/p5-1-wadah-sidebar-interaksi.mjs:2 | Uji interaksi 5.1 (wadah sidebar dan rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar, | T+G; 900/1280/1712 | — | LULUS (56/56 lulus) |
| U1-16 | apps/desktop/test/p5-2-baris-nav-interaksi.mjs:2 | Uji 5.2 (baris nav sidebar) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712: tinggi baris 34 px, aktif tidak tebal, | T+G; 1280/1712/900 | — | LULUS (20/20 lulus) |
| U1-17 | apps/desktop/test/p5-3-recents-interaksi.mjs:2 | Uji 5.3 (Recents dan grup) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712: label "Recents" 12px, judul kanal 12px | T+G; 1280/1712/900 | — | LULUS (24/24 lulus) |
| U1-18 | apps/desktop/test/p5-4-filter-interaksi.mjs:2 | Uji 5.4 (filter kanal) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712, plus sidebar sempit (label satu baris). | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-19 | apps/desktop/test/p5-5-riwayat-interaksi.mjs:2 | Uji 5.5 (baris riwayat terpilih dan titik status) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712: | T+G; 1280/1712/900 | — | LULUS (20/20 lulus) |
| U1-20 | apps/desktop/test/p5-6-toolbar-chat-interaksi.mjs:2 | Uji interaksi 5.6 (toolbar chat) di Electron nyata lewat CDP, terang dan gelap: urutan tombol, badge Mode, Globe (toast berkode), | T+G; 900/1280/1712 | — | LULUS (48/48 lulus) |
| U1-21 | apps/desktop/test/p5-7-menu-lainnya-interaksi.mjs:2 | Uji interaksi 5.7 (isi menu ⋯) di Electron nyata lewat CDP, terang dan gelap: urutan tombol, badge Mode, Globe (toast berkode), | T+G; 900/1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-22 | apps/desktop/test/p5-7c-bg-giliran-interaksi.mjs:2 | Uji Electron 5.7c S4: item "Run in background" (menu ⋯) + kartu "Moved turn". Giliran lambat dari provider palsu lokal (tanpa API nyata). | T+G; 1280/900 | — | LULUS (24/24 OK) |
| U1-23 | apps/desktop/test/r8-toolbar-rail-interaksi.mjs:2 | Uji interaksi R8 (N14b-67 toolbar, N14b-27 batas kartu, N14b-60 kartu Output) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEM | T+G; 1280/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U1-24 | apps/desktop/test/switch-interaksi.mjs:2 | Uji interaksi Switch (14b.17e) di Electron nyata lewat CDP, terang dan gelap, skala 100%/125% dan zoom 150% (viewport 853×533 pada DPR ×1,5). Data see | T+G; 900/1280; skala | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| H1-01 | docs/design/rencana-14b.md:409 | Lebar 600-1000 px (overlay ±900 px dan fokusnya), tinggi header sejajar, tiga keadaan sidebar, grup kanal, modal Search | T+G bila berlaku | L9.2 (g1-sidebar-interaksi + sapuan lebar) | BELUM DIUJI (tangan/pemilik; lihat catatan) |

## 2. Chat (39 skrip, 10 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U2-01 | apps/desktop/test/adopsi-17c-interaksi.mjs:2 | Uji interaksi 14b.17c di Electron nyata lewat CDP: kontrol Works di Knowledge (Memory, Skills) dan Tasks (Scheduled, Reminders) | T+G; 900/1280; skala | — | 1 cek gagal setelah triase: C1 popover kalender terpotong zoom 150% — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-02 | apps/desktop/test/audit-14b-a-hover.mjs:2 | Audit retroaktif 14b kelompok A (qf, 10a, S2-7, 10a-R, 10e): pengukuran + tangkapan layar Electron nyata, terang dan gelap, 1280x800. | T+G; 900/1280 | — | LULUS |
| U2-03 | apps/desktop/test/audit-14b-a-side.mjs:2 | Audit retroaktif 14b kelompok A (qf, 10a, S2-7, 10a-R, 10e): pengukuran + tangkapan layar Electron nyata, terang dan gelap, 1280x800. | T+G; 900/1280 | — | LULUS |
| U2-04 | apps/desktop/test/audit-14b-a.mjs:2 | Audit retroaktif 14b kelompok A (qf, 10a, S2-7, 10a-R, 10e): pengukuran + tangkapan layar Electron nyata, terang dan gelap, 1280x800. | T+G; 900/1280 | — | LULUS |
| U2-05 | apps/desktop/test/chat-16-lanjut-interaksi.mjs:2 | Uji interaksi 14b.16 lanjut (N14b-30..34) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA. | T+G; 1280/900 | — | LULUS (20/20 OK) |
| U2-06 | apps/desktop/test/explain-latar-interaksi.mjs:2 | Uji interaksi R11 di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak). | T+G; 1280/900 | — | LULUS (19/19 lulus) |
| U2-07 | apps/desktop/test/kontrol-17b-interaksi.mjs:2 | Uji interaksi kontrol Works di pane Settings (14b.17b) di Electron nyata lewat CDP: terang+gelap, skala 100/125% dan zoom 150%. | T+G; 900/1280; skala | kontrol-seragam:* | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-08 | apps/desktop/test/kontrol-chat-interaksi.mjs:2 | Uji interaksi kontrol chat (14b.17d) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata). | T+G; 900/1280 | kontrol-seragam:* | LULUS (40/40 lulus); lulus saat diulang sendiri |
| U2-09 | apps/desktop/test/l4-8-catalog-ringkas-interaksi.mjs:2 | Uji 14b-L L4.8 di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS (16/16 lulus) |
| U2-10 | apps/desktop/test/l5-4-menu-side-chat-interaksi.mjs:2 | Uji 14b-L L5.4 di Electron nyata lewat CDP, terang dan gelap, 1280: menu tata letak side chat (250 px, ikon kiri, centang kanan) terbuka dan tiap pili | T+G; 1280/900 | — | LULUS (40/40 lulus) |
| U2-11 | apps/desktop/test/l5-5-jendela-side-chat-interaksi.mjs:2 | Uji 14b-L L5.5 di Electron nyata lewat CDP, terang dan gelap, 1280: "Open in window": buka jendela OS, kirim pesan, tutup jendela (tab kembali ke pane | T+G; 1280/900 | — | LULUS (20/20 lulus) |
| U2-12 | apps/desktop/test/l5-6-webapp-interaksi.mjs:2 | Uji L5.6 (WebAppFrame UI): Electron nyata lewat CDP, percakapan seed "W5 Web-app"; terang+gelap. | T+G; 1280/900 | widget:* | LULUS (12/12 lulus); lulus saat diulang sendiri |
| U2-13 | apps/desktop/test/l6-3-kotak-galat-interaksi.mjs:2 | Uji 14b-L L6.3 di Electron nyata lewat CDP, terang dan gelap, 1280: perintah slash tanpa argumen (/model, /goal, /learn, /bg) dan /compact saat | T+G; 1280/900 | — | LULUS (26/26 lulus) |
| U2-14 | apps/desktop/test/l7-3-virtualisasi-interaksi.mjs:2 | Uji kinerja/interaksi L7.3 (virtualisasi thread 300 pesan, build produksi) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTAR | T+G; 1280 | long-300 | LULUS (16/16 lulus) |
| U2-15 | apps/desktop/test/l7-4-pudar-judul-interaksi.mjs:2 | Uji interaksi 14b-L L7.4 (judul memudar saat menunggu input) di Electron nyata lewat CDP, terang + gelap, 1280. | T+G; 1280/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-16 | apps/desktop/test/p11-2c-code-font-interaksi.mjs:2 | Uji 11.2c (Code font Combobox) di Electron nyata dengan jendela terlihat: izin local-fonts, daftar font monospace terpasang, memilih font mengubah --f | T+G; 1280/1712/900 | code-size:* | LULUS |
| U2-17 | apps/desktop/test/p11-2p-ukur-kolom.mjs:2 | Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar, | T+G; 900/1280/1488/1712 | chat-width:* | LULUS |
| U2-18 | apps/desktop/test/p11-2x-buram-kode-interaksi.mjs:2 | Uji 11.2x: kartu izin tanpa gradien buram di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA. | T+G; 1280/900 | code-size:* | LULUS (12/12 OK) |
| U2-19 | apps/desktop/test/p11-2y-judul-kartu-interaksi.mjs:2 | Uji 11.2y (judul kelompok + warna kartu grouped): Electron nyata lewat CDP, Settings/Tasks/Knowledge/Inbox; | T+G; 1280/1712/900 | — | LULUS (116/116 lulus) |
| U2-20 | apps/desktop/test/p11-2za-jawaban-interaksi.mjs:2 | Uji 11.2za: kartu izin "Run code" tanpa penyedia/kunci -> Allow once -> teks sebab `provider_unconfigured`, tanpa ulang otomatis. | T+G; 900 | ask-card:* | LULUS (10/10 lulus) |
| U2-21 | apps/desktop/test/p5-8-area-chat-interaksi.mjs:2 | Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar, | T+G; 900/1280/1488/1712 | — | LULUS (132/132 lulus) |
| U2-22 | apps/desktop/test/p7-10-sitasi-interaksi.mjs:2 | Uji interaksi 14b 7.10 (sitasi `.cite` + kartu Sources) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712. Data seed SEMENTARA. | T+G; 1280/1712/900 | — | LULUS (32/32 OK) |
| U2-23 | apps/desktop/test/p7-2-kartu-interaksi.mjs:2 | Uji kartu pertanyaan 7.2 (Choice 2 langkah dan Confirm) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | — | LULUS (64/64 lulus) |
| U2-24 | apps/desktop/test/p7-3-kartu-izin-interaksi.mjs:2 | Uji kartu izin 7.3 (Approval: command pendek/panjang, file edit) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | ask-card:* | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-25 | apps/desktop/test/p7-4-keadaan-kartu-interaksi.mjs:2 | Uji keadaan kartu 7.4 di Electron nyata lewat CDP: Answered, Expired, Cancelled, pil "Works is waiting for your answer" dan | T+G; 1280/1712/900 | ask-card:* | LULUS (52/52 lulus) |
| U2-26 | apps/desktop/test/p7-5-action-row-interaksi.mjs:2 | Uji interaksi 14b 7.5 (Action row, mockup side-chat `.acts`) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-27 | apps/desktop/test/p7-6c-kartu-plan-interaksi.mjs:2 | Uji kartu Plan 7.6c (.plan: judul, langkah, meta, 4 tombol) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | — | LULUS (40/40 lulus) |
| U2-28 | apps/desktop/test/p7-7-chapters-interaksi.mjs:2 | Uji Chapters 7.7 di Electron nyata lewat CDP: pin, rename (Enter dan Esc), lepas pin, navigasi lewat daftar, ambang 860px | T+G; 1280/1712/900 | — | LULUS (60/60 lulus) |
| U2-29 | apps/desktop/test/p7-9-explain-interaksi.mjs:2 | Uji interaksi 14b 7.9a (Explain) di Electron nyata lewat CDP. Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak). | T+G; 1280/1488/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-30 | apps/desktop/test/p7-9b-2-explain-ui.mjs:2 | Uji interaksi 14b 7.9b-2 (Explain dari seleksi, Explain again, navigasi versi) di Electron nyata lewat CDP. | T+G; 1280/1488/1712/900 | — | LULUS (109/109 lulus) |
| U2-31 | apps/desktop/test/p9-8-code-view-interaksi.mjs:2 | Uji interaksi 9.8 (CodeView) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai tema kode (latar, | T+G; 1280/1712/900 | — | LULUS (16/16 lulus) |
| U2-32 | apps/desktop/test/p9-9a-permukaan-chat-interaksi.mjs:2 | Uji interaksi 9.9a (kartu izin dan diff chat memakai CodeView) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai te | T+G; 1280/1712/900 | — | LULUS (68/68 lulus) |
| U2-33 | apps/desktop/test/p9-9b-permukaan-interaksi.mjs:2 | Uji interaksi 9.9b (pratinjau, output jalankan kode, artifact, skill, katalog, log memakai CodeView) di Electron nyata lewat CDP, terang dan gelap, 12 | T+G; 1280/1712/900 | — | LULUS setelah L9.3b dengan P99B_SKIP_RUN=1 (bagian Run butuh jaringan: ditunda ke pemilik) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-34 | apps/desktop/test/p9-9c-kode-sebaris-interaksi.mjs:2 | Uji interaksi 9.9c (kode sebaris ikut tema kode, tanpa <pre> mentah) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat mema | T+G; 1280/1712/900 | code-size:* | LULUS (24/24 lulus) |
| U2-35 | apps/desktop/test/prompt-dialog-interaksi.mjs:2 | Uji interaksi `PromptDialog` (14b.17f, asal T6-7) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA (bukan DB nyata). | T+G; 900/1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U2-36 | apps/desktop/test/revisi-3c-a-filter-interaksi.mjs:2 | Uji interaksi 14b-L revisi 3c A (filter Webhooks dan Tool hooks) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (12/12 lulus) |
| U2-37 | apps/desktop/test/revisi-3c-b-interaksi.mjs:2 | Uji 14b-L revisi 3c B di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS (12/12 lulus) |
| U2-38 | apps/desktop/test/revisi-3c-c-send-to-main-interaksi.mjs:2 | Uji 14b-L revisi 3c C (R1) di Electron nyata lewat CDP, terang dan gelap, 1280: "Send to main chat" di jendela OS side chat | T+G; 1280/900 | — | LULUS (36/36 lulus) |
| U2-39 | apps/desktop/test/side-chat-interaksi.mjs:2 | Uji interaksi side chat (14b.10c) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata). | T+G; 900/1280/1712 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| H2-01 | docs/design/rencana-14b.md:713; rencana-14b-lanjutan.md:307 | Kinerja gulir 300 pesan di build produksi (frame, long task) (L7.3) | T+G bila berlaku | long-300 (skenario long-300) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-02 | docs/design/rencana-14b.md:402 | UI remote web (X10): sidebar, menu ⋯, chat lewat peramban | T+G bila berlaku | — (tanpa padanan) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-03 | docs/design/rencana-14b.md:443,1307 | Jawab kartu izin dari Telegram lalu lihat di desktop (I8); butuh akun kanal | T+G bila berlaku | — (butuh akun kanal: kandidat tindak lanjut) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-04 | docs/design/rencana-14b.md:1308 | Thought dari provider nyata (M-10a); butuh kunci API | T+G bila berlaku | — (kunci pemilik tidak boleh dipakai: kandidat tindak lanjut) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-05 | docs/design/rencana-14b.md:455 | M1 edit pesan panjang + lampiran; M2 tabel lebar + URL panjang; M4 cabang/versi; M5 follow-up chips + TOC; M8 stop, galat model, reconnect | T+G bila berlaku | — (sebagian oleh composer/chat-16-lanjut) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-06 | docs/design/rencana-14b.md:476 | Gambar lazy dan rusak (W3.2); iframe web-app dengan galat skrip, tinggi 1800, lebar 2400 | T+G bila berlaku | — (l5-6-webapp sebagian) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-07 | docs/design/rencana-14b.md:493 | M10 side chat: reading mode, ekspor, arsip; mengapung dan jendela OS | T+G bila berlaku | — (side-chat-interaksi + l5-5) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-08 | docs/design/rencana-14b.md:432 | Lebar 1488-1712 px dengan percakapan ber-Explain; fullscreen skala 125% | T+G bila berlaku | chat-explain (skenario chat-explain) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-09 | docs/design/rencana-14b.md:443 | Kartu persetujuan berisi kode di 1280x800 dan fullscreen 125% | T+G bila berlaku | ask-card:* (skenario ask-card) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H2-10 | docs/design/rencana-14b-19-kebersihan-token.md:101 | Kebersihan token: warna composer-muted beda dari teks utama; tumpukan z (19) | T+G bila berlaku | kontras-render:* (p4-1-token, p4-8-z, kontras-render) | BELUM DIUJI (tangan/pemilik; lihat catatan) |

## 3. Composer (3 skrip, 1 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U3-01 | apps/desktop/test/audit-14b-a-composer.mjs:2 | Uji interaksi composer (14b.10a-R) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata). | T+G; 900/1280 | — | LULUS (52/52 lulus) |
| U3-02 | apps/desktop/test/composer-interaksi.mjs:2 | Uji interaksi composer (14b.10a-R) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata). | T+G; 900/1280/1712 | composer-landing, composer-chat | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U3-03 | apps/desktop/test/l6-5-slash-dockhint-interaksi.mjs:2 | Uji 14b-L L6.5 di Electron nyata lewat CDP, terang dan gelap, 1280: perintah slash tanpa argumen (/model, /goal, /learn, /bg) dan /compact saat | T+G; 1280/900 | — | LULUS (34/34 lulus) |
| H3-01 | docs/design/rencana-14b.md:455 | Input suara composer | T+G bila berlaku | — (tanpa padanan) | BELUM DIUJI (tangan/pemilik; lihat catatan) |

## 4. Dock/pane (13 skrip, 1 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U4-01 | apps/desktop/test/l4-4b-catalog-waiting-interaksi.mjs:2 | Uji 14b-L L4.4b di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U4-02 | apps/desktop/test/l5-2-pulihkan-sesi-interaksi.mjs:2 | Uji pulihkan preferensi tersimpan (L5.2) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800. | T+G; 900/1280 | — | LULUS (4/4 lulus) |
| U4-03 | apps/desktop/test/l5-2b-pulihkan-lanjut-interaksi.mjs:2 | Uji interaksi L5.2b (pulihkan subagen/tugas latar/goal setelah muat ulang) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTAR | T+G; 1280 | — | LULUS (10/10 lulus) |
| U4-04 | apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs:2 | Uji 11.2i di Electron nyata: tombol Folder/Terminal toolbar chat selalu aktif; landing dan percakapan tanpa folder kerja membuka folder home | T+G; 1280/900 | — | LULUS; lulus saat diulang sendiri |
| U4-05 | apps/desktop/test/p11-2n-sources-kosong-interaksi.mjs:2 | Uji 11.2n (teks kosong kartu Sources saat Tavily kosong/terisi + aksi ke Settings) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: jawab | T+G; 1280/1712/900 | — | LULUS (10/10 lolos) |
| U4-06 | apps/desktop/test/p11-2zb-deny-lokal.mjs:2 | Uji 11.2zb: kartu izin Run shell tanpa penyedia/kunci -> Deny, dan kartu kedaluwarsa -> Allow once. Keduanya selesai lokal: | T+G; 900 | — | LULUS (30/30 lulus) |
| U4-07 | apps/desktop/test/p11-2zc-write-ahead.mjs:2 | Uji 11.2zc: kartu izin Run shell tanpa penyedia/kunci: Deny (regresi 11.2zb), Allow once normal (tool jalan, model gagal), dan keadaan TIDAK PASTI (pe | T+G; 900 | — | LULUS (40/40 lulus) |
| U4-08 | apps/desktop/test/p4-8-z-interaksi.mjs:2 | Uji interaksi 4.1 (token global) di Electron nyata lewat CDP, terang dan gelap: cincin fokus hanya keyboard, tombol mengecil saat ditekan, | T+G; 900/1280 | dock, dock-question | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U4-09 | apps/desktop/test/p6-1-environment-interaksi.mjs:2 | Uji interaksi 6.1 (urutan kartu rail + kartu Environment) di Electron nyata lewat CDP, terang dan gelap: urutan kartu, Output tidak ada, | T+G; 900/1280/1712 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U4-10 | apps/desktop/test/p6-2-git-interaksi.mjs:2 | Uji interaksi 6.2 (baris Git kartu Environment) di Electron nyata lewat CDP, terang dan gelap, 1024, 1100, 1280 dan 1712 (P62_WIDTHS). | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U4-11 | apps/desktop/test/p6-3-kartu-interaksi.mjs:2 | Uji kartu rail 6.3 (Context, Connectors, Background) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: bar Context | T+G; 1280/1712/900 | — | LULUS (28/28 lulus) |
| U4-12 | apps/desktop/test/p6-5-sources-interaksi.mjs:2 | Uji interaksi 6.5 (kartu Sources + pemilihan jawaban) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: jawaban terbaru bawaan, | T+G; 1280/1712/900 | — | LULUS (56/56 lulus); lulus saat diulang sendiri |
| U4-13 | apps/desktop/test/p6-6-subagen-interaksi.mjs:2 | Uji interaksi 6.6 (kartu Subagents di rail) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: subagen berjalan (kartu, langkah, log), | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| H4-01 | docs/design/rencana-14b.md:603 | Pane Remote dan Desktop (hanya Electron), 720 px per pane | T+G bila berlaku | — (tanpa padanan) | BELUM DIUJI (tangan/pemilik; lihat catatan) |

## 5. Settings (33 skrip, 2 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U5-01 | apps/desktop/test/l3-1-pemilih-ikon-interaksi.mjs:2 | Uji Electron L3.1 (pemilih ikon/tint subagen): buka Edit profil → Change… → pilih ikon+tint, keyboard, Done, simpan, muat ulang. Terang+gelap. | T+G; tetap | — | LULUS |
| U5-02 | apps/desktop/test/l3-10-daftar-kunci-interaksi.mjs:2 | Uji interaksi 14b-L L3.10 (daftar kunci) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (16/16 lulus) |
| U5-03 | apps/desktop/test/l3-11-urutan-model-interaksi.mjs:2 | Uji interaksi 14b-L L3.11 (urutan model: ReorderList + Combobox, "No price set" bisa diklik, Order by cost di menu) di Electron nyata lewat CDP, teran | T+G; 1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-04 | apps/desktop/test/l3-12-pembuat-aturan-interaksi.mjs:2 | Uji interaksi 14b-L L3.12 (pembuat aturan izin) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (14/14 lulus) |
| U5-05 | apps/desktop/test/l3-13a-pathpicker-interaksi.mjs:2 | Uji interaksi 14b-L L3.13a (PathPicker di Access dan impor agent) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (6/6 lulus) |
| U5-06 | apps/desktop/test/l3-13b-simpan-otomatis-interaksi.mjs:2 | Uji 14b-L L3.13b di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS (16/16 lulus) |
| U5-07 | apps/desktop/test/l3-14-navigasi-pane-interaksi.mjs:2 | Uji interaksi 14b-L L3.14 (navigasi pane panjang) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 900/1280 | — | LULUS (20/20 lulus) |
| U5-08 | apps/desktop/test/l3-15-dialog-export-interaksi.mjs:2 | Uji interaksi 14b-L L3.15 (dialog Export percakapan dari menu ⋯) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (18/18 lulus) |
| U5-09 | apps/desktop/test/l3-15b-export-pdf-interaksi.mjs:2 | Uji interaksi 14b-L L3.15b (dialog Export percakapan dari menu ⋯) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (20/20 lulus) |
| U5-10 | apps/desktop/test/l3-3-nama-ramah-interaksi.mjs:2 | Uji interaksi 14b-L L3.3 (kapabilitas model terstruktur + nama provider di Usage) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (18/18 lulus) |
| U5-11 | apps/desktop/test/l3-5-toollist-interaksi.mjs:2 | Uji 14b-L L3.5 di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280/900 | — | LULUS (14/14 lulus) |
| U5-12 | apps/desktop/test/l3-6-daftar-mcp-interaksi.mjs:2 | Uji interaksi 14b-L L3.6 (daftar MCP ringkas + filter + dialog rincian) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-13 | apps/desktop/test/l3-7a-cari-daftar-interaksi.mjs:2 | Uji interaksi 14b-L L3.7a (cari daftar Approvals rules, Browser sites, Vault) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-14 | apps/desktop/test/l3-7b-cari-webhooks-interaksi.mjs:2 | Uji interaksi 14b-L L3.7b (cari daftar Webhooks dan Tool hooks) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (16/16 lulus) |
| U5-15 | apps/desktop/test/l3-8-search-settings-interaksi.mjs:2 | Uji interaksi 14b-L L3.8 (Search settings: cari, pilih, sorot) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (18/18 lulus) |
| U5-16 | apps/desktop/test/l3-9-configure-mcp-interaksi.mjs:2 | Uji interaksi 14b-L L3.9 (dialog Configure MCP) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (16/16 lulus) |
| U5-17 | apps/desktop/test/l4-4a-skills-tools-interaksi.mjs:2 | Uji 14b-L L4.4a di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-18 | apps/desktop/test/l4-5-form-mcp-interaksi.mjs:2 | Uji interaksi 14b-L L4.5 (form MCP satu tempat) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (10/10 lulus) |
| U5-19 | apps/desktop/test/l4-6-knowledge-interaksi.mjs:2 | Uji 14b-L L4.6 di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil, | T+G; 1280 | — | LULUS (12/12 lulus) |
| U5-20 | apps/desktop/test/p10-4-banner-interaksi.mjs:2 | Uji interaksi 10.4 (banner "Browser is being controlled by Works" + Stop, kartu rail "Browser activity") di Electron nyata lewat CDP, terang dan gelap | T+G; 1280/1712/900 | — | LULUS (28/28 lulus) |
| U5-21 | apps/desktop/test/p11-2d-kartu-interaksi.mjs:2 | Uji 11.2d (fondasi kartu Settings): ukur kartu/segmented + foto Appearance, Usage, Personal di Electron nyata lewat CDP: semua pane lewat nav dan URL  | T+G; 1280/1712/900 | — | LULUS |
| U5-22 | apps/desktop/test/p11-2f-kartu-interaksi.mjs:2 | Uji 11.2f (pane Work + Devices memakai fondasi 11.2d): ukur kartu/segmented/input + foto tiap pane di Electron nyata lewat CDP: semua pane lewat nav d | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-23 | apps/desktop/test/p11-2l-ukuran-interaksi.mjs:2 | Uji 11.2l (ukuran modal Settings Small/Medium/Big): klik segmented "Settings size" di Appearance di Electron nyata lewat CDP, ukur modal (px), atribut | T+G; 900/1280/1712 | ui-size:*, text-size:* | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-24 | apps/desktop/test/p11-2r-tombol-redup-interaksi.mjs:2 | Uji 11.2r (strip tombol jendela ikut redup): Electron nyata; foto PrintWindow jendela asli (strip titleBarOverlay ikut terfoto). | T+G; 900 | — | LULUS (10/10 OK; foto di D:\VSCode\Works-AI-Age) |
| U5-25 | apps/desktop/test/p11-2s-toggle-interaksi.mjs:2 | Uji 11.2s (toggle sidebar di toolbar halaman): di Electron nyata lewat CDP, tombol "Toggle sidebar" di AppToolbar Inbox/Tasks/Knowledge | T+G; 900/1280 | — | LULUS (36/36 lulus) |
| U5-26 | apps/desktop/test/p11-2t2-tab-knowledge.mjs:2 | Uji 11.2t2 (tab Knowledge: Memory, Skills, Catalog, Search): Electron nyata lewat CDP, keadaan kosong dan berisi, form tambah/edit, | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-27 | apps/desktop/test/p11-2v-settings-big-interaksi.mjs:2 | Uji 11.2v (Settings Big di bawah strip tombol jendela 48 px): klik segmented "Settings size" di Appearance di Electron nyata lewat CDP, ukur modal (px | T+G; 900/1280 | — | LULUS |
| U5-28 | apps/desktop/test/p8-1-settings-modal-interaksi.mjs:2 | Uji interaksi 8.1 (modal Settings) di Electron nyata lewat CDP: semua pane lewat nav dan URL lama, Esc, fokus terkunci/kembali, ukuran modal, terang+g | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-29 | apps/desktop/test/p8-2b-models-keys-interaksi.mjs:2 | Uji interaksi 8.2b (pane Models & keys) di Electron nyata lewat CDP: tambah provider, ganti kunci (Edit), toggle chip Vision, ganti role Chat, | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-30 | apps/desktop/test/p8-2c-usage-budget-interaksi.mjs:2 | Uji interaksi 8.2c (pane Usage & budget) di Electron nyata lewat CDP: tiga kartu, ubah budget lalu simpan dan muat ulang, pane Data tanpa budget, tera | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-31 | apps/desktop/test/p8-2d-access-personal-interaksi.mjs:2 | Uji interaksi 8.2d (pane Access dan Personal) di Electron nyata lewat CDP: Add folder, switch Outside allowed folders, Learning di Personal dan tidak  | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-32 | apps/desktop/test/p8-2e-automations-interaksi.mjs:2 | Uji interaksi 8.2e (pane Automations) di Electron nyata lewat CDP: tiga kartu di Automations dan tidak di Subagents/Approvals, Add webhook, switch web | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U5-33 | apps/desktop/test/p8-3-ingatan-interaksi.mjs:2 | Uji interaksi 8.3 (kartu What Works remembers di Personal) di Electron nyata lewat CDP: Forget lalu Undo, Forget lalu tunggu 5 detik, terang+gelap, 12 | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| H5-01 | docs/design/rencana-14b.md:642 | P2 Memory berisi ratusan memori; P4 Workflows dengan editor langkah berisi data | T+G bila berlaku | — (p8-3-ingatan, l4-7b sebagian) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H5-02 | docs/design/rencana-14b-17-adopsi-kontrol.md:152 | Kontrol Select/menu: panah, Enter, Esc, Tab; fokus kembali ke pemicu; popover tidak terpotong; teks panjang terpotong + tooltip (17) | T+G bila berlaku | kontrol-seragam:* (kontrol-17b, prompt-dialog, adopsi-17c) | BELUM DIUJI (tangan/pemilik; lihat catatan) |

## 6. Files (5 skrip, 0 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U6-01 | apps/desktop/test/l5-7-buka-berkas-interaksi.mjs:2 | Uji interaksi L5.7 (buka berkas dari kartu Output) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA. | T+G; 1280 | — | LULUS (10/10 lulus) |
| U6-02 | apps/desktop/test/o-e2e-shell-output.mjs:2 | E2E O (O1+O2): `run_shell` sungguhan membuat laporan.docx -> baris checkpoint existed=0 -> kartu Output di Session rail. | T+G; 1280/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U6-03 | apps/desktop/test/o2-output-interaksi.mjs:2 | Uji interaksi O2 (kartu Output menampilkan berkas baru dari checkpoint) di Electron nyata lewat CDP, terang dan gelap, lebar 1280, emulasi fokus. | T+G; 1280/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U6-04 | apps/desktop/test/p6-4-files-interaksi.mjs:2 | Uji interaksi 6.4 (kartu Files: baris .li, tombol ⋯, klik kanan, Shift+F10) di Electron nyata lewat CDP, terang dan gelap: urutan kartu, Output tidak  | T+G; 1280/1712 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U6-05 | apps/desktop/test/p7-8-kartu-berkas-interaksi.mjs:2 | Uji interaksi 7.8 (kartu berkas inline di jawaban bot) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: | T+G; 1280/1712 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |

## 7. Tasks (4 skrip, 0 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U7-01 | apps/desktop/test/l3-7c-cari-tasks-interaksi.mjs:2 | Uji Tasks segmen + Activity (L3.7c) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800. | T+G; 900/1280 | — | LULUS (20/20 lulus) |
| U7-02 | apps/desktop/test/l4-7a-tasks-activity-interaksi.mjs:2 | Uji Tasks segmen + Activity (L4.7a) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800. | T+G; 900/1280 | — | LULUS (10/10 lulus) |
| U7-03 | apps/desktop/test/p11-2t0-fondasi-interaksi.mjs:2 | Uji 11.2t0 (fondasi halaman Tasks/Knowledge): Electron nyata lewat CDP. Reminders, Tasks/Scheduled, Knowledge/Memory, Settings/Appearance; | T+G; 1280/1712/900 | — | LULUS (28/28 lulus) |
| U7-04 | apps/desktop/test/p11-2t1-tasks-interaksi.mjs:2 | Uji 11.2t1 (tab Tasks: Scheduled, Workflows, Activity, Notifications, Audit log): Electron nyata lewat CDP, keadaan kosong dan berisi, form; | T+G; 1280/1712/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |

## 8. Activity (9 skrip, 0 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U8-01 | apps/desktop/test/activity-interaksi.mjs:2 | Uji interaksi aktivitas stream (14b.9) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata). | T+G; 1280/900 | — | LULUS (100/100 lulus) |
| U8-02 | apps/desktop/test/audit-14b-c-activity.mjs:2 | Salinan audit retroaktif kelompok C (docs/status/audit-14b-c.md): sama dengan activity-interaksi.mjs + fokus ditiru (sesi paralel) + keluaran ke AUDIT | T+G; 900/1280 | — | USANG, tidak diperbarui (salinan beku; diganti activity-interaksi) — [L9.3b](keputusan-l8/l9-3b.md) |
| U8-03 | apps/desktop/test/galeri-aktivitas.mjs:2 | Galeri uji visual Chat Stream Agentic Activity (14b.9, G3) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. | T+G; 1280/900 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U8-04 | apps/desktop/test/l3-4-tool-activity-interaksi.mjs:2 | Uji interaksi 14b-L L3.4 (setelan Tool activity Collapsed/Expanded) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA. | T+G; 900/1280 | — | LULUS (24/24 lulus) |
| U8-05 | apps/desktop/test/l4-7b-workflow-audit-interaksi.mjs:2 | Uji Tasks segmen + Activity (L4.7b) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800. | T+G; 900/1280 | — | LULUS (24/24 lulus) |
| U8-06 | apps/desktop/test/l4-7c-activity-chip-cari-interaksi.mjs:2 | Uji Tasks segmen + Activity (L4.7c) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800. | T+G; 900/1280 | — | LULUS (14/14 lulus) |
| U8-07 | apps/desktop/test/l5-3-baris-delegasi-interaksi.mjs:2 | Uji interaksi 14b-L L5.3 (baris delegasi "Profil · tugas") di Electron nyata lewat CDP, terang dan gelap. | T+G; 900/1280 | — | LULUS setelah L9.3b (skrip diperbarui/dijalankan ulang) — [L9.3b](keputusan-l8/l9-3b.md) |
| U8-08 | apps/desktop/test/p8-4-inbox-interaksi.mjs:2 | Uji interaksi 8.4 (keputusan langsung di Inbox) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | — | LULUS |
| U8-09 | apps/desktop/test/p8-4b-izin-job-interaksi.mjs:2 | Uji interaksi 8.4b (Add to job permissions di Inbox) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712. | T+G; 1280/1712/900 | — | LULUS |

## 9. Desktop/tray/menu/update (9 skrip, 6 tangan)

| ID | Asal (berkas:baris) | Langkah / yang diperiksa | Keadaan | Sapuan L9.2 | Hasil |
|---|---|---|---|---|---|
| U9-01 | apps/desktop/test/e2e-window.mjs:2 | Uji ujung-ke-ujung perilaku jendela dan shortcut di Electron sungguhan (14.4-a/c/d): ukuran dan posisi jendela dipulihkan setelah | tema?; 900; skala | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| U9-02 | apps/desktop/test/g2-menu-interaksi.mjs:2 | Uji G2 (N14b-26) di Electron nyata: menu aplikasi dibangun dari registri `src/app-commands.json`. | tema?; 900/1280 | — | LULUS (16/16 OK) |
| U9-03 | apps/desktop/test/installed-smoke.mjs:2 | Uji instalasi bersih: memasang `dist-installer/Works-Setup-*.exe` secara senyap ke folder sementara (per-pengguna, tanpa admin), | tema?; tetap | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| U9-04 | apps/desktop/test/p11-2j-update-interaksi.mjs:2 | Uji 11.2j: baris Updates (Settings > Desktop) pada aplikasi TERPAKET (stage-app / win-unpacked) dengan feed LOKAL tiruan (bukan R2): | T+G; 1280/1712/900 | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| U9-05 | apps/desktop/test/p27-tasku-light-interaksi.mjs:2 | Uji P27 (tema Tasku light) di Electron nyata: pilih lewat Settings > Appearance, cek atribut/token/color-scheme, PNG 1280/1712. | T+G; 1280/1712/900 | — | LULUS |
| U9-06 | apps/desktop/test/p3-9-ipc-interaksi.mjs:2 | Uji 3.9 di Electron nyata: openFolder, openTerminal, pickFolder/pickFile lewat jembatan window.works.desktop pada folder SEMENTARA | tema?; 900 | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| U9-07 | apps/desktop/test/packaged-smoke.mjs:2 | Uji asap aplikasi hasil `stage-app.mjs` (dist-app/Works/Works.exe): tanpa Node/Python dari mesin, tanpa terminal. | tema?; tetap | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| U9-08 | apps/desktop/test/splash-interaksi.mjs:2 | Uji Electron nyata untuk splash (14b-L L7.1): terang, gelap, reduced motion, galat, dan fade keluar ke "UI" (server HTTP palsu lewat | T+G; tetap | — | LULUS |
| U9-09 | apps/desktop/test/update-feed-smoke.mjs:2 | Uji asap pembaruan pada aplikasi TERPAKET (bukan hanya unit): dengan WORKS_UPDATE_FEED menunjuk server lokal, aplikasi harus meminta | tema?; tetap | — | TIDAK DIJALANKAN (butuh exe terpasang / smoke build; masuk L9.4) |
| H9-01 | docs/design/rencana-14b-21.md:139; docs/status/p9-15-uji-manual.md:3 | Notifikasi OS nyata: tiap kategori (jawaban selesai saat jendela di tray, izin menunggu, job terjadwal); klik toast membuka rute benar; Do-not-disturb Windows | T+G bila berlaku | — (Hanya pemilik (toast OS asli)) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H9-02 | docs/design/rencana-14b.md:326,402 | Fullscreen nyata di layar fisik, skala Windows 100% dan 125%, lalu restore | T+G bila berlaku | L9.2 (sapuan `--fullscreen`) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H9-03 | docs/design/rencana-14b.md:389 | Zoom 150% dan skala Windows 125%, terang+gelap | T+G bila berlaku | L9.2 (sapuan skala) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H9-04 | docs/design/rencana-14b-lanjutan.md:174 | Tray: jendela ke tray lalu dibuka lagi; badge taskbar = jumlah Inbox terbuka (L1.5) | T+G bila berlaku | — (tanpa padanan) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H9-05 | docs/design/rencana-14b.md:703; rencana-14b-lanjutan.md:302 | Build `win-unpacked`: splash tanpa kilatan, fade ke UI (L7.1) | T+G bila berlaku | — (splash-interaksi.mjs (jendela dev); build asli manual) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
| H9-06 | docs/design/rencana-14b-lanjutan.md:431 | Auto-update: progres unduh dan pasang (penuh baru di L9.4) | T+G bila berlaku | L9.4 (p11-2j-update-interaksi.mjs; uji R2 nyata di L9.4) | BELUM DIUJI (tangan/pemilik; lihat catatan) |
