# Status 34.19c: simpan aman .docx, .xlsx, .csv

Cabang `fase-34-19c-simpan`. Rencana: [../design/rencana-fase-34-19c-simpan-aman.md](../design/rencana-fase-34-19c-simpan-aman.md). PR 🔒: merge hanya dengan persetujuan pemilik.

- [x] Rencana tersimpan
- [x] Tes ditulis lebih dulu dan gagal sebelum implementasi
- [x] Desktop
- [ ] Backend
- [ ] Tipe jembatan `api.ts`
- [ ] Dokumen (`security-model.md`, API, code-map, ARCHITECTURE §15.2)
- [ ] Uji Electron untuk IPC (bila memori bebas ≥ 900 MB)
- [ ] PR dan `ci-ok`

## Serah terima (2026-12-25, berhenti karena 2 kali compact)

> **Cabang belum boleh di-merge.** `main.mjs` sudah mengirim `access` ke `/api/permissions/file-access`, juga untuk baca.
> Backend masih menolak field itu (`extra="forbid"`), jadi **pratinjau 34.18a rusak di cabang ini** sampai langkah 1 selesai.

### Selesai
- `apps/desktop/src/file-save.mjs` (baru): IPC `edit`, `save`, `saveCopy`, `versions`, `restore`.
- Pemasangan di `file-preview-ipc.mjs`, `main.mjs`, `preload.cjs`; `hasSignatureOrMacro` di `file-media.mjs`; `signProof` diekspor dari `folder-confirm.mjs`.
- `package.json` memuat `test/file-save.test.mjs`.

### Verifikasi sejauh ini
- `node --test` (file-save, file-preview, file-preview-media, folder-confirm): 81 tes, 80 lulus, 0 gagal, 1 dilewati.
- `services/agent/test_file_save.py`: **gagal** (7 tes, 6 error). Memang menunggu backend.
- Belum dijalankan: aplikasi Electron sungguhan, typecheck, lint, suite Python lain.

### Sisa, berurutan
1. `routers/admin.py`: `FileAccessRequest.access` (`"read"` bawaan atau `"readwrite"`). Untuk `readwrite`, `inside` memakai akses itu dan `forbidden` juga benar bila `permissions.is_protected`.
2. `folder_gate.py`: pembungkus publik untuk bukti `kind="file_save"`, `access="readwrite"`, `subject=path`, `bound_to=""`. Tanpa rahasia, ikuti pola `local_access.disabled()`.
3. `routers/checkpoints.py`, tiga rute POST (tidak masuk `remote_access.ALLOWED`), badan `extra="forbid"`:
   - `file-backup` `{path, proof}` → `{id, hash, size}` lewat `checkpoints.snapshot([path], tool="file_save")`.
   - `file-versions` `{path, proof}` → `{versions:[{id,size,created_at}]}`, terbaru dulu.
   - `file-version` `{path, proof, version_id}` → byte lewat `checkpoints.read_blob`.
   - Kode: 403 `desktop_confirmation_required`, 403 `file_not_allowed`, 404 `file_not_found` / `version_not_found`, 500 `backup_failed`, 507 `disk_full`. Rinciannya ada di `test_file_save.py`.
4. `test_route_inventory.py`: tambah tiga rute dan perbarui `EXPECTED_CONTRACT_SHA256`.
5. `apps/ui/src/lib/api.ts`: tipe jembatan saja (`DesktopFiles`, `FileRefusal`). Jangan sentuh `apps/ui/src/components`.
6. Dokumen: `security-model.md` (§22 masih bilang "Tidak ada IPC tulis", perlu bagian baru), `api-endpoints.md`, `code-map.md`, `ARCHITECTURE.md`.
7. Uji Electron: `WORKS_TEST_FILE_EDIT_CONFIRM`, `WORKS_TEST_SAVE_PATH`, data di `WORKS_DATA_DIR` sementara.
8. PR ke `main`, kawal `ci-ok` hijau. Jangan merge. PR #1136 bisa bentrok di inventaris rute.

Batas cadangan sudah ada (30 hari, 2 GB), jadi tidak perlu tanya pemilik.

### Batas yang diketahui (`shortcut:` di kode)
- Penolakan ACL muncul sebagai `locked`.
- Ada celah beberapa milidetik antara pemeriksaan hash terakhir dan `rename`.
