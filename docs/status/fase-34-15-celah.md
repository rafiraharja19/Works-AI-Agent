# Fase 34.15 (perbaikan celah, kode) — G-1, G-7, G-9

**Status:** kode + tes selesai; PR menunggu persetujuan pemilik (🔒 + UI, jangan merge sebelum disetujui). Keputusan pemilik 2026-12-17: "Perbaiki celah G-1..G-10 dulu sebelum uji".

| Celah | Perbaikan | Tes |
|---|---|---|
| G-1 | `clearData` (`apps/desktop/src/browser-tab.mjs`): `cookies` dan `cache` juga ke partisi agen `persist:works-agent-tab` (tab agen ditutup dan sewa dilepas lebih dulu); `history` menghapus seluruh berkas riwayat termasuk entri impor 34.14d; centang baru `bookmarks` ("Imported bookmarks") memanggil `bookmarkImport.remove` (fungsi "Delete imported data" 34.10, lengkap dengan audit jumlah). Dialog `clear-data-dialog.tsx`. | `browser-tab.test.mjs`, `clear-data-dialog.test.tsx`, Electron `test:fase-34-15-clear-data` (10/10, terang+gelap) |
| G-7 | `terminal-pty.mjs` `isSecretEnvName(name, value)`: nama memuat kata rahasia; `*_URL/_URI/_DSN/CONNECTION_STRING` dibuang hanya bila nilai berkredensial. Berlaku juga untuk Run code. | `terminal-pty.test.mjs` |
| G-9 | `workspace-provider.tsx` `closeOtherTabsAction`: side chat yang hilang karena tutup massal dihapus di server (sama dengan `closeTabAction`). | `workspace-side-chat-close.test.tsx` |

## Keputusan pemilik yang dicatat (tanpa perubahan kode)
- **G-3:** logo resmi Firefox tetap dipakai untuk 1.13.1 (diterima).
- **G-8:** penjaga sibuk tetap per folder kerja sesuai rancangan (diterima, bukan celah).
- **G-9 (sisa):** undo tab side chat yang ditutup **tidak dikerjakan**; ditunda setelah 1.13.1 dan tetap tercatat sebagai celah di ARCHITECTURE §16.5.

## Belum diverifikasi
- Penghapusan cookie partisi agen dengan situs nyata (G-4) hanya tingkat unit; Electron menguji dialog, riwayat, dan bookmark.
- Heuristik env bisa membuang variabel sah yang namanya memuat kata rahasia (mis. `TOKENIZERS_PARALLELISM`); diterima per spesifikasi.
- Celah G-2, G-4..G-6, G-10 di luar irisan ini.
