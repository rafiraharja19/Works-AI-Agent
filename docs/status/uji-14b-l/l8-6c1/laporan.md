# L8.6c1 Codemod chat-a*, chat-b*, chat-ca* (18b-3 bagian 1): laporan

Cabang `fase-14b-l8-6c1-chat-a-c`, base `fase-14b-l8-integrasi` (sudah berisi L8.6b).

## Hasil
`node scripts/flatten-i18n.mjs src/components/chat-a* src/components/chat-b* src/components/chat-ca* --write`: 29 berkas berubah, 256 panggilan diganti. 9 kasus tersisa untuk L8.7: `chat-artifact-action` (`ACTION_KIND_LABEL[...]`, `t` dioper), `chat-artifact-block`, `chat-artifact-card` (`t(key)`), `chat-artifact-panel`, `chat-artifact-status` (`labelKey` di data), `chat-calc-tools` (2). Hook dan impor di berkas itu tetap ada.

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest `src/components/chat-a`, `chat-b`, `chat-ca` (9 berkas, 42 tes) `--maxWorkers=2`: lulus.
- Potret teks penuh (156 layar) vs `sebelum.json`: **selisih nol** kecuali pengecualian yang sudah diterima `tasks:activity` (baris "Chat task"). Catatan: satu run penuh pertama menunjukkan baris pesan pertama hilang di semua layar chat (flake muat pada run itu); `--only chat` pada build yang sama dan run penuh ulang: selisih nol.
