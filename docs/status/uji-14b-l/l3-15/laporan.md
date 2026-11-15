# Laporan 14b-L L3.15 Dialog Export percakapan

- Branch: `fase-14b-l3-15-dialog-export`. Berkas: `lib/chat-export.ts`, `components/chat-export-dialog.tsx`, `components/conversation-menu.tsx`, `components/sidebar-recents.tsx` (pemanggil dialog), `lib/i18n.tsx` (kunci `bot.export*`), tes. `routes/chat.tsx` dan backend tidak diubah.

## Audit (dialog lama vs L0.7 / mockup `#export`)
| Aspek | Sebelum | Acuan | Sekarang |
|---|---|---|---|
| Format | Markdown, Plain text | Markdown, PDF, HTML | Markdown, HTML. **PDF belum: titik berhenti** (tidak ada printToPDF/IPC/backend PDF; butuh keputusan) |
| Chapters sebagai heading | tidak ada | kotak centang, nonaktif bila tanpa chapter | ada; heading chapter `##`, pesan turun `###`, bagian `####`; diletakkan di atas giliran seperti `ChapterDivider` |
| Rentang pesan | tidak ada | All / Selected range (dua kolom angka) | ada, 1-based inklusif, input dijepit ke 1..N |
| Ukuran modal | `max-w-md` (448) | 480 px | 480 px (terukur di Electron) |
| Teks | "Export conversation / File format…" | "Export chat", "Download “judul” as a file. Nothing leaves your computer.", dst. | mengikuti mockup |
| Keadaan | Mengunduh | bawaan, tanpa chapters, rentang, mengekspor, gagal | semua ada (gagal = kotak `role=alert` "Couldn't create the file…") |
| Menu ⋯ | item Export sudah ada | K13 | tetap; dialog kini memuat pesan + chapter sendiri dari `conversation.id` |

## Keputusan desain (agar `routes/chat.tsx` tidak disentuh)
- Dialog memuat `listMessages` dan `/chapters` sendiri lalu membangun berkas; callback `onExport` di menu kini hanya penentu aktif/nonaktif item Export. `exportConversation` di `chat.tsx` jadi tidak terpakai (bersihkan di L5.2 / sesi berikutnya yang memegang `chat.tsx`).
- Dialog juga dipakai `sidebar-recents` (menu ⋯ baris): ikut mendapat opsi baru; handler ekspor lama di sana dihapus.
- Opsi "Plain text (.txt)" dihapus dari dialog (mockup hanya Markdown/PDF/HTML); `format: "text"` tetap ada di `chat-export.ts`.
- HTML: teks pesan dirender `white-space: pre-wrap` (bukan Markdown ter-render); ditandai `shortcut:` di kode.

## Keputusan pemilik (via main chat)
- **PDF ditunda** ke sub-fase terpisah; dialog tetap tanpa PDF.
- **"Plain text" tetap dihapus** dari dialog.
- Kotak centang "Use chapters as headings" mengikuti mockup, jadi `chat-export-dialog.tsx` masuk daftar pengecualian `controls-gate.test.tsx`.

## Uji
- vitest: `chat-export.test.ts` (chapters → heading, rentang, HTML), `conversation-menu.test.tsx`, `sidebar-recents` (18), `design-tokens`+`motion` (121) hijau; `npm run lint` 0 galat; `tsc` bersih.
- Electron (`apps/desktop/test/l3-15-dialog-export-interaksi.mjs`, data sementara): 18/18 lulus terang + gelap 1280 (buka dari menu ⋯, lebar 480, opsi, rentang, Download menutup dialog, isi Markdown berheading chapter). Tangkapan: `light|dark-dialog.png`, `light|dark-rentang.png`.
