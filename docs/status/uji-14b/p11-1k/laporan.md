# 11.1k Sweep ulang penuh gerbang (audit saja)

- Tanggal: 2026-11-13. Dasar: `origin/main` cf3bce6b (memuat 11.1e–11.1j, T10, 11.1l/PR 462). Alat: `npm run gerbang:mockup` (Electron nyata, `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh; Python dari venv checkout utama lewat `WORKS_PYTHON`).
- Lebar 1280/1488/1712/1920 × terang/gelap, `--state all`, 11 seksi: 584 foto Works dan 664 foto mockup. Pemeriksa crash #185: `chat-stream` `crash-185` + `crash-185-rail-tutup`, lebar 1488/1600/1712, terang+gelap (12 foto Works). Mentah di `D:/Temp/gerbang-p11k` (di luar repo, tidak di-commit).
- PNG berdampingan di folder ini (kiri mockup, kanan Works, lebar 700 px tiap sisi, 128 warna): 17 keadaan × 1280/1712 × terang/gelap = 68 berkas, hanya untuk beda **tetap**/**baru**: `<seksi>-<keadaan>-<tema>-<lebar>-berdampingan.png`.
- Tidak ada perubahan kode UI, skrip gerbang, atau seed. `--list`: 11 seksi.

## Ringkasan

- **Tidak ada beda Besar tersisa.** Semua B*, S*, I* Besar dari 11.1 sudah gugur atau dipastikan artefak seed (11.1b, 11.1d) dan diperbaiki (11.1e–11.1j, 11.1l).
- Tetap: 2 Sedang (T2, T3 Settings), selebihnya Kecil. Baru: 5, semuanya Kecil (satu kemungkinan artefak foto, dua di gerbang).
- **Galat konsol: 0** (`console.json` semua 12 folder `[]`). **Crash: 0** (tidak ada `targetCrashed`, tidak ada koneksi CDP putus). Crash #185 tidak tereproduksi (lihat bawah).

## Ringkasan per seksi

| Seksi | Keadaan mockup | Difoto di Works | Konsol | Beda tetap/baru |
|---|---|---|---|---|
| kartu-inline | 9 | 9 | 0 | K3 sengaja; G6 baru |
| sidebar-kanal | 6 | 5 (`satu-a` mockup saja) | 0 | SB5 baru |
| inbox | 3 | 3 | 0 | N3 judul, "Add to job permissions" (seed); G7 |
| settings | 30 | 24 (6 mockup saja) | 0 | T1, T2, T3, T5; ST6 baru |
| sidebar | 8 | 8 | 0 | SB3, SB4 |
| sources | 6 | 6 | 0 | SR3 (seed); SR4 baru |
| subagen | 5 (termasuk `menunggu`) | 3 (2 `null`: browser) | 0 | SG1 residu |
| side-chat | 6 | 5 (`bg-b2-sesudah` `null`) | 0 | – |
| chat-changes | 2 | 2 | 0 | CC1/CC2 artefak seed |
| chat-stream | 1 + 2 | 3 | 0 | residu data |
| activity-stream | 5 | 5 | 0 | AS3 tidak dapat dinilai; G7 |

Total keadaan mockup 83; 76 berpasangan di Works (584 foto); 7 hanya sisi mockup (`models-awal`, `appearance-sorotan`, `usage-budget`, `access`, `personal`, `automations`, `satu-a`) ditambah 3 `null` Works (`browser-kontrol`, `browser-jejak-kosong`, `bg-b2-sesudah`).

## Status semua beda lama

Status: **gugur** | **sengaja** (keputusan pemilik tercatat) | **tetap** (+tingkat) | **artefak** (data seed/stream tiruan). Bukti = PNG mentah `D:/Temp/gerbang-p11k/<seksi>/<seksi>-<keadaan>-<tema>-<lebar>-{mockup,works}.png`, atau berkas di folder ini.

| Beda | Status | Bukti |
|---|---|---|
| B1 Approval tanpa header/kotak kode | **gugur** | `kartu-inline-approval`: header "Run command"/"Run code", deskripsi, kotak kode bernomor "17 lines · Copy", "Expires in", 3 opsi |
| B2 Approval file edit | **gugur** | `kartu-inline-approvalFile`: "Edit file a.txt", diff bernomor `+2 −1 lines · Copy`, 3 opsi |
| B3 Confirm 2 opsi | **gugur** | `kartu-inline-confirm`: "Open the PR now?" + Open PR (Ctrl ⏎) / Not now. `choice` Works memakai data seed 3 langkah (artefak) |
| B4 Foto kartu tanpa kolom chat | **gugur** | foto `#main` memuat kolom chat, pil "Works is waiting for your answer", composer |
| S1 Recents datar | **gugur** | `sidebar-kanal-all`: Starred + grup kanal (Desktop 26) |
| S2 Filter kanal | **gugur** | bilah All · Desktop · WhatsApp · Telegram · Email; `whatsapp` memfilter |
| S3 Chrome sidebar | **sengaja** | badge pil tint dan judul 14/600 sudah mengikuti mockup (11.1f); tombol tutup dan hint "Ctrl K" dipertahankan (5.1a varian B); lebar 280 px keputusan pemilik 2026-11-13 |
| S4 Titik status | **gugur** | titik biru (generating), abu (unread), oranye (menunggu) |
| I1 Keputusan Inbox | **gugur** | `inbox-awal`: Allow once · Deny · Review/Open chat per kartu |
| I2 Struktur Inbox | **gugur** | 4 kartu keputusan; "Updates · merged from Tasks › Notifications"; tanpa Details. Sisa judul/ikon: lihat N3 |
| I3 Chrome Inbox | **gugur** | foto elemen `#main`, Recents seed ringkas |
| I4 Tombol primer biru | **gugur** | semua tombol Inbox netral |
| T1 Modal/toast Settings | **tetap (Kecil)** | `settings-notif-tersimpan`: toast hijau "Saved" kiri bawah vs pil hitam di tengah modal; Works = jendela penuh |
| T2 Diagnostics | **tetap (Sedang)** | `settings-diag-awal`: kartu "Backend status" dan "Capabilities" tambahan; "0 providers ready" (data) |
| T3 Developer | **tetap (Sedang)** | `settings-dev-nyala`: kartu "Works as an MCP server" (toggle, Address, Token Create/Copy) dan "Tools"; mockup Token bertopeng + "Saved 18% of input tokens"; build `v1.9.8` vs "commit … · electron 33" |
| T4 Appearance | **gugur** | nav Settings terpotong pada 600 px di kedua sisi; Theme Light vs System = data |
| T5 Padding/galat font | **tetap (Kecil)** | `settings-appearance-font-salah`: pesan galat sama; padding vertikal kartu sedikit beda |
| SB1 Starred/Ctrl K | **sengaja** | Starred tampil; tombol tutup + "Ctrl K" dipertahankan |
| SB2 Badge rail | **gugur** | lingkaran solid 16 px; angka 18 = jumlah Inbox seed (mockup 3, data) |
| SB3 Baris folder/Git rail | **tetap (Kecil)** | `sidebar-folder-b`/`folder-b-hover`: kartu Environment tertutup bawaan (11.1i), sehingga baris folder/Git/"Change…" tidak terlihat; tidak dapat dibandingkan |
| SB4 Menu berkas | **artefak** | `sidebar-files-c-menu`: hanya "Jump to message" (artefak dokumen seed) |
| SR1 Kartu rail terbuka semua | **gugur** | `sources-latest`: semua tertutup kecuali Sources (keputusan 11.1i) |
| SR2 Meta tanggal ISO | **gugur** | "1 month ago" |
| SR3 "Worked for … / Searched" | **artefak** | seed tanpa `tool_activity`; tidak diperbaiki (seed dilarang diubah) |
| SG1 Subagen paralel/Waiting | **gugur** | `subagen-menunggu`: kartu "Penulis · Waiting for pe…" dengan Stop (11.1l). Residu Kecil: label terpotong di rail sempit (`title` penuh); seed 2 kartu vs 3 di mockup (data) |
| SC1 Chapters, lencana | **gugur** / **sengaja** | pil "Chapters · 2" baris sendiri (11.1i); lencana "Manual" vs "Ask" = sengaja (keputusan 2026-11-13) |
| SC2 Overlay 1024 | **gugur** | rail overlay ringkas; mockup `side-chat` membuka Environment, konflik tercatat di 11.1i (ikut `sources`) |
| SC3 Menu ⋯ | **artefak** | struktur sama; item nonaktif = stream tiruan |
| CC1 Kartu Rencana | **sengaja** + **artefak** | tombol "Approve and run" primer hitam = keputusan pemilik (di mockup `--fill-primary` tak terdefinisi, tampil netral). Tag "Revision N" ada di UI (11.1g) tetapi seed tanpa `revision`; baris "Listed D:\Backup · 214 items" tak ada di seed |
| CC2 / G5 Footer "Changed N files" | **artefak** | `chat-changes-done` memakai riwayat demo; penyebab (dugaan dari kode, 11.1h): `demo-workspace` tak diizinkan sehingga checkpoint `unavailable`; belum dikonfirmasi |
| CS1 Stream chat | **gugur** | `chat-stream-awal`: baris ringkas "Listed D:\Docs · 1 item / Reading files…" (11.1h). Sisa data: "1 item" vs "14 items", tanpa "Loading skill pdf…" (stream tiruan) |
| CS2 crash-185 | **gugur** | lihat bagian Crash #185 |
| AS1 Giliran `run` | **sengaja** | Works hanya baris ringkas "Running a command…" selama stream (keputusan CS1 11.1h); mockup memuat giliran lengkap (data) |
| AS2 Kartu izin `wait` | **gugur** | kartu "Run command", "Expires in 9:41", kotak kode bernomor |
| AS3 `rec` | **tidak dapat dinilai** | strip "Reconnecting…" dan composer di luar potongan foto yang dilihat; foto `rec` Works hanya menampilkan giliran pengguna dan kolom kosong |
| K1 `answered` | **gugur** | "Answered · Approach: … · Scope: … Show" sama strukturnya |
| K2 `expired` | **gugur** | "Run command · Expired", kotak kode redup, "The command was not run" |
| K3 `chatDiff` | **sengaja** | diff di chat berada dalam kartu "Edited 1 file" + "edited 1 file +3 −1": ikut `activity-stream` (keputusan 11.1h) |
| G1 Seksi tanpa skrip | **gugur** | 11 seksi berskrip |
| G2 Konsol/crash | **gugur** | `console.json` direkam; 0 entri |
| G3 Ukuran foto | **gugur** | foto elemen yang sama (11.1e) |
| G4 Bug skrip filter kanal | **gugur** | filter terbaca benar |
| G5 | lihat CC2 | |
| N1 Label filter terpotong | **gugur** | label utuh pada 280 px; bilah agak rapat di tepi kanan (Email) |
| N2 "Not now"/"Open chat" | **gugur** | kartu skill punya "Not now"; kartu chat "Open chat" |
| N3 Judul kartu Inbox | **tetap (Kecil)** | "Question in: …" vs "Chat is waiting for you: …", "Skill: …" vs "Supervisor suggests…" (judul dari backend); kartu izin job memuat "Open chat" yang tak ada di mockup; ikon baris Updates beda; "Add to job permissions" tak tampil (job seed tanpa amplop) |

## Beda baru

Tidak ada yang tampak berasal dari PR gelombang 1/2 (11.1e–11.1j, T10, 11.1l): setiap beda di bawah tidak berhubungan dengan berkas yang diubah PR itu (SB5: 11.1f hanya mengubah badge/judul, bukan warna label nav). Tidak ada regresi baru yang terlihat.

- **SB5 (Kecil)** `sidebar-kanal-all`, `sidebar-expanded`: label nav (New chat/Search/Inbox/Knowledge/Tasks) abu di Works, hitam di mockup (terang dan gelap, 1280 dan 1712). Glyph ikon juga beda. Bilah filter menyentuh tepi kanan.
- **SR4 (Kecil)** `sources-latest`: kartu Environment Works hanya ikon gear tanpa ringkasan model ("Gemini 2.5 Pro"); kartu "Changes" dan "Background tasks" tidak ada pada data seed.
- **ST6 (Kecil, kemungkinan artefak foto)** `settings-*`: foto elemen `[role=dialog]` di Works berlatar abu di bagian atas (piksel 229,229,234 terang; 58,58,60 gelap) dan tombol tutup berfokus, sedangkan mockup putih (255; 28,28,30). Foto jendela penuh (`notif-tersimpan`) panelnya putih. Perlu dilihat langsung (11.2).
- **G6 (Kecil, gerbang)** `kartu-inline-*`: `cropW` 800 memotong `#main` di tengah sehingga judul toolbar terpotong di kiri pada foto Works.
- **G7 (Kecil, gerbang)** `inbox` `done`/`updates` dan semua keadaan `activity-stream` (`run`/`wait`/`rec`/`done`/`stop`): sisi mockup identik dengan keadaan awal (tombol keadaan tidak mengubah tampilan terpotret), jadi tidak sebanding.
- Artefak seed yang terlihat di semua foto jendela penuh Works (bukan beda UI): spanduk "Works is not connected to an AI provider yet, so it cannot answer." + "Finish setup" (seed tanpa provider). Tidak diperiksa apakah sudah ada di sweep 11.1c.

## Galat konsol dan crash

- `console.json`: 0 entri di activity-stream, chat-changes, chat-stream, crash-185, inbox, kartu-inline, settings, side-chat, sidebar-kanal, sidebar, sources, subagen. Tidak ada `exception`, `console.error`, `Log` error, `targetCrashed`, atau koneksi CDP putus. Batas: hanya yang muncul saat memuat dan memotret (tanpa interaksi acak).
- **Crash #185 (ChatExplainGutter):** "Gerbang · Explain 3 giliran" dengan catatan Explain (garis putus-putus pada teks) dipotret di 1488/1600/1712 (terang+gelap, rail terbuka dan tertutup, 12 foto) dan di 1280/1488/1712/1920 pada sweep `chat-stream`: **tidak crash**, tidak ada galat konsol. Tidak teruji: jendela fisik/DPI berbeda dan interaksi (hover/klik catatan, resize jendela hidup); gerbang hanya memuat dan memotret.

## Cara mengulang

```bash
cd apps/desktop
npm run gerbang:mockup -- --section <id> --state all --widths 1280,1488,1712,1920 --themes light,dark --out D:/Temp/gerbang-p11k/<id>
npm run gerbang:mockup -- --section chat-stream --state crash-185,crash-185-rail-tutup --only works --widths 1488,1600,1712 --themes light,dark --out D:/Temp/gerbang-p11k/crash-185
```

Prasyarat: `npm ci` di akar, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`, `WORKS_PYTHON` ke venv checkout utama bila worktree tanpa venv. Dua `npm ci` paralel di worktree yang sama merusak `node_modules`; jalankan satu kali.

## Untuk 11.2 (demo pemilik)

**Beda tetap untuk dilihat:**
1. Settings > Diagnostics dan Developer (T2, T3, Sedang): kartu tambahan di Works yang tidak ada di mockup; keputusan: pertahankan atau selaraskan.
2. Inbox: judul kartu pertanyaan/skill (N3) dan tombol "Add to job permissions" pada job beramplop.
3. Sidebar: warna label nav (SB5); rail: baris folder/Git di kartu Environment tertutup (SB3).
4. Rail: Environment tanpa ringkasan model; kartu Changes/Background tasks (SR4).
5. Settings: toast "Saved" (T1), latar abu foto elemen (ST6, lihat langsung di jendela nyata).

**Keputusan sengaja untuk dikonfirmasi ulang:** sidebar 280 px (mencabut 240), lencana mode "Manual" (bukan "Ask"), "Approve and run" primer hitam, diff chat dalam kartu "Edited 1 file" (K3), baris ringkas saat stream lalu grup+kartu sesudah selesai, tombol tutup sidebar + "Ctrl K", rail ikut `sources` (kartu tertutup) padahal mockup `side-chat` membuka Environment, "Not now" Inbox hanya lokal (localStorage).

**Keadaan yang tidak bisa difoto gerbang (lihat langsung di aplikasi):**
- Kartu Browser activity (`browser-kontrol`, `browser-jejak-kosong`) dan "Moved turn" (`bg-b2-sesudah`).
- Strip "Reconnecting…" (`rec`) dan transisi stream → selesai (animasi); hover/klik catatan Explain, resize jendela hidup, DPI berbeda (crash #185).
- Footer "Changed N files · View changes · Roll back" dan tag "Revision N" (butuh data seed/giliran nyata).
- Keadaan hidup (`run`/`wait`/`rec`, `bg-b1-menu`) memakai stream tiruan: kartu izin redup dan item menu nonaktif adalah artefak.
- Toast `notif-tersimpan` dan popover tema kode: foto jendela penuh vs elemen.

## Batas pemeriksaan

Sekitar 39 pasangan dilihat langsung (semua di 1280 terang): kartu-inline 8 keadaan, sidebar-kanal 2, inbox 3, settings 6, sidebar 4, sources 2, subagen 3, side-chat 3, chat-changes 2, chat-stream 2, activity-stream 4. Ditambah satu pasangan 1712 gelap (`sidebar-kanal-all`). Sisanya (1488/1920, tema gelap hampir semua, 24 keadaan Settings yang tidak dilihat, `stop`/`done` activity-stream, `choice`) disimpulkan dari pola yang sama dan dari seksi yang sama sebelum perbaikan. PNG berdampingan 1712 dan gelap dibuat otomatis dan tidak semuanya dilihat satu per satu. Warna dan px persis tidak diukur.
