# Status: fase-32-7-sapuan-teks (Fase 32.7, GU3)

Cabang `fase-32-7-sapuan-teks`. Irisan: sapuan teks tampil (KT-1, X-01, X-02, X-04) + tambahan pemilik 2026-12-11: ukuran font Settings sama seperti Orca.

## Daftar temuan (sebelum mengedit)
Pemindai: `apps/ui/src/lib/text-sweep.test.ts` (literal string + teks JSX; komentar, pengenal, nilai peran, nama produk dan tema dikecualikan dengan alasan di berkasnya).

| Folder | X-01 (kamus) | X-02 (`...`) | X-02 (kapital) | X-04 (agent/assistant) | Total |
|---|---|---|---|---|---|
| `components/settings` | 25 | 0 | 0 | 29 | 54 |
| `components/knowledge` | 4 | 0 | 0 | 8 | 12 |
| `components/tasks` | 0 | 0 | 0 | 8 | 8 |
| `components/inspector` | 4 | 0 | 0 | 0 | 4 |
| `components` (berkas akar) | 1 | 0 | 4 | 0 | 5 |
| `lib` | 2 | 0 | 0 | 2 | 4 |
| `routes` | 0 | 0 | 0 | 0 | 0 |
| Total | 36 | 0 | 4 | 47 | 87 |

Catatan:
- `...` (tiga titik) di teks tampil: 0 temuan; sisa `...` hanya di kode (spread, regex, komentar).
- Kapital: nama produk/area (Google Drive, Claude Code, Open Settings, tema kode, font) dikecualikan; yang diubah hanya "Side Chat" → "Side chat" dan "Margin Explain" → "Margin explain".
- Bahasa Indonesia: pemindai 14.5-d sudah 0 temuan.
- Kamus: MCP server → connector; Compact → Shorten history; Webhook → "app trigger" (Start from another app); Tool hooks → Scripts around tools; Manifest folder → Your own catalog folder. Pengecualian: `developer-section.tsx` (Developer mode).
- Vault (mockup-works-unified.html dan lain) tidak memuat istilah-istilah ini; tidak ada bentrok.

## Font Settings sama seperti Orca (permintaan pemilik 2026-12-11)
Sumber tunggal: repo stablyai/orca (`src/renderer/src/components/settings/*`, `assets/main.css`). `works-design.md` dan mockup vault tidak dipakai untuk ukuran font Settings; Orca selalu menang. Ukuran dalam px (Interface text size = Default).

| Peran | Works sekarang | Orca | Token Works |
|---|---|---|---|
| Judul halaman pane (bar atas) | 14 semibold (`font-semibold`, mewarisi) | 24 semibold, line-height 1.25 | `--text-settings-title` (baru) |
| Deskripsi halaman (blurb) | 12 (`text-footnote`) | 14, line-height 24 | `--text-settings-page-desc` (baru) |
| Judul kelompok (`PaneHeading`) | 14 semibold (`--pane-heading` = body) | 15 semibold | `--pane-heading` = `--text-headline` (di `.settings-scale`) |
| Judul kartu (`PaneCard`) | 13 medium | 15 semibold (judul kelompok) | `--pane-card-title` = `--text-headline` |
| Label baris | 13 (`text-callout`) | 14, line-height 1.4 | `--text-callout` = `--text-body` (di `.settings-scale`) |
| Deskripsi baris / catatan | 12 (`text-footnote`) | 12.5, line-height 1.35 | `--text-footnote` = `--text-settings-detail` (baru, 12.5) |
| Nav sidebar | 13 | 13 | tetap |
| Label grup sidebar | 11 | 11 | tetap |
| Kolom Search | 13 | 13 | tetap |
| Badge | 11 / 12 | 12 | tetap (`text-caption`/footnote lokal) |

Cara: `.settings-scale` di wadah isi Settings (`routes/settings.tsx`) memetakan ulang token di dalam Settings saja (pola `.page-scale`), dan token baru ikut Interface text size Small/Large. Tidak ada nilai mentah di komponen. Halaman lain tidak disentuh.

