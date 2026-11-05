# Komparasi R4d (status giliran dan store) · 2026-11-05
Commit dipotret: cabang `fase-14b-r4d-status` · dibangun: `apps/ui` `npm run build`, Electron nyata (CDP), terang dan gelap, lebar 1280 · `WORKS_DATA_DIR` sementara (seed_ui_audit.py), port acak, emulasi fokus · cabang dari origin/main 284af8c (PR 257): ya

Rencana: `rencana-revisi-audit-14b.md` baris R4d (ID 86, 93, 85, 49).

| # | ID / irisan | Rencana menjanjikan | Hasil di Works | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | 86 | "Reconnecting…" jadi baris aktivitas di kolom chat, sesudah konten jawaban yang ada; jalur header lama dihapus | `ReconnectingRow` (`reasoning-row.tsx`): spinner + teks `.activity-text` (`--chat-body-size`), dirender di `chat-message-item.tsx` sesudah `ChatBotResponse`. `ActivityStreamHeader` kehilangan prop `reconnecting` dan `awaiting`; header disembunyikan saat reconnecting atau `awaiting_input`. Header tetap ada untuk "Working…", retry provider, dan server lambat (masih berfungsi, dipakai juga side chat), jadi komponennya tidak dihapus | `activity-gate.test.tsx` (R4d), `activity-stream-header.test.tsx`, Electron | Sesuai rencana | |
| 2 | 86 | Pil "Waiting for you" milik R-dock; header tidak lagi menampilkannya | Header tidak menampilkan "Waiting for you"; kunci i18n `act.waitingForYou` dibiarkan untuk R-dock | gate: tanpa teks itu saat `awaiting_input` | Sesuai rencana | |
| 3 | 93 | Durasi grup dan giliran dari backend sebagai satu-satunya sumber | Giliran: `done.duration_ms` (tipe frame ditambah) dan `messages.duration_ms` riwayat (`persistence.ts`) → `durationMs`. Jam dinding klien (`Date.now() - startedAt`) dihapus dari semua penulis `durationMs`; `TurnSummary` tanpa fallback jumlah durasi tool (tanpa angka backend: hanya label). Grup: jumlah `duration_ms` per item yang dikirim backend (tidak diubah); hitung-naik saat berjalan tetap penghitung langsung | `turn-summary.test.tsx`, `persistence-duration.test.ts` | Sesuai rencana (lihat catatan) | |
| 4 | 85 | `task_status` tak dikenal menutup giliran aman | `taskStatusPatch` tak lagi mengembalikan `null`: status tak dikenal = `interrupted`, `streaming: false`, `reconnecting: false`, aktivitas berjalan dibatalkan, catatan server dipertahankan; parameter `durationMs` dihapus | `run-state.test.ts`, Electron (`teleported`) | Sesuai rencana | |
| 5 | 49 | Pembaruan baris tidak membuang daftar penuh yang sedang dimuat | `applyConversationChange` tidak lagi mem-bump `conversationListRequestId` (UPDATE dan DELETE). Perubahan dicatat selama ada permintaan daftar berjalan dan digabung ke hasilnya (`mergeRowChanges`, urut ulang). Arsip, pulihkan, hapus-semua tetap mem-bump | `chat-store-list.test.ts` (2 tes baru: gabung; arsip tetap aman) | Sesuai rencana | |

## Catatan
- `TurnSummary` (isi dan susunan) tidak diubah; hanya sumber angka. Durasi giliran lama di DB tanpa `duration_ms` kini tampil tanpa "Worked for" (sebelumnya jumlah durasi tool).
- Durasi grup tetap jumlah durasi per item dari backend: itu angka backend, bukan jam klien. Selisih dengan durasi giliran (waktu model berpikir ikut) disengaja; menyatukannya perlu keputusan 10c PR 3.
- `apps/ui/src/lib/chat-store.ts` `applyConversationChange` kini `export` (untuk tes).

## Gerbang
- `cd apps/ui && npm run typecheck && npm run lint`: 0 galat. `npm test`: 961 lulus, 1 gagal = `legacy-scripts.test.ts > test-prism-language-map.mjs` (sama dengan laporan R4b; tidak terkait irisan ini).
- `apps/desktop/test/activity-interaksi.mjs`: 82/82 lulus (terang dan gelap, lebar 1280). Langkah baru: baris Reconnecting di kolom chat tanpa header, ukuran teks sama, `task_status` tak dikenal, "Worked for 4.3s" dari `duration_ms` backend.

## Tidak teruji
- Tes store untuk `durationMs` dari frame `done` memakai pemetaan riwayat dan tipe, bukan stream penuh.
- Balapan N14b-49 diuji dengan tes unit (fetch tiruan), bukan Electron.
