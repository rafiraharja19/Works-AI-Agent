# 11.1 Sweep gerbang mockup (audit saja)

- Tanggal: 2026-11-13. Dasar: `origin/main` 91afc8fd. Alat: `npm run gerbang:mockup` (Electron nyata, `WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; DB nyata tidak disentuh).
- Lebar 1280/1488/1712/1920 × terang/gelap, semua keadaan tiap seksi (640 foto). Folder mentah di luar repo (`D:/Temp/gerbang-p11`), tidak di-commit.
- PNG berdampingan (kiri mockup, kanan Works) untuk 1280 dan 1712, terang+gelap, di folder ini: `<seksi>-<keadaan>-<tema>-<lebar>-berdampingan.png`. Seksi tanpa skrip Works: `...-mockup-saja.png`. Lebar 1488/1920 tidak dilampirkan: tidak ada beda khusus di lebar itu.
- Tidak ada perubahan kode UI maupun skrip gerbang.
- `--list` mengeluarkan **11** seksi, bukan 12 (kartu-inline, settings, sidebar-kanal, sidebar, sources, subagen, side-chat, chat-changes, chat-stream, inbox, activity-stream).

## Ringkasan per seksi

| Seksi | Keadaan mockup | Difoto di Works | Pasangan lulus | Beda |
|---|---|---|---|---|
| kartu-inline | 9 | 5 | 0 | B1–B4; 4 keadaan (`chatDiff`, `answered`, `expired`, `cancelled`) belum ada data/UI Works |
| sidebar-kanal | 6 | 5 | 0 | S1–S4; `satu-a` mockup saja |
| inbox | 3 | 3 | 0 | I1–I4 |
| settings | 30 | 24 | 0 | T1–T5; 6 keadaan mockup saja (`models-awal`, `appearance-sorotan`, `usage-budget`, `access`, `personal`, `automations`) |
| sidebar | 8 | 0 | – | belum ada skrip/UI di gerbang (G1) |
| sources | 6 | 0 | – | G1 |
| subagen | 4 | 0 | – | G1 |
| side-chat | 6 | 0 | – | G1 |
| chat-changes | 2 | 0 | – | G1 |
| chat-stream | 1 | 0 | – | G1 |
| activity-stream | 5 | 0 | – | G1 |

Total 80 keadaan mockup; 37 berpasangan di Works (296 pasangan = ×8 lebar/tema); 43 hanya sisi mockup. "Lulus 0" artinya tidak ada pasangan yang sama; sebagian beda murni data seed (ditandai (data)).

Catatan metode (bukan beda UI):
- Works difoto pada selector keadaan, bukan jendela mockup: kartu-inline selalu 768 px, sidebar 240 px, modal Settings 900×600 di semua lebar. Hanya sisi mockup yang berubah antar lebar, jadi beda khusus lebar tidak terukur (kecuali inbox, jendela penuh).
- Seed Works berbahasa Indonesia/campuran, mockup Inggris (data).
- Beda ukuran dinilai dari foto; px/warna persis belum diukur.

## Crash dan galat konsol
- Tidak ada crash saat memotret 1488 dan 1712 (kartu-inline, sidebar-kanal, inbox, settings; semua foto berhasil).
- Crash #185 (ChatExplainGutter) **tidak diuji**: tidak ada seksi gerbang yang memuat chat dengan Explain di lebar itu. Skrip tidak merekam konsol, jadi galat konsol tidak diperiksa (G2).

## Beda bernomor
Tingkat: Besar / Sedang / Kecil. Berkas = dugaan penyebab.

### Gerbang / cakupan
- **G1 (Besar)** 7 dari 11 seksi tidak punya skrip Works (sidebar, sources, subagen, side-chat, chat-changes, chat-stream, activity-stream; 28 keadaan), padahal sub-phase 5.x–7.x sudah merge. Kesesuaian seksi itu belum terukur. Perlu entri `SECTIONS` di `apps/desktop/scripts/gerbang-mockup.mjs` (+ seed bila perlu): sub-phase baru.
- **G2 (Sedang)** Skrip tidak merekam konsol/crash; keadaan `answered/expired/cancelled/chatDiff` belum ada seed.

### kartu-inline
- **B1 (Besar)** Approval (`approval`, `approvalLong`): Works menampilkan perintah/kode sebagai teks polos (tanpa kotak kode, nomor baris, syntax) di bawah judul "Izinkan agent melakukan ini?"; mockup: header "Run command" + ikon, deskripsi, kotak kode bernomor, pil "Expires in 9:42", pemisah tipis. Pada kode panjang, opsi di bawah terpotong dan tertutup pil "Works is waiting". Berkas: `components/question-card/approval-blocks.tsx`, `question-card.tsx`.
- **B2 (Besar)** Approval file edit: Works memakai blok "Proposed changes" dengan header berlabel dan opsi 4 (Setujui, Setujui sesi ini, Tolak, Other…) berdeskripsi + Submit; mockup: header "Edit file src/reports/date.ts", deskripsi, diff gelap bernomor dengan "+3 −1 lines · Copy", 3 opsi ringkas tanpa deskripsi. Berkas sama.
- **B3 (Sedang)** Choice/Confirm: pemisah di bawah header dan atas footer (K1) tidak tampak di Works; deskripsi opsi panjang tidak dipotong; Confirm mockup = kartu "Open the PR now?" dengan 2 tombol, Works = kartu pilihan 3+ opsi dengan Submit (struktur + data).
- **B4 (Sedang)** Foto Works hanya kartu (768 px, pil dan composer terpotong sebagian); mockup menampilkan kartu di kolom chat ±600 px lengkap dengan pil dan composer.

### sidebar-kanal
- **S1 (Besar)** Works menampilkan Recents datar ("Today" + banyak judul), tanpa grup per kanal (Desktop/WhatsApp/Telegram/Email dengan ikon, hitungan, lipatan) dan tanpa bagian "Starred". Berkas: `components/sidebar-recents.tsx`, `app-sidebar.tsx`.
- **S2 (Besar)** Bilah filter kanal (All · Desktop · WhatsApp · Telegram · Email) tidak tampak di foto Works; foto keadaan `desktop/whatsapp/telegram/email` identik dengan `all` (atau tidak terlihat pada seed). Mockup: segmen terpilih + daftar tersaring.
- **S3 (Sedang)** Baris nav: badge Inbox biru solid di Works vs lingkaran tipis di mockup; ikon Knowledge/Tasks glyph berbeda; Works punya tombol tutup sidebar dan judul "Works" lebih besar.
- **S4 (Kecil)** Titik status: Works hanya titik oranye; mockup titik biru/oranye/abu (generating/waiting/unread). Baris terpilih beda latar.
- Foto mockup juga menampilkan versi rail berdampingan; sisi Works tidak.

### inbox
- **I1 (Besar)** Kartu keputusan: mockup memberi tombol keputusan langsung (Allow once · Add to job permissions · Deny, dsb.); Works untuk sebagian kartu "Question in: …" hanya satu tombol **Review**. Berkas: `components/inbox-page.tsx`.
- **I2 (Sedang)** Struktur kartu dan bagian Updates: mockup 4 kartu (ikon dalam kotak, judul, deskripsi, "From … · waktu", tombol) + "Updates · merged from Tasks · Notifications"; Works 15 kartu (seed, data), judul Updates berbeda ("agent requests that were not accepted") + tombol Details.
- **I3 (Sedang)** Chrome jendela: Works punya ikon panel di toolbar dan sidebar ber-Recents banyak (data); mockup sidebar bersih.
- **I4 (Kecil)** Tombol primer biru solid di Works, netral di mockup.
- Keadaan `done` di Works tergulung ke bawah daftar (bukan keadaan awal), jadi tidak sebanding dengan mockup.

### settings
- **T1 (Sedang)** Modal: mockup berskala per lebar dengan overlay dan teks latar "Chat tetap terlihat di belakang modal…"; Works 900×600 tetap, tanpa overlay (kecuali `notif-tersimpan`, jendela penuh dengan toast "Saved" kiri bawah vs pil hitam "Saved" tengah di mockup). Tipografi tampak lebih kecil di Works karena skala.
- **T2 (Sedang)** Diagnostics: Works menambah kartu "Backend status" dan "Capabilities" yang tidak ada di mockup; "0 providers ready" (data); Developer mode beda tata letak. Berkas: `diagnostics-section.tsx`.
- **T3 (Sedang)** Developer (`dev-nyala`): Works punya kartu "Works as an MCP server" (toggle, Address, Status, Token Create/Copy) dan kartu "Tools"; mockup Token bertopeng + Copy, "Saved 18% of input tokens", build "commit … · electron 33" (Works v1.9.8). Berkas: `developer-section.tsx`.
- **T4 (Kecil)** Appearance: Theme aktif Light di Works vs System di mockup (data); nav Works terpotong di bawah lipatan sebelum "Browser & vault"/"Remote" (tinggi 600 px).
- **T5 (Kecil)** Padding vertikal kartu dan ukuran font Settings sedikit berbeda; pesan galat `appearance-font-salah` sama teks/warna tetapi posisinya beda (di bawah input vs di bawah label).

### Terbesar
1. G1: 7 seksi (28 keadaan) tidak terukur.
2. S1+S2: grup kanal + filter kanal sidebar tidak tampil di Works.
3. B1: kartu Approval tanpa kotak kode/header/pil kedaluwarsa/pemisah.
4. B2: Approval file edit struktur diff/opsi beda.
5. I1: Inbox: keputusan langsung belum seperti mockup (hanya Review).

## Cara mengulang
```bash
cd apps/desktop
npm run gerbang:mockup -- --section <id> --state all --widths 1280,1488,1712,1920 --themes light,dark --out D:/Temp/gerbang-p11/<id>
```
Prasyarat tambahan: `node node_modules/electron/install.js` (biner Electron tidak terunduh oleh `npm ci` di worktree baru).

## Batas pemeriksaan
Sekitar 14 pasangan dilihat langsung (kartu-inline, sidebar-kanal, inbox, sampel Settings pada 1280/1712); sisanya disimpulkan dari pola yang sama. Beda yang belum dilihat langsung (mis. 1488/1920, Settings lain) mungkin ada.
