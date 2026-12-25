# Status 34.19c: simpan aman .docx, .xlsx, .csv

Cabang `fase-34-19c-simpan`. Rencana: [../design/rencana-fase-34-19c-simpan-aman.md](../design/rencana-fase-34-19c-simpan-aman.md). PR 🔒: merge hanya dengan persetujuan pemilik.

- [x] Rencana tersimpan
- [x] Tes ditulis lebih dulu dan gagal sebelum implementasi
- [x] Desktop
- [x] Backend
- [x] Tipe jembatan `api.ts`
- [x] Dokumen (`security-model.md`, API, code-map, ARCHITECTURE)
- [ ] Uji Electron untuk IPC: **belum lulus** (lihat di bawah)
- [ ] PR dan `ci-ok`

## Verifikasi (2026-12-25)

- Python terfokus sesudah merge `origin/main` (`test_route_inventory`, `test_docs_sync`, `test_repo_hygiene`, `test_file_save`, `test_file_preview_access`, `test_folder_confirm`, `test_rollback`): 83 tes OK, 1 dilewati.
- `node --test` (file-save, file-preview, folder-confirm) sesudah merge: 65 tes, 64 lulus, 1 dilewati.
- `typecheck -w @works/ui` lulus; `lint -w @works/ui` 0 error, 92 warning. `npm run build -w @works/ui` lulus.
- Suite Python penuh dan Vitest UI: tidak dijalankan lokal, diserahkan ke CI.

### Uji Electron (`apps/desktop/test/34-19c-simpan-interaksi.mjs`)

- Jalan pertama 8/10: `edit`, `save`, hash lama ditolak, `versions` (bukti HMAC diterima), `restore`, `saveCopy`, dan Cancel di folder baca saja lulus.
- Gagal: baca pertama pratinjau menjawab `unavailable`. **Sebab belum terbukti.** Dugaan: permintaan pertama ke backend dingin melewati batas 5 detik `backendFetch`.
- Gagal: `fetch` tanpa bukti dari halaman kehabisan waktu CDP (60 detik). Sebab belum terbukti. Penolakan 403-nya sudah diuji di `test_file_save.py`.
- Sesudah itu skrip diubah (ulang baca dengan catatan waktu; `fetch` tanpa bukti dari Node). **Versi ini belum pernah dijalankan:** 30 menit menunggu, selalu ada Electron worker lain.

## Tambahan di luar rencana

- `rollback.py`: baris `tool='file_save'` ditolak oleh diff, content, dan restore umum. Tanpa ini token UI bisa memulihkan cadangan (menulis berkas) tanpa bukti.

## Batas yang diketahui (`shortcut:` di kode)

- Penolakan ACL muncul sebagai `locked`.
- Ada celah beberapa milidetik antara pemeriksaan hash terakhir dan `rename`.
