# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`. PR ke `main`, tidak di-merge worker.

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
