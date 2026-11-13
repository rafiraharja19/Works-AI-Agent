# Gerbang kesesuaian mockup

Alat: [`apps/desktop/scripts/gerbang-mockup.mjs`](../../apps/desktop/scripts/gerbang-mockup.mjs). Memotret seksi [`mockup-14b.html`](mockup-14b.html) dan Works pada keadaan, lebar, dan tema yang sama, lalu menyusun pasangan PNG dan `index.html` berdampingan di folder keluaran sementara. Dipakai di langkah 6 "Aturan kerja tiap sub-phase" ([rencana](rencana-perbaikan-pasca-audit-14b.md)).

## Cara pakai

```bash
cd apps/desktop
npm run gerbang:mockup -- --list
npm run gerbang:mockup -- --section kartu-inline --state approval --widths 1280,1712 --themes light,dark --out D:/Temp/gerbang-p7-3
```

| Argumen | Arti | Bawaan |
|---|---|---|
| `--section <id>` | id seksi mockup (wajib) | |
| `--state a,b` / `all` | keadaan (tombol `.st`/`.ctl`/`data-f` di seksi) | `all` |
| `--widths` | lebar viewport, px | `1280,1712` |
| `--themes` | `light`, `dark` | `light,dark` |
| `--only mockup\|works` | hanya satu sisi | keduanya |
| `--out` | folder keluaran (di luar repo) | `%TEMP%/gerbang-mockup-<waktu>` |

- Prasyarat Works: `npm run build` di `apps/ui`, `npm ci` di akar, Python backend (`services/agent/.venv` atau `WORKS_PYTHON`). Prasyarat mockup: Chrome atau Edge (`CHROME_PATH` untuk menimpa); ikon Tabler dimuat dari CDN, jadi perlu internet.
- Works dijalankan lewat Electron dengan `WORKS_DATA_DIR` sementara yang diisi `seed_ui_audit.py`. DB nyata tidak pernah disentuh; folder sementara dihapus di akhir.
- Mockup dirender sebagai halaman mandiri pada lebar yang diminta (srcdoc iframe seksi). Works difoto pada selector keadaan (mis. `[data-question-card]`), bukan seluruh jendela.
- Keadaan yang belum punya data/UI di Works tetap difoto di sisi mockup; `index.html` mencatat "belum ada data/UI" di sisi Works. Catatan itu ikut jadi "beda tersisa" di PR.
- Lampirkan PNG pilihan di PR sub-phase dan catat beda yang tersisa. Contoh keluaran: [`docs/status/uji-14b/p1-2/`](../status/uji-14b/p1-2/).

## Menambah seksi atau keadaan

Tambahkan entri di `SECTIONS` pada skrip: `mock` = selector tombol keadaan di seksi mockup, `works` = `{ title | route, click, shot }` (judul percakapan seed, ekspresi JS sesudah halaman termuat, selector elemen yang difoto) atau `null` bila Works belum punya. Sub-phase yang memakai seksi baru menambahkannya di PR yang sama (data seed baru lewat 1.3).

## Cakupan Works per seksi (11.1c)

Seed gerbang = `seed_ui_audit.py` (dasar) + `--demo` + `--gerbang` (`seed_gerbang`: kartu Answered/Cancelled, chat diff, 2 percakapan sumber, profil subagen violet, chat Explain 3 giliran) + `--demo-running` sesudah backend menyala (run subagen berjalan). Percakapan dikenali lewat judul (`Gerbang · …`, `[Demo] …`).

| Seksi | Keadaan | Works difoto | Works `null` (alasan) |
|---|---|---|---|
| `sidebar` | 8 | `expanded`, `rail`, `rail-12` (badge angka = jumlah Inbox seed, bukan 12), `folder-b`, `folder-b-hover`, `files-c`, `files-c-hover`, `files-c-menu` | – |
| `sources` | 6 | semua | – |
| `subagen` | 4 | `awal`, `a-violet` | `browser-kontrol`, `browser-jejak-kosong` (kartu Browser activity tersembunyi bila browser mati; seed tidak menyalakannya) |
| `side-chat` | 6 | `1280-expand`, `1024-side-overlay`, `1024-polos-overlay`, `bg-b1-menu`, `bg-b3-tanpa-giliran` | `bg-b2-sesudah` (kartu "Moved turn" butuh giliran lambat sungguhan; lihat `test/p5-7c-bg-giliran-interaksi.mjs`) |
| `chat-changes` | 2 | `done`, `plan` | – |
| `chat-stream` | 1 + 2 | `awal` (giliran hidup), `crash-185`, `crash-185-rail-tutup` | – |
| `activity-stream` | 5 | semua (`run`, `wait`, `rec` = giliran hidup lewat stream tiruan; `done`, `stop` = riwayat demo) | – |
| `kartu-inline` | 9 | semua (`answered`/`cancelled` = jawaban/Stop di UI pada percakapan yang dibuat ulang tiap foto) | – |

