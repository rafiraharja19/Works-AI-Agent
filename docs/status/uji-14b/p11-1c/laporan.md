# 11.1c Lengkapi gerbang mockup + sweep penuh ulang

- Tanggal: 2026-11-13. Dasar: `origin/main` 6239876f (+ perubahan PR ini). Alat: `npm run gerbang:mockup` (Electron nyata, `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh).
- Lebar 1280/1488/1712/1920 × terang/gelap, `--state all`, 11 seksi. Folder mentah di luar repo (`D:/Temp/gerbang-p11c-full`), tidak di-commit. Hasil: 576 foto Works (72 keadaan × 8) dan 656 foto mockup.
- PNG berdampingan (kiri mockup, kanan Works, skala seragam lebar viewport → 700 px, 128 warna) hanya untuk **7 seksi baru**, di folder ini: `<seksi>-<keadaan>-<tema>-<lebar>-berdampingan.png` (1280 dan 1712, terang+gelap; 136 berkas). Keadaan yang Works-nya `null`: `...-mockup-saja.png`.
- Perubahan kode: `apps/desktop/scripts/gerbang-mockup.mjs`, `services/agent/scripts/manual/seed_ui_audit.py` (+ tes), `docs/design/gerbang-mockup.md`. Tidak ada perubahan `apps/ui/src`.

## Yang ditutup
- **G1 selesai.** 7 seksi (sidebar, sources, subagen, side-chat, chat-changes, chat-stream, activity-stream) kini punya skrip Works. Dari 32 keadaan mockup di 7 seksi itu (laporan 11.1 menulis 28; hitungan yang benar 32, total mockup tetap 80), 29 difoto di Works dan 3 `null` dengan alasan (di bawah).
- **G2 selesai.** `console.json` + bagian atas `index.html` merekam `console.error`, exception, `Log` error, `Inspector.targetCrashed`, dan koneksi CDP putus per seksi/keadaan/tema/lebar (probe `console.error` + exception sengaja terekam; sweep penuh: 0 entri). Seed `--demo` + `--gerbang` menyediakan kartu Answered, Expired, Cancelled, chat diff, sumber, subagen (termasuk profil violet), side chat, galeri activity, kartu Plan, percakapan email, chat Explain 3 giliran.
- Keadaan `crash-185` dan `crash-185-rail-tutup` (seksi `chat-stream`) ditambah.

## Crash #185 (ChatExplainGutter)
Percakapan "Gerbang · Explain 3 giliran" (catatan Explain pada jawaban terakhir; penanda `[data-explain-marker]` muncul, gutter terpasang) dipotret di **1488, 1600, 1712** (terang+gelap, rail sesi terbuka dan tertutup, 12 foto) dan di 1280/1488/1712/1920 pada sweep penuh. **Tidak ada crash, tidak ada galat konsol, tidak ada koneksi putus.** Crash #185 tidak tereproduksi lewat gerbang. Yang belum teruji: lebar 1488–1712 dengan jendela fisik/DPI berbeda dan interaksi (hover/klik catatan, resize jendela hidup); gerbang hanya memuat dan memotret.

## Ringkasan per seksi

| Seksi | Keadaan mockup | Difoto di Works | Pasangan lulus | Beda |
|---|---|---|---|---|
| kartu-inline | 9 | 9 | 0 | B1–B4 (11.1); K1–K3 baru |
| sidebar-kanal | 6 | 5 | 0 | S1–S4 (11.1) ditinjau ulang: S2 gugur sebagian (lihat G4) |
| inbox | 3 | 3 | 0 | I1–I4 (11.1) |
| settings | 30 | 24 | 0 | T1–T5 (11.1) |
| sidebar | 8 | 8 | 0 | SB1–SB4 |
| sources | 6 | 6 | 0 | SR1–SR3 |
| subagen | 4 | 2 | 0 | SG1; 2 keadaan `null` (browser) |
| side-chat | 6 | 5 | 0 | SC1–SC3; `bg-b2-sesudah` `null` |
| chat-changes | 2 | 2 | 0 | CC1–CC2 |
| chat-stream | 1 + 2 (crash-185) | 3 | 0 | CS1; crash-185 bersih |
| activity-stream | 5 | 5 | 0 | AS1–AS3 |

Total 82 keadaan mockup; 72 berpasangan di Works (576 pasangan); 10 hanya sisi mockup (`models-awal`, `appearance-sorotan`, `usage-budget`, `access`, `personal`, `automations`, `satu-a`, `browser-kontrol`, `browser-jejak-kosong`, `bg-b2-sesudah`). "Lulus 0": tidak ada pasangan yang sama; sebagian beda murni data seed.

Keadaan `null` baru dan alasannya:
- `subagen` `browser-kontrol`, `browser-jejak-kosong`: kartu Browser activity tersembunyi bila browser mati; seed tidak menyalakannya.
- `side-chat` `bg-b2-sesudah`: kartu "Moved turn" butuh giliran lambat sungguhan (provider palsu, lihat `test/p5-7c-bg-giliran-interaksi.mjs`).

## Galat konsol dan crash
- Sweep penuh 11 seksi × 8 lebar/tema + pemeriksa crash #185: **0 entri** `console.json` di semua folder. Tidak ada `render-process-gone`/`targetCrashed`, tidak ada koneksi putus.
- Batas: yang tercatat hanya galat yang muncul saat memuat dan memotret tiap keadaan (tidak ada interaksi acak).

## Catatan metode (bukan beda UI)
- Foto Works = jendela penuh 900 px tinggi (seksi rail/chat), elemen `[data-session-rail]`/kartu (sebagian keadaan sidebar dan kartu); mockup = `#vp`/`body` (dengan tombol keadaan dan caption) ±500–700 px. Ukuran tidak sebanding satu-ke-satu; PNG berdampingan memakai skala seragam.
- Keadaan hidup (`activity-stream` run/wait/rec, `chat-stream` awal, `side-chat` bg-b1-menu) memakai stream SSE tiruan dari gerbang: kartu izin tampak redup dan menu ⋯ banyak item nonaktif karena tugas/pending tidak ada di backend. Itu bukan beda UI.
- Seed Works berbahasa Indonesia/campuran dan memuat banyak percakapan `[Demo]`/`Gerbang`, mockup bersih (data).
- Folder `settings`, `inbox`, `kartu-inline` (kecuali `chatDiff`) diambil sebelum percakapan "email" dan kartu "Plan" ditambah ke seed; sisanya sesudahnya. Efeknya hanya daftar Recents.
- Beda ukuran dinilai dari foto; px/warna persis belum diukur.

## Beda bernomor
Tingkat: Besar / Sedang / Kecil. Hanya beda baru dari seksi baru; B1–B4, S1–S4, I1–I4, T1–T5 tetap seperti di [laporan 11.1](../p11-1/laporan.md).

### Gerbang
- **G3 (Sedang)** Foto Works dan mockup tidak sebanding ukurannya (lihat catatan metode); beda khusus lebar (1488/1712/1920) tetap sulit dinilai kecuali jendela penuh (inbox, chat). Perlu keputusan: mockup difoto pada elemen yang sama (mis. `#shot`/kolom chat) atau Works pada kotak ukuran mockup.
- **G4 (Kecil)** Bug skrip lama: keadaan `sidebar-kanal` selalu menulis catatan "tombol filter kanal tidak ada" karena `?.click() ?? "..."` (`click()` mengembalikan `undefined`) dan tidak menunggu Recents termuat. Sudah diperbaiki. Dampak ke 11.1: temuan **S2** ("filter tidak tampak") diragukan; sekarang bilah filter terlihat dan bekerja di Works (All/Desktop/WhatsApp/Telegram/Email), grup Desktop/WhatsApp/Telegram muncul (seed `--demo`). Beda yang tersisa: label segmen terpotong di 240 px ("Des…", "Wha…", "Tele…") sedangkan mockup penuh.
- **G5 (Kecil)** `activity-stream` `done`/`stop` dan `chat-changes` `done` memakai riwayat demo (galeri 10 giliran, difoto di akhir percakapan), bukan giliran identik dengan mockup; footer "Changed N files · View changes · Roll back" tidak muncul pada demo (penyebab belum dipastikan: checkpoint demo tidak terhubung ke giliran itu).

### kartu-inline (keadaan baru)
- **K1 (Kecil)** `answered`: baris "Answered · Approach: … · Scope: … Show" 13px sama strukturnya dengan mockup (data beda); foto Works kolom chat tanpa balasan lanjutan.
- **K2 (Kecil)** `expired`: "Run command · Expired", kotak kode redup, "The command was not run" sama strukturnya; kotak kode Works bernomor `1`/`1 line`/`Copy` dan perintah berbeda (data).
- **K3 (Sedang)** `chatDiff`: diff di chat tampil (nomor baris ganda, merah/hijau, `+3 −1`), tetapi dibungkus kartu aktivitas "Edited 1 file" dengan tajuk berkas dan ikon pensil; mockup memakai tajuk berkas + "Copy" ringkas tanpa baris ringkasan "Edited 1 file"; Works menambah "edited 1 file +3 −1" di bawah jawaban.
- `cancelled`: baris "Cancelled · How should I restructure…" sama dengan mockup (lulus struktur).

### sidebar
- **SB1 (Sedang)** `expanded`: Works memuat bilah filter kanal dan grup "Desktop 27" di Recents, tombol tutup sidebar di header, dan hint "Ctrl K" di Search; mockup menampilkan "Starred" + Recents polos. Starred tidak ada di seed (bintang diterapkan lewat HTTP, bukan seed). Terkait S1.
- **SB2 (Kecil)** `rail`/`rail-12`: badge Inbox Works biru solid dengan angka jumlah item seed (16–17), mockup lingkaran kecil 3/12. Terkait S3.
- **SB3 (Kecil)** `folder-b`/`folder-b-hover`: baris folder Works terpotong ("d…" + "C:\Users\user\A…") karena folder demo; baris Git ("main", "Connect GitHub") tidak ada di mockup 6.1a. Tombol "Change…" muncul saat hover seperti mockup.
- **SB4 (Kecil)** `files-c*`: menu baris berkas Works hanya "Jump to message" (artefak dokumen); mockup "Unduh" + "Lompat ke pesan" (berkas unggahan). Baris Works tinggi 24px dengan ⋯ saat hover sama.

### sources
- **SR1 (Sedang)** Kartu rail Works semua terbuka (Environment: Auto + Remote control; Context "Compact"; Connectors; Files "No files…"), mockup memakai kartu ringkas satu baris (Environment/Context/Changes/Background tasks) dan hanya Sources terbuka; Works tidak punya kartu Changes/Background tasks pada percakapan ini.
- **SR2 (Kecil)** Meta baris sumber: Works "[1] bps.go.id · 2026-09-…" (tanggal ISO dari `date_hint`), mockup "4 days ago" relatif.
- **SR3 (Kecil)** Jawaban terpilih Works tidak punya baris "Worked for 14s · 3 steps / Searched the web · 5 sources" (seed tanpa `tool_activity`).
- Keadaan `old`, `none`, `hover`, `focus`, `hl` berfungsi (jawaban terpilih berganti, "Answer 1 of 2", "No sources for this answer", baris tersorot).

### subagen
- **SG1 (Sedang)** Mockup: tiga kartu paralel (Running/Waiting/Done) dengan log langkah dan tombol Stop; Works pada seed: satu kartu "Peneliti · Running" (1 langkah, Open in Tasks, Copy log) dan grup "Subagents · N finished" yang harus dibuka. Avatar profil kustom ikon `code` violet tampil benar (`a-violet`), baris selesai berdurasi `0s`.

### side-chat
- **SC1 (Sedang)** `1280-expand`: panel side chat 640 dengan tab "Apa itu WAL?", ikon plus/sematkan/expand/tutup, dan kolom chat 380 px; pil "Chapters · 2" melayang menimpa baris teks pertama saat digulir (mockup menaruhnya di baris sendiri di atas). Lencana mode "Manual" di judul (mockup "Ask").
- **SC2 (Kecil)** `1024-side-overlay`/`1024-polos-overlay`: rail menjadi panel overlay seperti mockup; panel Works lebih lebar dan lebih tinggi (kartu terbuka semua, lihat SR1), tanpa tombol aksi di atas kolom.
- **SC3 (Kecil)** `bg-b1-menu`: struktur menu ⋯ sama (13 item, "Keep computer awake" bersakelar, pemisah sebelum Export); pada giliran tiruan sebagian besar item nonaktif (artefak stream tiruan). `bg-b3-tanpa-giliran`: menu muncul pada percakapan diam.

### chat-changes
- **CC1 (Sedang)** `plan`: kartu Rencana Works memuat Goal/Steps/Touches/Risk/Undo dan 4 tombol (Approve and run primer hitam, Run in Auto, Revise, Cancel); mockup: tag "Revision 1" di pojok kanan, tombol tanpa gaya primer hitam, dan baris "Listed D:\Backup · 214 items" di atas kartu.
- **CC2 (Kecil)** `done`: lihat G5.

### chat-stream
- **CS1 (Sedang)** `awal`: Works memuat grup "Reading files… 2.8s" dengan kartu per tool (Read `D:\Docs`, Read `pdf`) dan "Working… 0:04" di toolbar; mockup: baris ringkas "Working… 2s / Listed D:\Docs · 14 items / Loading skill pdf…" tanpa kartu, panel kanan tertutup, ada bilah "Replay".
- **CS2 (Kecil)** `crash-185`: Works memuat catatan Explain (garis putus-putus pada teks bergaris bawah) di kolom 1488–1920 tanpa crash. Sisi mockup tidak punya padanan (foto keadaan awal).

### activity-stream
- **AS1 (Sedang)** `run`: Works hanya memuat giliran ini (kartu `$ npm test` berspinner); mockup mengisi layar dengan Thought/Recalled/Searched/diff/PR dari satu giliran lengkap (data). Header "Working… 0:23" ada di toolbar kedua sisi.
- **AS2 (Sedang)** `wait`: kartu izin Works memakai kotak kode bernomor + "1 line · Copy" dan opsi bernomor; deskripsi "Publishes the branch so the PR can be opened." (frame `summary`) tidak tampil; mockup: header "Run command" + deskripsi + opsi ringkas. Terkait B1.
- **AS3 (Kecil)** `rec`: strip "Reconnecting…" di atas composer, composer "Queue a message for after this turn"; keadaan ini baru tercatat, belum dibandingkan piksel dengan mockup.

### Terbesar (untuk keputusan perbaikan)
1. B1 + AS2: kartu Approval tanpa deskripsi, kotak kode/header berbeda (berulang di kartu-inline dan activity-stream).
2. S1 + SB1: grup kanal/Starred sidebar belum sama (sebagian data, sebagian struktur; S2 gugur).
3. SR1 + SC2: kartu rail terbuka semua vs mockup ringkas.
4. SG1 + CS1 + CC1: struktur kartu subagen, grup activity, dan kartu Rencana.
5. G3: ukuran foto Works vs mockup (perlu keputusan metode).

## Cara mengulang
```bash
cd apps/desktop
node ../../node_modules/electron/install.js   # sekali, di worktree baru
npm run gerbang:mockup -- --section <id> --state all --widths 1280,1488,1712,1920 --themes light,dark --out D:/Temp/gerbang-p11c-full/<id>
npm run gerbang:mockup -- --section chat-stream --state crash-185,crash-185-rail-tutup --only works --widths 1488,1600,1712 --themes light,dark --out D:/Temp/gerbang-p11c-full/crash-185
```
Prasyarat: `npm ci` di akar, `npm run build` di `apps/ui`, Python backend (`WORKS_PYTHON` bila venv tidak di worktree).

## Batas pemeriksaan
Sekitar 30 pasangan dilihat langsung (7 seksi baru di 1280 terang, plus kartu baru dan sidebar-kanal); sisanya (1488/1920, tema gelap, Settings/Inbox lama) disimpulkan dari pola yang sama. Beda yang belum dilihat langsung mungkin ada. `rail-12` memakai badge jumlah Inbox seed (bukan 12). `a-violet` diperiksa dengan mata pada satu foto (tint violet benar); kontras tidak diukur.
