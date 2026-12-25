# Rencana 34.19c: simpan aman .docx, .xlsx, .csv (tanpa UI)

Acuan: [rencana-office-asli-edit.md](rencana-office-asli-edit.md) (OE-2, §5, §7, §8) dan [uji-pustaka-office-34-19a.md](uji-pustaka-office-34-19a.md) §7.

## Keputusan

1. **Semua penulisan berkas di proses utama** (`apps/desktop/src/file-save.mjs`, dipasang oleh `file-preview-ipc.mjs` sehingga memakai `locate` 34.18a yang sama).
2. **IPC:** `file:edit(path, conversationId)` memberi id izin tulis (hanya di memori) berikut byte dan hash. `file:save(id, byte, hash, {overwrite})`, `file:save-copy(id, byte)`, `file:versions(id)`, `file:restore(id, versionId, hash)`. Selain `edit`, tidak ada yang menerima jalur.
3. **Izin tulis:** di folder izin `readwrite` atau folder kerja percakapan, langsung. Selain itu (folder baca saja, berkas pilihan dialog) perlu dialog Windows. Izin baca saja tidak pernah cukup.
4. **Cadangan:** `store/checkpoints.py` (30 hari / 2 GB, sudah ada), `tool="file_save"`, tanpa percakapan. Rute `POST /api/checkpoints/file-backup`, `file-versions`, `file-version` butuh bukti HMAC proses utama (rahasia `folder_gate`). Tanpa bukti itu skrip UI bisa menyuruh backend menyalin berkas mana pun lalu membaca salinannya.
5. **Urutan simpan:** periksa jalur dan izin, hash disk = hash saat dibuka, coba buka tulis (terkunci?), cadangan (hash cadangan = hash disk), berkas sementara di folder sama, `fsync`, periksa jalur dan hash lagi, `rename`.
6. **Isi:** ekstensi jalur nyata dan isi harus cocok; `.xlsm`, `.docm`, proyek VBA, dan tanda tangan digital ditolak (`read_only`).
7. **Byte sama dengan disk:** tidak ditulis (34.19a §7: simpan tanpa suntingan jangan menulis ulang).
8. Tidak ada perubahan skema, tidak ada rute remote, tidak ada tool agen, tidak ada tombol UI.
