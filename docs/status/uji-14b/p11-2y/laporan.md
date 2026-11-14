# 14b 11.2y: judul kelompok + warna kartu grouped

Branch `fase-14b-p11-2y-judul-warna-kartu`. Keputusan: P23–P25 (`docs/design/rencana-p11-2-perbaikan.md`).

## Token (satu sumber, `apps/ui/src/styles.css`)
Tidak ada nilai warna baru: token baru hanya alias ke token Works yang ada (`docs/design/apple-design.md`).

| Token | Terang | Gelap |
|---|---|---|
| `--grouped-bg` (latar halaman; util `bg-grouped`) | `var(--bg-elev)` = #f2f2f7 | `var(--bg)` = #1c1c1e |
| `--grouped-card` (kartu; util `bg-grouped-card`) | `var(--bg)` = #ffffff | `var(--card)` = #2c2c2e |
| `--pane-heading` (judul kelompok) | Settings `--text-body` = 14 px; `.page-scale`: `calc(var(--text-body) + 1px)` = 15 px | sama |

Dipakai: `PaneHeading` (600, `text-foreground`), `PaneCard`, latar isi Settings (`routes/settings.tsx`), `PageShell` (Tasks/Knowledge), Inbox (judul `SEC`, kartu item, kartu Updates). Inbox kini dibungkus `.page-scale` (isi 14, judul 15, seperti Tasks/Knowledge).

## Kontras (diukur di Electron, `metrik-sesudah.json`)
| | Terang | Gelap |
|---|---|---|
| Teks utama di kartu | 21:1 | 13,94:1 |
| Kartu vs latar halaman | 1,12:1 | 1,22:1 |

Kartu dibedakan oleh selisih warna + garis 0,5 px (kartu bukan komponen yang wajib 3:1; kontrol memakai `--border-emphasis`).
Penyesuaian kontras isi: di gelap `bg-surface` (#2c2c2e) sama dengan kartu, jadi trek progress Usage, chip vision Models, dan kotak pesan Workflows diganti `bg-surface-2`; hover tombol Inbox `hover:bg-surface` → `hover:bg-surface-2`.

## Hasil uji
- vitest UI penuh: 182 berkas / 1394 tes hijau (sebelum tes baru); tes baru pengunci token/judul di `page-shell.test.tsx` hijau.
- `test:ui-sweep --tier quick`: kegagalan baru 0.
- Electron (`apps/desktop/test/p11-2y-judul-kartu-interaksi.mjs`): sesudah 96/96. 8 halaman (Settings Appearance/Personal/Models, Tasks Scheduled/Reminders/Workflows, Knowledge Memory, Inbox) × terang/gelap × 1280/1712. PNG `p11-2y-sebelum-*` dan `p11-2y-sesudah-*` di folder ini; metrik JSON.

## Revisi pemilik: kalimat penjelas judul (via main chat)
Hanya judul 15/600 teks utama; kalimat sesudah titik tengah: ukuran sama, 400, `muted-foreground`. `PaneHeading` kini punya prop `note` (satu tempat; tanpa kelas tersebar). 22 judul di Tasks (Scheduled, Workflows, Activity, Notifications, Audit log, Reminders), Knowledge (Memory, Skills, Catalog, Tools, Search) dan 2 judul `SEC` Inbox (Needs your decision, Updates) mengikuti aturan yang sama. Settings tidak punya judul berpola ini.
- Uji Electron ulang hanya 1280 terang+gelap, semua halaman: 58/58; cek baru "penjelas 400, ukuran = judul, warna beda (muted)". PNG `p11-2y-sesudah-*-1280-*` diganti; PNG 1712 dari putaran pertama belum diperbarui (tidak diulang atas arahan).
- Tes: `page-shell.test.tsx` (kunci `note`), `inbox-decisions.test.tsx` (nama heading), vitest components+routes 914 hijau.

## Catatan keputusan kecil (mohon pemilik periksa)
- Latar sidebar Settings tidak diubah (`bg-surface`): di terang sama dengan latar isi (#f2f2f7), dipisah garis; di gelap sidebar #2c2c2e, isi #1c1c1e (seperti sebelumnya).
- Settings > Models & keys tidak punya `PaneHeading` (judul tiap kartu di dalam kartu), jadi tidak ada judul kelompok untuk diukur.

## Belum/Tidak dicek
- Tab Tasks Activity/Notifications/Audit, Knowledge Skills/Catalog/Search, dan bagian Settings lain di luar 3 yang diukur: tidak difoto; dicakup ui-sweep (0 gagal baru).
- Keadaan hover/fokus/kontrol di dalam kartu hanya diperiksa lewat grep `hover:bg-surface` + ui-sweep, tidak diuji satu per satu di gelap.
- Daftar baris Inbox: warna latar item selesai (`opacity-45`) tidak ditinjau terpisah.
- Mode kontras tinggi (`prefers-contrast`) tidak diuji; token mengikuti `--bg`/`--card` yang sudah ditimpa di sana.
