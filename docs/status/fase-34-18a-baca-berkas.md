# Fase 34.18a: baca dan pantau berkas dari disk

Cabang `fase-34-18a-baca-berkas`. Rencana: [rencana-pratinjau-berkas-tab.md](../design/rencana-pratinjau-berkas-tab.md). Kontrak: [ARCHITECTURE.md](../ARCHITECTURE.md) §15.2, batas keamanan: [security-model.md](../security-model.md) §22.

Status: audit terpisah selesai ([audit-34-18a.md](audit-34-18a.md)): layak merge sesudah koreksi T1 dan T4, keduanya sudah dikerjakan. PR #1101 menunggu merge.

## Diuji (2026-12-23, lokal)
- Backend: `test_file_preview_access`, `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene` lulus.
- Desktop `npm test`: 328 tes, 327 lulus, 1 dilewati.
- `typecheck` UI lulus, `lint` 0 error (86 warning), `build` UI selesai.
- Electron nyata (`apps/desktop/test/34-18a-baca-berkas-interaksi.mjs`, data sementara): 26/26, termasuk penolakan popout side chat.

## Belum diperiksa
- Symlink berkas ke UNC: mesin ini menolak membuat symlink berkas (tanpa Developer Mode), jadi tes itu dilewati. Cabang UNC diuji dengan junction dan `readLink` palsu.
- Dialog Windows asli (uji memakai `WORKS_TEST_PICK_PATH`), drive jaringan terpetakan, installer terpaket.

## Batas yang diketahui (dari audit)
- T2: hardlink berkas rahasia dengan nama lain terbaca. Celah lama terkait, layak jadi tugas sendiri: `resolve_path` tidak memanggil `forbidden_reason` di cabang folder izin, jadi agen bisa membaca `.env` di sana.
- T3: `desktop/file-preview-grants.json` bukan jalur terproteksi; alat yang punya izin tulis ke folder data bisa memalsukan izin (berlaku setelah Works dimulai ulang).
- T5: jendela tukar-berkas teoretis pada pemeriksaan identitas; uji acak 60 detik tidak membocorkan isi.
- T6: izin berkas pilihan tidak kedaluwarsa dan belum bisa dicabut.

## Untuk 34.18b
Tombol cabut izin berkas pilihan (T6).

Isi biner tidak dikirim, jadi gambar, PDF, dan Office belum bisa dipratinjau dari disk. Perlu daftar tipe yang boleh dikirim sebagai byte.
