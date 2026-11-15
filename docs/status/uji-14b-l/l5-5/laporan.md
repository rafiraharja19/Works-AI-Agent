# Laporan 14b-L L5.5: jendela OS side chat

Branch `fase-14b-l5-5-jendela-side-chat`. Memakai IPC L1.6 apa adanya (tanpa kanal, argumen, atau izin preload baru; `apps/desktop` tidak diubah).

## Yang dibangun
| Berkas | Isi |
|---|---|
| `components/side-chat-layout-menu.tsx` | item "Open in window" (ikon `AppWindow`) setelah pemisah, item terakhir menu; hanya ada bila jembatan desktop tersedia |
| `lib/side-chat/window-bridge.ts` | `openActiveSideChatInWindow` (tab keluar dari panel, serah-terima, `openSideChatWindow(tabId)`; gagal: tab dipulihkan) dan pemulihan tab saat jendela ditutup atau "kembali" |
| `lib/side-chat/store.ts` | `detachSideChatTab`, `attachSideChatTab`, `seedSideChatWindow` |
| `routes/side-chat-window.tsx` | isi jendela: judul tab, tombol Keep on top (`setSideChatOnTop`), baris Reads, balasan + composer varian side (`SideChatTabBody`); "Send to main chat" memanggil `sendSideChatToMain` |
| `components/chat-side-chat.tsx` | `SideChatTabBody` diekspor |
| `lib/i18n.tsx` | `Open in window`, `Keep on top` (keduanya teks mockup) |

## Serah-terima antar jendela
Id tab saja yang lewat IPC. Isi tab (pesan, id percakapan) lewat `localStorage` satu origin (`works.sideChatWindow.<tabId>`): jendela utama menulis sebelum membuka; jendela OS menulis balik tiap giliran selesai dan saat `pagehide`; jendela utama membacanya lagi pada `window-closed`/`returned-to-main`, memasang ulang tab (dengan pesan baru) dan membuka panel. Jendela menyimpan ke server lewat jalur biasa (`persistTab`).

## Pengujian
- vitest: `side-chat-layout.test.tsx` (10, termasuk 3 baru untuk menu), `window-bridge.test.ts` (3), `side-chat-window.test.tsx` (2 baru), `chat-side-chat.test.tsx` (15), `lib/side-chat` (20), `design-tokens.test.ts` (117), `motion.test.ts` (6). `tsc --noEmit` bersih; `npm run lint`: 0 galat (peringatan lama saja).
- Electron nyata (`apps/desktop/test/l5-5-jendela-side-chat-interaksi.mjs`), terang + gelap 1280, satu jendela tambahan per tema: **20/20**. Memeriksa item terakhir menu, jendela terbuka di rute `side-chat-window` tanpa sidebar, tab keluar dari panel (3 → 2), composer + Keep on top, pesan terkirim tampil, tutup jendela mengembalikan tab (2 → 3) membawa pesan. PNG di folder ini. (Jawaban berakhir "Could not answer" karena data uji tanpa penyedia AI.)
- Satu kali jalan sempat gagal "timeout CDP Page.enable" pada jendela kedua (beban); diulang, lulus.

## Catatan untuk main chat / pemilik
1. "Send to main chat" di jendela (tombol per jawaban) mengembalikan tab ke panel dan memfokuskan jendela utama (`sendSideChatToMain`), tidak mengisi composer main chat seperti di panel (mengisi composer butuh `chat.tsx`, milik L6.2). Usulan lanjutan kecil bila pemilik ingin teks ikut terkirim.
2. Judul jendela OS = "Side Chat · <judul tab>" lewat `document.title`; bilah judul memakai frame OS bawaan (keputusan L1.6).
3. Tab dipindah keluar panel saat jendela terbuka (tidak dihapus di server); jika jendela utama pindah percakapan saat jendela terbuka, tab tidak dipasang balik di panel (tetap tersimpan di server).
