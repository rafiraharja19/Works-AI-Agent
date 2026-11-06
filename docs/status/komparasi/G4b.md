# G4b: baris khusus dan keadaan giliran · 2026-11-06

Sumber kebenaran: mockup `docs/design/mockup-14b.html`, bagian "Agentic activity stream" (potongan: [galeri-mockup](../uji-14b/G3/galeri-mockup/)). Gambar Works dipotret ulang dengan `npm run test:galeri-aktivitas` (Electron nyata, terang dan gelap, lebar 1280) di [galeri](../uji-14b/G3/galeri/); berdampingan Works | mockup di [galeri-berdampingan](../uji-14b/G3/galeri-berdampingan/) (`<tema>-<jenis>.png`; mockup hanya terang). Potongan gambar kini mulai dari tepi atas toolbar (spanduk "Works is not connected to an AI provider" di atas gambar berasal dari data uji tanpa penyedia AI, bukan perubahan).

| # | Butir | Sebelum | Sesudah | Mockup | Status |
|---|---|---|---|---|---|
| 6 | Recalled | Di dalam grup "Searched", kartu dengan tautan "Open Knowledge" di bawahnya | Baris sendiri `RecalledRow` di posisi grupnya (di atas narasi bila di posisi 0): chevron, ikon memori, "Recalled 2 memories", tautan "Open Knowledge" sejajar, isi hasil bisa dibuka; lencana Auto dipertahankan; item lain dalam grup yang sama tetap satu grup | baris sendiri di atas narasi, ikon memori | sama |
| 8 | Open result | "Open result" rata kanan, ikon centang | Ikon jam, "Open result" langsung sesudah judul | "Finished in background · Lint whole repo  Open result" | sama |
| 9 | Izin | Kartu tanpa hitung mundur pada data galeri; jejak "Allowed once" berupa kotak dengan Show/Hide; tidak ada "Waiting for you" | Judul toolbar "Chat ◌ Waiting for you" (kuning) selama kartu izin/pertanyaan terbuka; "Expires in m:ss" kuning di kepala kartu (data galeri kini membawa `expires_at`), ikon perisai; sesudah dijawab baris datar "◯ Allowed once **git push …**" (mono tebal), tanpa kotak | header "Waiting for you", "Expires in 9:42", baris "Allowed once …" | sama, dengan dua sisa di bawah |
| 10 | Working… dan antrean | "Working… m:ss" di atas jawaban dan hilang bila ada grup; antrean = kotak "Queued" + teks | "Working… m:ss" (ikon putar) di samping judul toolbar selama giliran berjalan, termasuk Plan, retry, dan server lambat; chip bulat "Queued: …" + tombol hapus di atas composer | "Working… 0:23" di judul, chip "Queued: also update the changelog" | sama |
| 11 | Dihentikan | Banner abu "Cancelled — the answer is incomplete [Try again]"; kartu perintah dengan teks "Stopped — …" di dalam isi | Banner merah "You stopped this response." + tombol kecil "Retry" tanpa ikon (status lain tidak berubah); kartu perintah: ikon kotak, `$ perintah` redup, "Stopped — a running command may still finish" di kanan kepala, tanpa isi lipat | banner merah + kartu "□ $ npm run e2e … Stopped — …" | sama |
| 12 | Reconnecting… | Dua penanda: baris rata kiri di kolom jawaban dan kotak "Reconnecting to the stream…" di dock | Satu baris ◌ "Reconnecting…" di tengah tepat di atas composer, tanpa kotak dan tombol tutup (`data-reconnecting` kini di dock) | di tengah, di atas composer | sama |
| 13 | Ringkasan dihentikan | Tidak ada ringkasan pada giliran dihentikan | "ran 1 command · stopped" (dengan "Worked for …" bila backend mengirim durasi) | mockup tidak menggambar baris ini pada keadaan dihentikan; mengikuti brief pemilik | sama (brief) |

## Sisa beda (tidak termasuk butir G4b, dibiarkan)
- Baris "Allowed once …" berada di akhir giliran (komponen `QuestionAnswered` di `chat.tsx`, di luar pesan), bukan di antara aktivitas; mockup menaruhnya di urutan aktivitas. Jejak hanya hidup selama sesi (state lokal), seperti sebelumnya.
- Grup "Waiting for your approval…" di stream dan pil dock "Waiting for your answer to continue" tetap ada; mockup tidak menggambarnya.
- Judul toolbar tetap "Chat" (mockup memakai judul percakapan).

## Perubahan kode
`activity-group.tsx` (RecalledRow, kartu dihentikan), `delegation-rows.tsx`, `activity/chat-run-status.tsx` (baru), `activity-stream-header.tsx` (ikon putar), `app-toolbar.tsx` (prop `status`), `chat-message-item.tsx` (header dan baris Reconnecting keluar dari pesan; ringkasan juga untuk giliran `cancelled`), `chat-notice.tsx`, `chat-dock.tsx`, `chat-stream-status.tsx`, `question-card/question-card.tsx`, `lib/i18n.tsx` (`act.queued`, `bot.status.retryStopped`, teks `bot.status.cancelled`), `routes/chat.tsx`. Uji unit disesuaikan; uji Electron `activity-interaksi.mjs` disesuaikan (header di toolbar, Reconnecting di dock, Recalled baris sendiri) dan `galeri-aktivitas.mjs` (chip antrean, `expires_at`, klip dari toolbar).

## Gerbang
`npm run typecheck` dan `lint` (0 galat) lulus. `npm test`: lulus kecuali `legacy-scripts.test.ts > test-prism-language-map.mjs` (modul Prism hilang di worktree, tidak terkait); satu uji settings sesekali habis waktu di bawah beban (lulus bila diulang). `test:galeri-aktivitas` selesai terang dan gelap tanpa masalah.
