# Laporan 14b-L L6.3 — Kotak galat chat memakai describeError

Branch `fase-14b-l6-3-kotak-galat`. Tanpa teks baru di luar rencana: "Took longer than 15 min" dari rencana §5 L6.3 dan `apple-design.md` §6.

## Perubahan
- `lib/chat/types.ts`, `lib/chat-store.ts` (2 jalur frame `error`): `ChatMessage.errorCode` diisi dari `frame.code`.
- `components/chat-bot-response.tsx`: meneruskan `errorCode` ke `ChatStreamStatus`.
- `components/chat-stream-status.tsx` (status `failed`):
  - kode `timeout` → judul "Took longer than 15 min" (+ saran dari `describeError`: "Try again.");
  - kode lain yang dikenal `describeError` → judul + saran dari `describeError` (mis. "Rate limit reached" / "Wait a moment, then try again.");
  - kode tak dikenal atau tanpa kode → judul generik lama "Could not produce an answer" + pesan asli.
- `lib/i18n.tsx`: `bot.status.timeout`.
- `describeError` tidak diubah; `routes/chat.tsx` dan backend tidak disentuh. Retry yang ada tidak diubah.

## Catatan
- Backend tidak mengirim `timeout` di frame galat stream (`TimeoutError` dipetakan `network`; lihat `services/agent/docs/kode-galat.md` §1). Judul timeout baru muncul bila kode itu dikirim (`task_status` `failed`/`timeout`). Pemetaan di backend di luar batas tugas ini.
- Tombol Retry kotak galat memakai `canRetry` lama: pada percakapan tree hanya untuk pesan yang sudah tersimpan di tree (perilaku lama).
- Untuk `timeout`, saran "Try again." dan tombol "Try again" berdekatan; bila pemilik tidak suka, saran bisa dibuang khusus timeout.

## Hasil
- vitest baru `components/chat-stream-status.test.tsx`: timeout (+ Retry memanggil `onRetry`), galat berkode, kode tak dikenal. `describe-error`, `design-tokens`, `motion` hijau; `tsc` bersih; `npm run lint`: 0 galat (39 peringatan lama); suite penuh 198 berkas, 1546 tes hijau.
- Electron nyata (`apps/desktop/test/l6-3-kotak-galat-interaksi.mjs`), data sementara, terang + gelap 1280: 26/26 lulus. Frame galat `timeout`, `rate_limited`, `kode_aneh_baru` ditiru lewat stub `POST /api/chat/stream` (selebihnya backend sungguhan) pada chat baru; Retry mengirim ulang untuk ketiganya. PNG: `l6-3-{light,dark}-{timeout,berkode,tak-dikenal}.png`.
