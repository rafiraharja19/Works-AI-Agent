# 14b 8.5 Visual Inbox
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p8-5, Sonnet 5.5)
- Branch / worktree: fase-14b-p8-5-visual-inbox di .claude/worktrees/fase-14b-p8-5-visual-inbox-c3361d
- Langkah terakhir selesai: item Inbox = `.item` mockup (hairline, radius 12, 12px 14px, ikon 30px r8 surface, judul 13/500, deskripsi 12, "From …" 11, tombol 12px), judul seksi `.sec`, "Updates" sebagai daftar `.ln`; gerbang 1.2 terang+gelap 1280/1712
- Langkah berikutnya: 8.4b "Add to job permissions" (setelah PR ini merge)
- Bahan: docs/status/uji-14b/p8-5/ (pasangan mockup/Works + p8-4-*.png dari uji interaksi 13/13 OK), apps/desktop/scripts/gerbang-mockup.mjs (seksi `inbox`)

## Catatan
- Perilaku 8.4a tidak berubah. Badge jenis ("Skill", "Tool") dihapus: jenis dilambangkan ikon dan baris "From …" (asal dari rute tautan).
- Segmented varian `inbox` tidak dipasang: halaman Inbox di mockup tidak punya segmented (toolbar kosong).
- Updates = item non-aksi (agent request ditolak) sebagai daftar `.ln`; sumber notifikasi terpisah belum ada (K14: Notifications hanya preferensi), jadi tidak ada data baru.
- Tinjauan main chat (keputusan pemilik 2026-11-12): deskripsi item `line-clamp-2` dengan elipsis, teks lengkap di `title`; `decision.target` tampil mono (juga `title`). Tombol keputusan sekunder transparan seperti mockup.
- Seed gerbang: `services/agent/scripts/manual/seed_p8_5.py` (dipanggil `gerbang-mockup.mjs --section inbox`) menambah izin ber-`decision` (Allow once / Allow for this chat / Deny; satu dari job terjadwal), skill (Review and install), MCP (Approve/Deny), item Done, dan Updates. Item tool dan plugin memakai tombol Approve/Reject yang sama dengan MCP tetapi butuh berkas kandidat, jadi tidak diseed (diuji di vitest). Item izin dari seed_ui_audit tetap tanpa `decision` karena kartunya bukan satu pertanyaan `approval` ber-id opsi (opsi berlabel Indonesia, kartu lama).
- Gerbang: keadaan `awal`, `done`, `updates` × 1280/1712 × terang/gelap di docs/status/uji-14b/p8-5/inbox-*. Sisi mockup untuk `done`/`updates` = keadaan awal (mockup tanpa tombol gulir).
- Temuan 8.4a diperbaiki: `_done_questions` memakai alias `r` yang bentrok dengan `r` di `JOB_NAME_SQL`, sehingga item Done tampil bernama job terbaru ("Scheduled job needs approval: …"). Alias luar diganti `t`; tes regresi ditambah di test_inbox.py.
- `npm install` dijalankan di worktree (shiki belum terpasang); lockfile tidak berubah.
