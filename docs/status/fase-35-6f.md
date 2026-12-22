# Fase 35.6f: foto profil Bot

Branch `fase-35-6f-bot-avatars`. Sumber: `docs/design/rencana-tim-bot.md` (TB-11, TB-15, O-35-3 opsi a), mockup Layar 7.

## Selesai
- Backend: `POST/GET /api/bot-avatars`, validator `avatar_media.py` (tanpa ffmpeg), pemeriksaan ref di `routers/bots.py`.
- UI: `avatar-picker.tsx`, `bot-avatar.tsx`, `lib/avatar-file.ts`; avatar tampil di modal Create bot, sidebar, dan BotFirstScreen. Aset galeri sudah ada sejak 35.6f-pra.
- Bukti: `docs/design/screenshots/35-6f-avatar/`, skrip `apps/desktop/test/35-6f-avatar-interaksi.mjs` (perlu ffmpeg untuk berkas uji).

## Batas yang diketahui
- WebM rekaman `MediaRecorder` (tanpa durasi) ditolak dengan sengaja.
- Ikon tab `bot-chat` masih ikon generik.
- Screenshot menunggu persetujuan pemilik sebelum merge.
