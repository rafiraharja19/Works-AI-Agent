# L3.2 Alias section Settings dan section tak dikenal

Branch `fase-14b-l3-2-alias-section`. Uji: vitest (routing); tanpa Electron.

## Perubahan
- `apps/ui/src/routes/settings.tsx`: peta `LEGACY` (`keys` → `models`) dihapus. `section` tak dikenal (termasuk `keys`) → pane pertama (`chat`), URL dinormalkan lewat `navigate({ replace: true })` (tanpa entri riwayat baru).
- `apps/ui/src/routes/chat.tsx`: shortcut `mod+shift+o` dihapus. Tidak ada entri di daftar bantuan (tanpa `description`).
- Tes: `settings-panes.test.tsx` (`keys` dan `nope` → pane pertama + `?section=chat` + riwayat 1 entri), `chat-shortcuts.test.ts` (tanpa `mod+shift+o`).

## Pemanggil `section=keys` yang diubah
Tidak ada. `rg` di `apps/ui/src`, `apps/desktop`, `services` hanya menemukan komentar/tes di `settings.tsx` dan tes lama. Semua tautan sudah memakai `models`.

## Beda perilaku (butuh keputusan pemilik)
- Fallback lama section tak dikenal = `models`; brief/rencana 4f meminta "pane pertama" = `chat` (PANES[0]). Dipakai `chat`.
- `docs/design/apple-design.md:229` masih menyebut `Ctrl+Shift+O` sebagai alias boleh dipertahankan; tidak diubah (di luar batas brief).
