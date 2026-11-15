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

## Perbaikan CI `ui-desktop` (tes Electron)
CI gagal di `test:activity-interaksi` (90/96) karena `newChat()` memakai `Ctrl+Shift+O` yang dihapus L3.2. Terbukti: `origin/main` 96/96, branch 90/96 sebelum perbaikan.

Pembuka chat baru di 13 berkas `apps/desktop/test/*.mjs` diganti ke `Ctrl+N` (`key("n", { ctrl: true, code: "KeyN", vk: 78 })`). `Ctrl+N` lewat CDP terbukti membuka chat baru (activity-interaksi 96/96), tanpa perlu klik tombol.

Berkas: `activity-interaksi`, `audit-14b-a`, `audit-14b-a-composer`, `audit-14b-c-activity`, `chat-16-lanjut-interaksi`, `composer-interaksi`, `explain-latar-interaksi`, `galeri-aktivitas`, `l3-4-tool-activity-interaksi`, `l4-1-landing-interaksi`, `p11-2x-buram-kode-interaksi`, `p2-5-scroll-sidebar-interaksi`, `p7-10-sitasi-interaksi`.

Dijalankan lokal (berurutan, 1 slot Electron): `activity-interaksi` 96/96, `chat-16-lanjut-interaksi` 20/20 (dua tes ini yang dijalankan CI lewat `scripts/test-all.mjs`), `l3-4-tool-activity-interaksi` 24/24, `l4-1-landing-interaksi` 12/12. Tidak dijalankan (hanya diganti): `audit-14b-a`, `audit-14b-a-composer`, `audit-14b-c-activity`, `composer-interaksi`, `explain-latar-interaksi`, `galeri-aktivitas`, `p11-2x-buram-kode-interaksi`, `p2-5-scroll-sidebar-interaksi`, `p7-10-sitasi-interaksi`.
