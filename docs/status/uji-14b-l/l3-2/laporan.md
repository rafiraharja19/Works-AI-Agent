# L3.2 Alias section Settings dan section tak dikenal

Branch `fase-14b-l3-2-alias-section`. Uji: vitest (routing); tanpa Electron.

## Perubahan
- `apps/ui/src/routes/settings.tsx`: peta `LEGACY` (`keys` → `models`) dihapus. `section` tak dikenal (termasuk `keys`) → pane pertama (`chat`), URL dinormalkan lewat `navigate({ replace: true })` (tanpa entri riwayat baru).
- `apps/ui/src/routes/chat.tsx`: shortcut `mod+shift+o` dihapus. Tidak ada entri di daftar bantuan (tanpa `description`).
- Tes: `settings-panes.test.tsx` (`keys` dan `nope` → pane pertama + `?section=chat` + riwayat 1 entri), `chat-shortcuts.test.ts` (tanpa `mod+shift+o`).

## Pemanggil `section=keys` yang diubah
Tidak ada. `rg` di `apps/ui/src`, `apps/desktop`, `services` hanya menemukan komentar/tes di `settings.tsx` dan tes lama. Semua tautan sudah memakai `models`.

## Keputusan pemilik (PR 573)
- Fallback section tak dikenal tetap Chat (pane pertama); sebelumnya `models`.
- `docs/design/apple-design.md`: baris tabel shortcut `Ctrl+Shift+O` dihapus (New chat tetap lewat `Ctrl+N`, baris 224). Hanya baris itu yang diubah.
