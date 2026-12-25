# Fase 35: kartu Items dan teks layar pertama Bot

Branch `fase-35-items-teks-awal`.

## Selesai
- Teks, prompt pembuka, lampiran, dan pesan terkirim di layar pertama Bot ikut ke percakapan setup (commit `67bd2e372`).
- Kartu Items (`bot-automation.tsx`). API dan perhitungan Stale sudah memakai `stale_after_hours`; tidak ada perubahan backend.

## Menunggu jawaban koordinator
Keterangan mockup "Applies to this bot's Working and Needs you items." tidak sesuai backend: hanya item Working yang bisa menjadi Stale (`bot_items._effective_status`).

## Sisa
Gerbang lokal (typecheck, lint, build), uji Electron terang/gelap 720 dan 1280 px, screenshot, PR, `ci-ok`.
