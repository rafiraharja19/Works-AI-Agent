# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`. PR ke `main`, tidak di-merge worker.

## UI versi 3 (handoff koordinator, mockup disetujui 2026-12-22)
Mockup: docs/design/mockup-tim-bot-suplemen.html (= v3). Satu PR; JANGAN merge; kawal ci-ok; `worker_done` sekali.
- [x] merge origin/main (b3a06f52); fix tool declaration + option index; mockup + rencana/ARCHITECTURE.
- [ ] 3 klik Team = Settings > Teams & bots (Team terpilih); panah terpisah buka/tutup (keyboard + nama aksesibel; juga rail).
- [ ] 4 hapus jalur chat ke Team (kode, bukan data); percakapan lama Team tanpa Bot tetap terbuka dari Recents.
- [ ] 5 ruang kerja pindah saat klik Bot (layout per Team pulih); "New chat" tidak mewarisi team_id/bot_id.
- [ ] 6+7 hapus pemilih Chat/Items; sidebar kanan di chat Boss saja (pakai panel kanan yang ada, jangan tumpuk); ringkas, bisa dibuka; Needs you, Working, Stale terlipat, Done; filter bot; tutup -> tombol + jumlah; angka sama di baris Boss; 720 px menutupi chat.
- [ ] 8 layar awal chat Boss (tanpa janji Boss membagi tugas; Fase 39).
- [ ] tes 3-7; tes lama klik Team disesuaikan; skrip Electron 35.5, 35.5d, 35.6, 35.6d, 35.6e, 35.8b diperiksa.
- [ ] skrip 35-5b ditulis ulang untuk sidebar; screenshot Boss terang/gelap 1280 + 720, sidebar tertutup, bot anggota, pengaturan Team, kosong, gagal.
- Menunggu jawaban koordinator (msg_d716a67335d6): hanya kickoff membuat percakapan ber-bot_id; Boss tidak punya. Usul POST /api/bots/{id}/conversation.
- Catatan: skrip Electron 35-5b flaky pada klik (modal Create bot masih terbuka/menghalangi); Stop menahan antrean gagal 2 dari ~5 run, belum didiagnosis: cek ulang.

## Selesai
- Backend (`c1f8f665`): migrasi 0090, store, tool `bot_item`, router, pemulihan antrean saat start, tes (131 fokus lulus), dokumen backend.
- Keputusan K1–K14 dan tool `bot_item` dicatat di rencana-tim-bot.md.
- UI: tab Items, antrean di atas composer, penguras antrean (`bot-queue-bridge.tsx`), Vitest `bot-items.test.tsx`.
- Gerbang UI: Vitest `src/components src/lib src/routes` + design-tokens + motion 325 file / 2557 lulus; `tsc` bersih; lint 0 error, 88 warning.

## Sisa (worker berhenti: batas 2 compact)
- `npm run build -w @works/ui` (belum dijalankan).
- `docs/design/works-design.md` Lampiran A §11: catat keputusan UI baru.
- `apps/desktop/test/35-5b-bot-items-interaksi.mjs` (acuan: `35-6e-bot-kickoff-interaksi.mjs`): papan, jawab pilihan dan teks bebas, Resume, Mark done, antrean, edit, hapus, Stop menahan antrean, keadaan kosong, 0 console error.
- Screenshot ke `docs/design/screenshots/35-5b-bot-items/`: papan terang+gelap 1280, papan terang 720, antrean terang 1280, kosong terang 1280.
- PR (checklist works-design §13, keputusan tool, audit keamanan, beda dari mockup), kawal `ci-ok`. Jangan merge.
- Cek migrasi 0090 tidak bentrok dengan worker 35.7.

## Beda dari mockup (untuk PR)
- Teks antrean tertahan: "The queue is paused; nothing was lost." (Stop dan restart juga menahan).
- Header Chat/Items hanya muncul untuk Team yang punya tampilan Team; nama Team `h2` (penjaga tes melarang `h1`).
- Lampiran di composer menjeda pengurasan antrean.
- Item Bot tidak masuk Inbox (di luar cakupan).
