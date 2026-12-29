# 31e.11b4: baris "Learned" muncul sendiri di chat

Cabang `baris-learned`. Status: kode selesai, menunggu CI dan persetujuan gambar oleh pemilik. Belum di-merge.

- Saluran: polling status 4 detik yang sudah ada (`GET /api/conversations/{id}` kini membawa `learned`). Tanpa kanal baru, tanpa migrasi.
- "Updated: ..." dan "Restored: ..." dari `replaces_text` pada usulan belajar.
- Bukti Electron: `apps/desktop/test/31e-11b4-learned-interaksi.mjs`; potret di `docs/design/screenshots/31e-11b4-baris-learned/`.
- Lupakan mengosongkan teksnya dari `learning_proposals`; Undo dicatat di `result.undone`.
- Batas: hanya percakapan pane terfokus yang dipoll; pane lain pada split view memperbarui saat dimuat ulang. Baris yang sudah di-Undo kembali menawarkan Undo setelah muat ulang (perilaku lama).
