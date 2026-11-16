# L8.6c2 Codemod chat-ch* sampai chat-z* (18b-3 bagian 2): laporan

Cabang `fase-14b-l8-6c2-chat-ch-z`, base `fase-14b-l8-integrasi` (sudah berisi c1).

## Hasil
Semua `src/components/chat-*` selain `chat-a*`, `chat-b*`, `chat-ca*`: 29 berkas berubah, 293 panggilan diganti (c1 256 + c2 293 = 549 = total dry-run L8.6a). 29 kasus tersisa untuk L8.7 (kunci dari template/peta/data, `t` dioper ke fungsi lain).

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest `src/components/chat-` (37 berkas, 198 tes) dan `src/routes` (7 berkas, 49 tes) `--maxWorkers=2`: lulus.
- Potret teks penuh (156 layar) vs `sebelum.json`: **selisih nol** kecuali pengecualian yang diterima `tasks:activity`.
