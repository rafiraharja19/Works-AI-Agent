# Komparasi R4c (Thinking…, baris reasoning, kursor) · 2026-11-05
Commit dipotret: cabang `fase-14b-r4c-reasoning` · dibangun: `apps/ui` `npm run build`, Electron nyata (CDP), terang dan gelap, lebar 1280, emulasi fokus · seed: `seed_ui_audit.py` ke `WORKS_DATA_DIR` sementara, port acak, stream dikendalikan dari halaman · cabang memuat origin/main 4c74c16 (PR 255): ya

Rencana: `rencana-revisi-audit-14b.md` baris R4c (ID 44 kecuali timeout, 81). Acuan visual: `mockup-14b.html` `#activity-stream` (baris 791–938, "Thought for 4s" ±baris 858). Pesan timeout "Took longer than 15 min" dipindah ke 14b.12 (tidak dikerjakan).

| # | ID / irisan | Rencana menjanjikan | Hasil di Works | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | 44 | "Thinking…" sebelum token atau aktivitas pertama, hilang begitu konten datang | `ThinkingIndicator` (`activity/reasoning-row.tsx`) tampil saat giliran streaming dan belum ada teks, aktivitas, atau reasoning. Menggantikan header "Working… 0:NN" selama masa itu; header tetap untuk Reconnecting, Waiting for you, dan percobaan ulang | `activity-gate.test.tsx` (3 kasus); Electron "'Thinking…' tampil sebelum token…" | Sesuai rencana | |
| 2 | 81 | Kursor 2 px berkedip di akhir teks selama streaming; mati di reduced motion | `data-streaming` pada `ChatMarkdown` (hanya segmen markdown terakhir yang streaming); CSS `::after` 2 px di blok teks terakhir (`p`, heading, `blockquote`, `li` terdalam), animasi `stream-cursor-blink`, `animation: none` di reduced motion | vitest (atribut hanya saat streaming, aturan CSS); Electron: lebar 2px, animasi aktif, `none` dengan emulasi reduced motion, hilang setelah `done` | Sesuai rencana | |
| 3 | 44 | Frame `reasoning` dibaca di `chat-sse.ts` dan `chat-store.ts`, live dan riwayat | Tipe `ReasoningFrame` di `SseFrame`; `lib/activity/reasoning.ts` (`applyReasoningFrame`, `parseReasoningRow`); kedua jalur stream di store (kirim dan lanjutkan) mengisi `message.reasoning`; riwayat membaca `reasoning`, `reasoning_duration_ms`, `reasoning_text_offset` (R4a); muat ulang pohon mempertahankan nilai | `reasoning.test.ts`; Electron | Sesuai rencana | |
| 4 | 44 | Baris "Thought for Ns" foldable, ikon `Sparkles`, desain sama dengan R4b, di posisinya (`text_offset`) | `ReasoningRow`: chevron, `Sparkles`, kelas `activity-text` dan `activity-detail-text` (= `--chat-body-size`). Terbuka selama berpikir ("Thinking…" + spinner), menutup ±600 ms setelah selesai ("Thought for 4s"), pilihan pengguna menang, ikut Collapse all. Posisi: sisipan di `ChatSegmentList` pada offset; offset 0 atau riwayat tanpa posisi di atas teks | `activity-gate.test.tsx` (urutan text,reasoning,text; offset null di atas; buka/lipat); Electron "RT", buka/lipat, ukuran = baris aksi | Sesuai rencana | |
| 5 | — | Perluas gerbang R4b dan harness | `activity-gate.test.tsx` +7 kasus; `activity-interaksi.mjs` +10 langkah, langkah lama "header Working… sebelum aktivitas" diganti "Thinking…" karena perilakunya memang berubah | 82/82 Electron (terang dan gelap) | Sesuai rencana | |

## Gerbang
- `cd apps/ui && npm run typecheck && npm run lint`: 0 galat (18 peringatan lama). `npm test`: 954 lulus, 1 gagal = `legacy-scripts.test.ts > test-prism-language-map.mjs` (modul Prism hilang; sama dengan yang dicatat di R4b, tidak menyentuh berkas irisan ini).
- `apps/desktop/test/activity-interaksi.mjs`: 82/82 lulus (terang dan gelap).
- Screenshot di `docs/status/uji-14b/R4c/`: `works-{light,dark}.png` (reasoning terbuka + kursor, Electron), `works-thinking-light.png`, `works-kursor-dark.png`, dan `mockup-{light,dark}.png` (mockup baris 791–938, potret yang sama dengan R4b).

## Temuan terbuka dan tidak teruji
- Header "Working… 0:NN" masih tampil selama giliran streaming begitu reasoning atau teks sudah ada (perilaku lama, tampak di screenshot di atas baris "Thought for 4s"). Itu milik R4d (header dan `activity-stream-header.tsx`); tidak diubah di sini.
- Backend hanya mengirim satu blok reasoning per giliran (R4a: posisi = potongan pertama), jadi hanya satu baris reasoning per jawaban.
- Offset v1 dapat meleset beberapa karakter (catatan R4a/R4b); posisi di tengah teks diuji di vitest, Electron hanya menguji posisi 0.
- Kursor diletakkan di blok teks terakhir; bila jawaban berakhir dengan blok kode atau tabel, kursor tidak tampil sampai teks berikutnya.
- Versi jawaban lama (navigator versi) tidak menampilkan baris reasoning, sama dengan grup aktivitas.
- Tidak diuji dengan backend R4a nyata (stream tiruan di halaman dan tes unit).