Opsi `works` tambahan: `rail` (rail sesi terbuka), `sidebar` (`"rail"`/`"hidden"`), `sideLayout`, `width` (paksa lebar viewport, mis. 1024), `ready` (selector yang ditunggu), `press` (tombol dari Node, mis. Ctrl+;), `live` (`run`/`wait`/`stream`/`rec`: giliran dengan stream SSE tiruan), `hover` (selector yang di-hover), `reseed` (buat ulang kartu tertunda sebelum foto).

Konsol dan crash: galat konsol (`console.error`, `exception`, `Log` error) dan `Inspector.targetCrashed` per seksi/keadaan/tema/lebar disimpan di `console.json` pada folder keluaran dan ditampilkan di bagian atas `index.html`. Koneksi CDP yang putus saat memotret dicatat sebagai `crash-atau-koneksi-putus`; gerbang menyambung ulang dan melanjutkan. Pemeriksa crash #185: `--section chat-stream --state crash-185,crash-185-rail-tutup --widths 1488,1600,1712`.

## Sub-phase → seksi dan keadaan

Status skrip Works: ✅ ada (dipakai langsung), ➕ ditambah oleh sub-phase terkait. Seksi bertanda *(0.3/0.4)* dibuat oleh mockup baru; id dipastikan di sana.

| Sub-phase | Seksi | Keadaan | Skrip Works |
|---|---|---|---|
| 5.1 Wadah sidebar dan rail | `sidebar` | expanded, rail, hidden | ✅ (11.1c) |
| 5.2 Baris nav sidebar | `sidebar` | expanded | ✅ (11.1c) |
| 5.3 Recents dan grup | `sidebar-kanal` | `all` | ✅ |
| 5.4 Filter kanal | `sidebar-kanal` | `all`, `desktop`, `whatsapp`, `telegram`, `email` | ✅ |
| 5.5 Baris terpilih dan titik status | `sidebar-kanal` | `all` | ✅ |
| 5.6 Toolbar halaman chat | *(0.3)* toolbar | bawaan | ➕ |
| 5.7 Isi menu ⋯ | *(0.3)* menu ⋯ | menu terbuka | ➕ |
| 5.8 Area chat, rail melayang, side chat | `side-chat` | bawaan | ✅ (11.1c) |
| 6.1 Urutan, motion, Environment | `sidebar`, `side-chat` | rail terbuka | ✅ (11.1c) |
| 6.2 Baris Git | *(0.3)* Environment | Git, popover, Connect GitHub | ➕ |
| 6.3 Context, Connectors, Background | `sidebar` | rail terbuka | ✅ (11.1c) |
| 6.4 Files | `sidebar` | kartu Files | ✅ (11.1c) |
| 6.5 Sources | `sources` | bawaan | ✅ (11.1c) |
| 6.6 Subagen | `subagen` | bawaan | ✅ (11.1c) |
| 7.1 Activity stream | `activity-stream`, `chat-changes` | `done`, `run`, `wait`, `stop`, `rec`; `done`, `fail`, `plan` | ✅ (11.1c) |
| 7.2 Choice dan Confirm | `kartu-inline` | `choice`, `confirm` | ✅ |
| 7.3 Kartu izin (Approval) | `kartu-inline` | `approval`, `approvalLong`, `approvalFile` | ✅ |
| 7.4 Keadaan kartu dan pil tunggu | `kartu-inline` | `answered`, `expired`, `cancelled`, `chatDiff` | ✅ (11.1c) |
| 7.5 Action row | `side-chat` | bawaan | ✅ (11.1c) |
| 7.6 Composer | `chat-changes` | bawaan | ✅ (11.1c) |
| 7.6b Bilah goal | `chat-changes` | `done`, `plan` | ✅ (11.1c) |
| 7.7 Chapters UI | `side-chat` | Chapters | ✅ (11.1c) |
| 7.8 Kartu berkas inline | `side-chat`, `chat-changes` | kartu berkas | ✅ (11.1c) |
| 7.9 Explain | `explain` | bawaan | ➕ |
| 7.10 Sitasi | `sources`, `explain` | sitasi | ✅ (11.1c) |
| 7.11 Isi side chat | `side-chat` | bawaan | ✅ (11.1c) |
| 8.1 Wadah modal Settings | `settings` | bawaan | ➕ |
| 8.2 Pane Settings (a–…) | `settings` | satu pane per butir | ➕ |
| 8.3 What Works remembers | `settings` | pane Memory | ➕ |
| 8.4 Keputusan langsung di Inbox | `inbox` | `wait` | ➕ |
| 8.5 Visual Inbox | `inbox` | `all`, `wait`, `chat`, `code`, `job` | ➕ |

