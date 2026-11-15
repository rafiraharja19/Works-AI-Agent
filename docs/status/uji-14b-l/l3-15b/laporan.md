# Laporan 14b-L L3.15b: Export PDF

Branch `fase-14b-l3-15b-export-pdf` (base `fase-14b-3c-integrasi`). Keputusan: [keputusan-3c/l3-15b.md](../../keputusan-3c/l3-15b.md).

## Yang dibangun
| Berkas | Isi |
|---|---|
| `apps/desktop/src/export-pdf.mjs` (baru) | `validateExportRequest` (html string ≤ 20 MB, nama berkas string), `safePdfName`, `exportPdf` dengan dependensi diinjeksi: dialog simpan → render → tulis; dibatalkan = tidak merender/menulis |
| `apps/desktop/src/main.mjs` | `renderPdf` (jendela tersembunyi: `javascript:false`, sandbox, permintaan non-file/data dibatalkan, navigasi dan jendela baru ditolak, berkas sementara dihapus) dan handler `export:pdf` (`assertTrusted`); hook uji `WORKS_TEST_PDF_PATH` hanya bila `!app.isPackaged` |
| `apps/desktop/src/preload.cjs`, `ui/src/lib/api.ts` | `window.works.desktop.exportPdf({ html, filename })` → `{ saved }` |
| `ui/src/components/chat-export-dialog.tsx` | opsi PDF (Markdown, PDF, HTML; hanya di desktop); PDF memakai HTML ekspor yang sama (chapter dan rentang ikut) |
| `ui/src/lib/i18n.tsx` | `bot.exportPdf`, `bot.exportPdfHint` (teks mockup) |

## Keamanan IPC (permukaan baru, satu kanal)
Argumen hanya `{ html, filename }` yang divalidasi tipe dan ukurannya di proses utama; jalur tujuan tidak pernah datang dari renderer (dialog simpan sistem), nama berkas dibersihkan (tanpa pemisah jalur, tanpa ekstensi lama). HTML dirender di jendela tanpa JS dan tanpa jaringan; HTML ekspor sudah meloloskan teks lewat `escapeHtml`. Pengirim wajib tepercaya (`assertTrusted`).

## Pengujian
- `node --test` desktop: `units.test.mjs` + `export-pdf.test.mjs` baru (3 tes, ditambahkan ke skrip `npm test`): 83 lulus. `e2e.mjs`: daftar kunci `desktop` dan penolakan argumen `exportPdf` diperbarui, **belum dijalankan lokal** (diserahkan ke CI).
- vitest: `chat-export-dialog.test.tsx` (3 baru), `chat-export.test.ts` (4), `controls-gate.test.tsx` (3), `design-tokens` (117), `motion` (6); lint 0 galat; `tsc` bersih.
- Electron nyata (`apps/desktop/test/l3-15b-export-pdf-interaksi.mjs`), terang + gelap 1280: **20/20** (urutan format, hint, Download menutup dialog, berkas `.pdf` 27 KB diawali `%PDF-`). Isi PDF diperiksa dengan pypdf: 1 halaman, berisi judul, chapter, dan pesan. Contoh: `light-contoh.pdf`, `dark-contoh.pdf`; tangkapan `light-pdf.png`, `dark-pdf.png`.
- Skrip `l3-15-dialog-export-interaksi.mjs` diperbarui (kini PDF tampil di desktop).

## Catatan
- Tampilan PDF = tata letak HTML ekspor (teks apa adanya, tanpa render Markdown), konsisten dengan opsi HTML.
- Akar lambatnya `side-chat-window.test.tsx` (L5.5) belum diselidiki di sub-fase ini.
