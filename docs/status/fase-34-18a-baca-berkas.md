# Fase 34.18a: baca dan pantau berkas dari disk

Cabang `fase-34-18a-baca-berkas`. Rencana: [rencana-pratinjau-berkas-tab.md](../design/rencana-pratinjau-berkas-tab.md). Kontrak: [ARCHITECTURE.md](../ARCHITECTURE.md) §15.2, batas keamanan: [security-model.md](../security-model.md) §22.

Status: kode, dokumen, dan uji lokal selesai; PR menunggu CI lalu audit terpisah sebelum merge.

## Diuji (2026-12-23, lokal)
- Backend: `test_file_preview_access`, `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene` lulus.
- Desktop `npm test`: 327 tes, 326 lulus, 1 dilewati.
- `typecheck` UI lulus, `lint` 0 error (86 warning), `build` UI selesai.
- Electron nyata (`apps/desktop/test/34-18a-baca-berkas-interaksi.mjs`, data sementara): 26/26, termasuk penolakan popout side chat.

## Belum diperiksa
- Symlink berkas ke UNC: mesin ini menolak membuat symlink berkas (tanpa Developer Mode), jadi tes itu dilewati. Cabang UNC diuji dengan junction dan `readLink` palsu.
- Dialog Windows asli (uji memakai `WORKS_TEST_PICK_PATH`), drive jaringan terpetakan, installer terpaket.

## Untuk 34.18b
Isi biner tidak dikirim, jadi gambar, PDF, dan Office belum bisa dipratinjau dari disk. Perlu daftar tipe yang boleh dikirim sebagai byte.
