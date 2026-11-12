# 14b 8.5 Visual Inbox
- Status: menunggu pemilik (PR terbuka, belum merge)
- Diperbarui: 2026-11-12 (sesi p8-5, Sonnet 5.5)
- Branch / worktree: fase-14b-p8-5-visual-inbox di .claude/worktrees/fase-14b-p8-5-visual-inbox-c3361d
- Langkah terakhir selesai: item Inbox = `.item` mockup (hairline, radius 12, 12px 14px, ikon 30px r8 surface, judul 13/500, deskripsi 12, "From …" 11, tombol 12px), judul seksi `.sec`, "Updates" sebagai daftar `.ln`; gerbang 1.2 terang+gelap 1280/1712
- Langkah berikutnya: 8.4b "Add to job permissions" (setelah PR ini merge)
- Bahan: docs/status/uji-14b/p8-5/ (pasangan mockup/Works + p8-4-*.png dari uji interaksi 13/13 OK), apps/desktop/scripts/gerbang-mockup.mjs (seksi `inbox`)

## Catatan
- Perilaku 8.4a tidak berubah. Badge jenis ("Skill", "Tool") dihapus: jenis dilambangkan ikon dan baris "From …" (asal dari rute tautan).
- Segmented varian `inbox` tidak dipasang: halaman Inbox di mockup tidak punya segmented (toolbar kosong).
- Updates = item non-aksi (agent request ditolak) sebagai daftar `.ln`; sumber notifikasi terpisah belum ada (K14: Notifications hanya preferensi), jadi tidak ada data baru.
- Sisi Works gerbang memakai seed audit (kartu izin tanpa `decision` -> tombol "Review"); tombol keputusan diuji di p8-4-inbox-interaksi.mjs.
- `npm install` dijalankan di worktree (shiki belum terpasang); lockfile tidak berubah.