Tombol keadaan seksi lain yang sudah dipetakan dari mockup: `activity-stream` dan `chat-changes` memakai `data-t`/`data-f` di atas; `inbox` memakai `data-f`. Seksi tanpa kontrol keadaan (mis. `sources`, `settings`) difoto pada keadaan awal; sub-phase menambahkan langkah klik lewat `mock`.

## Elemen foto sama di kedua sisi (11.1e, G3)

Foto = elemen, bukan jendela. Ukuran foto = ukuran CSS elemen (`offsetWidth`; elemen mockup di dalam `.app` yang diskalakan transform difoto pada ukuran aslinya). `cropW` pada seksi memotong elemen yang lebih lebar di tengah ke lebar itu di kedua sisi. Tinggi mengikuti isi/viewport masing-masing.

| Seksi | Mockup | Works | Catatan |
|---|---|---|---|
| `kartu-inline` | `#tabs + div` (panel kolom chat + composer) | `#main` (toolbar + kolom + pil + composer) | `cropW` 800. `[data-chat-column]` saja tidak memuat pil dan composer (menutup B4) |
| `sidebar-kanal` | `#sbMulti` (280 px) | `aside[data-sidebar-mode]` (240 px) | selisih lebar = beda desain N1, bukan metode |
| `sidebar` (`expanded`, `rail`, `rail-12`) | `#sb` | `aside[data-sidebar-mode]` | keadaan `folder-b`/`files-c*` tetap seperti semula (kartu rail) |
| `settings` | `.mod` (900×600) | `[role=dialog]` | keadaan tanpa `shot` di Works (popover tema kode, toast): `#vp` ↔ viewport penuh |
| `inbox` | `#app .main` | `#main` | sidebar tidak ikut; seed `--compact` memberi 4 kartu |
| `chat-changes` | `.main` | `#main` | |
| `subagen`, `sources`, `side-chat`, `chat-stream`, `activity-stream`, `sidebar` (`folder-b*`, `files-c*`) | tetap: `body`/`#vp`/`#shot`/`#as` | tetap: viewport penuh atau rail | tanpa padanan elemen. `subagen`: mockup hanya memuat satu kartu (`.ins` 330×192), rail Works memuat semua kartu. `side-chat`, `chat-stream`: yang dibandingkan adalah tata letak jendela (rail, overlay). `activity-stream`: `#as` widget terpisah, di Works stream hidup berada di kolom chat. `sources`: mockup memuat tombol keadaan + keterangan |

Seed tambahan (`seed_ui_audit.py --gerbang`): `Gerbang · confirm 2 opsi` (kartu 2 opsi, bentuk `confirmPair`), `Gerbang · status generating` (`ai_status` generating, `ai_status_at` sekarang) dan `Gerbang · status unread` (`unread=1`). Sapuan `generating` basi (15 menit) tidak menyentuhnya, tetapi lampu hilang bila satu proses gerbang lebih lama dari itu. `seed_p8_5.py --compact` (otomatis untuk `--section inbox`): hanya 4 kartu keputusan (izin job, skill, MCP, chat menunggu), tanpa item Done, Recents hanya 2 percakapan.
