# 31e.11b1: rute dan data untuk semat, riwayat, dan Until 🔒
- Status: menunggu CI dan review
- Diperbarui: 2026-12-29 (sesi c25775d9, Sonnet)
- Branch / worktree: fase-31e-11b1-rute di D:\Works-AI-Agent\fase-34-19c-simpan
- Langkah terakhir selesai: rute, tes, inventaris rute, dokumen API, review keamanan diff.
- Langkah berikutnya: PR ke `main`, `ci-ok` hijau, review. Jangan merge tanpa pemilik.
- Menunggu: review koordinator dan pemilik
- Bahan: `docs/design/rencana-agent-context.md` baris 31e.11, `docs/design/mockup-agent-context.html`

## Yang dibuat (tanpa tampilan, tanpa migrasi)

Tabel `memory_pins` (migrasi 0093) sudah cukup, jadi tidak ada migrasi baru.

- Mockup dan rencana: History per baris di menu Bot dan Team dihapus (kartu History halaman Bot tetap).
- Ingatan umum: `PUT/DELETE /api/memories/{id}/pin`, `PUT /api/memories/{id}/until`; daftar memuat `pinned`, `in_profile` (dari `agent_memory.profile()`), `origin`, `expires_at`, `version_count`.
- Baris MEMORY Bot (`/api/bots/{id}/memory-lines`) dan catatan Team (`/api/bot-teams/{id}/note-lines`): daftar, tambah, ubah, lupakan, semat, lepas. Tulis memakai `expected_version`; semat pindah dalam transaksi yang sama.
- Semua rute baru hanya desktop (403 `desktop_only`) dan tidak ada di allowlist remote. Kanal lain (Telegram, WhatsApp, email, jadwal, webhook) tidak lewat HTTP; tes memastikan hanya rute ini yang memanggil fungsi tulis pemilik.

## Batas yang diketahui

- `in_profile` dihitung untuk lingkup chat biasa. Di chat Bot yang profilnya penuh, baris global bisa terdesak.
- Catatan Team tidak mencatat asal (`origin` selalu `null`) dan tidak punya riwayat.
- Editor dokumen lama, restore revisi, dan Undo tidak memindahkan semat. Semat menempel lagi hanya bila teks yang sama muncul kembali.
- `PUT` dokumen catatan Team yang lama tetap tanpa `expected_version`, jadi masih bisa menimpa suntingan per baris.
- Dua baris kembar berbagi satu `key`: ubah atau lupakan mengenai yang pertama.
- `GET /api/memories` sudah boleh dibaca perangkat jarak jauh; sekarang ikut mengirim field baca yang baru.
- Semat dan Until tidak diaudit; tulisan baris diaudit seperti editor dokumen.

## Verifikasi lokal

- `test_memory_owner_routes_31e11b1`: merah dulu (24 gagal), lalu hijau.
- Modul terkait memori, bot, tim, remote, akses lokal, inventaris, dan dokumen: 535 tes, 3 gagal, semuanya di `test_chat_file_memory`. Tiga itu gagal sama persis pada ekspor bersih `origin/main`.
- `securitymaxxing:diff`: aman di-merge, tanpa temuan yang menghalangi.
- Suite penuh: diserahkan ke CI.
