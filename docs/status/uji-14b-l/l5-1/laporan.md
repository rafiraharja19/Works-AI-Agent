# L5.1 Ringkasan giliran: laporan

Branch `fase-14b-l5-1-ringkasan-giliran`. Batas diperluas atas keputusan pemilik (via main chat): backend frame `done` dan klien membaca token/biaya.

## Perubahan
- **Backend** `services/agent/chat_pipeline/stream_response.py`: frame `done` membawa `input_tokens`, `output_tokens`, `cost_usd` (kunci dihilangkan bila NULL). Tanpa migrasi; riwayat sudah mengembalikan kolom `messages.*` apa adanya.
- **Klien:** `chat-sse.ts` (frame), `conversations.ts` (`ConversationRow`), `chat/types.ts`, `chat/persistence.ts` (riwayat), `chat-store.ts` (live + muat ulang) membaca ketiganya.
- **UI:**
  - `TurnSummary` hanya "Worked for Ns" (grup aktivitas ada, durasi `duration_ms` backend ≥ 1 dtk); label grup tidak diulang.
  - `ChatActionBar` memakai `.usage` (mockup `.usage` + `.tip` 210px): "model · N tokens · $biaya", tooltip "Input N / Output N". `cost_usd` NULL: "$0" + "Price not set for this model". Tanpa token: tidak tampil.
- Teks baru: `usage.tokens`, `usage.input`, `usage.output` (ada di mockup), `usage.priceNotSet` (diputuskan pemilik).
- Tidak menyentuh `routes/chat.tsx`, `chat-dock.tsx`.

## Pengujian
- vitest `apps/ui`: 196 berkas / 1535 tes hijau (termasuk `design-tokens.test.ts`, `motion.test.ts`); tes baru di `turn-summary.test.tsx` (dengan/tanpa grup, durasi backend, dihentikan/galat) dan `chat-actions.test.tsx` (usage, `cost_usd` NULL, tanpa token). `typecheck` bersih; `lint` 0 galat.
- Backend: `test_r4a_urutan_durasi.py` ditambah token/biaya di frame `done` dan kasus tanpa `cost_usd`.
- Electron nyata, terang + gelap 1280: `npm run test:activity-interaksi` 100/100 (cek baru: ringkasan persis "Worked for 4.3s", `.usage` "12.4k tokens · $0", tooltip hover berisi Input/Output/Price not set). `audit-14b-c-activity.mjs` diselaraskan ke ringkasan baru (tidak dijalankan).
- Tangkapan: `activity-1280-{light,dark}-3b-ringkasan.png`, `activity-1280-{light,dark}-3c-usage-tooltip.png`.

## Catatan
- Setelah muat ulang dari riwayat, `model` dan angka usage berasal dari baris `messages`; pesan lama tanpa token tidak menampilkan `.usage`.
- Tooltip memakai CSS hover/fokus (seperti mockup), bukan Radix.
