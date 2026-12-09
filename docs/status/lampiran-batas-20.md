# lampiran-batas-20

Cabang `lampiran-batas-20`. Keputusan pemilik: batas lampiran per pesan 5 -> 20.

## Peta batas jumlah lampiran
- UI: `apps/ui/src/lib/upload-limits.ts` `MAX_FILES_PER_MESSAGE` (satu konstanta; dipakai `attachChatFile` di `chat-dropzone.tsx` untuk drop/paste/picker, kamera, teks tooltip composer, pesan `too_many_files` di `use-works-chat.ts`).
- Backend: `services/agent/upload_limits.py` `MAX_FILES_PER_MESSAGE` (env, default 20; `validate_uploads` dan `file_references` di `stream_response.py`; `MAX_SHELL_ARTIFACTS` turunannya).
- IPC desktop: tidak ada batas jumlah. `drive_picker.MAX_PICKED = 50` dan `MAX_FILES = 3` side chat adalah batas terpisah, tidak diubah.
- Dokumen: `services/agent/docs/environment.md`, `file-processing.md`, `tools-and-permissions.md`.

## Keputusan pemilik
- Total payload tetap 60 MB (`MAX_UPLOAD_REQUEST_MB`, per berkas 10/25 MB tidak berubah). UI menolak lebih dulu: `attachChatFile` memberi toast "Attachments are limited to 60 MB in total per message." untuk berkas non-kompres; composer menampilkan galat total dan memblokir kirim bila total (setelah kompres) > 60 MB; `request_too_large` backend tetap pagar.
- `MAX_SHELL_ARTIFACTS` ikut 20 (kartu hanya metadata berkas yang sudah ada di disk, tanpa muatan berkas; tidak ada risiko memori).

## Verifikasi
- Vitest: `chat-dropzone-limit.test.ts` (20 diterima, 21 ditolak dengan toast, total > 60 MB ditolak). Backend: `test_upload_limits.py::test_batas_default_20_file_diterima_21_ditolak`.
- Electron nyata (`apps/desktop/test/lampiran-batas-20-interaksi.mjs`): 20 berkas dijatuhkan nyata, ke-21 ditolak toast "At most 20 files per message.", strip wrap 4-5 baris dan gulir 120 px; terang/gelap x 720/1280/1920, 61/61 lulus. Screenshot: `docs/design/screenshots/lampiran-batas-20/`.
