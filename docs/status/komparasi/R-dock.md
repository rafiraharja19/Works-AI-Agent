# Komparasi R-dock Pil Waiting (N14b-82) · 2026-11-05
Commit dasar: 284af8c (`origin/main`) · dibangun: `apps/ui` (`npm run build`) · seed: `seed_ui_audit.py` ke `WORKS_DATA_DIR` sementara, port acak, emulasi fokus · Electron nyata, terang dan gelap, 1280.

Legenda status: ✅ sesuai rencana · ◐ beda dari rencana atau sebagian · ❌ belum · ➕ tambahan.

| # | ID / irisan | Rencana atau mockup menjanjikan | Hasil di Works (penjelasan) | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | N14b-82 | Pil "Waiting for you" di atas composer dan di bawah kartu tanya (`mockup-14b.html` `#activity-stream`, dock ±912–925) | `components/dock-hint.tsx` baru (`text`, `icon`, tanpa opsi lain). `ChatDock` menerima `hint` dan merendernya di atas `notice`, antrean, goal/todo, dan composer. Pil inline di `routes/chat.tsx` (`data-waiting-strip`) dihapus; satu pil tersisa, tampil selama `activeQuestion` ada | `chat-dock.test.tsx` (urutan, satu pil); Electron 20/20; `bukti/R-dock-light.png`, `bukti/R-dock-dark.png` | ✅ | |
| 2 | Chip duplikat | Hapus "Works is waiting for your answer ↑" | Dihapus. Fungsinya (gulir kembali ke kartu saat kartu di luar layar) dipertahankan: `onHintClick` membungkus pil dengan tombol hanya bila `cardOffscreen`. Tes K1 di `question-card-keys.test.tsx` disesuaikan | `question-card-keys.test.tsx` | ◐ | Tombol hanya aktif saat kartu di luar layar; tanpa itu pil statis |
| 3 | `bot.answerQuestionFirst` | Putuskan bila duplikat | Sudah tidak ada: kunci dan petunjuk composer dihapus lebih dulu (`composer-no-answer-lock.test.ts` melarangnya). Tidak ada yang diubah; perilaku kunci composer PR 253 utuh | grep | ✅ | |
| 4 | Uji Electron | Pil di posisi benar, terang dan gelap, 1280 | `chat-16-lanjut-interaksi.mjs`: cek baru R-dock (satu `[data-dock-hint]`, satu teks "Waiting for your answer", di bawah `[data-question-card]`, di atas `[data-chat-composer]`, di dalam `[data-dock]`). Ditambah `newChat()` (Ctrl+Shift+O) karena `#/chat` memulihkan percakapan seed yang berkartu tanya dan mengunci composer, membuat skrip lama gagal di langkah kirim | 20/20 OK | ✅ | |
| 5 | Sapuan | `ui-sweep --scope dock,dock-question` | 0 kegagalan | keluaran sapuan | ✅ | |

## Perbandingan mockup
Tangkapan mockup berdampingan **tidak** dibuat (mockup tidak dirender ke berkas di sesi ini); perbandingan teks: mockup menaruh kartu lalu composer tanpa pil di antara; Works menaruh pil tepat di bawah kartu tanya dan di atas dock. Beda yang terlihat di screenshot: bila ada todo bar, ia berada di antara pil dan composer (todo bar bagian dock, tidak ada di mockup).

## Hasil tes
- `typecheck` lulus; `lint` 0 galat (18 peringatan lama).
- `npm test`: 959 lulus, 1 gagal: `legacy-scripts.test.ts` → `test-prism-language-map.mjs` (modul Prism hilang di `node_modules` worktree; sama dengan catatan R1, bukan dari perubahan ini). Berkas dock dan question-card: 31/31.

## Catatan
- `DockHint` disiapkan untuk dipakai ulang 14b.12 (N14b-56). N14b-45 tidak dikerjakan.
