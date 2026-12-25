# Fase 35: kartu Items dan teks layar pertama Bot

Branch `fase-35-items-teks-awal`.

## Selesai
- Teks, prompt pembuka, lampiran, dan pesan terkirim di layar pertama Bot ikut ke percakapan setup (commit `67bd2e372`).
- Kartu Items (`bot-automation.tsx`). API dan perhitungan Stale sudah memakai `stale_after_hours`; tidak ada perubahan backend.

## Keputusan koordinator
Keterangan kartu: "Applies to this bot’s Working items." (mockup menulis "Working and Needs you", tetapi hanya item Working yang bisa Stale). Catat beda ini di PR. Pertanyaan yang belum dijawab tetap di Needs you.

## Sisa
Uji Electron terang/gelap 720 dan 1280 px, screenshot, PR, `ci-ok`.
