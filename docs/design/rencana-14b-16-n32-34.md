# 14b.16 lanjutan: N14b-32, N14b-33, N14b-34

Asal: laporan audit `docs/status/komparasi/14b-16.md` (2026-11-04). Desain disetujui pemilik pada mockup interaktif (2026-11-04). Cabang `fase-14b-16-lanjut`.

| Temuan | Keputusan | Dikerjakan |
|---|---|---|
| N14b-32 kartu rencana hanya teks `pre-line` | Perbaiki: visual dan perilaku seperti plan di Claude.ai | `PlanBody` di `question-card.tsx`; `parsePlan` di `card-utils.ts` |
| N14b-33 strip pemberitahuan dock tidak ada | Perbaiki: satu strip di atas composer | `components/chat-notice.tsx`, `lib/chat-notice.ts`, prop `notice` di `ChatDock` |
| N14b-34 detail kartu izin dan batas tinggi | Perbaiki: kartu maks 40% tinggi jendela, hanya detail yang menggulir | `DetailBlock` + kelas kartu di `question-card.tsx` |

## N14b-32: kartu rencana terstruktur
- Backend tidak berubah. `tools_plan.render` sudah menghasilkan teks deterministik (Goal / Steps dengan `path:` dan `run:` / Risks / Rollback). Klien membacanya dengan `parsePlan`; bentuk yang tak dikenali jatuh kembali ke teks biasa (kartu lama tetap tampil).
- Tampilan: ringkasan "N steps · N files · N commands", tujuan sebagai judul, langkah bernomor dengan chip berkas dan perintah, kotak Risks dan "How to undo". Empat keputusan tetap tombol footer yang sama.
- `DetailBlock` tidak lagi dirender untuk kartu rencana (sebelumnya teks rencana tampil dua kali).

## N14b-33: strip pemberitahuan dock
- Prioritas satu strip: offline > menyambung ulang > konteks ≥ 85% (`pickNotice`). `role="status"`; offline tidak bisa ditutup, lainnya bisa; ditutup lalu pulih lalu muncul lagi: tampil lagi.
- Sumber sinyal: `navigator.onLine`, `message.reconnecting`, kueri `["context", id]` (kunci sama dengan kartu Context).
- **Belum ada: "model cadangan dipakai."** UI tidak punya sinyal itu (backend tidak mengirim frame saat pindah ke `fallback_model`). Mockup memuatnya; ditunda sampai backend mengirim sinyal. Diputuskan terpisah.

## N14b-34: kartu izin
- Keputusan pemilik (2026-11-05, opsi A): opsi Allow/Deny selalu terlihat; tinggi kartu = max(40vh, kebutuhan tombol). Hanya blok detail yang menggulir, dibatasi `max(4.5rem, 40vh-12rem)` dengan minimum sekitar 3 baris. Kepala blok punya tombol Copy. (Semula kartu `max-h-[40vh]` memotong opsi Deny; ditemukan sapuan `dock-question`.)
- **Penyimpangan dari rencana 16a:** blok tidak memakai `CodeBlock` chat (penyorot sintaks, unduh, dan nomor baris terlalu berat untuk kartu izin); diff memakai `ChatDiffView` yang sudah memakai token tambah/hapus.

## Verifikasi
typecheck, lint, `npm test`, build; Electron nyata terang dan gelap (sapuan `dock,dock-question`, lebar 720/1280/1712). Sapuan sebelumnya berakhir `exit=124` (waktu habis) dan belum membuktikan apa pun.
