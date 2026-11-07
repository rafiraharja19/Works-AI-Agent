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

## Sub-phase → seksi dan keadaan

Status skrip Works: ✅ ada (dipakai langsung), ➕ ditambah oleh sub-phase terkait. Seksi bertanda *(0.3/0.4)* dibuat oleh mockup baru; id dipastikan di sana.

| Sub-phase | Seksi | Keadaan | Skrip Works |
|---|---|---|---|
| 5.1 Wadah sidebar dan rail | `sidebar` | expanded, rail, hidden | ➕ |
| 5.2 Baris nav sidebar | `sidebar` | expanded | ➕ |
| 5.3 Recents dan grup | `sidebar-kanal` | `all` | ✅ |
| 5.4 Filter kanal | `sidebar-kanal` | `all`, `desktop`, `whatsapp`, `telegram`, `email` | ✅ |
| 5.5 Baris terpilih dan titik status | `sidebar-kanal` | `all` | ✅ |
| 5.6 Toolbar halaman chat | *(0.3)* toolbar | bawaan | ➕ |
| 5.7 Isi menu ⋯ | *(0.3)* menu ⋯ | menu terbuka | ➕ |
| 5.8 Area chat, rail melayang, side chat | `side-chat` | bawaan | ➕ |
| 6.1 Urutan, motion, Environment | `sidebar`, `side-chat` | rail terbuka | ➕ |
| 6.2 Baris Git | *(0.3)* Environment | Git, popover, Connect GitHub | ➕ |
| 6.3 Context, Connectors, Background | `sidebar` | rail terbuka | ➕ |
| 6.4 Files | `sidebar` | kartu Files | ➕ |
| 6.5 Sources | `sources` | bawaan | ➕ |
| 6.6 Subagen | `subagen` | bawaan | ➕ |
| 7.1 Activity stream | `activity-stream`, `chat-changes` | `done`, `run`, `wait`, `stop`, `rec`; `done`, `fail`, `plan` | ➕ |
| 7.2 Choice dan Confirm | `kartu-inline` | `choice`, `confirm` | ✅ |
| 7.3 Kartu izin (Approval) | `kartu-inline` | `approval`, `approvalLong`, `approvalFile` | ✅ |
| 7.4 Keadaan kartu dan pil tunggu | `kartu-inline` | `answered`, `expired`, `cancelled` | ✅ sisi mockup; Works menunggu seed 1.3 |
| 7.5 Action row | `side-chat` | bawaan | ➕ |
| 7.6 Composer | `chat-changes` | bawaan | ➕ |
| 7.6b Bilah goal | `chat-changes` | `done`, `plan` | ➕ |
| 7.7 Chapters UI | `side-chat` | Chapters | ➕ |
| 7.8 Kartu berkas inline | `side-chat`, `chat-changes` | kartu berkas | ➕ |
| 7.9 Explain | `explain` | bawaan | ➕ |
| 7.10 Sitasi | `sources`, `explain` | sitasi | ➕ |
| 7.11 Isi side chat | `side-chat` | bawaan | ➕ |
| 8.1 Wadah modal Settings | `settings` | bawaan | ➕ |
| 8.2 Pane Settings (a–…) | `settings` | satu pane per butir | ➕ |
| 8.3 What Works remembers | `settings` | pane Memory | ➕ |
| 8.4 Keputusan langsung di Inbox | `inbox` | `wait` | ➕ |
| 8.5 Visual Inbox | `inbox` | `all`, `wait`, `chat`, `code`, `job` | ➕ |

Tombol keadaan seksi lain yang sudah dipetakan dari mockup: `activity-stream` dan `chat-changes` memakai `data-t`/`data-f` di atas; `inbox` memakai `data-f`. Seksi tanpa kontrol keadaan (mis. `sources`, `settings`) difoto pada keadaan awal; sub-phase menambahkan langkah klik lewat `mock`.
