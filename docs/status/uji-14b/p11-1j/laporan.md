# 11.1j Inbox ikut mockup

Gerbang: `npm run gerbang:mockup -- --section inbox --state all` (1280/1712, terang+gelap). PNG: `inbox-awal-{light,dark}-{1280,1712}-{mockup,works}.png` di folder ini.

| Beda | Perubahan | Bukti |
|---|---|---|
| I4 tombol primer biru | Semua tombol Inbox netral (di mockup yang dirender, Allow once / Approve / Review and install / Open chat sama-sama tanpa isi biru). Berkas: `inbox-page.tsx` | `inbox-awal-*` |
| N2 "Not now" | Kartu skill kini punya "Not now". **Keputusan pemilik (b)**: hanya sembunyi di UI, kunci localStorage `works.inbox.hidden:<id>`, tanpa backend. Usulan tetap ada di Skills. Kartu tersembunyi tidak ikut badge Inbox (dikurangi di `useInboxCount`, sisi klien). | `inbox-awal-*` |
| N2 "Open chat" | Kartu pertanyaan chat (dan kartu izin yang tautannya ke chat) berlabel "Open chat" bukan "Review" | `inbox-awal-*` |
| I2 (UI) | Judul "Updates · merged from Tasks › Notifications"; tombol "Details" dihapus (mockup tidak punya) | `inbox-awal-*` |

## Catatan dan keterbatasan
- **"Not now" hanya lokal**: usulan muncul lagi di perangkat lain atau setelah localStorage dibersihkan.
- Badge Inbox sisi klien turun setelah render ulang berikutnya; hitungan backend tidak diubah.
- Baris Updates tidak lagi punya tautan ke halaman terkait (mengikuti mockup).
- Beda tersisa, tidak dikerjakan: judul kartu pertanyaan masih "Question in: …" (mockup "Chat is waiting for you: …", judul dari backend); judul skill "Skill: …" vs "Supervisor suggests…" (N3); item tool di seed diganti MCP (tool tidak bisa di-seed, dicatat 11.1e); kartu izin job menampilkan "Open chat" yang tidak ada di mockup; ikon baris Updates (tangan) beda dengan mockup (centang/robot).
- Tes: vitest `inbox-*`, `pages.test.tsx` lulus (tes baru: Open chat/Updates, Not now hilang + tetap hilang setelah muat ulang). `tsc` punya galat shiki yang sudah ada sebelumnya (modul tidak terpasang), tidak terkait.
