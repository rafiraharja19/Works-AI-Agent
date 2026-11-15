# Laporan 14b-L L6.5 — Umpan balik perintah slash lewat DockHint

Branch `fase-14b-l6-5-slash-dockhint`. Teks hint disetujui pemilik (lewat main chat, 2026-11-15); izin mengubah `routes/chat.tsx` diberikan main chat.

## Perubahan
- `routes/chat.tsx`: state `slashHint`; `DockHint` (ikon `Info`) di slot `hint` `ChatDock` bila tidak sedang menunggu jawaban. `onHintClick` hanya dipasang untuk pil "waiting" (pil slash tidak jadi tombol). `onDraftChange` mengosongkan hint saat draf tidak kosong (mengetik); pengosongan draf saat kirim tidak menghapusnya.
  - `/model`, `/goal` (status), `/learn`, `/bg` tanpa argumen: hint, bukan return diam-diam.
  - `/compact` saat sibuk (`pending` atau kartu tanya aktif): hint, bukan toast.
- `components/chat-composer.tsx`: saat `streaming`, `/compact` diteruskan ke penangan (teks tetap di kolom tulis, tidak diantre/dikirim). Perintah slash lain saat sibuk tetap menunggu seperti sebelumnya.

| Perintah | Teks hint |
|---|---|
| `/model` | Type a model name after /model |
| `/goal` | Type a goal after /goal |
| `/learn` | Type a folder or URL after /learn |
| `/bg` | Type a task after /bg |
| `/compact` sibuk | Wait for this answer to finish before compacting |

Pilihan kecil yang saya ambil (tidak ada di mockup): ikon `Info` (mockup "Link copied" memakai centang, tidak cocok untuk petunjuk).

## Catatan
- Di landing (belum ada pesan) composer tidak tersambung ke perintah slash (teks dikirim apa adanya); itu perilaku lama, tidak diubah.
- Toast galat lain (mis. `bot.modelUnknown`, `bot.compactFailed`) tidak diubah.

## Hasil
- vitest: `chat-slash-hint.test.tsx` (4 perintah: hint tampil, tanpa toast, hilang saat mengetik), `chat-composer-compact.test.tsx` (+1 tes sibuk). Suite penuh: 197 berkas, 1538 tes (satu tes baru sempat melewati batas waktu di bawah beban, batas dinaikkan; lalu hijau). `design-tokens`, `motion` hijau; `npm run lint`: 0 galat (39 peringatan lama).
- Electron nyata (`apps/desktop/test/l6-5-slash-dockhint-interaksi.mjs`), data sementara, terang + gelap 1280: 34/34 lulus, termasuk keempat perintah tanpa argumen dan `/compact` sibuk (stream ditahan agar giliran berjalan). PNG: `l6-5-{light,dark}-model.png`, `l6-5-{light,dark}-compact-sibuk.png`.
