# Fase 35: kartu Items dan teks layar pertama Bot

Branch `fase-35-items-teks-awal`.

## Selesai
- Teks, prompt pembuka, lampiran, dan pesan terkirim di layar pertama Bot ikut ke percakapan setup (commit `67bd2e372`).
- Kartu Items (`bot-automation.tsx`). API dan perhitungan Stale sudah memakai `stale_after_hours`; tidak ada perubahan backend.

## Keputusan koordinator
Keterangan kartu: "Applies to this bot’s Working items." (mockup menulis "Working and Needs you", tetapi hanya item Working yang bisa Stale). Catat beda ini di PR. Pertanyaan yang belum dijawab tetap di Needs you.

## Verifikasi
- Vitest terfokus (`components/bots`, `bot-automation.test.tsx`, `lib/chat-store`): 128 lulus. Typecheck, lint (0 error), build lulus.
- Electron: `node apps/desktop/test/35-items-teks-awal-interaksi.mjs`, 22/22, 0 error konsol. Screenshot: `docs/design/screenshots/35-items-teks-awal/`.

## Batas yang diketahui
- Model yang dipilih di layar pertama untuk teks yang belum dikirim tidak ikut ke percakapan setup.
- Draf incognito sengaja tidak dipindah (tab dibiarkan).

## Sisa
PR ke `main`, `ci-ok`, persetujuan screenshot oleh pemilik. Jangan merge tanpa itu.