## Hasil
- Pemindai `text-sweep.test.ts`: 0 pelanggaran (kecuali pengecualian tertulis di berkasnya). Vitest `components routes lib`: 262 berkas / 2054 tes hijau; typecheck dan lint (0 error) bersih.
- Keputusan: "Webhook" -> "app trigger" (kamus hanya memberi "Start from another app" untuk konsepnya); mode Developer tetap menyebut MCP; "Agent stopped" di Coding agents merujuk agen kode eksternal. Label menu desktop "Side Chat" ada di `apps/desktop/src/app-commands.json` (di luar irisan; tes `desktop-commands.test.ts` menguncinya), tidak diubah.
- Font Settings: commit terpisah; tangkapan layar before/after (terang+gelap, 720/1280/1920, 10 pane) dan `layar-*` (Chat, Inbox, Tasks, Knowledge, Skills & tools, Settings Remote) di `docs/design/screenshots/fase-32-7-sapuan-teks/`. Skrip `apps/desktop/test/32-7-sapuan-teks-interaksi.mjs`: 60/60 tanpa teks terpotong dan tanpa scroll horizontal.
- Menunggu: persetujuan pemilik atas tangkapan layar Settings. Jangan merge sebelum itu.

## Revisi pemilik 2026-12-12: ukuran Orca hanya di mode Full screen
Settings hanya punya satu tampilan, dialog; "fullscreen" adalah pilihan Appearance > Settings size > Full screen (`appearance.settingsSize === "fullscreen"`, atribut `data-settings-size="fullscreen"` di `<html>`, lihat `lib/appearance.ts`; variabel `--settings-w/h` jadi 100vw/100vh). Ukuran Orca aktif lewat `:root[data-settings-size="fullscreen"]` di `styles.css`; mode medium/small/large (modal) tidak berubah. Tidak memakai breakpoint lebar jendela.

Tabel akhir (px, Interface text size Default). "Modal" = ukuran lama, tidak berubah; "Sesudah" = Full screen.

| Peran | Modal (lama) | Orca | Sesudah (Full screen) | Cara |
|---|---|---|---|---|
| Judul modal "Settings" | 15 semibold | 14 (`text-sm`, SettingsHeader) | 14 | `--settings-modal-title` |
| Judul pane | 16 semibold | 24 | 24 | `--settings-pane-title` |
| Deskripsi pane | 12 | 14 | 14 | `--settings-pane-desc` |
| Judul kelompok / kartu | 13 | 15 | 15 | `--pane-heading`, `--pane-card-title` |
| Label baris | 13 | 14 | 14 | `--text-callout` = body |
| Deskripsi baris, catatan, empty state | 12 | 12.5 | 12.5 | `--text-footnote` = settings-detail |
| Badge, teks kecil dalam pane | 11 | 12 | 12 | `--text-caption` = settings-small |
| Tombol kecil (24), tab/segmen | 13 | 12 (`xs`) | 12 | `--text-control` = settings-small |
| Tombol 32, input | 14 / 13 | 14 | 14 / 14 | tetap body / callout |
| Sidebar: item 13, label grup 11, Search 13 | 13 / 11 / 13 | 13 / 11 / 13 | sama | tidak berubah |

Penelusuran: seluruh `components/settings/*` memakai token teks (`text-footnote` 193x, `text-callout` 73x, `text-body`, `text-caption`, `text-headline`), jadi pemetaan token di `.settings-scale` mencakup semua `*-section.tsx`, `pane-form.tsx` (PaneNote/paneInput) dan `kit.tsx` (PaneHeading/PaneCard/Row). Uji: `src/settings-font-scale.test.ts` (aturan hanya aktif di fullscreen) dan skrip Electron (ukuran terhitung): modal 15/16/12/13 tak berubah, fullscreen 14/24/14/15; 144 tangkapan lulus tanpa teks terpotong atau scroll horizontal.
